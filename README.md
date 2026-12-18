# LiquidSonic

**Tauri v2**, **Rust** ve **React + Tailwind CSS** ile geliştirilmiş; Apple Music'in modern masaüstü arayüzünden ilham alan, **Liquid Glass** estetiğine sahip ultra hafif **Navidrome / OpenSubsonic** masaüstü müzik istemcisi.

---

## Öne Çıkan Özellikler

### Liquid Glass Tasarım & Dinamik Ambiyans
- **Dinamik Ambiyans Arka Planı:** Çalan şarkının veya seçili albüm/çalma listesinin kapağından `<canvas>` ile baskın 2 renk çıkarılır ve tüm ekranı kaplayan yumuşak radial gradient arka plan (`--bg-accent-1`, `--bg-accent-2`) gerçek zamanlı güncellenir.
- **Yüzen Liquid Glass Oynatıcı:** Tam yuvarlatılmış (`rounded-full`) cam kapsül oynatıcı, kaydırılan kapakların renklerini yüksek doygunluklu `backdrop-blur` ile yansıtır.
- **Özel Pencere Çubuğu:** `decorations: false` ile sürüklenebilir, minimal şeffaf başlık çubuğu ve canlı sunucu / Discord RPC durum rozetleri.

### Kayıpsız Ses Motoru (Rust)
- **`rodio` + `symphonia-all`:** Doğrudan `/rest/stream` endpoint'inden **FLAC, ALAC, WAV, MP3, OGG** akışı.
- **Aşamalı Akış (Progressive Streaming):** Tüm dosyanın inmesini beklemeden ilk 64 KB ulaştığında oynatmaya başlar; hızlı şarkı değiştirmede eski akış anında kesilir.
- **Akıllı Ön Yükleme & Önbellek:** Kuyruktaki sıradaki şarkıyı arka planda önceden belleğe alır, son 4 şarkıyı önbellekte tutar ve `Unseekable` durumlarında kesintisiz sarma (seek) yedeği sunar.

### Tam Ekran "Şimdi Çalınıyor" & Senkronize Şarkı Sözleri
- Büyük yuvarlatılmış albüm kapağı ve sağda Apple Music tarzı otomatik kayan **senkronize şarkı sözleri**.
- **3 Katmanlı Söz Motoru:** Navidrome OpenSubsonic `getLyricsBySongId` → klasik `getLyrics` (LRC destekli) → ücretsiz **LRCLIB** yedeği.
- Herhangi bir şarkı sözü satırına tıklayarak doğrudan o saniyeye sarma, `F11` ile gerçek tam ekran, `Esc` ile çıkış.

### Kütüphane, Entegrasyonlar & Sistem Desteği
- **Güvenli Kimlik Saklama:** `keyring` ile sunucu bilgileri işletim sistemi kasasında (Windows Credential Manager / macOS Keychain / Linux Secret Service) saklanır; Subsonic MD5(`password + salt`) token kimlik doğrulaması kullanılır.
- **Tam Kütüphane & Sıralama:** Sayfalamalı tüm albümler, sanatçılar ve şarkılar; `Şarkılar` ekranında varsayılan **Son Eklenenler (Yeni → Eski)** sıralaması ve `F5` / `Ctrl+R` ile şarkıyı kesmeden sunucudan yenileme.
- **Son Çalınan Şarkıyı Hatırlama:** Uygulama her açıldığında **Ana Sayfa** ile ve son çalınan şarkı/kuyruk hazır olarak açılır.
- **Discord Rich Presence:** `Listening` aktivite tipi, canlı şarkı ilerleme çubuğu ve gizlilik odaklı (sunucu token'ı sızdırmadan) albüm kapağı gösterimi.
- **Sistem Tepsisi & Global Medya Tuşları:** Kapatıldığında sistem tepsisine küçülür; `MediaPlayPause`, `MediaTrackNext`, `MediaTrackPrevious` tuşlarıyla arka planda kontrol edilir.
- **Demo Modu:** Navidrome sunucusu olmadan da tüm tasarımı ve oynatıcıyı anında deneyimleme imkânı.

---

## Teknoloji Yığını

| Katman | Teknolojiler |
| --- | --- |
| **Masaüstü Çekirdeği** | Tauri v2 (`tray-icon`, `tauri-plugin-global-shortcut`) |
| **Backend & Ses** | Rust, `rodio` 0.20 (`symphonia-all`), `reqwest`, `keyring`, `discord-rich-presence`, `tokio` |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS 3, `lucide-react` |

---

## Kurulum & Geliştirme

### Gereksinimler
- [Node.js](https://nodejs.org/) (v18+)
- [Rust & Cargo](https://rustup.rs/) (stable)
- İşletim sistemine özel [Tauri v2 ön gereksinimleri](https://v2.tauri.app/start/prerequisites/)

### Geliştirme Modunda Çalıştırma
```bash
git clone https://github.com/<kullanici-adin>/liquidsonic.git
cd liquidsonic
npm install
npm run tauri dev
```

### Üretim Derlemesi (Windows NSIS Kurulum Paketi)
```bash
npm run tauri build -- --bundles nsis
```
Derlenen kurulum dosyası `src-tauri/target/release/bundle/nsis/` altında, taşınabilir `.exe` ise `src-tauri/target/release/liquidsonic.exe` yolunda oluşturulur.

---

## Discord Rich Presence Kurulumu

1. [Discord Developer Portal](https://discord.com/developers/applications) üzerinden **New Application** oluşturun (ör. `LiquidSonic`).
2. **General Information** sekmesindeki **Application ID** değerini kopyalayın.
3. Uygulamada üst çubuktaki **Discord** butonuna tıklayın → **Rich Presence Etkinleştir** anahtarını açın → **Application ID**'yi yapıştırıp kaydedin.

---

## Klavye Kısayolları

| Kısayol | İşlev |
| --- | --- |
| `F5` / `Ctrl+R` | Çalan şarkıyı kesmeden kütüphaneyi ve kapakları sunucudan yeniler |
| `F11` | Tam ekran oynatıcıda gerçek tam ekran modunu açar/kapatır |
| `Esc` | Tam ekran oynatıcıdan çıkar |
| Medya Tuşları | Arka planda Oynat/Duraklat, Sonraki ve Önceki şarkı kontrolü |

---

## Proje Yapısı

```text
liquidsonic/
├── src/
│   ├── components/
│   │   ├── Titlebar.tsx          # Özel şeffaf başlık çubuğu & yenile/durum hapları
│   │   ├── Sidebar.tsx           # Liquid Glass sol kenar çubuğu, arama & sabitlenenler
│   │   ├── PlaylistHero.tsx      # Albüm / çalma listesi üst görünümü
│   │   ├── TrackTable.tsx        # Şarkı tablosu, ekolayzır & eklenme tarihi
│   │   ├── FloatingPlayer.tsx    # Yüzen Liquid Glass alt oynatıcı kapsülü
│   │   ├── FullscreenPlayer.tsx  # Tam ekran oynatıcı & senkronize şarkı sözleri
│   │   ├── QueueLyricsDrawer.tsx # Sağdan açılan kuyruk ve şarkı sözleri çekmecesi
│   │   └── LoginModal.tsx        # Navidrome bağlantısı & Discord RPC ayarları
│   ├── services/api.ts           # Tauri IPC köprüsü
│   ├── utils/colorExtractor.ts   # Kapak görselinden dinamik ambiyans renk çıkarımı
│   ├── data/mockData.ts          # Sunucusuz Demo Modu verileri
│   └── App.tsx                   # Ana uygulama durumu ve görünümler
└── src-tauri/
    ├── src/
    │   ├── audio/                # AudioBackend trait & rodio/symphonia aşamalı motor
    │   ├── auth.rs               # Keyring & Subsonic MD5 salt/token kimlik doğrulama
    │   ├── subsonic.rs           # OpenSubsonic REST istemcisi & LRCLIB söz motoru
    │   ├── discord.rs            # Discord Rich Presence IPC yöneticisi
    │   ├── commands.rs           # Tauri v2 komutları
    │   └── lib.rs                # Uygulama kurulumu, sistem tepsisi & kısayollar
    └── tauri.conf.json
```

---

## Lisans

Bu proje [MIT Lisansı](LICENSE) altında lisanslanmıştır.
