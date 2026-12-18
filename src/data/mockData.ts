import type {
  AlbumSummary,
  ArtistSummary,
  PlaylistDetail,
  PlaylistSummary,
  Track,
} from "../types/music";

function makeGlassArtwork(
  c1: string,
  c2: string,
  c3: string,
  title: string,
  subtitle: string
): string {
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="52%" stop-color="${c2}"/>
      <stop offset="100%" stop-color="${c3}"/>
    </linearGradient>
    <radialGradient id="orb1" cx="28%" cy="24%" r="60%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.48"/>
      <stop offset="55%" stop-color="${c1}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="${c3}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orb2" cx="78%" cy="76%" r="55%">
      <stop offset="0%" stop-color="${c2}" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="${c3}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <circle cx="150" cy="140" r="220" fill="url(#orb1)"/>
  <circle cx="390" cy="390" r="230" fill="url(#orb2)"/>
  <g opacity="0.26">
    <circle cx="256" cy="236" r="118" fill="none" stroke="#ffffff" stroke-width="2.5"/>
    <circle cx="256" cy="236" r="76" fill="none" stroke="#ffffff" stroke-width="1.5"/>
    <circle cx="256" cy="236" r="34" fill="#ffffff" fill-opacity="0.25"/>
  </g>
  <rect x="34" y="34" width="444" height="444" rx="44" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="2"/>
  <text x="48" y="420" fill="#ffffff" fill-opacity="0.95" font-family="-apple-system,Segoe UI,sans-serif" font-size="34" font-weight="700" letter-spacing="-0.5">${title}</text>
  <text x="48" y="456" fill="#ffffff" fill-opacity="0.68" font-family="-apple-system,Segoe UI,sans-serif" font-size="18" font-weight="500">${subtitle}</text>
</svg>`.trim();

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const MOCK_COVERS = {
  midnightGlass: makeGlassArtwork("#7c3aed", "#4338ca", "#1e1b4b", "Midnight Glass", "LOSSLESS MIX"),
  velvetSunset: makeGlassArtwork("#f97316", "#db2777", "#3b0764", "Velvet Horizon", "ANALOG CHILL"),
  nordicMist: makeGlassArtwork("#06b6d4", "#0f766e", "#042f2e", "Nordic Mist", "AMBIENT FLAC"),
  crimsonNocturne: makeGlassArtwork("#e11d48", "#9333ea", "#1f0928", "Nocturne 24-Bit", "LATE NIGHT"),
  amberJazz: makeGlassArtwork("#eab308", "#c2410c", "#271209", "Blue Note Tape", "WARM JAZZ"),
  sapphirePulse: makeGlassArtwork("#2563eb", "#0891b2", "#0f172a", "Sapphire Pulse", "SYNTHWAVE"),
};

export const MOCK_TRACKS: Track[] = [
  {
    id: "mock-t1",
    title: "Cam Üstünde Yağmur",
    artist: "Nora & The Echoes",
    album: "Midnight Glass Sessions",
    albumId: "mock-alb-1",
    duration: 248,
    bitRate: 1024,
    suffix: "flac",
    contentType: "audio/flac",
    coverArt: MOCK_COVERS.midnightGlass,
    trackNumber: 1,
    year: 2025,
    genre: "Ambient Electronic",
    isStarred: true,
    lyrics:
      "Şehrin ışıkları camdan süzülürken\nHer damla sessiz bir nota gibi düşer\nKaranlık mor bir denizde yüzüyoruz\nZaman yavaşlar, sadece yankı kalır\n\nKayıpsız bir rüyanın tam ortasında\nSıcak bir tını sarar geceyi",
  },
  {
    id: "mock-t2",
    title: "Indigo Horizon",
    artist: "Kaelen Vance",
    album: "Midnight Glass Sessions",
    albumId: "mock-alb-1",
    duration: 274,
    bitRate: 1140,
    suffix: "flac",
    contentType: "audio/flac",
    coverArt: MOCK_COVERS.midnightGlass,
    trackNumber: 2,
    year: 2025,
    genre: "Ambient Electronic",
    isStarred: true,
    lyrics:
      "Drifting through the violet air\nGlass reflections everywhere\nHold the frequency, let it glow\nSilent currents down below",
  },
  {
    id: "mock-t3",
    title: "Velvet Telemetry",
    artist: "Solstice Drive",
    album: "Velvet Horizon",
    albumId: "mock-alb-2",
    duration: 221,
    bitRate: 960,
    suffix: "alac",
    contentType: "audio/mp4",
    coverArt: MOCK_COVERS.velvetSunset,
    trackNumber: 1,
    year: 2024,
    genre: "Downtempo",
    isStarred: false,
    lyrics:
      "Amber skies fade into rose\nAnalog warmth where the evening goes\nSpin the tape and watch the glow",
  },
  {
    id: "mock-t4",
    title: "Fjord Reflections",
    artist: "Soren Lind",
    album: "Nordic Mist",
    albumId: "mock-alb-3",
    duration: 312,
    bitRate: 1411,
    suffix: "wav",
    contentType: "audio/wav",
    coverArt: MOCK_COVERS.nordicMist,
    trackNumber: 1,
    year: 2026,
    genre: "Modern Classical",
    isStarred: true,
    lyrics: "Enstrümantal — Piyano & Modüler Synth Kaydı (24-bit / 96kHz)",
  },
  {
    id: "mock-t5",
    title: "Gece Yarısı Frekansı",
    artist: "Mavi İz",
    album: "Nocturne 24-Bit",
    albumId: "mock-alb-4",
    duration: 236,
    bitRate: 1085,
    suffix: "flac",
    contentType: "audio/flac",
    coverArt: MOCK_COVERS.crimsonNocturne,
    trackNumber: 3,
    year: 2025,
    genre: "Dream Pop",
    isStarred: false,
    lyrics:
      "Kırmızı neonlar ıslak asfaltta\nUzak bir radyo çalar boş odada\nFrekansı buldum, sesi aç biraz\nBu gece hiç bitmesin",
  },
  {
    id: "mock-t6",
    title: "Warm Tape Espresso",
    artist: "Trio Marmara",
    album: "Blue Note Tape",
    albumId: "mock-alb-5",
    duration: 263,
    bitRate: 980,
    suffix: "flac",
    contentType: "audio/flac",
    coverArt: MOCK_COVERS.amberJazz,
    trackNumber: 2,
    year: 2023,
    genre: "Nu-Jazz",
    isStarred: true,
    lyrics: "Enstrümantal — Rhodes Piyano, Kontrbas ve Fırça Davul",
  },
  {
    id: "mock-t7",
    title: "Orbital Glass",
    artist: "Astraea",
    album: "Sapphire Pulse",
    albumId: "mock-alb-6",
    duration: 209,
    bitRate: 320,
    suffix: "mp3",
    contentType: "audio/mpeg",
    coverArt: MOCK_COVERS.sapphirePulse,
    trackNumber: 4,
    year: 2025,
    genre: "Synthwave",
    isStarred: false,
    lyrics:
      "Crossing orbits at midnight speed\nCrystal pulse is all we need\nBlue light shimmering across the glass",
  },
  {
    id: "mock-t8",
    title: "Kuzey Işıkları (Live)",
    artist: "Soren Lind",
    album: "Nordic Mist",
    albumId: "mock-alb-3",
    duration: 295,
    bitRate: 1120,
    suffix: "flac",
    contentType: "audio/flac",
    coverArt: MOCK_COVERS.nordicMist,
    trackNumber: 2,
    year: 2026,
    genre: "Modern Classical",
    isStarred: false,
  },
  {
    id: "mock-t9",
    title: "Rose Gold Afterglow",
    artist: "Solstice Drive",
    album: "Velvet Horizon",
    albumId: "mock-alb-2",
    duration: 244,
    bitRate: 1012,
    suffix: "flac",
    contentType: "audio/flac",
    coverArt: MOCK_COVERS.velvetSunset,
    trackNumber: 2,
    year: 2024,
    genre: "Downtempo",
    isStarred: true,
  },
  {
    id: "mock-t10",
    title: "Deep Sapphire Drift",
    artist: "Astraea",
    album: "Sapphire Pulse",
    albumId: "mock-alb-6",
    duration: 258,
    bitRate: 1044,
    suffix: "flac",
    contentType: "audio/flac",
    coverArt: MOCK_COVERS.sapphirePulse,
    trackNumber: 5,
    year: 2025,
    genre: "Synthwave",
    isStarred: false,
  },
];

export const MOCK_PLAYLISTS: PlaylistSummary[] = [
  {
    id: "mock-pl-1",
    name: "Liquid Glass Essentials",
    comment:
      "Gece çalışma seansları ve yüksek çözünürlüklü FLAC dinletileri için özenle seçilmiş atmosferik elektronik ve modern klasik parçalar.",
    owner: "LiquidSonic Editör",
    songCount: 7,
    duration: 1763,
    coverArt: MOCK_COVERS.midnightGlass,
    changed: "Bugün güncellendi",
    public: true,
    genre: "Ambient & Lossless",
  },
  {
    id: "mock-pl-2",
    name: "Velvet Sunset Drive",
    comment:
      "Gün batımında sıcak analog sentezleyiciler, downtempo ritimler ve yumuşak bas yürüyüşleri.",
    owner: "Küratör",
    songCount: 4,
    duration: 949,
    coverArt: MOCK_COVERS.velvetSunset,
    changed: "Dün güncellendi",
    public: true,
    genre: "Downtempo & Chill",
  },
  {
    id: "mock-pl-3",
    name: "Nordic Focus 24-Bit",
    comment:
      "Derin odaklanma için sakin piyano dokuları, İskandinav ambiyans ve stüdyo kalitesinde WAV/FLAC kayıtları.",
    owner: "Küratör",
    songCount: 4,
    duration: 1129,
    coverArt: MOCK_COVERS.nordicMist,
    changed: "3 gün önce güncellendi",
    public: true,
    genre: "Focus & Classical",
  },
  {
    id: "mock-pl-4",
    name: "Nocturne Late Shift",
    comment:
      "Gece yarısı neonları eşliğinde dream pop, synthwave ve nu-jazz seçkisi.",
    owner: "Küratör",
    songCount: 4,
    duration: 966,
    coverArt: MOCK_COVERS.crimsonNocturne,
    changed: "Bu hafta güncellendi",
    public: false,
    genre: "Nocturne Mix",
  },
];

const PLAYLIST_TRACK_MAP: Record<string, string[]> = {
  "mock-pl-1": ["mock-t1", "mock-t2", "mock-t3", "mock-t4", "mock-t5", "mock-t6", "mock-t7"],
  "mock-pl-2": ["mock-t3", "mock-t9", "mock-t6", "mock-t1"],
  "mock-pl-3": ["mock-t4", "mock-t8", "mock-t1", "mock-t2"],
  "mock-pl-4": ["mock-t5", "mock-t7", "mock-t10", "mock-t6"],
};

export function getMockPlaylistDetail(id: string): PlaylistDetail {
  const pl = MOCK_PLAYLISTS.find((p) => p.id === id) ?? MOCK_PLAYLISTS[0];
  const ids = PLAYLIST_TRACK_MAP[pl.id] ?? PLAYLIST_TRACK_MAP["mock-pl-1"];
  const tracks = ids
    .map((tid) => MOCK_TRACKS.find((t) => t.id === tid))
    .filter((t): t is Track => Boolean(t));
  return { playlist: pl, tracks };
}

export const MOCK_ALBUMS: AlbumSummary[] = [
  {
    id: "mock-alb-1",
    name: "Midnight Glass Sessions",
    artist: "Nora & The Echoes",
    songCount: 2,
    duration: 522,
    coverArt: MOCK_COVERS.midnightGlass,
    year: 2025,
    genre: "Ambient Electronic",
  },
  {
    id: "mock-alb-2",
    name: "Velvet Horizon",
    artist: "Solstice Drive",
    songCount: 2,
    duration: 465,
    coverArt: MOCK_COVERS.velvetSunset,
    year: 2024,
    genre: "Downtempo",
  },
  {
    id: "mock-alb-3",
    name: "Nordic Mist",
    artist: "Soren Lind",
    songCount: 2,
    duration: 607,
    coverArt: MOCK_COVERS.nordicMist,
    year: 2026,
    genre: "Modern Classical",
  },
  {
    id: "mock-alb-4",
    name: "Nocturne 24-Bit",
    artist: "Mavi İz",
    songCount: 1,
    duration: 236,
    coverArt: MOCK_COVERS.crimsonNocturne,
    year: 2025,
    genre: "Dream Pop",
  },
  {
    id: "mock-alb-5",
    name: "Blue Note Tape",
    artist: "Trio Marmara",
    songCount: 1,
    duration: 263,
    coverArt: MOCK_COVERS.amberJazz,
    year: 2023,
    genre: "Nu-Jazz",
  },
  {
    id: "mock-alb-6",
    name: "Sapphire Pulse",
    artist: "Astraea",
    songCount: 2,
    duration: 467,
    coverArt: MOCK_COVERS.sapphirePulse,
    year: 2025,
    genre: "Synthwave",
  },
];

export const MOCK_ARTISTS: ArtistSummary[] = [
  { id: "mock-art-1", name: "Nora & The Echoes", albumCount: 2, coverArt: MOCK_COVERS.midnightGlass },
  { id: "mock-art-2", name: "Solstice Drive", albumCount: 3, coverArt: MOCK_COVERS.velvetSunset },
  { id: "mock-art-3", name: "Soren Lind", albumCount: 4, coverArt: MOCK_COVERS.nordicMist },
  { id: "mock-art-4", name: "Mavi İz", albumCount: 2, coverArt: MOCK_COVERS.crimsonNocturne },
  { id: "mock-art-5", name: "Trio Marmara", albumCount: 5, coverArt: MOCK_COVERS.amberJazz },
  { id: "mock-art-6", name: "Astraea", albumCount: 3, coverArt: MOCK_COVERS.sapphirePulse },
];
