# LiquidSonic

An ultra-lightweight **Navidrome / OpenSubsonic** desktop & mobile music client built with **Tauri v2**, **Rust**, and **React + Tailwind CSS**, inspired by Apple Music's modern **Liquid Glass** aesthetic.

<p align="center">
  <img src="docs/screenshots/desktop-playlist.png" alt="LiquidSonic Desktop Playlist & Floating Liquid Glass Player" width="100%" />
</p>

---

## Screenshots

| Fullscreen Synced Lyrics | LiquidSonic Connect (PC ↔ Mobile) |
| :---: | :---: |
| ![Fullscreen Synced Lyrics](docs/screenshots/fullscreen-lyrics.png) | ![LiquidSonic Connect Drawer](docs/screenshots/desktop-connect.png) |

<p align="center">
  <strong>Mobile UI (Android &amp; iOS)</strong><br /><br />
  <img src="docs/screenshots/mobile-home.png" alt="LiquidSonic Mobile Home & Mini-Player" width="320" />
</p>

---

## Key Features

### Liquid Glass UI & Dynamic Ambience
- **Dynamic Ambient Background:** Extracts the 2 dominant colors from the active track or album cover using an offscreen `<canvas>` and smoothly updates the full-viewport radial gradient (`--bg-accent-1`, `--bg-accent-2`).
- **Floating Liquid Glass Player:** Full-pill (`rounded-full`) floating capsule with high-saturation `backdrop-blur` refraction so scrolling album artwork shines vividly through the glass.
- **Custom Frameless Titlebar:** Draggable (`decorations: false`) translucent window bar with live server status, Discord RPC indicator, and one-click library refresh.

### Lossless Rust Audio Engine
- **`rodio` + `symphonia-all`:** Streams **FLAC, ALAC, WAV, MP3, and OGG** directly from `/rest/stream` without forced transcoding.
- **Progressive Streaming:** Begins playback as soon as the first 64 KB arrives instead of waiting for the full FLAC file to download; immediately aborts stale streams on rapid track skipping.
- **Smart Preloading & Cache:** Automatically pre-buffers the next queued track in the background, caches the last 4 streams in memory, and includes seamless seek fallback (`skip_duration`) for streams without `Content-Length` or seek tables.

### Fullscreen Now Playing & Synced Lyrics
- Split-view fullscreen player featuring large rounded album art on the left and Apple Music-style auto-scrolling **time-synced lyrics** on the right.
- **3-Tier Lyrics Engine:** OpenSubsonic `getLyricsBySongId` → classic `getLyrics` (with LRC timestamp parsing) → public **LRCLIB** fallback with in-memory caching.
- Click any synced lyric line to seek directly to that timestamp; press `F11` for native OS fullscreen and `Esc` to exit.

### Full Library, Integrations & Desktop Polish
- **Secure Credential Storage:** Stores server credentials in the OS vault via `keyring` (Windows Credential Manager, macOS Keychain, Linux Secret Service) and authenticates using Subsonic MD5(`password + salt`) tokens.
- **Full Paginated Library & Sorting:** Loads all albums, artists, and songs via paginated OpenSubsonic endpoints; `Songs` defaults to **Recently Added (Newest First)** with instant `F5` / `Ctrl+R` refresh without interrupting playback.
- **Session Persistence:** Opens directly to **Home** with your last played song, queue, volume, shuffle, and repeat state restored per server.
- **Discord Rich Presence:** Native `Listening` activity with live song progress bar and privacy-safe public cover artwork (no private Navidrome URLs or tokens are ever sent to Discord).
- **LiquidSonic Connect (PC ↔ Mobile Remote Control):** Spotify Connect-style real-time device linking via private E2E-encrypted (`AES-256-GCM`) codes (`LSC-XXXXXX`) — see and control what's playing on your PC from your phone and transfer playback seamlessly with one-tap Handoff.
- **LiquidSonic Jam (Listen Together):** Spotify Jam-style real-time synchronized listening with friends on the same Navidrome server — zero-setup AES-256-GCM end-to-end encrypted rooms via 6-character codes (`LS-XXXXXX`), shared queue, optional guest playback controls, automatic drift correction, and optional self-hosted WebSocket relay (`jam-server/`).
- **Navidrome Now Playing & Scrobbling:** Full `/rest/scrobble` reporting (`Now Playing` on start + scrobble at 50% / 4 min) so Navidrome play counts, Recently Played, Most Played, and Last.fm / ListenBrainz stay up to date even when minimized to tray.
- **In-App Playlist Management & Native OS Media Controls:** Create/delete playlists and add/remove tracks directly inside LiquidSonic, plus native Windows 11 SMTC / macOS Now Playing / Linux MPRIS support via `souvlaki`.
- **Android & iOS Support (Tauri v2 Mobile):** Responsive Liquid Glass mobile layout with bottom dock, compact mini-player, and native HTML5 `<audio>` + `MediaSession` lock screen controls.
- **System Tray & Global Media Keys:** Minimizes to the system tray on close and supports `MediaPlayPause`, `MediaTrackNext`, and `MediaTrackPrevious` globally.
- **Built-in Demo Mode:** Try the full Liquid Glass interface and player immediately without connecting to a server.
- **Multi-Language Localization (EN / TR):** Instant runtime switching between **English** and **Türkçe** via the titlebar or Settings modal, with OS language auto-detection and `localStorage` persistence.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Desktop Shell** | Tauri v2 (`tray-icon`, `tauri-plugin-global-shortcut`) |
| **Backend & Audio** | Rust, `rodio` 0.20 (`symphonia-all`), `reqwest`, `keyring`, `discord-rich-presence`, `tokio` |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS 3, `lucide-react` |

---

## Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (v18+)
- [Rust & Cargo](https://rustup.rs/) (stable)
- Platform-specific [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/)

### Development
```bash
git clone https://github.com/ACRZeuss/liquidsonic.git
cd liquidsonic
npm install
npm run tauri dev
```

### Production Build (Windows NSIS Installer)
```bash
npm run tauri build -- --bundles nsis
```
The installer is generated under `src-tauri/target/release/bundle/nsis/` and the standalone binary at `src-tauri/target/release/liquidsonic.exe`.

---

## Discord Rich Presence Setup

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and create a **New Application** (e.g. `LiquidSonic`).
2. Copy the **Application ID** from the **General Information** page.
3. Click the **Discord** pill in the top bar → enable **Rich Presence** → paste your **Application ID** and save.

---

## Keyboard & Mouse Controls

| Control | Action |
| --- | --- |
| `Space` / `K` | Play / Pause |
| `←` / `→` or `J` / `L` | Seek backward / forward 5s (`Shift` for 15s) |
| `Ctrl+←` / `Ctrl+→` or `P` / `N` | Previous / Next track |
| `↑` / `↓` / `M` | Volume up / down / Mute |
| `S` / `R` | Toggle Shuffle / Cycle Repeat |
| `Ctrl+K` / `/` | Focus quick search |
| `Alt+←` / `Alt+→` or Mouse 4 / 5 | Navigate Back / Forward in view history |
| `F` / `F11` / `Esc` | Fullscreen Player / Native OS Fullscreen / Close overlay |
| `Q` / `Y` / `?` | Toggle Queue / Lyrics / Shortcuts Guide |
| `F5` / `Ctrl+R` | Refresh playlists, albums, songs & cover art without stopping playback |
| Mouse Wheel on Volume / Progress | Adjust volume (±5%) or scrub playback (±5s) |
| Right-Click / Middle-Click on Track | Context menu (Play Now / Play Next / Queue) or instant Add to Queue |
| Double-Click Titlebar | Maximize / Restore window |
| Media Keys | Global Play/Pause, Next Track, and Previous Track control |

---

## Project Structure

```text
liquidsonic/
├── src/
│   ├── components/
│   │   ├── Titlebar.tsx          # Custom translucent titlebar, status & refresh pills
│   │   ├── Sidebar.tsx           # Liquid Glass sidebar, search & pinned playlists
│   │   ├── PlaylistHero.tsx      # Playlist / album hero header & glass pill actions
│   │   ├── TrackTable.tsx        # Track list table, live equalizer & added-date column
│   │   ├── FloatingPlayer.tsx    # Full-pill floating Liquid Glass player bar
│   │   ├── FullscreenPlayer.tsx  # Fullscreen Now Playing & synced lyrics stage
│   │   ├── QueueLyricsDrawer.tsx # Slide-over queue & lyrics drawer
│   │   └── LoginModal.tsx        # Server connection & Discord RPC settings modal
│   ├── services/api.ts           # Tauri IPC bridge
│   ├── utils/colorExtractor.ts   # Offscreen canvas dominant ambient color extractor
│   ├── data/mockData.ts          # Built-in Demo Mode catalog
│   └── App.tsx                   # Application state & library views
└── src-tauri/
    ├── src/
    │   ├── audio/                # AudioBackend trait & progressive rodio/symphonia engine
    │   ├── auth.rs               # OS keyring storage & Subsonic MD5 salt/token auth
    │   ├── subsonic.rs           # OpenSubsonic REST client & LRCLIB lyrics engine
    │   ├── discord.rs            # Discord Rich Presence IPC manager
    │   ├── commands.rs           # Tauri v2 command handlers
    │   └── lib.rs                # App bootstrap, system tray & global shortcuts
    └── tauri.conf.json
```

---

## License

Licensed under the [MIT License](LICENSE).
