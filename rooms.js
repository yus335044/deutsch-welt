// Otoriter oyun sunucusu: odalar, oyuncular, hareket/toplama/görev doğrulaması, öğretmen komutları, 15 Hz yayın.
import { randomBytes } from 'node:crypto';
import { QUEST } from '../src/core/data.js';
import { LOOK, EMOTES } from '../src/core/data.js';
import { buildGrid, height, walkable, PICKUPS, RESPAWN_MS, NPC, TARGETS, TASKS, SPAWN } from '../src/world/map.js';
import { num, int, cleanName, cleanCode, makeCode, round } from './protocol.js';

buildGrid(160);
export const CFG = {
  TICK_MS: 66, GRACE_MS: 45000, MAX_SPEED: 13, SLACK: 3, MAX_ROOMS: Number(process.env.MAX_ROOMS) || 200,
  MAX_CAP: Number(process.env.ROOM_CAP) || 40, MIN_QUEST_S: 6, PICK_R: 4.5, QUEST_R: 45, RACE_R: 6, RACE_MS: 5 * 60000,
};

const rooms = new Map(), sessions = new Map();
let nextId = 1;
const send = (p, m) => { if (p.ws && p.ws.readyState === 1) p.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); };
const toRoom = (r, m, except) => { const s = JSON.stringify(m); for (const p of r.players.values()) if (p !== except) send(p, s); };
const err = (p, code, msg) => send(p, { t: 'err', code, msg });
const event = (r, kind, text, tr) => toRoom(r, { t: 'ev', kind, text, tr });

const roomMsg = r => ({
  t: 'room', code: r.code, name: r.name, cap: r.cap, host: r.host, started: r.started, paused: r.paused,
  task: r.task && { id: r.task.id, got: r.task.got, n: TASKS[r.task.id].n, done: r.task.done },
  race: r.race && { target: r.race.target, winners: r.race.winners.map(w => w.name), over: r.race.over },
  players: [...r.players.values()].map(p => ({ id: p.id, name: p.name, look: p.look, online: !!p.ws, score: p.score, quests: p.questsDone.size, picks: p.picks })),
});
const pushRoom = r => { r.dirty = true; };

function spawnPos(r) {
  const i = r.players.size, a = i * 2.4, R = 5 + (i % 3) * 2;
  const x = SPAWN[0] + Math.sin(a) * R, z = SPAWN[1] + Math.cos(a) * R * .6;
  return { x: round(x), y: round(height(x, z)), z: round(z) };
}

export function connect(ws) {
  const p = { id: nextId++, token: randomBytes(18).toString('hex'), ws, name: 'Schüler', look: 'fuchs', room: null, x: 0, y: 1.2, z: 0, yaw: 0, sp: 0, fl: 0,
    lastT: Date.now(), dirty: false, score: 0, picks: 0, questsDone: new Set(), quest: null, questT: 0, joinTries: 0, joinT: 0, emoteT: 0, createT: 0, pickT: 0, pickN: 0, strikes: 0, graceTimer: null };
  ws.player = p; return p;
}
function resume(ws, token) {
  const p = sessions.get(token); if (!p) return null;
  if (p.ws && p.ws !== ws) { const old = p.ws; old.player = null; old.close(4001, 'replaced'); }
  clearTimeout(p.graceTimer); p.graceTimer = null; p.ws = ws; ws.player = p; p.lastT = Date.now();
  return p;
}
/** Bağlantı koptu: karakter odada bekletilir, süre içinde dönebilir */
export function disconnect(p, ws) {
  if (!p || p.ws !== ws) return;
  p.ws = null; const r = p.room;
  if (!r) { sessions.delete(p.token); return; }
  pushRoom(r); event(r, 'wait', `${p.name}: Verbindung unterbrochen…`, `${p.name} bağlantısı koptu, bekleniyor…`);
  p.graceTimer = setTimeout(() => leaveRoom(p, 'hat das Spiel verlassen', 'oyundan ayrıldı'), CFG.GRACE_MS);
}
function leaveRoom(p, why = 'ist gegangen', whyTr = 'ayrıldı') {
  const r = p.room; if (!r) return;
  clearTimeout(p.graceTimer); p.graceTimer = null;
  r.players.delete(p.id); p.room = null; sessions.delete(p.token);
  if (!r.players.size) { rooms.delete(r.code); return; }
  toRoom(r, { t: 'gone', id: p.id }); event(r, 'leave', `${p.name} ${why}.`, `${p.name} ${whyTr}.`);
  if (r.host === p.id) { const next = [...r.players.values()].find(q => q.ws) || r.players.values().next().value; r.host = next.id; event(r, 'host', `${next.name} leitet jetzt den Raum.`, `${next.name} artık odanın yöneticisi.`); }
  pushRoom(r);
}
function joinRoom(p, r) {
  p.room = r; p.score = 0; p.picks = 0; p.questsDone = new Set(); p.quest = null;
  Object.assign(p, spawnPos(r)); p.lastT = Date.now(); p.dirty = true;
  r.players.set(p.id, p); sessions.set(p.token, p);
  send(p, { t: 'joined', code: r.code, host: r.host === p.id });
  sendPicks(p);
  if (r.started) send(p, { t: 'started', spawn: { x: p.x, y: p.y, z: p.z } });
  event(r, 'join', `${p.name} ist da!`, `${p.name} odaya katıldı.`); pushRoom(r); fullSnap(p);
}
const sendPicks = p => { const now = Date.now(), r = p.room; send(p, { t: 'pkall', list: [...r.picked].filter(([, u]) => u > now).map(([id, u]) => [id, u - now]) }); };
const isHost = p => p.room && p.room.host === p.id;
const corr = p => send(p, { t: 'corr', x: p.x, y: p.y, z: p.z });
function strike(p) { if (++p.strikes > 25 && p.ws) p.ws.close(4002, 'invalid packets'); }

const H = {
  hello(p, m, ws) {
    if (typeof m.token === 'string') {
      const q = resume(ws, m.token);
      if (q) {
        send(q, { t: 'welcome', id: q.id, token: q.token, resumed: true });
        send(q, { t: 'joined', code: q.room.code, host: q.room.host === q.id });
        sendPicks(q);
        if (q.room.started) send(q, { t: 'started', spawn: { x: q.x, y: q.y, z: q.z }, resumed: true });
        event(q.room, 'back', `${q.name} ist wieder da.`, `${q.name} geri döndü.`); pushRoom(q.room); fullSnap(q);
        return;
      }
    }
    send(p, { t: 'welcome', id: p.id, token: p.token, resumed: false, lostRoom: !!m.token });
  },
  // Öğretmen oda kurar: oda kodu sunucuda üretilir
  create(p, m) {
    if (p.room) return err(p, 'state', 'Du bist schon in einem Raum.');
    const now = Date.now(); if (now - p.createT < 2000) return err(p, 'rate', 'Bitte kurz warten.'); p.createT = now;
    if (rooms.size >= CFG.MAX_ROOMS) return err(p, 'full', 'Der Server ist voll. Bitte später versuchen.');
    if (!int(m.cap, 2, CFG.MAX_CAP)) return err(p, 'cap', `Spielerzahl: 2–${CFG.MAX_CAP}.`);
    p.name = cleanName(m.name, p.name); if (typeof m.look === 'string' && LOOK[m.look]) p.look = m.look;
    const code = makeCode(rooms);
    const r = { code, name: cleanName(m.room, `Klasse von ${p.name}`), cap: m.cap, host: p.id, started: false, paused: false, players: new Map(), picked: new Map(), task: null, race: null, dirty: true };
    rooms.set(code, r); joinRoom(p, r);
  },
  join(p, m) {
    if (p.room) return err(p, 'state', 'Du bist schon in einem Raum.');
    const now = Date.now(); if (now - p.joinT > 60000) { p.joinT = now; p.joinTries = 0; }
    if (++p.joinTries > 12) return err(p, 'rate', 'Zu viele Versuche. Bitte eine Minute warten.');
    const name = cleanName(m.name); if (!name) return err(p, 'name', 'Der Name muss 2–16 Zeichen haben.');
    const r = rooms.get(cleanCode(m.code));
    if (!r) return err(p, 'nocode', 'Diesen Raumcode gibt es nicht.');
    if (r.players.size >= r.cap) return err(p, 'full', 'Der Raum ist voll.');
    if (r.locked) return err(p, 'locked', 'Der Lehrer hat den Raum geschlossen.');
    p.name = name; if (typeof m.look === 'string' && LOOK[m.look]) p.look = m.look;
    joinRoom(p, r);
  },
  leave(p) { if (p.room) { leaveRoom(p); send(p, { t: 'left' }); } },
  // --- Öğretmen komutları ---
  start(p) { const r = p.room; if (!isHost(p)) return err(p, 'host', 'Nur der Lehrer kann das Spiel starten.'); if (r.started) return; r.started = true; for (const q of r.players.values()) send(q, { t: 'started', spawn: { x: q.x, y: q.y, z: q.z } }); event(r, 'start', 'Das Spiel beginnt!', 'Oyun başladı!'); pushRoom(r); },
  pause(p, m) { const r = p.room; if (!isHost(p)) return err(p, 'host', 'Nur der Lehrer darf das.'); r.paused = m.v === true; event(r, 'pause', r.paused ? 'Pause! Der Lehrer hat das Spiel angehalten.' : 'Weiter geht’s!', r.paused ? 'Öğretmen oyunu durdurdu.' : 'Oyun devam ediyor!'); pushRoom(r); },
  kick(p, m) {
    const r = p.room; if (!isHost(p)) return err(p, 'host', 'Nur der Lehrer darf das.');
    const q = r.players.get(m.id); if (!q || q === p) return;
    send(q, { t: 'kicked' }); leaveRoom(q, 'wurde vom Lehrer entfernt', 'öğretmen tarafından çıkarıldı'); q.ws?.close(4005, 'kicked');
  },
  close(p) {
    const r = p.room; if (!isHost(p)) return err(p, 'host', 'Nur der Lehrer darf das.');
    for (const q of r.players.values()) { send(q, { t: 'closed' }); q.room = null; clearTimeout(q.graceTimer); sessions.delete(q.token); }
    rooms.delete(r.code);
  },
  lock(p, m) { const r = p.room; if (!isHost(p)) return err(p, 'host', 'Nur der Lehrer darf das.'); r.locked = m.v === true; pushRoom(r); },
  task(p, m) {
    const r = p.room; if (!isHost(p)) return err(p, 'host', 'Nur der Lehrer darf das.');
    if (m.id === null) { r.task = null; pushRoom(r); return; }
    if (typeof m.id !== 'string' || !Object.hasOwn(TASKS, m.id)) return strike(p);
    r.task = { id: m.id, got: 0, done: false }; event(r, 'task', `Gemeinsame Aufgabe: ${TASKS[m.id].de}`, TASKS[m.id].tr); pushRoom(r);
  },
  race(p, m) {
    const r = p.room; if (!isHost(p)) return err(p, 'host', 'Nur der Lehrer darf das.');
    if (m.target === null) { r.race = null; pushRoom(r); return; }
    if (typeof m.target !== 'string' || !Object.hasOwn(TARGETS, m.target)) return strike(p);
    r.race = { target: m.target, t0: Date.now(), winners: [], over: false };
    event(r, 'race', `Wettrennen! Lauft ${TARGETS[m.target].de}!`, `Yarış! ${TARGETS[m.target].tr} koşun!`); pushRoom(r);
  },
  // --- Hareket: [x,y,z,yaw,hız,bayrak]. Hız, ada sınırı ve zemin sunucuda denetlenir ---
  s(p, m) {
    const r = p.room; if (!r || !r.started || !Array.isArray(m.v) || m.v.length !== 6) return;
    const [x, y, z, yaw, sp, fl] = m.v;
    if (!num(x, -170, 170) || !num(y, -10, 40) || !num(z, -170, 170) || !num(yaw, -10, 10) || !num(sp, 0, 30) || !int(fl, 0, 63)) return strike(p);
    const now = Date.now(), dt = Math.min(now - p.lastT, 3000) / 1000; p.lastT = now;
    if (r.paused) { if (Math.hypot(x - p.x, z - p.z) > .5) corr(p); return; }
    const g = height(x, z);
    const ok = Math.hypot(x - p.x, z - p.z) <= CFG.MAX_SPEED * dt + CFG.SLACK && walkable(x, z) && y > g - 2 && y < g + 12;
    if (!ok) { corr(p); return; }
    p.x = x; p.y = y; p.z = z; p.yaw = yaw; p.sp = Math.min(sp, 11); p.fl = fl; p.dirty = true;
    const R = r.race;
    if (R && !R.over && !R.winners.some(w => w.id === p.id)) {
      const t = TARGETS[R.target].p;
      if (Math.hypot(x - t[0], z - t[1]) < CFG.RACE_R) {
        const place = R.winners.length; R.winners.push({ id: p.id, name: p.name }); p.score += [15, 10, 5][place];
        event(r, 'win', `${place + 1}. Platz: ${p.name}!`, `${place + 1}. sırada: ${p.name}!`);
        if (R.winners.length >= Math.min(3, r.players.size)) R.over = true;
        pushRoom(r);
      }
    }
  },
  // --- Ortak nesne toplama: sunucu mesafeyi ve nesnenin durumunu doğrular ---
  pick(p, m) {
    const r = p.room; if (!r?.started || !int(m.id, 0, PICKUPS.length - 1)) return strike(p);
    const now = Date.now(); if (now - p.pickT > 1000) { p.pickT = now; p.pickN = 0; } if (++p.pickN > 4) return;
    if (r.paused) return send(p, { t: 'pkno', id: m.id });
    const it = PICKUPS[m.id];
    if ((r.picked.get(it.id) || 0) > now) return send(p, { t: 'pkno', id: it.id, why: 'taken' });
    if (Math.hypot(p.x - it.x, p.z - it.z) > CFG.PICK_R) return send(p, { t: 'pkno', id: it.id, why: 'far' });
    const until = now + RESPAWN_MS; r.picked.set(it.id, until); p.picks++; p.score += 1;
    toRoom(r, { t: 'pk', id: it.id, until: RESPAWN_MS, by: p.id });
    if (r.task && !r.task.done && TASKS[r.task.id].w === it.w) {
      r.task.got++;
      if (r.task.got >= TASKS[r.task.id].n) { r.task.done = true; for (const q of r.players.values()) q.score += 5; event(r, 'taskdone', 'Gemeinsame Aufgabe geschafft! Super, Klasse!', 'Ortak görev tamamlandı! Herkese +5 puan.'); }
    }
    pushRoom(r);
  },
  // --- Görev: başlangıç kaydedilir, bitiş süre ve NPC yakınlığıyla doğrulanır ---
  qbegin(p, m) { if (!p.room?.started || typeof m.q !== 'string' || !Object.hasOwn(QUEST, m.q)) return strike(p); p.quest = m.q; p.questT = Date.now(); },
  qdone(p, m) {
    const r = p.room; if (!r?.started || typeof m.q !== 'string' || !Object.hasOwn(QUEST, m.q)) return strike(p);
    if (p.quest !== m.q) return err(p, 'quest', 'Aufgabe passt nicht zur gestarteten Aufgabe.');
    p.quest = null;
    if ((Date.now() - p.questT) / 1000 < CFG.MIN_QUEST_S) return err(p, 'quest', 'Zu schnell – Aufgabe nicht gezählt.');
    const n = NPC[QUEST[m.q].npc]; if (Math.hypot(p.x - n.pos[0], p.z - n.pos[1]) > CFG.QUEST_R) return err(p, 'quest', 'Du bist zu weit weg – Aufgabe nicht gezählt.');
    const first = !p.questsDone.has(m.q); p.questsDone.add(m.q); p.score += first ? 10 : 3;
    if (first) event(r, 'quest', `${p.name} hat „${QUEST[m.q].de}“ geschafft!`, `${p.name} bir görev tamamladı.`);
    pushRoom(r);
  },
  emote(p, m) {
    if (!p.room?.started || !int(m.i, 0, EMOTES.length - 1)) return strike(p);
    const now = Date.now(); if (now - p.emoteT < 700) return; p.emoteT = now;
    toRoom(p.room, { t: 'emote', id: p.id, i: m.i }, p);
  },
  ping(p, m) { if (num(m.c, 0, 1e15)) send(p, { t: 'pong', c: m.c }); },
};

export function handle(ws, raw) {
  const p = ws.player; if (!p) return;
  const now = Date.now();
  if (now - (ws.rateT || 0) > 1000) { ws.rateT = now; ws.rateN = 0; }
  if (++ws.rateN > 60) { if (ws.rateN > 300) ws.close(4003, 'flood'); return; }
  let m; try { m = JSON.parse(raw); } catch { return strike(p); }
  if (!m || typeof m !== 'object' || typeof m.t !== 'string' || !Object.hasOwn(H, m.t)) return strike(p);
  H[m.t](p, m, ws);
}

const encode = p => [p.id, round(p.x), round(p.y), round(p.z), round(p.yaw), round(p.sp), p.fl];
function fullSnap(p) { const r = p.room; if (r) send(p, { t: 'snap', p: [...r.players.values()].filter(q => q !== p).map(encode) }); }

export const stats = { sent: 0, bytes: 0 };
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    if (r.race && !r.race.over && now - r.race.t0 > CFG.RACE_MS) { r.race.over = true; pushRoom(r); }
    if (r.dirty) { r.dirty = false; toRoom(r, roomMsg(r)); }
    if (!r.started) continue;
    const list = [...r.players.values()].filter(p => p.dirty); if (!list.length) continue;
    list.forEach(p => { p.dirty = false; });
    const arr = list.map(encode);
    for (const q of r.players.values()) {
      if (!q.ws) continue;
      const items = arr.filter(e => e[0] !== q.id); if (!items.length) continue;
      const s = JSON.stringify({ t: 'snap', p: items }); q.ws.send(s); stats.sent++; stats.bytes += s.length;
    }
  }
}, CFG.TICK_MS).unref?.();
export const counts = () => ({ rooms: rooms.size, players: [...rooms.values()].reduce((s, r) => s + r.players.size, 0) });
