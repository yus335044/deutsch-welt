# Deutsch Welt
3D Almanca A1 açık dünya oyunu; tek kişilik ve online sınıf odası. Biyoloji oyunu (`~/biyoloji oyun`, Photosynthesis World) ile aynı mimari: istemcide derleme yok, düz ES modülleri + `vendor/three.module.min.js` (r170). Sunucu Node + `ws`.
- Çalıştır: `.node/bin/node server/index.js` (8080, `--port` ile değişir) · Test: `.node/bin/node server/test/protocol.mjs` · Tek dosya: `python3 tools/build.py` → `dist/deutsch-welt.html`. Ayrıntı ve yayın: `README.md`.
- `src/core/words.js` tüm kelimeler (tek kaynak). `src/core/data.js` görevler, diyaloglar, karakterler, rozetler. `src/world/map.js` harita, NPC/nesne konumları, arazi. Bu üçü sunucuda da çalışır: DOM/three içermemeli.
- `src/world`: world (arazi, çarpışma: daire + dönmüş kutu), regions (bölge içerikleri, kilitler), models (kelime modelleri, hepsi kodla), player. `src/games`: quests (görev motoru), mini (8 DOM mini oyun). `src/ui`: ui, online, style. `src/net`: client, remote.
- `app.online` yalnızca "odada mı" bayrağıdır; online arayüz nesnesi `app.onlineUI`.
- Yeni kelime: words.js. Yeni görev: data.js QUESTS + NPCS (map.js) + gerekirse quests.js'e adım tipi. Yeni mini oyun: mini.js GAMES.
- Almanca doğruluğu kritik: artikel/çoğul/Akkusativ (`countAcc`, `einAcc`, `denAcc`) words.js'teki yardımcılarla üretilir.
- Easter egg: Credits ekranında "Created by Yusuf".
