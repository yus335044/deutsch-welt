# Deutsch Welt – 3D Almanca A1 Açık Dünya Oyunu

Tarayıcıda çalışan, low-poly 3D, keşif ve görev tabanlı Almanca A1 oyunu. Tek kişilik (çevrimdışı da çalışır) ve **gerçek internet üzerinden çok oyunculu** sınıf odası.

## İçerik
- **6 bölge:** Dorf (köy), Schule (okul, sınıf içi), Supermarkt (raflar, kasa), Obstgarten (meyve ağaçları), Gemüsegarten (sebze tarhları), Park (hayvanlar, gölet, sayı taşları). Bölgeler görev tamamlandıkça açılır (0 / 1 / 3 / 5 görev); öğretmen hepsini tek tuşla açabilir.
- **12 A1 konusu, 144 kelime** tek merkezde: `src/core/words.js` (Almanca, artikel, çoğul, Türkçe, görsel).
- **14 NPC görevi:** diyalog (selamlaşma, kendini tanıtma), getir-götür ("Kannst du mir einen Apfel bringen?"), sınıfta eşya toplama, market alışverişi ("Ich möchte zwei Äpfel und eine Banane."), hayvanı bul, sayı taşları ve mini oyunlar.
- **8 mini oyun, her biri farklı mekanik:** artikel kutuları, renk eşleştirme, takvim dizme (kart değiştirme), balon patlatma, sepete sürükle-bırak, aile albümü, zamir boşluk doldurma, hafıza kartları.
- Kelime defteri (görsel, artikel renkli, çoğul, Türkçe, "gelernt / wiederholen" durumu), çanta, XP/seviye, rozetler, Almanca sesli okuma (cihazın yerel sesi).
- **Sınıf kullanımı:** tam ekran, yazı boyutu (%160'a kadar), ses aç/kapat, Türkçe göster/gizle, PIN'li öğretmen paneli (durdur, görevleri sıfırla, tüm bölgeleri aç), öğrencilerin sırayla oynaması (isim listesi, süre, puan tablosu).
- "Created by Yusuf" yazısı Credits ekranında küçük bir sürpriz olarak duruyor (tıklayınca kutlama).

## Kontroller
| Bilgisayar | Mobil |
|---|---|
| WASD / oklar: yürü, Shift: koş | Sol alttaki joystick |
| Fare sürükle: kamera, tekerlek: yakınlaştır | Ekranı sürükle: kamera |
| Space: zıpla, E: etkileşim | ⤒ ve E düğmeleri |
| 1–5: el salla, zıpla, sevin, dans, işaret et | — |
| ESC: menü | ☰ düğmesi |

## Yerelde çalıştırma
Node.js 20+ gerekir (bu bilgisayarda `.node/` kısayolu biyoloji projesindeki Node'u kullanır).
```bash
.node/bin/node server/index.js
```
Adres: `http://localhost:8080`. Test: `.node/bin/node server/test/protocol.mjs` (1 öğretmen + 2 öğrenci, 30 kontrol).

**İnternetsiz tek dosya:** `python3 tools/build.py` → `dist/deutsch-welt.html`. Çift tıklayınca açılır, tek kişiliktir.

## Çok oyunculu mimari
- **Sunucu:** Node.js + `ws`. Oyun sayfası ve WebSocket (`/ws`) aynı adresten verilir. Sunucu otoriterdir:
  - Hareket hızı, ada sınırı, deniz/gölet, zemin yüksekliği denetlenir; geçersiz konum geri alınır.
  - Ortak nesneler (meyve, sebze, okul eşyası) sunucuda tutulur; biri toplayınca herkeste kaybolur, 40 sn sonra geri gelir. Mesafe ve "zaten alınmış" kontrolü sunucudadır.
  - Görev bitişi NPC'ye yakınlık ve en kısa süreyle doğrulanır. Yarış kazananını sunucu konumdan belirler.
  - Öğretmen komutları (başlat, durdur, çıkar, kapat, ortak görev, yarış) yalnızca oda sahibinden kabul edilir.
  - Yanlış kod, çok fazla deneme (dakikada 12), bozuk paket, aşırı mesaj ve IP başına bağlantı sınırlanır.
- **Senkronizasyon:** ~15 Hz; konum, yön, hız, yerde/havada bilgisi ve hazır hareketler. Diğer oyuncular 120 ms gecikmeyle interpolation ile yumuşatılır.
- **Kopma:** istemci otomatik yeniden bağlanır; karakter 45 sn odada bekletilir ve aynı kimlikle geri döner. Sayfa yenilense bile oturum (sekme) jetonuyla odaya dönülür.
- **Kişisel ilerleme** (XP, çanta, kelime defteri) her öğrencinin kendi cihazında kalır; oda puanı sunucudadır.
- Odalar sunucu belleğindedir: sunucu yeniden başlarsa odalar kapanır (öğrenciler yeni koda katılır).

## İnternette yayınlama (Render, ücretsiz)
Aşağıdaki adımları siz uygulamalısınız; bu adımlar tamamlanmadan oyun yalnızca bu bilgisayarda çalışır.

1. GitHub'da yeni bir depo açın (ör. `deutsch-welt`).
2. Bu klasördeki şu dosya ve klasörleri depoya yükleyin: `index.html`, `config.js`, `package.json`, `package-lock.json`, `render.yaml`, `src/`, `server/`, `vendor/`, `tools/`, `README.md`. (`node_modules` ve `.node` yüklenmez.)
3. [render.com](https://render.com)'da oturum açın → **New → Blueprint** → depoyu seçin. `render.yaml` ayarları kendiliğinden okur (Node 22, `npm ci`, `npm start`, sağlık kontrolü `/healthz`).
4. Yayın bitince `https://deutsch-welt-xxxx.onrender.com` gibi bir adres oluşur. HTTPS ve WSS'yi Render otomatik sağlar; ek ayar gerekmez.
5. Öğretmen bu adresi açar → **Multiplayer → Raum erstellen**. Çıkan 5 harfli kodu veya **Einladungslink**'i öğrencilere verir. Öğrenciler kendi evlerinden, farklı ağlardan bağlanır.

**Ortam değişkenleri (isteğe bağlı):** `PORT` (Render verir), `MAX_PER_IP` (varsayılan 60; okulda herkes aynı IP'den çıkıyorsa yükseltin), `ROOM_CAP` (oda başına en fazla oyuncu, varsayılan 40), `MAX_ROOMS` (200), `ALLOWED_ORIGINS` (virgülle izinli site adresleri; boşsa hepsi).

**Ücretsiz plan notu:** Sunucu 15 dakika boş kalınca uyur; ilk açılış ~1 dakika sürebilir ve uyanınca eski odalar kapanmış olur. Dersten birkaç dakika önce adresi açın. Kalabalık sınıflar için ücretli plan daha güvenlidir.

### Ön yüz ve sunucuyu ayrı yayınlamak (isteğe bağlı)
Sayfayı başka bir yerde (GitHub Pages, Netlify) yayınlarsanız `config.js` içine sunucu adresini yazın:
```js
window.DW_CONFIG = { server: 'https://deutsch-welt-xxxx.onrender.com' };
```
Sunucuda `ALLOWED_ORIGINS=https://kullanici.github.io` gibi bir değerle yalnızca o sitenin bağlanmasına izin verebilirsiniz.

### Yayından sonra kontrol listesi
- [ ] `https://…/healthz` → `{"ok":true,…}`
- [ ] Öğretmen bilgisayarında oda kur, telefonda (mobil veri, Wi-Fi kapalı) kodla katıl.
- [ ] İki cihazda birbirini gör, yürü, zıpla, el salla.
- [ ] Bir cihazda elma topla, diğerinde ağaçtan kaybolduğunu gör.
- [ ] Telefonda uçak modunu 5 sn aç-kapat: aynı karakterle geri dönmeli.
- [ ] Öğretmen panelinden "Alle anhalten": öğrencilerde PAUSE ekranı.
