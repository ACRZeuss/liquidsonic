export interface PingResult {
  ok: boolean;
  serverVersion: string;
  serverType?: string | null;
  openSubsonic: boolean;
}

export interface SavedServerInfo {
  serverUrl: string;
  username: string;
}

export interface PlaylistSummary {
  id: string;
  name: string;
  comment?: string | null;
  owner?: string | null;
  songCount: number;
  duration: number;
  coverArt?: string | null;
  changed?: string | null;
  public: boolean;
  genre?: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumId?: string | null;
  duration: number;
  bitRate?: number | null;
  suffix?: string | null;
  contentType?: string | null;
  coverArt?: string | null;
  trackNumber?: number | null;
  year?: number | null;
  genre?: string | null;
  isStarred: boolean;
  created?: string | null;
  lyrics?: string;
}

export interface PlaylistDetail {
  playlist: PlaylistSummary;
  tracks: Track[];
}

export interface AlbumSummary {
  id: string;
  name: string;
  artist: string;
  songCount: number;
  duration: number;
  coverArt?: string | null;
  year?: number | null;
  genre?: string | null;
  created?: string | null;
}

export interface AlbumDetail {
  album: AlbumSummary;
  tracks: Track[];
}

export interface ArtistSummary {
  id: string;
  name: string;
  albumCount: number;
  coverArt?: string | null;
}

export interface SearchResults {
  artists: ArtistSummary[];
  albums: AlbumSummary[];
  songs: Track[];
}

export interface PlaybackStatus {
  trackId?: string | null;
  isPlaying: boolean;
  isLoading: boolean;
  positionSecs: number;
  durationSecs: number;
  volume: number;
  error?: string | null;
}

export type RepeatMode = "off" | "all" | "one";

export type NavSection =
  | "home"
  | "explore"
  | "radio"
  | "recent"
  | "artists"
  | "albums"
  | "songs"
  | "playlist"
  | "album"
  | "search";

export interface CollectionView {
  kind: "playlist" | "album";
  id: string;
  title: string;
  subtitle: string;
  meta: string;
  description: string;
  coverArt?: string | null;
  tracks: Track[];
}

export interface ConnectionState {
  mode: "demo" | "connected";
  serverUrl: string;
  username: string;
  serverType: string;
  serverVersion: string;
}

export interface DiscordPresencePayload {
  title: string;
  artist: string;
  album: string;
  formatBadge?: string | null;
  positionSecs: number;
  durationSecs: number;
  isPlaying: boolean;
}

export interface DiscordRpcStatus {
  enabled: boolean;
  connected: boolean;
  hasClientId: boolean;
  error?: string | null;
}

export interface DiscordSettings {
  enabled: boolean;
  clientId: string;
}

export interface LyricLine {
  startMs?: number | null;
  text: string;
}

export interface StructuredLyrics {
  synced: boolean;
  lines: LyricLine[];
  source: string;
}

export interface LyricSearchHit {
  songId: string;
  matchedLine: string;
  prevLine?: string | null;
  nextLine?: string | null;
  startMs?: number | null;
}

export interface LyricsIndexStatus {
  isIndexing: boolean;
  indexedSongs: number;
  songsWithLyrics: number;
  totalSongs: number;
  processedInRun: number;
  pendingInRun: number;
}

export type SongSortKey = "newest" | "title" | "artist" | "album" | "duration";
export type AlbumSortKey = "newest" | "name" | "artist" | "year";
