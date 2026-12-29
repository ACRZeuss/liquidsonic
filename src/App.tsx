import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  ArrowLeft,
  ArrowUpDown,
  Disc3,
  Loader2,
  MessageSquareQuote,
  Mic2,
  Music2,
  Play,
  Radio,
  Search,
  Sparkles,
  Square,
} from "lucide-react";

import { ConnectDrawer } from "./components/ConnectDrawer";
import { CreatePlaylistModal } from "./components/CreatePlaylistModal";
import { FloatingPlayer } from "./components/FloatingPlayer";
import { FullscreenPlayer } from "./components/FullscreenPlayer";
import { JamDrawer } from "./components/JamDrawer";
import { LoginModal } from "./components/LoginModal";
import { MobileNavBar } from "./components/MobileNavBar";
import { PlaylistHero } from "./components/PlaylistHero";
import { QueueLyricsDrawer } from "./components/QueueLyricsDrawer";
import { ShortcutsModal } from "./components/ShortcutsModal";
import { Sidebar } from "./components/Sidebar";
import { Titlebar } from "./components/Titlebar";
import { TrackTable } from "./components/TrackTable";
import {
  getMockPlaylistDetail,
  MOCK_ALBUMS,
  MOCK_ARTISTS,
  MOCK_PLAYLISTS,
  MOCK_TRACKS,
} from "./data/mockData";
import { useI18n } from "./i18n/I18nContext";
import { api, isTauriRuntime } from "./services/api";
import {
  ConnectClient,
  generateConnectCode,
  normalizeConnectCode,
} from "./services/connectService";
import type {
  ConnectCommand,
  ConnectDeviceInfo,
  ConnectDeviceKind,
  ConnectMessage,
  ConnectRemoteState,
} from "./services/connectService";
import {
  compactJamQueue,
  createClientId,
  generateRoomCode,
  JamClient,
  normalizeRoomCode,
} from "./services/jamService";
import { mobileAudio } from "./services/mobileAudio";
import type {
  JamMember,
  JamMessage,
  JamRole,
  JamSyncPayload,
} from "./services/jamService";
import type {
  AlbumDetail,
  AlbumSortKey,
  AlbumSummary,
  ArtistSummary,
  CollectionView,
  ConnectionState,
  DiscordRpcStatus,
  DiscordSettings,
  LyricSearchHit,
  LyricsIndexStatus,
  NavSection,
  PlaylistSummary,
  RepeatMode,
  SearchResults,
  SongSortKey,
  StructuredLyrics,
  Track,
} from "./types/music";
import {
  applyAmbientPalette,
  DEFAULT_AMBIENT_PALETTE,
  extractAmbientColors,
} from "./utils/colorExtractor";
import { formatAudioBadge, formatTime, formatTotalDuration } from "./utils/format";

const DISCORD_STORAGE_KEY = "liquidsonic.discord.settings";
const LAST_PLAYBACK_STORAGE_KEY = "liquidsonic.lastPlayback.v1";
const JAM_RELAY_STORAGE_KEY = "liquidsonic.jam.relayUrl";
const CONNECT_CODE_STORAGE_KEY = "liquidsonic.connect.code";
const CONNECT_ENABLED_STORAGE_KEY = "liquidsonic.connect.enabled";
const CONNECT_NAME_STORAGE_KEY = "liquidsonic.connect.deviceName";
const CONNECT_RELAY_STORAGE_KEY = "liquidsonic.connect.relayUrl";

function detectInitialMobile(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function foldTurkishText(input: string): string {
  return input
    .replace(/İ/g, "i")
    .replace(/I/g, "ı")
    .toLowerCase()
    .replace(/[ç]/g, "c")
    .replace(/[ğ]/g, "g")
    .replace(/[ı]/g, "i")
    .replace(/[ö]/g, "o")
    .replace(/[ş]/g, "s")
    .replace(/[ü]/g, "u")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface SavedPlaybackState {
  queue: Track[];
  queueIndex: number;
  volume: number;
  isShuffled: boolean;
  repeatMode: RepeatMode;
}

function loadSavedPlayback(serverKey: string): SavedPlaybackState | null {
  try {
    const raw = localStorage.getItem(LAST_PLAYBACK_STORAGE_KEY);
    if (!raw) return null;
    const all = JSON.parse(raw) as Record<string, SavedPlaybackState>;
    const entry = all[serverKey];
    if (!entry || !Array.isArray(entry.queue) || entry.queue.length === 0) return null;
    const idx = Math.min(Math.max(0, entry.queueIndex ?? 0), entry.queue.length - 1);
    return {
      queue: entry.queue,
      queueIndex: idx,
      volume: typeof entry.volume === "number" ? Math.min(1, Math.max(0, entry.volume)) : 0.85,
      isShuffled: Boolean(entry.isShuffled),
      repeatMode:
        entry.repeatMode === "all" || entry.repeatMode === "one" ? entry.repeatMode : "off",
    };
  } catch {
    return null;
  }
}

function savePlaybackState(serverKey: string, state: SavedPlaybackState): void {
  if (!serverKey || state.queue.length === 0) return;
  try {
    const raw = localStorage.getItem(LAST_PLAYBACK_STORAGE_KEY);
    const all: Record<string, SavedPlaybackState> = raw ? JSON.parse(raw) : {};
    // Keep up to 100 tracks around current index so localStorage stays lean
    const MAX_SAVED_QUEUE = 100;
    let sliceStart = 0;
    let trimmedQueue = state.queue;
    let adjustedIndex = state.queueIndex;
    if (state.queue.length > MAX_SAVED_QUEUE) {
      sliceStart = Math.max(
        0,
        Math.min(state.queueIndex - 20, state.queue.length - MAX_SAVED_QUEUE)
      );
      trimmedQueue = state.queue.slice(sliceStart, sliceStart + MAX_SAVED_QUEUE);
      adjustedIndex = state.queueIndex - sliceStart;
    }
    all[serverKey] = {
      queue: trimmedQueue,
      queueIndex: Math.min(Math.max(0, adjustedIndex), trimmedQueue.length - 1),
      volume: state.volume,
      isShuffled: state.isShuffled,
      repeatMode: state.repeatMode,
    };
    localStorage.setItem(LAST_PLAYBACK_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

function loadSavedDiscordSettings(): DiscordSettings {
  try {
    const raw = localStorage.getItem(DISCORD_STORAGE_KEY);
    if (!raw) return { enabled: false, clientId: "" };
    const parsed = JSON.parse(raw) as Partial<DiscordSettings>;
    return {
      enabled: Boolean(parsed.enabled),
      clientId: typeof parsed.clientId === "string" ? parsed.clientId : "",
    };
  } catch {
    return { enabled: false, clientId: "" };
  }
}

const INITIAL_DEMO_CONNECTION: ConnectionState = {
  mode: "demo",
  serverUrl: "demo://liquidsonic",
  username: "Demo Listener",
  serverType: "Demo Mode",
  serverVersion: "1.16.1",
};

export default function App() {
  const { locale, t } = useI18n();
  const [connection, setConnection] = useState<ConnectionState>(INITIAL_DEMO_CONNECTION);
  const [showLoginModal, setShowLoginModal] = useState(true);
  const [loginModalTab, setLoginModalTab] = useState<"server" | "discord">("server");
  const [discordSettings, setDiscordSettings] = useState<DiscordSettings>(() =>
    loadSavedDiscordSettings()
  );
  const [discordStatus, setDiscordStatus] = useState<DiscordRpcStatus>({
    enabled: false,
    connected: false,
    hasClientId: false,
    error: null,
  });
  const [activeNav, setActiveNav] = useState<NavSection>("home");
  const [searchQuery, setSearchQuery] = useState("");

  // Library state
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>(MOCK_PLAYLISTS);
  const [pinnedIds, setPinnedIds] = useState<string[]>(["mock-pl-1", "mock-pl-2", "mock-pl-3"]);
  const [albums, setAlbums] = useState<AlbumSummary[]>(MOCK_ALBUMS);
  const [recentPlayedAlbums, setRecentPlayedAlbums] = useState<AlbumSummary[]>(MOCK_ALBUMS);
  const [artists, setArtists] = useState<ArtistSummary[]>(MOCK_ARTISTS);
  const [selectedArtist, setSelectedArtist] = useState<{
    artist: ArtistSummary;
    albums: AlbumSummary[];
  } | null>(null);
  const [allSongs, setAllSongs] = useState<Track[]>(MOCK_TRACKS);
  const [songSort, setSongSort] = useState<SongSortKey>("newest");
  const [albumSort, setAlbumSort] = useState<AlbumSortKey>("newest");
  const [visibleSongsCount, setVisibleSongsCount] = useState(100);
  const [visibleAlbumsCount, setVisibleAlbumsCount] = useState(50);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [activeCollection, setActiveCollection] = useState<CollectionView>(() => {
    const first = getMockPlaylistDetail("mock-pl-1");
    return {
      kind: "playlist",
      id: first.playlist.id,
      title: first.playlist.name,
      subtitle: first.playlist.genre ?? first.playlist.owner ?? "LiquidSonic",
      meta: `${first.tracks.length} şarkı • ${formatTotalDuration(first.playlist.duration)} • ${first.playlist.changed ?? "Güncel"}`,
      description: first.playlist.comment ?? "",
      coverArt: first.playlist.coverArt,
      tracks: first.tracks,
    };
  });
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [lyricHits, setLyricHits] = useState<LyricSearchHit[]>([]);
  const [lyricsIndexStatus, setLyricsIndexStatus] = useState<LyricsIndexStatus | null>(null);
  const lyricsAutoIndexedServerRef = useRef<string | null>(null);
  const [coverMap, setCoverMap] = useState<Record<string, string>>({});
  const fetchingCoversRef = useRef<Set<string>>(new Set());
  const coverQueueRef = useRef<string[]>([]);
  const activeCoverFetchesRef = useRef<number>(0);

  // Playback state (restored from localStorage for demo mode initially; overridden per server on connect)
  const initialDemoSaved = useMemo(
    () => loadSavedPlayback(INITIAL_DEMO_CONNECTION.serverUrl),
    []
  );
  const [queue, setQueue] = useState<Track[]>(
    () => initialDemoSaved?.queue ?? getMockPlaylistDetail("mock-pl-1").tracks
  );
  const [queueIndex, setQueueIndex] = useState<number>(() => initialDemoSaved?.queueIndex ?? 0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [positionSecs, setPositionSecs] = useState(0);
  const [durationSecs, setDurationSecs] = useState(() => {
    const q = initialDemoSaved?.queue ?? getMockPlaylistDetail("mock-pl-1").tracks;
    const idx = initialDemoSaved?.queueIndex ?? 0;
    return q[idx]?.duration ?? MOCK_TRACKS[0]?.duration ?? 248;
  });
  const [volume, setVolume] = useState(() => initialDemoSaved?.volume ?? 0.85);
  const [isShuffled, setIsShuffled] = useState(() => initialDemoSaved?.isShuffled ?? false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(
    () => initialDemoSaved?.repeatMode ?? "off"
  );
  const [audioError, setAudioError] = useState<string | null>(null);
  const playbackHydratedRef = useRef<boolean>(!isTauriRuntime());
  const [playSessionSeq, setPlaySessionSeq] = useState(0);
  const scrobbleSessionRef = useRef<{
    key: string;
    trackId: string;
    startedAtMs: number;
    nowPlayingSentAtMs: number | null;
    scrobbled: boolean;
    accumulatedMs: number;
    activeSinceMs: number | null;
  } | null>(null);
  const connectionModeRef = useRef(connection.mode);
  connectionModeRef.current = connection.mode;

  // Overlays & toast feedback
  const [activeDrawer, setActiveDrawer] = useState<"queue" | "lyrics" | null>(null);
  const [showJamDrawer, setShowJamDrawer] = useState(false);
  const [isFullscreenPlayer, setIsFullscreenPlayer] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showCreatePlaylistModal, setShowCreatePlaylistModal] = useState(false);
  const [createPlaylistInitialTrack, setCreatePlaylistInitialTrack] = useState<Track | null>(null);
  const [structuredLyrics, setStructuredLyrics] = useState<StructuredLyrics | null>(null);
  const [lyrics, setLyrics] = useState<string | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const [justAddedToQueue, setJustAddedToQueue] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const lastNonZeroVolumeRef = useRef<number>(0.85);

  // Jam (Listen Together) state
  const selfClientIdRef = useRef<string>(createClientId());
  const jamClientRef = useRef<JamClient | null>(null);
  const jamSeqRef = useRef<number>(0);
  const pendingRemoteSeekRef = useRef<number | null>(null);
  const [jamRole, setJamRole] = useState<JamRole | null>(null);
  const [jamRoomCode, setJamRoomCode] = useState<string>("");
  const [jamStatus, setJamStatus] = useState<
    "idle" | "connecting" | "connected" | "reconnecting" | "error"
  >("idle");
  const [jamStatusError, setJamStatusError] = useState<string | null>(null);
  const [jamMembers, setJamMembers] = useState<JamMember[]>([]);
  const [jamAllowGuestControl, setJamAllowGuestControl] = useState<boolean>(true);
  const [jamRelayUrl, setJamRelayUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(JAM_RELAY_STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });

  // Platform detection (Android / iOS vs Desktop)
  const [isMobilePlatform, setIsMobilePlatform] = useState<boolean>(() => detectInitialMobile());
  const isMobilePlatformRef = useRef<boolean>(isMobilePlatform);
  isMobilePlatformRef.current = isMobilePlatform;

  // LiquidSonic Connect (Spotify Connect-style PC <-> Mobile Remote Control & Handoff)
  const connectDeviceIdRef = useRef<string>(createClientId());
  const connectClientRef = useRef<ConnectClient | null>(null);
  const [showConnectDrawer, setShowConnectDrawer] = useState(false);
  const [connectActive, setConnectActive] = useState(false);
  const [connectStatus, setConnectStatus] = useState<
    "idle" | "connecting" | "connected" | "reconnecting" | "error"
  >("idle");
  const [connectStatusError, setConnectStatusError] = useState<string | null>(null);
  const [connectCode, setConnectCode] = useState<string>(() => {
    try {
      return localStorage.getItem(CONNECT_CODE_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [connectDeviceName, setConnectDeviceName] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(CONNECT_NAME_STORAGE_KEY);
      if (saved) return saved;
    } catch {
      // ignore
    }
    return detectInitialMobile() ? "LiquidSonic Mobile" : "LiquidSonic PC";
  });
  const [connectRelayUrl, setConnectRelayUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(CONNECT_RELAY_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [connectDevices, setConnectDevices] = useState<ConnectDeviceInfo[]>([]);
  const [connectTargetDeviceId, setConnectTargetDeviceId] = useState<string | null>(null);
  const [remoteLivePosSecs, setRemoteLivePosSecs] = useState<number>(0);

  const connectTargetIdRef = useRef<string | null>(connectTargetDeviceId);
  connectTargetIdRef.current = connectTargetDeviceId;
  const connectDeviceNameRef = useRef<string>(connectDeviceName);
  connectDeviceNameRef.current = connectDeviceName;
  const connectDevicesRef = useRef<ConnectDeviceInfo[]>(connectDevices);
  connectDevicesRef.current = connectDevices;
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);

  // Navigation history for Mouse 4/5, Alt+Left/Right, and Titlebar Back/Forward buttons
  type NavHistoryEntry =
    | { nav: Exclude<NavSection, "playlist" | "album" | "artists"> }
    | { nav: "artists"; artist?: ArtistSummary | null }
    | { nav: "playlist"; playlistId: string }
    | { nav: "album"; album: AlbumSummary };

  const [navHistory, setNavHistory] = useState<NavHistoryEntry[]>([{ nav: "home" }]);
  const [navHistoryIndex, setNavHistoryIndex] = useState<number>(0);

  const pushNavHistory = useCallback((entry: NavHistoryEntry) => {
    setNavHistory((prev) => {
      const truncated = prev.slice(0, navHistoryIndex + 1);
      const current = truncated[truncated.length - 1];
      if (JSON.stringify(current) === JSON.stringify(entry)) {
        return truncated;
      }
      const next = [...truncated, entry].slice(-40);
      setNavHistoryIndex(next.length - 1);
      return next;
    });
  }, [navHistoryIndex]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2200);
  }, []);

  const currentTrack = useMemo(
    () => (queueIndex >= 0 && queueIndex < queue.length ? queue[queueIndex] : null),
    [queue, queueIndex]
  );

  // Helper to resolve coverArt IDs or inline data URIs
  const resolveCover = useCallback(
    (coverArt?: string | null): string | null => {
      if (!coverArt) return null;
      if (coverArt.startsWith("data:") || coverArt.startsWith("http")) return coverArt;
      return coverMap[coverArt] ?? null;
    },
    [coverMap]
  );

  const drainCoverQueue = useCallback(() => {
    const MAX_CONCURRENT_COVERS = 4;
    while (
      activeCoverFetchesRef.current < MAX_CONCURRENT_COVERS &&
      coverQueueRef.current.length > 0
    ) {
      const coverId = coverQueueRef.current.shift()!;
      activeCoverFetchesRef.current += 1;
      api
        .getCoverArt(coverId, 256)
        .then((dataUri) => {
          setCoverMap((prev) => ({ ...prev, [coverId]: dataUri }));
        })
        .catch(() => {})
        .finally(() => {
          fetchingCoversRef.current.delete(coverId);
          activeCoverFetchesRef.current -= 1;
          drainCoverQueue();
        });
    }
  }, []);

  const ensureCoverArt = useCallback(
    (coverId?: string | null, priority = false) => {
      if (
        !coverId ||
        connection.mode !== "connected" ||
        !isTauriRuntime() ||
        coverId.startsWith("data:") ||
        coverId.startsWith("http") ||
        coverMap[coverId] ||
        fetchingCoversRef.current.has(coverId)
      ) {
        return;
      }
      fetchingCoversRef.current.add(coverId);
      if (priority) {
        coverQueueRef.current.unshift(coverId);
      } else {
        coverQueueRef.current.push(coverId);
      }
      drainCoverQueue();
    },
    [connection.mode, coverMap, drainCoverQueue]
  );

  const sortedSongs = useMemo(() => {
    const list = [...allSongs];
    switch (songSort) {
      case "newest":
        list.sort((a, b) => (b.created ?? "").localeCompare(a.created ?? ""));
        break;
      case "title":
        list.sort((a, b) => a.title.localeCompare(b.title, locale));
        break;
      case "artist":
        list.sort(
          (a, b) =>
            a.artist.localeCompare(b.artist, locale) || a.title.localeCompare(b.title, locale)
        );
        break;
      case "album":
        list.sort(
          (a, b) =>
            a.album.localeCompare(b.album, locale) ||
            (a.trackNumber ?? 0) - (b.trackNumber ?? 0)
        );
        break;
      case "duration":
        list.sort((a, b) => b.duration - a.duration);
        break;
    }
    return list;
  }, [allSongs, songSort, locale]);

  const sortedAlbums = useMemo(() => {
    const list = [...albums];
    switch (albumSort) {
      case "newest":
        list.sort((a, b) => (b.created ?? "").localeCompare(a.created ?? ""));
        break;
      case "name":
        list.sort((a, b) => a.name.localeCompare(b.name, locale));
        break;
      case "artist":
        list.sort(
          (a, b) =>
            a.artist.localeCompare(b.artist, locale) || a.name.localeCompare(b.name, locale)
        );
        break;
      case "year":
        list.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.name.localeCompare(b.name, locale));
        break;
    }
    return list;
  }, [albums, albumSort, locale]);

  // Prefetch cover art with priority for current track & visible view so audio streaming isn't starved
  useEffect(() => {
    if (connection.mode !== "connected") return;
    ensureCoverArt(currentTrack?.coverArt, true);
    ensureCoverArt(activeCollection.coverArt, true);
    playlists.slice(0, 12).forEach((p) => ensureCoverArt(p.coverArt));

    if (activeNav === "home") {
      albums.slice(0, 15).forEach((a) => ensureCoverArt(a.coverArt));
      recentPlayedAlbums.slice(0, 15).forEach((a) => ensureCoverArt(a.coverArt));
    } else if (activeNav === "albums" || activeNav === "recent") {
      sortedAlbums.slice(0, visibleAlbumsCount).forEach((a) => ensureCoverArt(a.coverArt));
    } else if (activeNav === "songs" || activeNav === "radio") {
      sortedSongs.slice(0, Math.min(visibleSongsCount, 60)).forEach((t) => ensureCoverArt(t.coverArt));
    } else if (activeNav === "artists") {
      if (selectedArtist) {
        selectedArtist.albums.slice(0, 30).forEach((a) => ensureCoverArt(a.coverArt));
      } else {
        artists.slice(0, 40).forEach((ar) => ensureCoverArt(ar.coverArt));
      }
    } else {
      activeCollection.tracks.slice(0, 24).forEach((t) => ensureCoverArt(t.coverArt));
    }
  }, [
    connection.mode,
    activeNav,
    playlists,
    albums,
    recentPlayedAlbums,
    sortedAlbums,
    sortedSongs,
    visibleAlbumsCount,
    visibleSongsCount,
    artists,
    selectedArtist,
    activeCollection,
    currentTrack,
    ensureCoverArt,
  ]);

  // Dynamic ambient radial background extraction from playing track or viewed collection cover
  const ambientCoverSrc = useMemo(() => {
    const viewingCollection = activeNav === "playlist" || activeNav === "album";
    const targetCover =
      (isPlaying || !viewingCollection) && currentTrack?.coverArt
        ? currentTrack.coverArt
        : activeCollection.coverArt ?? currentTrack?.coverArt;
    return resolveCover(targetCover);
  }, [activeNav, isPlaying, currentTrack, activeCollection, resolveCover]);

  useEffect(() => {
    let cancelled = false;
    if (!ambientCoverSrc) {
      applyAmbientPalette(DEFAULT_AMBIENT_PALETTE);
      return;
    }
    extractAmbientColors(ambientCoverSrc).then((palette) => {
      if (!cancelled) {
        applyAmbientPalette(palette);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ambientCoverSrc]);

  // Persist last played track & queue per server whenever playback metadata changes
  useEffect(() => {
    if (!playbackHydratedRef.current || queue.length === 0) return;
    savePlaybackState(connection.serverUrl, {
      queue,
      queueIndex,
      volume,
      isShuffled,
      repeatMode,
    });
  }, [connection.serverUrl, queue, queueIndex, volume, isShuffled, repeatMode]);

  // Load real Subsonic library data after connecting, opening on Home & restoring last played track
  const loadConnectedLibrary = useCallback(async (serverUrl: string) => {
    try {
      const saved = loadSavedPlayback(serverUrl);
      if (saved) {
        setQueue(saved.queue);
        setQueueIndex(saved.queueIndex);
        setPositionSecs(0);
        setDurationSecs(saved.queue[saved.queueIndex]?.duration ?? 0);
        setVolume(saved.volume);
        setIsShuffled(saved.isShuffled);
        setRepeatMode(saved.repeatMode);
        if (isTauriRuntime()) {
          api.audioSetVolume(saved.volume).catch(() => {});
        }
      }

      // Always land on Home view on startup
      setSelectedPlaylistId(null);
      setSelectedArtist(null);
      setActiveNav("home");

      const [pls, recentPlayed, fullAlbums, fullArtists, fullSongs] = await Promise.all([
        api.getPlaylists().catch(() => [] as PlaylistSummary[]),
        api.getAlbumList2("recent", 24, 0).catch(() => [] as AlbumSummary[]),
        api.getAllAlbums("newest", 20000).catch(() => [] as AlbumSummary[]),
        api.getArtists().catch(() => [] as ArtistSummary[]),
        api.getAllSongs(50000).catch(() => [] as Track[]),
      ]);

      const effectiveAlbums = fullAlbums.length > 0 ? fullAlbums : recentPlayed;
      setPlaylists(pls);
      setPinnedIds(pls.slice(0, 3).map((p) => p.id));
      setAlbums(effectiveAlbums);
      setRecentPlayedAlbums(recentPlayed.length > 0 ? recentPlayed : effectiveAlbums.slice(0, 20));
      setVisibleAlbumsCount(50);
      setVisibleSongsCount(100);

      if (fullArtists.length > 0) {
        setArtists(fullArtists);
      } else {
        const artistMap = new Map<string, ArtistSummary>();
        for (const alb of effectiveAlbums) {
          if (!artistMap.has(alb.artist)) {
            artistMap.set(alb.artist, {
              id: alb.artist,
              name: alb.artist,
              albumCount: 1,
              coverArt: alb.coverArt,
            });
          } else {
            artistMap.get(alb.artist)!.albumCount += 1;
          }
        }
        setArtists(Array.from(artistMap.values()));
      }

      if (fullSongs.length > 0) {
        setAllSongs(fullSongs);
        if (!saved) {
          setQueue(fullSongs.slice(0, 100));
          setQueueIndex(0);
          setDurationSecs(fullSongs[0].duration);
        }
      }

      // Pre-populate active collection in background without switching away from Home
      if (pls.length > 0) {
        const detail = await api.getPlaylist(pls[0].id);
        setActiveCollection({
          kind: "playlist",
          id: detail.playlist.id,
          title: detail.playlist.name,
          subtitle: detail.playlist.owner
            ? `${detail.playlist.owner} • Subsonic`
            : t("common.playlist"),
          meta: `${t("sidebar.songCount", { count: detail.tracks.length })} • ${formatTotalDuration(detail.playlist.duration, locale)}`,
          description: detail.playlist.comment ?? t("hero.playlistDescFallback"),
          coverArt: detail.playlist.coverArt ?? detail.tracks[0]?.coverArt,
          tracks: detail.tracks,
        });
        if (fullSongs.length === 0) {
          setAllSongs(detail.tracks);
          if (!saved && detail.tracks.length > 0) {
            setQueue(detail.tracks);
            setQueueIndex(0);
            setDurationSecs(detail.tracks[0].duration);
          }
        }
      } else if (effectiveAlbums.length > 0) {
        const detail = await api.getAlbum(effectiveAlbums[0].id);
        setActiveCollection({
          kind: "album",
          id: detail.album.id,
          title: detail.album.name,
          subtitle: `${detail.album.artist}${detail.album.genre ? ` • ${detail.album.genre}` : ""}`,
          meta: `${t("sidebar.songCount", { count: detail.tracks.length })} • ${formatTotalDuration(detail.album.duration, locale)}${detail.album.year ? ` • ${detail.album.year}` : ""}`,
          description: t("hero.recentAddedAlbumDesc"),
          coverArt: detail.album.coverArt,
          tracks: detail.tracks,
        });
        if (fullSongs.length === 0) {
          setAllSongs(detail.tracks);
          if (!saved && detail.tracks.length > 0) {
            setQueue(detail.tracks);
            setQueueIndex(0);
            setDurationSecs(detail.tracks[0].duration);
          }
        }
      }
      playbackHydratedRef.current = true;
    } catch (err) {
      playbackHydratedRef.current = true;
      setAudioError(t("error.libraryLoad", { error: String(err) }));
    }
  }, [locale, t]);

  // Attempt keyring session auto-restore & Discord RPC initialization on mount
  useEffect(() => {
    if (!isTauriRuntime()) return;
    if (discordSettings.enabled || discordSettings.clientId) {
      api
        .discordConfigure(discordSettings.enabled, discordSettings.clientId)
        .then(setDiscordStatus)
        .catch(() => {});
    }
    api
      .restoreSession()
      .then((res) => {
        if (res) {
          const [info, ping] = res;
          setConnection({
            mode: "connected",
            serverUrl: info.serverUrl,
            username: info.username,
            serverType: ping.serverType ?? "Navidrome",
            serverVersion: ping.serverVersion,
          });
          setShowLoginModal(false);
          loadConnectedLibrary(info.serverUrl);
        } else {
          playbackHydratedRef.current = true;
        }
      })
      .catch(() => {
        playbackHydratedRef.current = true;
        // Keep login modal open so user can connect or choose Demo Mode
      });
  }, [loadConnectedLibrary]);

  // Periodically refresh Discord RPC connection status while enabled
  useEffect(() => {
    if (!isTauriRuntime() || !discordSettings.enabled) return;
    const interval = window.setInterval(() => {
      api.discordStatus().then(setDiscordStatus).catch(() => {});
    }, 5000);
    return () => window.clearInterval(interval);
  }, [discordSettings.enabled]);

  // Push Discord Rich Presence updates on track change or play/pause transition
  const positionRef = useRef(0);
  positionRef.current = positionSecs;

  const pushDiscordPresence = useCallback(
    (track: Track | null, playing: boolean, posSecs: number, durSecs: number) => {
      if (!isTauriRuntime() || !discordSettings.enabled) return;
      if (!track || !playing) {
        api.discordClearPresence().catch(() => {});
        return;
      }
      api
        .discordUpdatePresence({
          title: track.title,
          artist: track.artist,
          album: track.album,
          formatBadge: formatAudioBadge(track.suffix, track.bitRate),
          positionSecs: posSecs,
          durationSecs: durSecs > 0 ? durSecs : track.duration,
          isPlaying: playing,
        })
        .catch(() => {});
    },
    [discordSettings.enabled]
  );

  useEffect(() => {
    pushDiscordPresence(currentTrack, isPlaying, positionRef.current, durationSecs);
  }, [currentTrack, isPlaying, durationSecs, pushDiscordPresence]);

  // Sync Windows 11 SMTC / macOS Now Playing / Linux MPRIS media card (title, artist, cover, play state)
  const currentTrackCover = resolveCover(currentTrack?.coverArt);
  useEffect(() => {
    if (!isTauriRuntime()) return;
    if (!currentTrack) {
      api.mediaClearControls().catch(() => {});
      return;
    }
    api
      .mediaUpdateControls({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        coverDataUri: currentTrackCover,
        positionSecs: positionRef.current,
        durationSecs: durationSecs > 0 ? durationSecs : currentTrack.duration,
        isPlaying,
      })
      .catch(() => {});
  }, [currentTrack, currentTrackCover, isPlaying, durationSecs]);

  // Playback history & non-repeating shuffle bag (so Previous always returns to actual played tracks)
  const playHistoryRef = useRef<number[]>([]);
  const forwardHistoryRef = useRef<number[]>([]);
  const shuffleBagRef = useRef<number[]>([]);

  const refillShuffleBag = useCallback((queueLen: number, excludeIdx: number) => {
    const indices: number[] = [];
    for (let i = 0; i < queueLen; i++) {
      if (i !== excludeIdx) indices.push(i);
    }
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    shuffleBagRef.current = indices;
  }, []);

  // Core playback starter for a track inside a queue
  const startTrackAtIndex = useCallback(
    async (
      newQueue: Track[],
      index: number,
      options?: { recordHistory?: boolean; forceLocal?: boolean; startPositionSecs?: number }
    ) => {
      if (index < 0 || index >= newQueue.length) return;

      // If currently controlling a remote PC/device via LiquidSonic Connect, send play_queue directly there!
      if (!options?.forceLocal && connectTargetIdRef.current && connectClientRef.current) {
        const targetId = connectTargetIdRef.current;
        const targetDev = connectDevicesRef.current.find((d) => d.deviceId === targetId);
        const compacted = compactJamQueue(newQueue, index);
        connectClientRef.current.send({
          type: "command",
          targetDeviceId: targetId,
          senderId: connectDeviceIdRef.current,
          senderName: connectDeviceNameRef.current,
          payload: {
            action: "play_queue",
            tracks: compacted.queue,
            index: compacted.queueIndex,
            startPositionSecs: options?.startPositionSecs,
          },
          sentAtMs: Date.now(),
        });
        showToast(
          t("connect.toastSentToRemote", {
            title: newQueue[index].title,
            device: targetDev?.deviceName ?? "PC",
          })
        );
        return;
      }

      const isSameQueue =
        newQueue.length === queue.length &&
        (newQueue === queue || newQueue[0]?.id === queue[0]?.id);

      if (!isSameQueue) {
        playHistoryRef.current = [];
        forwardHistoryRef.current = [];
        shuffleBagRef.current = [];
      } else if (options?.recordHistory !== false) {
        if (queueIndex >= 0 && queueIndex < newQueue.length && queueIndex !== index) {
          playHistoryRef.current.push(queueIndex);
          if (playHistoryRef.current.length > 100) {
            playHistoryRef.current.shift();
          }
        }
        forwardHistoryRef.current = [];
      }

      // Remove chosen index from shuffle bag so it won't immediately repeat
      shuffleBagRef.current = shuffleBagRef.current.filter((i) => i !== index);

      const track = newQueue[index];
      setQueue(newQueue);
      setQueueIndex(index);
      setPositionSecs(options?.startPositionSecs ?? 0);
      setDurationSecs(track.duration);
      setAudioError(null);
      setPlaySessionSeq((seq) => seq + 1);

      if (connection.mode === "connected" && isTauriRuntime()) {
        setIsLoadingAudio(true);
        try {
          if (isMobilePlatformRef.current) {
            const streamUrl = await api.getStreamUrl(track.id);
            await mobileAudio.playUrl(streamUrl, track, resolveCover(track.coverArt));
            if (options?.startPositionSecs && options.startPositionSecs > 0.5) {
              mobileAudio.seek(options.startPositionSecs);
            }
            setIsLoadingAudio(false);
            setIsPlaying(true);
          } else {
            await api.audioPlayTrack(track.id, track.duration);
            setIsPlaying(true);
            if (options?.startPositionSecs && options.startPositionSecs > 0.5) {
              window.setTimeout(() => {
                api.audioSeek(options.startPositionSecs!).catch(() => {});
              }, 350);
            }
          }
        } catch (err) {
          setAudioError(String(err));
          setIsPlaying(false);
          setIsLoadingAudio(false);
        }
      } else {
        // Demo Mode smooth playback simulation
        setIsLoadingAudio(false);
        setIsPlaying(true);
      }
    },
    [connection.mode, queue, queueIndex, showToast, t]
  );

  const handleTogglePlay = useCallback(async () => {
    if (connectTargetIdRef.current && connectClientRef.current) {
      connectClientRef.current.send({
        type: "command",
        targetDeviceId: connectTargetIdRef.current,
        senderId: connectDeviceIdRef.current,
        senderName: connectDeviceNameRef.current,
        payload: { action: "toggle_play" },
        sentAtMs: Date.now(),
      });
      return;
    }

    if (jamRole === "guest") {
      if (!jamAllowGuestControl) {
        showToast(t("jam.toastHostOnly"));
        return;
      }
      jamClientRef.current?.send({
        type: "guest_action",
        senderId: selfClientIdRef.current,
        username: connection.mode === "demo" ? t("common.demoListener") : connection.username,
        payload: { action: "toggle_play" },
        sentAtMs: Date.now(),
      });
      return;
    }

    if (!currentTrack) {
      if (activeCollection.tracks.length > 0) {
        await startTrackAtIndex(activeCollection.tracks, 0);
      }
      return;
    }

    if (connection.mode === "connected" && isTauriRuntime()) {
      try {
        if (isMobilePlatformRef.current) {
          const st = mobileAudio.getStatus();
          if (st.trackId !== currentTrack.id) {
            await startTrackAtIndex(queue, queueIndex, { forceLocal: true });
            return;
          }
          if (isPlaying) {
            mobileAudio.pause();
            setIsPlaying(false);
          } else {
            await mobileAudio.resume();
            setIsPlaying(true);
          }
          return;
        }

        const status = await api.audioStatus();
        if (status.trackId !== currentTrack.id) {
          await startTrackAtIndex(queue, queueIndex, { forceLocal: true });
          return;
        }
        if (isPlaying) {
          await api.audioPause();
          setIsPlaying(false);
        } else {
          await api.audioResume();
          setIsPlaying(true);
        }
      } catch (err) {
        setAudioError(String(err));
      }
    } else {
      setIsPlaying((prev) => !prev);
    }
  }, [
    jamRole,
    jamAllowGuestControl,
    showToast,
    t,
    connection.mode,
    connection.username,
    currentTrack,
    activeCollection.tracks,
    isPlaying,
    queue,
    queueIndex,
    startTrackAtIndex,
  ]);

  const handleNext = useCallback(async (forceLocal = false) => {
    if (!forceLocal && connectTargetIdRef.current && connectClientRef.current) {
      connectClientRef.current.send({
        type: "command",
        targetDeviceId: connectTargetIdRef.current,
        senderId: connectDeviceIdRef.current,
        senderName: connectDeviceNameRef.current,
        payload: { action: "next" },
        sentAtMs: Date.now(),
      });
      return;
    }

    if (jamRole === "guest") {
      if (!jamAllowGuestControl) {
        showToast(t("jam.toastHostOnly"));
        return;
      }
      jamClientRef.current?.send({
        type: "guest_action",
        senderId: selfClientIdRef.current,
        username: connection.mode === "demo" ? t("common.demoListener") : connection.username,
        payload: { action: "next" },
        sentAtMs: Date.now(),
      });
      return;
    }

    if (queue.length === 0) return;
    if (repeatMode === "one") {
      await startTrackAtIndex(queue, queueIndex, { recordHistory: false });
      return;
    }

    // If user previously stepped back with Previous, step forward through that exact history first
    while (forwardHistoryRef.current.length > 0) {
      const fwdIdx = forwardHistoryRef.current.pop()!;
      if (fwdIdx >= 0 && fwdIdx < queue.length && fwdIdx !== queueIndex) {
        if (queueIndex >= 0 && queueIndex < queue.length) {
          playHistoryRef.current.push(queueIndex);
          if (playHistoryRef.current.length > 100) playHistoryRef.current.shift();
        }
        await startTrackAtIndex(queue, fwdIdx, { recordHistory: false });
        return;
      }
    }

    let nextIdx = queueIndex + 1;
    if (isShuffled && queue.length > 1) {
      shuffleBagRef.current = shuffleBagRef.current.filter(
        (i) => i >= 0 && i < queue.length && i !== queueIndex
      );
      if (shuffleBagRef.current.length === 0) {
        refillShuffleBag(queue.length, queueIndex);
      }
      nextIdx = shuffleBagRef.current.shift() ?? 0;
    } else if (nextIdx >= queue.length) {
      if (repeatMode === "all") {
        nextIdx = 0;
      } else {
        setIsPlaying(false);
        return;
      }
    }

    if (queueIndex >= 0 && queueIndex < queue.length && queueIndex !== nextIdx) {
      playHistoryRef.current.push(queueIndex);
      if (playHistoryRef.current.length > 100) playHistoryRef.current.shift();
    }
    await startTrackAtIndex(queue, nextIdx, { recordHistory: false });
  }, [
    jamRole,
    jamAllowGuestControl,
    showToast,
    t,
    connection.mode,
    connection.username,
    queue,
    queueIndex,
    isShuffled,
    repeatMode,
    refillShuffleBag,
    startTrackAtIndex,
  ]);

  const handlePrevious = useCallback(async (forceLocal = false) => {
    if (!forceLocal && connectTargetIdRef.current && connectClientRef.current) {
      connectClientRef.current.send({
        type: "command",
        targetDeviceId: connectTargetIdRef.current,
        senderId: connectDeviceIdRef.current,
        senderName: connectDeviceNameRef.current,
        payload: { action: "previous" },
        sentAtMs: Date.now(),
      });
      return;
    }

    if (jamRole === "guest") {
      if (!jamAllowGuestControl) {
        showToast(t("jam.toastHostOnly"));
        return;
      }
      jamClientRef.current?.send({
        type: "guest_action",
        senderId: selfClientIdRef.current,
        username: connection.mode === "demo" ? t("common.demoListener") : connection.username,
        payload: { action: "previous" },
        sentAtMs: Date.now(),
      });
      return;
    }

    if (queue.length === 0) return;
    if (positionSecs > 4) {
      setPositionSecs(0);
      if (connection.mode === "connected" && isTauriRuntime()) {
        if (isMobilePlatformRef.current) {
          mobileAudio.seek(0);
        } else {
          await api.audioSeek(0).catch(() => {});
        }
      }
      return;
    }

    // Walk back through the exact songs actually played (critical when Shuffle is ON!)
    while (playHistoryRef.current.length > 0) {
      const prevIdx = playHistoryRef.current.pop()!;
      if (prevIdx >= 0 && prevIdx < queue.length && prevIdx !== queueIndex) {
        if (queueIndex >= 0 && queueIndex < queue.length) {
          forwardHistoryRef.current.push(queueIndex);
          if (forwardHistoryRef.current.length > 100) forwardHistoryRef.current.shift();
        }
        await startTrackAtIndex(queue, prevIdx, { recordHistory: false });
        return;
      }
    }

    const fallbackIdx = queueIndex > 0 ? queueIndex - 1 : queue.length - 1;
    await startTrackAtIndex(queue, fallbackIdx, { recordHistory: false });
  }, [
    jamRole,
    jamAllowGuestControl,
    showToast,
    t,
    connection.mode,
    connection.username,
    queue,
    queueIndex,
    positionSecs,
    startTrackAtIndex,
  ]);

  const handleSeek = useCallback(
    async (secs: number, forceLocal = false) => {
      if (!forceLocal && connectTargetIdRef.current && connectClientRef.current) {
        setRemoteLivePosSecs(secs);
        connectClientRef.current.send({
          type: "command",
          targetDeviceId: connectTargetIdRef.current,
          senderId: connectDeviceIdRef.current,
          senderName: connectDeviceNameRef.current,
          payload: { action: "seek", positionSecs: secs },
          sentAtMs: Date.now(),
        });
        return;
      }

      if (jamRole === "guest") {
        if (!jamAllowGuestControl) {
          showToast(t("jam.toastHostOnly"));
          return;
        }
        jamClientRef.current?.send({
          type: "guest_action",
          senderId: selfClientIdRef.current,
          username: connection.mode === "demo" ? t("common.demoListener") : connection.username,
          payload: { action: "seek", positionSecs: secs },
          sentAtMs: Date.now(),
        });
        return;
      }

      setPositionSecs(secs);
      if (connection.mode === "connected" && isTauriRuntime()) {
        if (isMobilePlatformRef.current) {
          mobileAudio.seek(secs);
        } else {
          await api.audioSeek(secs).catch(() => {});
        }
      }
      if (currentTrack && isPlaying) {
        pushDiscordPresence(currentTrack, true, secs, durationSecs);
      }
      if (currentTrack && isTauriRuntime()) {
        api
          .mediaUpdateControls({
            title: currentTrack.title,
            artist: currentTrack.artist,
            album: currentTrack.album,
            coverDataUri: resolveCover(currentTrack.coverArt),
            positionSecs: secs,
            durationSecs: durationSecs > 0 ? durationSecs : currentTrack.duration,
            isPlaying,
          })
          .catch(() => {});
      }
      if (jamRole === "host" && jamClientRef.current) {
        const compacted = compactJamQueue(queue, queueIndex);
        jamSeqRef.current += 1;
        jamClientRef.current.send({
          type: "sync",
          senderId: selfClientIdRef.current,
          hostId: selfClientIdRef.current,
          hostName: connection.mode === "demo" ? t("common.demoListener") : connection.username,
          allowGuestControl: jamAllowGuestControl,
          track: currentTrack,
          queue: compacted.queue,
          queueIndex: compacted.queueIndex,
          isPlaying,
          positionSecs: secs,
          sentAtMs: Date.now(),
          seq: jamSeqRef.current,
        });
      }
    },
    [
      jamRole,
      jamAllowGuestControl,
      showToast,
      t,
      connection.mode,
      connection.username,
      currentTrack,
      isPlaying,
      durationSecs,
      queue,
      queueIndex,
      pushDiscordPresence,
    ]
  );

  const handleVolumeChange = useCallback(
    async (vol: number, forceLocal = false) => {
      if (!forceLocal && connectTargetIdRef.current && connectClientRef.current) {
        connectClientRef.current.send({
          type: "command",
          targetDeviceId: connectTargetIdRef.current,
          senderId: connectDeviceIdRef.current,
          senderName: connectDeviceNameRef.current,
          payload: { action: "set_volume", volume: vol },
          sentAtMs: Date.now(),
        });
        return;
      }

      setVolume(vol);
      if (connection.mode === "connected" && isTauriRuntime()) {
        if (isMobilePlatformRef.current) {
          mobileAudio.setVolume(vol);
        } else {
          await api.audioSetVolume(vol).catch(() => {});
        }
      }
    },
    [connection.mode]
  );

  // Sync playback position: Rust audio polling when connected, smooth timer in Demo Mode
  const handleNextRef = useRef(handleNext);
  handleNextRef.current = handleNext;

  useEffect(() => {
    if (connection.mode === "connected" && isTauriRuntime()) {
      // On mobile, HTML5 <audio> pushes timeupdate/play/pause directly via mobileAudio callbacks!
      if (isMobilePlatform) {
        return;
      }
      // Zero background IPC polling when idle/paused (saves CPU & React re-renders)
      if (!isPlaying && !isLoadingAudio) {
        return;
      }

      const pollOnce = async () => {
        if (document.hidden) return;
        try {
          const st = await api.audioStatus();
          setIsPlaying(st.isPlaying);
          setIsLoadingAudio(st.isLoading);
          setPositionSecs(st.positionSecs);
          if (st.durationSecs > 0) setDurationSecs(st.durationSecs);
          if (st.error) setAudioError(st.error);
        } catch {
          // ignore transient poll errors
        }
      };

      const pollMs = isLoadingAudio ? 150 : 500;
      const interval = window.setInterval(pollOnce, pollMs);
      const onVisibilityChange = () => {
        if (!document.hidden) {
          pollOnce();
        }
      };
      document.addEventListener("visibilitychange", onVisibilityChange);
      return () => {
        window.clearInterval(interval);
        document.removeEventListener("visibilitychange", onVisibilityChange);
      };
    } else {
      if (!isPlaying) return;
      const interval = window.setInterval(() => {
        setPositionSecs((prev) => {
          const next = prev + 0.5;
          const dur = durationSecs > 0 ? durationSecs : currentTrack?.duration ?? 240;
          if (next >= dur) {
            handleNextRef.current();
            return 0;
          }
          return next;
        });
      }, 500);
      return () => window.clearInterval(interval);
    }
  }, [connection.mode, isPlaying, isLoadingAudio, durationSecs, currentTrack]);

  // Navidrome / Subsonic Now Playing (submission=false) & Scrobble (submission=true)
  // Uses wall-clock timer so Recently Played, Most Played, and PLAYS stay accurate even when minimized to tray
  useEffect(() => {
    if (connection.mode !== "connected" || !isTauriRuntime() || !currentTrack) {
      const existing = scrobbleSessionRef.current;
      if (existing && existing.activeSinceMs !== null) {
        existing.accumulatedMs += Date.now() - existing.activeSinceMs;
        existing.activeSinceMs = null;
      }
      return;
    }

    const sessionKey = `${currentTrack.id}#${playSessionSeq}`;
    if (!scrobbleSessionRef.current || scrobbleSessionRef.current.key !== sessionKey) {
      scrobbleSessionRef.current = {
        key: sessionKey,
        trackId: currentTrack.id,
        startedAtMs: Date.now(),
        nowPlayingSentAtMs: null,
        scrobbled: false,
        accumulatedMs: 0,
        activeSinceMs: null,
      };
    }

    const session = scrobbleSessionRef.current;

    if (!isPlaying) {
      if (session.activeSinceMs !== null) {
        session.accumulatedMs += Date.now() - session.activeSinceMs;
        session.activeSinceMs = null;
      }
      return;
    }

    const now = Date.now();
    const shouldRefreshNowPlaying =
      session.nowPlayingSentAtMs === null ||
      (session.activeSinceMs === null &&
        session.accumulatedMs > 0 &&
        now - session.nowPlayingSentAtMs > 25_000);

    if (shouldRefreshNowPlaying) {
      session.nowPlayingSentAtMs = now;
      api.scrobble(session.trackId, false).catch(() => {});
    }

    if (session.activeSinceMs === null) {
      session.activeSinceMs = now;
    }

    let timerId: number | null = null;
    if (!session.scrobbled) {
      const dur = durationSecs > 0 ? durationSecs : currentTrack.duration || 0;
      const thresholdMs = dur > 0 ? Math.min(Math.max(dur * 0.5, 10), 240) * 1000 : 30_000;
      const elapsedMs = session.accumulatedMs + (Date.now() - session.activeSinceMs);
      const remainingMs = Math.max(0, thresholdMs - elapsedMs);

      timerId = window.setTimeout(() => {
        const cur = scrobbleSessionRef.current;
        if (!cur || cur.key !== sessionKey || cur.scrobbled) return;
        cur.scrobbled = true;
        api.scrobble(cur.trackId, true, cur.startedAtMs).catch(() => {});
      }, remainingMs);
    }

    return () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      if (session.activeSinceMs !== null) {
        session.accumulatedMs += Date.now() - session.activeSinceMs;
        session.activeSinceMs = null;
      }
    };
  }, [connection.mode, currentTrack, playSessionSeq, isPlaying, durationSecs]);

  // Preload actual next track in background (works with Shuffle & forward history too!)
  useEffect(() => {
    if (connection.mode !== "connected" || !isTauriRuntime() || !isPlaying || isLoadingAudio) {
      return;
    }
    if (queue.length <= 1) return;

    let upcomingIdx: number | null = null;
    if (forwardHistoryRef.current.length > 0) {
      upcomingIdx = forwardHistoryRef.current[forwardHistoryRef.current.length - 1];
    } else if (isShuffled) {
      shuffleBagRef.current = shuffleBagRef.current.filter(
        (i) => i >= 0 && i < queue.length && i !== queueIndex
      );
      if (shuffleBagRef.current.length === 0) {
        refillShuffleBag(queue.length, queueIndex);
      }
      upcomingIdx = shuffleBagRef.current[0] ?? null;
    } else if (queueIndex + 1 < queue.length) {
      upcomingIdx = queueIndex + 1;
    }

    if (upcomingIdx === null || upcomingIdx < 0 || upcomingIdx >= queue.length) return;
    const nextTrack = queue[upcomingIdx];
    if (!nextTrack) return;

    const timer = window.setTimeout(() => {
      api.audioPreloadTrack(nextTrack.id).catch(() => {});
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [connection.mode, isPlaying, isLoadingAudio, isShuffled, queue, queueIndex, refillShuffleBag]);

  // Listen to OS media controls (SMTC/MPRIS), global media shortcuts, tray actions, and track-ended
  const togglePlayRef = useRef(handleTogglePlay);
  togglePlayRef.current = handleTogglePlay;
  const prevRef = useRef(handlePrevious);
  prevRef.current = handlePrevious;
  const seekRef = useRef(handleSeek);
  seekRef.current = handleSeek;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const lastEventAt: Record<string, number> = {};
    const allowEvent = (key: string, cooldownMs = 260) => {
      const now = Date.now();
      if (now - (lastEventAt[key] ?? 0) < cooldownMs) return false;
      lastEventAt[key] = now;
      return true;
    };

    const unlisteners: Promise<() => void>[] = [
      listen("media://play-pause", () => {
        if (!allowEvent("toggle")) return;
        togglePlayRef.current();
      }),
      listen("media://play", () => {
        if (!allowEvent("toggle")) return;
        if (!isPlayingRef.current) togglePlayRef.current();
      }),
      listen("media://pause", () => {
        if (!allowEvent("toggle")) return;
        if (isPlayingRef.current) togglePlayRef.current();
      }),
      listen("media://next", () => {
        if (!allowEvent("next")) return;
        handleNextRef.current();
      }),
      listen("media://previous", () => {
        if (!allowEvent("previous")) return;
        prevRef.current();
      }),
      listen<number>("media://seek", (e) => {
        if (typeof e.payload === "number" && Number.isFinite(e.payload)) {
          seekRef.current(e.payload);
        }
      }),
      listen("audio://track-ended", () => {
        const sess = scrobbleSessionRef.current;
        if (sess && !sess.scrobbled && connectionModeRef.current === "connected") {
          const playedMs =
            sess.accumulatedMs + (sess.activeSinceMs ? Date.now() - sess.activeSinceMs : 0);
          if (playedMs >= 5000) {
            sess.scrobbled = true;
            api.scrobble(sess.trackId, true, sess.startedAtMs).catch(() => {});
          }
        }
        handleNextRef.current();
      }),
    ];
    return () => {
      unlisteners.forEach((p) => p.then((unlisten) => unlisten()).catch(() => {}));
    };
  }, []);

  // Fetch synced/plain lyrics when lyrics drawer OR Fullscreen Player is open
  useEffect(() => {
    if ((activeDrawer !== "lyrics" && !isFullscreenPlayer) || !currentTrack) return;
    if (connection.mode === "demo") {
      const raw = currentTrack.lyrics ?? null;
      setLyrics(raw);
      if (raw) {
        const rawLines = raw.split("\n").map((t) => t.trim());
        const stepMs = Math.max(3500, Math.floor((currentTrack.duration * 1000) / Math.max(1, rawLines.length + 1)));
        setStructuredLyrics({
          synced: true,
          source: "demo",
          lines: rawLines.map((text, idx) => ({
            startMs: (idx + 1) * stepMs,
            text,
          })),
        });
      } else {
        setStructuredLyrics(null);
      }
      setLoadingLyrics(false);
      return;
    }
    if (!isTauriRuntime()) return;
    let cancelled = false;
    setLoadingLyrics(true);
    setStructuredLyrics(null);
    api
      .getStructuredLyrics(
        currentTrack.id,
        currentTrack.artist,
        currentTrack.title,
        currentTrack.album,
        currentTrack.duration
      )
      .then((res) => {
        if (!cancelled) {
          setStructuredLyrics(res);
          setLyrics(res ? res.lines.map((l) => l.text).join("\n") : null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStructuredLyrics(null);
          setLyrics(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLyrics(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeDrawer, isFullscreenPlayer, currentTrack, connection.mode]);

  // Search handler — ONLY fetches results when query or connection mode changes; never hijacks navigation
  const ensureCoverArtRef = useRef(ensureCoverArt);
  ensureCoverArtRef.current = ensureCoverArt;

  const allSongsById = useMemo(() => {
    const map = new Map<string, Track>();
    for (const s of allSongs) map.set(s.id, s);
    for (const s of MOCK_TRACKS) {
      if (!map.has(s.id)) map.set(s.id, s);
    }
    return map;
  }, [allSongs]);

  const resolvedLyricHits = useMemo(() => {
    return lyricHits
      .map((hit) => {
        const track = allSongsById.get(hit.songId);
        return track ? { hit, track } : null;
      })
      .filter((x): x is { hit: LyricSearchHit; track: Track } => x !== null);
  }, [lyricHits, allSongsById]);

  const startLyricsIndexing = useCallback(
    async (includeLrclib: boolean, forceReindex = false) => {
      if (connection.mode !== "connected" || !isTauriRuntime() || allSongs.length === 0) return;
      try {
        const payload = allSongs.map((s) => ({
          id: s.id,
          title: s.title,
          artist: s.artist,
          album: s.album,
          duration: s.duration ?? null,
        }));
        const st = await api.lyricsIndexStart(payload, includeLrclib, forceReindex);
        setLyricsIndexStatus(st);
      } catch {
        // ignore
      }
    },
    [allSongs, connection.mode]
  );

  const stopLyricsIndexing = useCallback(async () => {
    if (!isTauriRuntime()) return;
    await api.lyricsIndexStop().catch(() => {});
    const st = await api.lyricsIndexStatus().catch(() => null);
    if (st) setLyricsIndexStatus(st);
  }, []);

  // Auto-run lightweight Navidrome-only incremental lyrics indexing once per connected server
  useEffect(() => {
    if (connection.mode !== "connected" || !isTauriRuntime() || allSongs.length === 0) {
      setLyricsIndexStatus(null);
      return;
    }
    let cancelled = false;
    api
      .lyricsIndexStatus()
      .then((st) => {
        if (cancelled) return;
        setLyricsIndexStatus(st);
        if (
          lyricsAutoIndexedServerRef.current !== connection.serverUrl &&
          !st.isIndexing &&
          st.indexedSongs < allSongs.length
        ) {
          lyricsAutoIndexedServerRef.current = connection.serverUrl;
          void startLyricsIndexing(false, false);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [connection.mode, connection.serverUrl, allSongs.length, startLyricsIndexing]);

  // Poll lyrics index progress ONLY while actively indexing
  useEffect(() => {
    if (!lyricsIndexStatus?.isIndexing || connection.mode !== "connected" || !isTauriRuntime()) {
      return;
    }
    const interval = window.setInterval(() => {
      api
        .lyricsIndexStatus()
        .then((st) => {
          setLyricsIndexStatus(st);
        })
        .catch(() => {});
    }, 1200);
    return () => window.clearInterval(interval);
  }, [lyricsIndexStatus?.isIndexing, connection.mode]);

  const handleSearchChange = useCallback((nextQuery: string) => {
    setSearchQuery(nextQuery);
    if (nextQuery.trim()) {
      setActiveNav("search");
    } else {
      setSearchResults(null);
      setLyricHits([]);
      setActiveNav((prev) => (prev === "search" ? "home" : prev));
    }
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      setLyricHits([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      if (connection.mode === "connected" && isTauriRuntime()) {
        try {
          const [res, hits] = await Promise.all([
            api.search3(q),
            q.length >= 2 ? api.searchLyrics(q, 24).catch(() => []) : Promise.resolve([]),
          ]);
          setSearchResults(res);
          setLyricHits(hits);
          res.artists.slice(0, 10).forEach((a) => ensureCoverArtRef.current(a.coverArt));
          res.albums.slice(0, 10).forEach((a) => ensureCoverArtRef.current(a.coverArt));
          res.songs.slice(0, 15).forEach((s) => ensureCoverArtRef.current(s.coverArt));
          hits.slice(0, 15).forEach((h) => {
            const tr = allSongsById.get(h.songId);
            if (tr?.coverArt) ensureCoverArtRef.current(tr.coverArt);
          });
        } catch {
          setSearchResults({ artists: [], albums: [], songs: [] });
          setLyricHits([]);
        }
      } else {
        const lower = q.toLowerCase();
        const foldedQ = foldTurkishText(q);
        setSearchResults({
          artists: MOCK_ARTISTS.filter((a) => a.name.toLowerCase().includes(lower)),
          albums: MOCK_ALBUMS.filter(
            (a) =>
              a.name.toLowerCase().includes(lower) || a.artist.toLowerCase().includes(lower)
          ),
          songs: MOCK_TRACKS.filter(
            (t) =>
              t.title.toLowerCase().includes(lower) ||
              t.artist.toLowerCase().includes(lower) ||
              t.album.toLowerCase().includes(lower)
          ),
        });
        if (foldedQ.length >= 2) {
          const demoHits: LyricSearchHit[] = [];
          for (const tr of MOCK_TRACKS) {
            if (!tr.lyrics) continue;
            const rawLines = tr.lyrics.split("\n").map((l) => l.trim()).filter(Boolean);
            const stepMs = Math.max(
              3500,
              Math.floor((tr.duration * 1000) / Math.max(1, rawLines.length + 1))
            );
            for (let i = 0; i < rawLines.length; i++) {
              if (foldTurkishText(rawLines[i]).includes(foldedQ)) {
                demoHits.push({
                  songId: tr.id,
                  matchedLine: rawLines[i],
                  prevLine: i > 0 ? rawLines[i - 1] : null,
                  nextLine: i + 1 < rawLines.length ? rawLines[i + 1] : null,
                  startMs: (i + 1) * stepMs,
                });
                break;
              }
            }
          }
          setLyricHits(demoHits);
        } else {
          setLyricHits([]);
        }
      }
    }, 220);

    return () => window.clearTimeout(timer);
  }, [searchQuery, connection.mode, allSongsById, lyricsIndexStatus?.songsWithLyrics]);

  // Selection handlers
  const handleSelectPlaylist = useCallback(
    async (id: string, recordHistory = true) => {
      if (recordHistory) {
        pushNavHistory({ nav: "playlist", playlistId: id });
      }
      setSelectedPlaylistId(id);
      setActiveNav("playlist");
      if (connection.mode === "connected" && isTauriRuntime()) {
        try {
          const detail = await api.getPlaylist(id);
          setActiveCollection({
            kind: "playlist",
            id: detail.playlist.id,
            title: detail.playlist.name,
            subtitle: detail.playlist.owner
              ? `${detail.playlist.owner} • ${t("common.playlist")}`
              : t("common.playlist"),
            meta: `${t("sidebar.songCount", { count: detail.tracks.length })} • ${formatTotalDuration(detail.playlist.duration, locale)}`,
            description: detail.playlist.comment ?? t("hero.playlistDescFallback"),
            coverArt: detail.playlist.coverArt ?? detail.tracks[0]?.coverArt,
            tracks: detail.tracks,
          });
        } catch (err) {
          setAudioError(String(err));
        }
      } else {
        const detail = getMockPlaylistDetail(id);
        setActiveCollection({
          kind: "playlist",
          id: detail.playlist.id,
          title: detail.playlist.name,
          subtitle: detail.playlist.genre ?? detail.playlist.owner ?? "LiquidSonic",
          meta: `${t("sidebar.songCount", { count: detail.tracks.length })} • ${formatTotalDuration(detail.playlist.duration, locale)}`,
          description: detail.playlist.comment ?? "",
          coverArt: detail.playlist.coverArt,
          tracks: detail.tracks,
        });
      }
    },
    [connection.mode, locale, pushNavHistory, t]
  );

  const handleSelectAlbum = useCallback(
    async (album: AlbumSummary, recordHistory = true) => {
      if (recordHistory) {
        pushNavHistory({ nav: "album", album });
      }
      setSelectedPlaylistId(null);
      setActiveNav("album");
      if (connection.mode === "connected" && isTauriRuntime()) {
        try {
          const detail = await api.getAlbum(album.id);
          setActiveCollection({
            kind: "album",
            id: detail.album.id,
            title: detail.album.name,
            subtitle: `${detail.album.artist}${detail.album.genre ? ` • ${detail.album.genre}` : ""}`,
            meta: `${t("sidebar.songCount", { count: detail.tracks.length })} • ${formatTotalDuration(detail.album.duration, locale)}${detail.album.year ? ` • ${detail.album.year}` : ""}`,
            description: t("hero.albumDescFallback", { artist: detail.album.artist }),
            coverArt: detail.album.coverArt,
            tracks: detail.tracks,
          });
        } catch (err) {
          setAudioError(String(err));
        }
      } else {
        const albumTracks = MOCK_TRACKS.filter((tItem) => tItem.albumId === album.id);
        setActiveCollection({
          kind: "album",
          id: album.id,
          title: album.name,
          subtitle: `${album.artist}${album.genre ? ` • ${album.genre}` : ""}`,
          meta: `${t("sidebar.songCount", { count: albumTracks.length })} • ${formatTotalDuration(album.duration, locale)}${album.year ? ` • ${album.year}` : ""}`,
          description: t("hero.albumDescFallback", { artist: album.artist }),
          coverArt: album.coverArt,
          tracks: albumTracks.length > 0 ? albumTracks : MOCK_TRACKS.slice(0, 4),
        });
      }
    },
    [connection.mode, locale, pushNavHistory, t]
  );

  const handleSelectArtist = useCallback(
    async (artist: ArtistSummary, recordHistory = true) => {
      if (recordHistory) {
        pushNavHistory({ nav: "artists", artist });
      }
      setActiveNav("artists");
      ensureCoverArtRef.current(artist.coverArt);
      if (connection.mode === "connected" && isTauriRuntime()) {
        try {
          const artistAlbums = await api.getArtistAlbums(artist.id);
          artistAlbums.slice(0, 20).forEach((a) => ensureCoverArtRef.current(a.coverArt));
          setSelectedArtist({ artist, albums: artistAlbums });
        } catch {
          setSelectedArtist({
            artist,
            albums: albums.filter((a) => a.artist === artist.name),
          });
        }
      } else {
        setSelectedArtist({
          artist,
          albums: MOCK_ALBUMS.filter((a) => a.artist === artist.name),
        });
      }
    },
    [albums, connection.mode, pushNavHistory]
  );

  const navigateToSection = useCallback(
    (nav: NavSection, recordHistory = true) => {
      setActiveNav(nav);
      if (nav !== "artists") setSelectedArtist(null);
      if (nav !== "playlist") setSelectedPlaylistId(null);
      if (nav !== "search") setSearchQuery("");
      if (recordHistory && nav !== "playlist" && nav !== "album") {
        if (nav === "artists") {
          pushNavHistory({ nav: "artists", artist: null });
        } else {
          pushNavHistory({ nav });
        }
      }
    },
    [pushNavHistory]
  );

  const applyHistoryEntry = useCallback(
    (entry: NavHistoryEntry) => {
      if (entry.nav === "playlist") {
        handleSelectPlaylist(entry.playlistId, false);
      } else if (entry.nav === "album") {
        handleSelectAlbum(entry.album, false);
      } else if (entry.nav === "artists" && entry.artist) {
        handleSelectArtist(entry.artist, false);
      } else {
        navigateToSection(entry.nav, false);
      }
    },
    [handleSelectAlbum, handleSelectArtist, handleSelectPlaylist, navigateToSection]
  );

  const canGoBack = navHistoryIndex > 0;
  const canGoForward = navHistoryIndex < navHistory.length - 1;

  const handleGoBack = useCallback(() => {
    if (navHistoryIndex <= 0) return;
    const nextIdx = navHistoryIndex - 1;
    setNavHistoryIndex(nextIdx);
    applyHistoryEntry(navHistory[nextIdx]);
  }, [applyHistoryEntry, navHistory, navHistoryIndex]);

  const handleGoForward = useCallback(() => {
    if (navHistoryIndex >= navHistory.length - 1) return;
    const nextIdx = navHistoryIndex + 1;
    setNavHistoryIndex(nextIdx);
    applyHistoryEntry(navHistory[nextIdx]);
  }, [applyHistoryEntry, navHistory, navHistoryIndex]);

  const handleConnectServer = async (
    serverUrl: string,
    username: string,
    password: string,
    remember: boolean
  ) => {
    if (!isTauriRuntime()) {
      throw new Error(t("modal.desktopOnlyError"));
    }
    const ping = await api.connectServer(serverUrl, username, password, remember);
    setConnection({
      mode: "connected",
      serverUrl,
      username,
      serverType: ping.serverType ?? "Navidrome",
      serverVersion: ping.serverVersion,
    });
    setCoverMap({});
    playbackHydratedRef.current = false;
    await loadConnectedLibrary(serverUrl);
  };

  const handleUseDemo = () => {
    setConnection(INITIAL_DEMO_CONNECTION);
    setPlaylists(MOCK_PLAYLISTS);
    setPinnedIds(["mock-pl-1", "mock-pl-2", "mock-pl-3"]);
    setAlbums(MOCK_ALBUMS);
    setArtists(MOCK_ARTISTS);
    setAllSongs(MOCK_TRACKS);
    setSelectedPlaylistId(null);
    setActiveNav("home");
    const savedDemo = loadSavedPlayback(INITIAL_DEMO_CONNECTION.serverUrl);
    if (savedDemo) {
      setQueue(savedDemo.queue);
      setQueueIndex(savedDemo.queueIndex);
      setDurationSecs(savedDemo.queue[savedDemo.queueIndex]?.duration ?? 248);
    }
    playbackHydratedRef.current = true;
  };

  const handleDisconnect = async () => {
    if (isMobilePlatformRef.current) {
      mobileAudio.stop();
    }
    if (isTauriRuntime()) {
      await api.disconnectServer().catch(() => {});
      await api.discordClearPresence().catch(() => {});
    }
    setIsPlaying(false);
    handleUseDemo();
  };

  // Refresh playlists, albums, artists, active view & cover cache without interrupting playback
  const handleRefreshLibrary = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setAudioError(null);

    try {
      if (connection.mode !== "connected" || !isTauriRuntime()) {
        showToast(t("toast.demoUpToDate"));
        return;
      }

      // Clear Rust & React cover caches so updated artwork reloads fresh
      await api.clearCoverCache().catch(() => {});
      coverQueueRef.current = [];
      fetchingCoversRef.current.clear();
      setCoverMap({});

      const [pls, recentPlayed, fullAlbums, fullArtists, fullSongs] = await Promise.all([
        api.getPlaylists(),
        api.getAlbumList2("recent", 24, 0),
        api.getAllAlbums("newest", 20000),
        api.getArtists().catch(() => [] as ArtistSummary[]),
        api.getAllSongs(50000).catch(() => [] as Track[]),
      ]);

      const effectiveAlbums = fullAlbums.length > 0 ? fullAlbums : recentPlayed;
      setPlaylists(pls);
      setPinnedIds((prev) => {
        const valid = prev.filter((id) => pls.some((p) => p.id === id));
        return valid.length > 0 ? valid : pls.slice(0, 3).map((p) => p.id);
      });
      setAlbums(effectiveAlbums);
      setRecentPlayedAlbums(recentPlayed.length > 0 ? recentPlayed : effectiveAlbums.slice(0, 20));
      if (fullSongs.length > 0) {
        setAllSongs(fullSongs);
      }

      if (fullArtists.length > 0) {
        setArtists(fullArtists);
      } else {
        const artistMap = new Map<string, ArtistSummary>();
        for (const alb of effectiveAlbums) {
          if (!artistMap.has(alb.artist)) {
            artistMap.set(alb.artist, {
              id: alb.artist,
              name: alb.artist,
              albumCount: 1,
              coverArt: alb.coverArt,
            });
          } else {
            artistMap.get(alb.artist)!.albumCount += 1;
          }
        }
        setArtists(Array.from(artistMap.values()));
      }

      // Refresh the currently viewed playlist, album, or search results in-place
      if (activeNav === "playlist" && activeCollection.kind === "playlist") {
        const stillExists = pls.some((p) => p.id === activeCollection.id);
        const targetId = stillExists ? activeCollection.id : pls[0]?.id;
        if (targetId) {
          const detail = await api.getPlaylist(targetId);
          setSelectedPlaylistId(detail.playlist.id);
          setActiveCollection({
            kind: "playlist",
            id: detail.playlist.id,
            title: detail.playlist.name,
            subtitle: detail.playlist.owner
              ? `${detail.playlist.owner} • ${t("common.playlist")}`
              : t("common.playlist"),
            meta: `${t("sidebar.songCount", { count: detail.tracks.length })} • ${formatTotalDuration(detail.playlist.duration, locale)}`,
            description: detail.playlist.comment ?? t("hero.playlistDescFallback"),
            coverArt: detail.playlist.coverArt ?? detail.tracks[0]?.coverArt,
            tracks: detail.tracks,
          });
        }
      } else if (activeNav === "album" && activeCollection.kind === "album") {
        const detail: AlbumDetail = await api.getAlbum(activeCollection.id);
        setActiveCollection({
          kind: "album",
          id: detail.album.id,
          title: detail.album.name,
          subtitle: `${detail.album.artist}${detail.album.genre ? ` • ${detail.album.genre}` : ""}`,
          meta: `${t("sidebar.songCount", { count: detail.tracks.length })} • ${formatTotalDuration(detail.album.duration, locale)}${detail.album.year ? ` • ${detail.album.year}` : ""}`,
          description: t("hero.albumDescFallback", { artist: detail.album.artist }),
          coverArt: detail.album.coverArt,
          tracks: detail.tracks,
        });
      } else if (activeNav === "search" && searchQuery.trim()) {
        const res = await api.search3(searchQuery.trim());
        setSearchResults(res);
        res.artists.slice(0, 10).forEach((a) => ensureCoverArtRef.current(a.coverArt));
        res.albums.slice(0, 10).forEach((a) => ensureCoverArtRef.current(a.coverArt));
        res.songs.slice(0, 15).forEach((s) => ensureCoverArtRef.current(s.coverArt));
      }

      showToast(
        t("toast.refreshed", {
          albums: effectiveAlbums.length,
          songs: fullSongs.length || allSongs.length,
        })
      );
    } catch (err) {
      setAudioError(t("error.refreshFailed", { error: String(err) }));
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, connection.mode, activeNav, activeCollection, searchQuery, showToast, allSongs.length, locale, t]);

  // Global keyboard shortcuts & mouse Back/Forward side-button navigation
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key;
      const lower = key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      // Always allow F5 / Ctrl+R library refresh
      if (key === "F5" || (mod && lower === "r")) {
        e.preventDefault();
        handleRefreshLibrary();
        return;
      }

      // Always allow Ctrl+K to focus Search
      if (mod && lower === "k") {
        e.preventDefault();
        setIsFullscreenPlayer(false);
        setShowShortcutsModal(false);
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      // Escape closes active modal/drawer (FullscreenPlayer handles its own Escape)
      if (key === "Escape") {
        if (showCreatePlaylistModal) {
          e.preventDefault();
          setShowCreatePlaylistModal(false);
          return;
        }
        if (showShortcutsModal) {
          e.preventDefault();
          setShowShortcutsModal(false);
          return;
        }
        if (showLoginModal) {
          e.preventDefault();
          setShowLoginModal(false);
          return;
        }
        if (showJamDrawer) {
          e.preventDefault();
          setShowJamDrawer(false);
          return;
        }
        if (activeDrawer) {
          e.preventDefault();
          setActiveDrawer(null);
          return;
        }
        if (isTypingTarget(e.target)) {
          (e.target as HTMLElement).blur();
        }
        return;
      }

      // Ignore all other shortcuts while typing in inputs or inside LoginModal
      if (isTypingTarget(e.target) || showLoginModal || showCreatePlaylistModal) return;

      // Alt + Left / Right -> Navigation History Back / Forward
      if (e.altKey && key === "ArrowLeft") {
        e.preventDefault();
        handleGoBack();
        return;
      }
      if (e.altKey && key === "ArrowRight") {
        e.preventDefault();
        handleGoForward();
        return;
      }

      // Ctrl + Left / Right -> Previous / Next Track
      if (mod && key === "ArrowRight") {
        e.preventDefault();
        handleNext();
        return;
      }
      if (mod && key === "ArrowLeft") {
        e.preventDefault();
        handlePrevious();
        return;
      }

      if (mod || e.altKey) return;

      switch (key) {
        case " ":
        case "k":
        case "K":
          e.preventDefault();
          handleTogglePlay();
          break;
        case "ArrowRight":
        case "l":
        case "L": {
          e.preventDefault();
          const step = e.shiftKey ? 15 : 5;
          const dur = durationSecs > 0 ? durationSecs : currentTrack?.duration ?? 0;
          if (dur > 0) handleSeek(Math.min(dur, positionRef.current + step));
          break;
        }
        case "ArrowLeft":
        case "j":
        case "J": {
          e.preventDefault();
          const step = e.shiftKey ? 15 : 5;
          handleSeek(Math.max(0, positionRef.current - step));
          break;
        }
        case "n":
        case "N":
          e.preventDefault();
          handleNext();
          break;
        case "p":
        case "P":
          e.preventDefault();
          handlePrevious();
          break;
        case "ArrowUp": {
          e.preventDefault();
          const step = e.shiftKey ? 0.05 : 0.02;
          const nextVol = Math.min(1, Number((volume + step).toFixed(2)));
          if (nextVol > 0) lastNonZeroVolumeRef.current = nextVol;
          handleVolumeChange(nextVol);
          break;
        }
        case "ArrowDown": {
          e.preventDefault();
          const step = e.shiftKey ? 0.05 : 0.02;
          const nextVol = Math.max(0, Number((volume - step).toFixed(2)));
          if (nextVol > 0) lastNonZeroVolumeRef.current = nextVol;
          handleVolumeChange(nextVol);
          break;
        }
        case "m":
        case "M":
          e.preventDefault();
          if (volume > 0) {
            lastNonZeroVolumeRef.current = volume;
            handleVolumeChange(0);
          } else {
            handleVolumeChange(
              lastNonZeroVolumeRef.current > 0.05 ? lastNonZeroVolumeRef.current : 0.8
            );
          }
          break;
        case "s":
        case "S":
          e.preventDefault();
          setIsShuffled((prev) => !prev);
          break;
        case "r":
        case "R":
          e.preventDefault();
          setRepeatMode((prev) => (prev === "off" ? "all" : prev === "all" ? "one" : "off"));
          break;
        case "f":
        case "F":
          e.preventDefault();
          setActiveDrawer(null);
          setIsFullscreenPlayer((prev) => !prev);
          break;
        case "q":
        case "Q":
          e.preventDefault();
          setIsFullscreenPlayer(false);
          setActiveDrawer((prev) => (prev === "queue" ? null : "queue"));
          break;
        case "y":
        case "Y":
          e.preventDefault();
          setIsFullscreenPlayer(false);
          setActiveDrawer((prev) => (prev === "lyrics" ? null : "lyrics"));
          break;
        case "/":
          e.preventDefault();
          setIsFullscreenPlayer(false);
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
          break;
        case "?":
          e.preventDefault();
          setShowShortcutsModal((prev) => !prev);
          break;
      }
    };

    // Mouse side buttons (Mouse 4 = Back, Mouse 5 = Forward)
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault();
        handleGoBack();
      } else if (e.button === 4) {
        e.preventDefault();
        handleGoForward();
      }
    };

    const onAuxClick = (e: MouseEvent) => {
      if (e.button === 3 || e.button === 4) {
        e.preventDefault();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("auxclick", onAuxClick);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("auxclick", onAuxClick);
    };
  }, [
    activeDrawer,
    currentTrack,
    durationSecs,
    handleGoBack,
    handleGoForward,
    handleNext,
    handlePrevious,
    handleRefreshLibrary,
    handleSeek,
    handleTogglePlay,
    handleVolumeChange,
    showCreatePlaylistModal,
    showJamDrawer,
    showLoginModal,
    showShortcutsModal,
    volume,
  ]);

  const handleOpenSettings = (tab: "server" | "discord" = "server") => {
    setLoginModalTab(tab);
    setShowLoginModal(true);
  };

  const handleSaveDiscordSettings = async (next: DiscordSettings) => {
    setDiscordSettings(next);
    try {
      localStorage.setItem(DISCORD_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    if (isTauriRuntime()) {
      const status = await api.discordConfigure(next.enabled, next.clientId);
      setDiscordStatus(status);
      // Give the IPC worker a moment to establish handshake, then refresh status & push active song
      window.setTimeout(async () => {
        const fresh = await api.discordStatus().catch(() => status);
        setDiscordStatus(fresh);
        if (next.enabled && currentTrack && isPlaying) {
          api
            .discordUpdatePresence({
              title: currentTrack.title,
              artist: currentTrack.artist,
              album: currentTrack.album,
              formatBadge: formatAudioBadge(currentTrack.suffix, currentTrack.bitRate),
              positionSecs: positionRef.current,
              durationSecs: durationSecs > 0 ? durationSecs : currentTrack.duration,
              isPlaying: true,
            })
            .catch(() => {});
        }
      }, 600);
    }
  };

  const handleAddToQueue = useCallback(
    (track: Track) => {
      if (connectTargetIdRef.current && connectClientRef.current) {
        const targetDev = connectDevicesRef.current.find(
          (d) => d.deviceId === connectTargetIdRef.current
        );
        connectClientRef.current.send({
          type: "command",
          targetDeviceId: connectTargetIdRef.current,
          senderId: connectDeviceIdRef.current,
          senderName: connectDeviceNameRef.current,
          payload: { action: "add_to_queue", track },
          sentAtMs: Date.now(),
        });
        showToast(
          t("connect.toastSentToRemote", {
            title: track.title,
            device: targetDev?.deviceName ?? "PC",
          })
        );
        return;
      }

      if (jamRole === "guest" && jamClientRef.current) {
        jamClientRef.current.send({
          type: "guest_action",
          senderId: selfClientIdRef.current,
          username: connection.mode === "demo" ? t("common.demoListener") : connection.username,
          payload: { action: "add_to_queue", track },
          sentAtMs: Date.now(),
        });
        showToast(t("jam.toastSentToHost", { title: track.title }));
        return;
      }
      setQueue((prev) => [...prev, track]);
      showToast(t("toast.addedToQueue", { title: track.title }));
    },
    [connection.mode, connection.username, jamRole, showToast, t]
  );

  const handlePlayNext = useCallback(
    (track: Track) => {
      if (connectTargetIdRef.current && connectClientRef.current) {
        const targetDev = connectDevicesRef.current.find(
          (d) => d.deviceId === connectTargetIdRef.current
        );
        connectClientRef.current.send({
          type: "command",
          targetDeviceId: connectTargetIdRef.current,
          senderId: connectDeviceIdRef.current,
          senderName: connectDeviceNameRef.current,
          payload: { action: "play_next", track },
          sentAtMs: Date.now(),
        });
        showToast(
          t("connect.toastSentToRemote", {
            title: track.title,
            device: targetDev?.deviceName ?? "PC",
          })
        );
        return;
      }

      if (jamRole === "guest" && jamClientRef.current) {
        jamClientRef.current.send({
          type: "guest_action",
          senderId: selfClientIdRef.current,
          username: connection.mode === "demo" ? t("common.demoListener") : connection.username,
          payload: { action: "play_next", track },
          sentAtMs: Date.now(),
        });
        showToast(t("jam.toastSentToHost", { title: track.title }));
        return;
      }
      setQueue((prev) => {
        const insertAt = prev.length === 0 ? 0 : Math.min(queueIndex + 1, prev.length);
        const next = [...prev];
        next.splice(insertAt, 0, track);
        return next;
      });
      showToast(t("toast.playingNext", { title: track.title }));
    },
    [connection.mode, connection.username, jamRole, queueIndex, showToast, t]
  );

  // ---- LiquidSonic Jam (Listen Together) Synchronization ----
  const jamDisplayName =
    connection.mode === "demo" ? t("common.demoListener") : connection.username;

  const broadcastJamSync = useCallback(
    (overridePosSecs?: number) => {
      if (jamRole !== "host" || !jamClientRef.current) return;
      const compacted = compactJamQueue(queue, queueIndex);
      jamSeqRef.current += 1;
      jamClientRef.current.send({
        type: "sync",
        senderId: selfClientIdRef.current,
        hostId: selfClientIdRef.current,
        hostName: jamDisplayName,
        allowGuestControl: jamAllowGuestControl,
        track: currentTrack,
        queue: compacted.queue,
        queueIndex: compacted.queueIndex,
        isPlaying,
        positionSecs: overridePosSecs ?? positionRef.current,
        sentAtMs: Date.now(),
        seq: jamSeqRef.current,
      });
    },
    [
      jamRole,
      queue,
      queueIndex,
      jamDisplayName,
      jamAllowGuestControl,
      currentTrack,
      isPlaying,
    ]
  );

  const broadcastJamSyncRef = useRef(broadcastJamSync);
  broadcastJamSyncRef.current = broadcastJamSync;

  // Apply deferred seek once a newly synced track finishes loading on Guest
  useEffect(() => {
    if (jamRole !== "guest" || isLoadingAudio || !isPlaying) return;
    if (pendingRemoteSeekRef.current === null) return;
    const seekTarget = pendingRemoteSeekRef.current;
    pendingRemoteSeekRef.current = null;
    if (seekTarget > 1.5) {
      setPositionSecs(seekTarget);
      if (connection.mode === "connected" && isTauriRuntime()) {
        if (isMobilePlatformRef.current) {
          mobileAudio.seek(seekTarget);
        } else {
          api.audioSeek(seekTarget).catch(() => {});
        }
      }
    }
  }, [jamRole, isLoadingAudio, isPlaying, connection.mode]);

  const applyRemoteJamSync = useCallback(
    async (msg: JamSyncPayload) => {
      setJamAllowGuestControl(msg.allowGuestControl);
      const delaySecs = Math.max(0, Math.min(3.5, (Date.now() - msg.sentAtMs) / 1000));
      const targetPos = msg.isPlaying ? msg.positionSecs + delaySecs : msg.positionSecs;

      const pauseLocalEngine = async () => {
        if (connection.mode !== "connected" || !isTauriRuntime()) return;
        if (isMobilePlatformRef.current) {
          mobileAudio.pause();
        } else {
          await api.audioPause().catch(() => {});
        }
      };

      const resumeLocalEngine = async () => {
        if (connection.mode !== "connected" || !isTauriRuntime()) return;
        if (isMobilePlatformRef.current) {
          await mobileAudio.resume().catch(() => {});
        } else {
          await api.audioResume().catch(() => {});
        }
      };

      const seekLocalEngine = async (secs: number) => {
        if (connection.mode !== "connected" || !isTauriRuntime()) return;
        if (isMobilePlatformRef.current) {
          mobileAudio.seek(secs);
        } else {
          await api.audioSeek(secs).catch(() => {});
        }
      };

      const getLocalEngineStatus = async () => {
        if (isMobilePlatformRef.current) {
          return mobileAudio.getStatus();
        }
        return api.audioStatus().catch(() => null);
      };

      if (msg.queue.length > 0) {
        setQueue(msg.queue);
        setQueueIndex(msg.queueIndex);
      }

      if (!msg.track) {
        if (isPlaying) {
          setIsPlaying(false);
          await pauseLocalEngine();
        }
        return;
      }

      const isDifferentTrack = currentTrack?.id !== msg.track.id;
      if (isDifferentTrack) {
        setDurationSecs(msg.track.duration);
        if (msg.isPlaying) {
          pendingRemoteSeekRef.current = targetPos;
          await startTrackAtIndex(
            msg.queue.length > 0 ? msg.queue : [msg.track],
            msg.queue.length > 0 ? msg.queueIndex : 0,
            { recordHistory: false, forceLocal: true, startPositionSecs: targetPos }
          );
        } else {
          pendingRemoteSeekRef.current = null;
          setPositionSecs(targetPos);
          setIsPlaying(false);
          await pauseLocalEngine();
        }
        return;
      }

      // Same track: sync Play/Pause & correct drift > 1.8s
      if (msg.isPlaying && !isPlaying) {
        if (connection.mode === "connected" && isTauriRuntime()) {
          const st = await getLocalEngineStatus();
          if (!st || st.trackId !== msg.track.id) {
            pendingRemoteSeekRef.current = targetPos;
            await startTrackAtIndex(
              msg.queue.length > 0 ? msg.queue : [msg.track],
              msg.queue.length > 0 ? msg.queueIndex : 0,
              { recordHistory: false, forceLocal: true, startPositionSecs: targetPos }
            );
            return;
          }
          await resumeLocalEngine();
        }
        setIsPlaying(true);
      } else if (!msg.isPlaying && isPlaying) {
        await pauseLocalEngine();
        setIsPlaying(false);
      }

      if (Math.abs(positionRef.current - targetPos) > 1.8) {
        setPositionSecs(targetPos);
        await seekLocalEngine(targetPos);
      }
    },
    [connection.mode, currentTrack, isPlaying, startTrackAtIndex]
  );

  const handleJamMessageRef = useRef<(msg: JamMessage) => void>(() => {});
  handleJamMessageRef.current = (msg: JamMessage) => {
    const now = Date.now();
    if (msg.type === "hello") {
      setJamMembers((prev) => {
        const exists = prev.some((m) => m.clientId === msg.senderId);
        if (!exists) {
          showToast(t("jam.toastMemberJoined", { name: msg.username }));
        }
        const filtered = prev.filter((m) => m.clientId !== msg.senderId);
        return [
          ...filtered,
          { clientId: msg.senderId, username: msg.username, role: msg.role, lastSeenMs: now },
        ];
      });
      if (jamRole === "host") {
        broadcastJamSyncRef.current();
      }
      return;
    }

    if (msg.type === "leave") {
      setJamMembers((prev) => {
        const found = prev.find((m) => m.clientId === msg.senderId);
        if (found) {
          showToast(t("jam.toastMemberLeft", { name: msg.username }));
        }
        return prev.filter((m) => m.clientId !== msg.senderId);
      });
      return;
    }

    if (msg.type === "request_sync") {
      if (jamRole === "host") {
        broadcastJamSyncRef.current();
      }
      return;
    }

    if (msg.type === "sync" && jamRole === "guest") {
      setJamMembers((prev) => {
        const hasHost = prev.some((m) => m.clientId === msg.hostId);
        if (hasHost) return prev;
        return [
          { clientId: msg.hostId, username: msg.hostName, role: "host", lastSeenMs: now },
          ...prev,
        ];
      });
      applyRemoteJamSync(msg);
      return;
    }

    if (msg.type === "guest_action" && jamRole === "host") {
      const act = msg.payload;
      if (act.action === "add_to_queue") {
        setQueue((prev) => [...prev, act.track]);
        showToast(t("jam.toastGuestAdded", { name: msg.username, title: act.track.title }));
        return;
      }
      if (act.action === "play_next") {
        setQueue((prev) => {
          const insertAt = prev.length === 0 ? 0 : Math.min(queueIndex + 1, prev.length);
          const next = [...prev];
          next.splice(insertAt, 0, act.track);
          return next;
        });
        showToast(t("jam.toastGuestPlayNext", { name: msg.username, title: act.track.title }));
        return;
      }
      if (!jamAllowGuestControl) return;
      if (act.action === "toggle_play") handleTogglePlay();
      else if (act.action === "next") handleNext();
      else if (act.action === "previous") handlePrevious();
      else if (act.action === "seek") handleSeek(act.positionSecs);
      else if (act.action === "play_index") startTrackAtIndex(queue, act.index);
    }
  };

  // Broadcast Jam sync automatically whenever Host changes track, play/pause, queue, or permissions
  useEffect(() => {
    if (jamRole !== "host" || jamStatus !== "connected") return;
    broadcastJamSync();
  }, [jamRole, jamStatus, currentTrack?.id, isPlaying, queue, queueIndex, jamAllowGuestControl, broadcastJamSync]);

  // Periodic presence heartbeat (every 8s) + Host sync heartbeat (every 5s while playing)
  useEffect(() => {
    if (!jamRole || jamStatus !== "connected") return;

    const sendHello = () => {
      jamClientRef.current?.send({
        type: "hello",
        senderId: selfClientIdRef.current,
        username: jamDisplayName,
        role: jamRole,
        sentAtMs: Date.now(),
      });
      setJamMembers((prev) => {
        const cutoff = Date.now() - 24_000;
        return prev.filter(
          (m) => m.clientId === selfClientIdRef.current || m.lastSeenMs >= cutoff
        );
      });
    };

    const presenceTimer = window.setInterval(sendHello, 8000);
    const hostSyncTimer =
      jamRole === "host"
        ? window.setInterval(() => {
            if (isPlaying) broadcastJamSyncRef.current();
          }, 5000)
        : null;

    return () => {
      window.clearInterval(presenceTimer);
      if (hostSyncTimer !== null) window.clearInterval(hostSyncTimer);
    };
  }, [jamRole, jamStatus, jamDisplayName, isPlaying]);

  const connectJamSession = useCallback(
    (code: string, role: JamRole) => {
      jamClientRef.current?.disconnect();
      const normalized = normalizeRoomCode(code);
      const selfMember: JamMember = {
        clientId: selfClientIdRef.current,
        username: jamDisplayName,
        role,
        lastSeenMs: Date.now(),
      };

      setJamRole(role);
      setJamRoomCode(normalized);
      setJamStatus("connecting");
      setJamStatusError(null);
      setJamMembers([selfMember]);

      const client = new JamClient(normalized, selfClientIdRef.current, jamRelayUrl, {
        onStatusChange: (status, detail) => {
          setJamStatus(status);
          setJamStatusError(detail ?? null);
        },
        onConnected: () => {
          client.send({
            type: "hello",
            senderId: selfClientIdRef.current,
            username: jamDisplayName,
            role,
            sentAtMs: Date.now(),
          });
          if (role === "host") {
            window.setTimeout(() => broadcastJamSyncRef.current(), 250);
          } else {
            client.send({
              type: "request_sync",
              senderId: selfClientIdRef.current,
              sentAtMs: Date.now(),
            });
          }
        },
        onMessage: (msg) => handleJamMessageRef.current(msg),
      });

      jamClientRef.current = client;
      client.connect().catch((err) => {
        setJamStatus("error");
        setJamStatusError(String(err));
      });
    },
    [jamDisplayName, jamRelayUrl]
  );

  const handleStartJam = useCallback(() => {
    const code = generateRoomCode();
    connectJamSession(code, "host");
    navigator.clipboard?.writeText(code).catch(() => {});
    showToast(t("jam.toastStarted", { code }));
  }, [connectJamSession, showToast, t]);

  const handleJoinJam = useCallback(
    (code: string) => {
      const normalized = normalizeRoomCode(code);
      connectJamSession(normalized, "guest");
      showToast(t("jam.toastJoined", { code: normalized }));
    },
    [connectJamSession, showToast, t]
  );

  const handleLeaveJam = useCallback(() => {
    if (jamClientRef.current) {
      jamClientRef.current.send({
        type: "leave",
        senderId: selfClientIdRef.current,
        username: jamDisplayName,
        sentAtMs: Date.now(),
      });
      jamClientRef.current.disconnect();
      jamClientRef.current = null;
    }
    pendingRemoteSeekRef.current = null;
    setJamRole(null);
    setJamRoomCode("");
    setJamStatus("idle");
    setJamStatusError(null);
    setJamMembers([]);
    showToast(t("jam.toastEnded"));
  }, [jamDisplayName, showToast, t]);

  const handleResyncJam = useCallback(() => {
    if (jamRole !== "guest" || !jamClientRef.current) return;
    jamClientRef.current.send({
      type: "request_sync",
      senderId: selfClientIdRef.current,
      sentAtMs: Date.now(),
    });
  }, [jamRole]);

  const handleJamRelayUrlChange = useCallback((url: string) => {
    setJamRelayUrl(url);
    try {
      localStorage.setItem(JAM_RELAY_STORAGE_KEY, url);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Cleanly disconnect Jam on unmount
  useEffect(() => {
    return () => {
      jamClientRef.current?.disconnect();
    };
  }, []);

  const handleAddCollectionToQueue = () => {
    if (activeCollection.tracks.length === 0) return;
    setQueue((prev) => [...prev, ...activeCollection.tracks]);
    setJustAddedToQueue(true);
    window.setTimeout(() => setJustAddedToQueue(false), 1600);
  };

  const handleTogglePin = (playlistId: string) => {
    setPinnedIds((prev) =>
      prev.includes(playlistId) ? prev.filter((id) => id !== playlistId) : [...prev, playlistId]
    );
  };

  // ---- Navidrome / Subsonic Playlist Management ----
  const openCreatePlaylistModal = useCallback((initialTrack: Track | null = null) => {
    setCreatePlaylistInitialTrack(initialTrack);
    setShowCreatePlaylistModal(true);
  }, []);

  const handleCreatePlaylist = useCallback(
    async (name: string, initialTrack: Track | null) => {
      try {
        if (connection.mode === "connected" && isTauriRuntime()) {
          const created = await api.createPlaylist(name, initialTrack ? [initialTrack.id] : []);
          const pls = await api.getPlaylists().catch(() => playlists);
          setPlaylists(pls);
          showToast(t("playlist.toastCreated", { name }));
          const targetId = created?.id ?? pls.find((p) => p.name === name)?.id;
          if (targetId && !initialTrack) {
            await handleSelectPlaylist(targetId);
          }
        } else {
          const newId = `demo-pl-${Date.now()}`;
          const newPl: PlaylistSummary = {
            id: newId,
            name,
            comment: "",
            owner: t("common.demoListener"),
            songCount: initialTrack ? 1 : 0,
            duration: initialTrack?.duration ?? 0,
            coverArt: initialTrack?.coverArt ?? null,
            public: false,
          };
          setPlaylists((prev) => [newPl, ...prev]);
          showToast(t("playlist.toastCreated", { name }));
        }
      } catch (err) {
        setAudioError(String(err));
      }
    },
    [connection.mode, handleSelectPlaylist, playlists, showToast, t]
  );

  const handleAddTrackToPlaylist = useCallback(
    async (playlistId: string, track: Track) => {
      const targetPl = playlists.find((p) => p.id === playlistId);
      const playlistName = targetPl?.name ?? t("common.playlist");
      try {
        if (connection.mode === "connected" && isTauriRuntime()) {
          await api.addSongsToPlaylist(playlistId, [track.id]);
          const pls = await api.getPlaylists().catch(() => null);
          if (pls) setPlaylists(pls);
          if (activeNav === "playlist" && activeCollection.kind === "playlist" && activeCollection.id === playlistId) {
            await handleSelectPlaylist(playlistId, false);
          }
        } else {
          setPlaylists((prev) =>
            prev.map((p) =>
              p.id === playlistId
                ? { ...p, songCount: p.songCount + 1, duration: p.duration + track.duration }
                : p
            )
          );
          if (activeNav === "playlist" && activeCollection.kind === "playlist" && activeCollection.id === playlistId) {
            setActiveCollection((prev) => ({
              ...prev,
              tracks: [...prev.tracks, track],
            }));
          }
        }
        showToast(t("playlist.toastAdded", { title: track.title, playlist: playlistName }));
      } catch (err) {
        setAudioError(String(err));
      }
    },
    [activeCollection.id, activeCollection.kind, activeNav, connection.mode, handleSelectPlaylist, playlists, showToast, t]
  );

  const handleRemoveTrackFromPlaylist = useCallback(
    async (index: number, track: Track) => {
      if (activeCollection.kind !== "playlist") return;
      const playlistId = activeCollection.id;
      try {
        if (connection.mode === "connected" && isTauriRuntime()) {
          await api.removeSongFromPlaylist(playlistId, index);
          const pls = await api.getPlaylists().catch(() => null);
          if (pls) setPlaylists(pls);
          await handleSelectPlaylist(playlistId, false);
        } else {
          setActiveCollection((prev) => ({
            ...prev,
            tracks: prev.tracks.filter((_, i) => i !== index),
          }));
          setPlaylists((prev) =>
            prev.map((p) =>
              p.id === playlistId
                ? { ...p, songCount: Math.max(0, p.songCount - 1) }
                : p
            )
          );
        }
        showToast(t("playlist.toastRemoved", { title: track.title }));
      } catch (err) {
        setAudioError(String(err));
      }
    },
    [activeCollection.id, activeCollection.kind, connection.mode, handleSelectPlaylist, showToast, t]
  );

  const handleDeletePlaylist = useCallback(
    async (playlistId: string, playlistName: string) => {
      try {
        if (connection.mode === "connected" && isTauriRuntime()) {
          await api.deletePlaylist(playlistId);
          const pls = await api.getPlaylists().catch(() =>
            playlists.filter((p) => p.id !== playlistId)
          );
          setPlaylists(pls);
        } else {
          setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
        }
        setPinnedIds((prev) => prev.filter((id) => id !== playlistId));
        navigateToSection("home");
        showToast(t("playlist.toastDeleted", { name: playlistName }));
      } catch (err) {
        setAudioError(String(err));
      }
    },
    [connection.mode, navigateToSection, playlists, showToast, t]
  );

  const handleShufflePlayCollection = () => {
    if (activeCollection.tracks.length === 0) return;
    const shuffled = [...activeCollection.tracks].sort(() => Math.random() - 0.5);
    setIsShuffled(true);
    startTrackAtIndex(shuffled, 0);
  };

  const handleStartRadio = () => {
    const pool = allSongs.length > 0 ? allSongs : MOCK_TRACKS;
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    startTrackAtIndex(shuffled, 0);
  };

  // ---- Platform Detection + Mobile HTML5 Audio / MediaSession Bridge ----
  useEffect(() => {
    if (!isTauriRuntime()) return;
    api
      .getPlatformInfo()
      .then((info) => {
        setIsMobilePlatform(info.isMobile);
        if (!localStorage.getItem(CONNECT_NAME_STORAGE_KEY)) {
          setConnectDeviceName(
            info.isMobile
              ? info.os === "ios"
                ? "LiquidSonic iPhone"
                : "LiquidSonic Android"
              : "LiquidSonic PC"
          );
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!isMobilePlatform) return;
    mobileAudio.setVolume(volume);
    mobileAudio.setCallbacks({
      onEnded: () => {
        const sess = scrobbleSessionRef.current;
        if (sess && !sess.scrobbled && connectionModeRef.current === "connected") {
          const playedMs =
            sess.accumulatedMs + (sess.activeSinceMs ? Date.now() - sess.activeSinceMs : 0);
          if (playedMs >= 5000) {
            sess.scrobbled = true;
            api.scrobble(sess.trackId, true, sess.startedAtMs).catch(() => {});
          }
        }
        handleNextRef.current(true);
      },
      onNext: () => {
        handleNextRef.current(true);
      },
      onPrevious: () => {
        handlePrevious(true);
      },
      onPlay: () => {
        mobileAudio.resume().then(() => setIsPlaying(true)).catch(() => {});
      },
      onPause: () => {
        mobileAudio.pause();
        setIsPlaying(false);
      },
      onSeek: (secs) => {
        handleSeek(secs, true);
      },
      onStatusChange: (st) => {
        setIsPlaying(st.isPlaying);
        setIsLoadingAudio(st.isLoading);
        setPositionSecs(st.positionSecs);
        if (st.durationSecs > 0) setDurationSecs(st.durationSecs);
        if (st.error) setAudioError(st.error);
      },
    });
  }, [isMobilePlatform, handlePrevious, handleSeek, volume]);

  // Keep mobile lockscreen / notification artwork updated once cover art loads
  useEffect(() => {
    if (!isMobilePlatform || !currentTrack) return;
    mobileAudio.updateMetadata(currentTrack, resolveCover(currentTrack.coverArt));
  }, [isMobilePlatform, currentTrack, coverMap]);

  // ---- LiquidSonic Connect (Spotify Connect-style PC <-> Mobile Remote Control & Handoff) ----
  const selfConnectDeviceKind: ConnectDeviceKind = isMobilePlatform ? "mobile" : "desktop";

  const broadcastConnectState = useCallback(
    (overridePosSecs?: number) => {
      if (!connectClientRef.current) return;
      const compacted = compactJamQueue(queue, queueIndex);
      const payload: ConnectRemoteState = {
        deviceId: connectDeviceIdRef.current,
        deviceName: connectDeviceNameRef.current || (isMobilePlatformRef.current ? "LiquidSonic Mobile" : "LiquidSonic PC"),
        deviceKind: isMobilePlatformRef.current ? "mobile" : "desktop",
        track: currentTrack ?? null,
        queue: compacted.queue,
        queueIndex: compacted.queueIndex,
        isPlaying,
        positionSecs: overridePosSecs ?? positionSecs,
        durationSecs: durationSecs > 0 ? durationSecs : currentTrack?.duration ?? 0,
        volume,
        isShuffled,
        repeatMode,
        sentAtMs: Date.now(),
      };
      connectClientRef.current.send({
        type: "state",
        senderId: connectDeviceIdRef.current,
        ...payload,
      });
    },
    [currentTrack, durationSecs, isPlaying, isShuffled, positionSecs, queue, queueIndex, repeatMode, volume]
  );

  const broadcastConnectStateRef = useRef(broadcastConnectState);
  broadcastConnectStateRef.current = broadcastConnectState;

  const executeIncomingConnectCommand = useCallback(
    async (cmd: ConnectCommand) => {
      switch (cmd.action) {
        case "toggle_play": {
          if (connection.mode === "connected" && isTauriRuntime()) {
            if (isMobilePlatformRef.current) {
              if (isPlaying) {
                mobileAudio.pause();
                setIsPlaying(false);
              } else {
                await mobileAudio.resume().catch(() => {});
                setIsPlaying(true);
              }
            } else {
              const st = await api.audioStatus().catch(() => null);
              if (st && st.trackId !== currentTrack?.id && queue.length > 0) {
                await startTrackAtIndex(queue, queueIndex, { forceLocal: true });
              } else if (isPlaying) {
                await api.audioPause().catch(() => {});
                setIsPlaying(false);
              } else {
                await api.audioResume().catch(() => {});
                setIsPlaying(true);
              }
            }
          } else {
            setIsPlaying((prev) => !prev);
          }
          break;
        }
        case "play": {
          if (!isPlaying) {
            if (connection.mode === "connected" && isTauriRuntime()) {
              if (isMobilePlatformRef.current) {
                await mobileAudio.resume().catch(() => {});
              } else {
                await api.audioResume().catch(() => {});
              }
            }
            setIsPlaying(true);
          }
          break;
        }
        case "pause": {
          if (isPlaying) {
            if (connection.mode === "connected" && isTauriRuntime()) {
              if (isMobilePlatformRef.current) {
                mobileAudio.pause();
              } else {
                await api.audioPause().catch(() => {});
              }
            }
            setIsPlaying(false);
          }
          break;
        }
        case "next": {
          await handleNext(true);
          break;
        }
        case "previous": {
          await handlePrevious(true);
          break;
        }
        case "seek": {
          await handleSeek(cmd.positionSecs, true);
          break;
        }
        case "set_volume": {
          await handleVolumeChange(cmd.volume, true);
          break;
        }
        case "toggle_shuffle": {
          setIsShuffled((s) => !s);
          break;
        }
        case "cycle_repeat": {
          setRepeatMode((prev) => (prev === "off" ? "all" : prev === "all" ? "one" : "off"));
          break;
        }
        case "play_queue": {
          if (cmd.tracks.length > 0) {
            const safeIdx = Math.max(0, Math.min(cmd.index, cmd.tracks.length - 1));
            await startTrackAtIndex(cmd.tracks, safeIdx, {
              forceLocal: true,
              startPositionSecs: cmd.startPositionSecs,
            });
          }
          break;
        }
        case "play_index": {
          if (cmd.index >= 0 && cmd.index < queue.length) {
            await startTrackAtIndex(queue, cmd.index, { forceLocal: true });
          }
          break;
        }
        case "add_to_queue": {
          setQueue((prev) => [...prev, cmd.track]);
          break;
        }
        case "play_next": {
          setQueue((prev) => {
            const insertAt = prev.length === 0 ? 0 : Math.min(queueIndex + 1, prev.length);
            const next = [...prev];
            next.splice(insertAt, 0, cmd.track);
            return next;
          });
          break;
        }
      }
      window.setTimeout(() => broadcastConnectStateRef.current(), 220);
    },
    [
      connection.mode,
      currentTrack?.id,
      handleNext,
      handlePrevious,
      handleSeek,
      handleVolumeChange,
      isPlaying,
      queue,
      queueIndex,
      startTrackAtIndex,
    ]
  );

  const executeIncomingConnectCommandRef = useRef(executeIncomingConnectCommand);
  executeIncomingConnectCommandRef.current = executeIncomingConnectCommand;

  const handleConnectMessage = useCallback((msg: ConnectMessage) => {
    if (msg.type === "announce") {
      if (msg.deviceId === connectDeviceIdRef.current) return;
      setConnectDevices((prev) => {
        const existing = prev.find((d) => d.deviceId === msg.deviceId);
        const updated: ConnectDeviceInfo = {
          deviceId: msg.deviceId,
          deviceName: msg.deviceName,
          deviceKind: msg.deviceKind,
          lastSeenMs: Date.now(),
          state: existing?.state ?? null,
        };
        const next = prev.filter((d) => d.deviceId !== msg.deviceId);
        return [...next, updated];
      });
      broadcastConnectStateRef.current();
    } else if (msg.type === "offline") {
      if (msg.deviceId === connectDeviceIdRef.current) return;
      setConnectDevices((prev) => prev.filter((d) => d.deviceId !== msg.deviceId));
      if (connectTargetIdRef.current === msg.deviceId) {
        setConnectTargetDeviceId(null);
      }
    } else if (msg.type === "request_state") {
      if (msg.senderId === connectDeviceIdRef.current) return;
      broadcastConnectStateRef.current();
    } else if (msg.type === "state") {
      if (msg.deviceId === connectDeviceIdRef.current) return;
      if (msg.track?.coverArt) {
        ensureCoverArtRef.current(msg.track.coverArt);
      }
      setConnectDevices((prev) => {
        const updated: ConnectDeviceInfo = {
          deviceId: msg.deviceId,
          deviceName: msg.deviceName,
          deviceKind: msg.deviceKind,
          lastSeenMs: Date.now(),
          state: {
            deviceId: msg.deviceId,
            deviceName: msg.deviceName,
            deviceKind: msg.deviceKind,
            track: msg.track,
            queue: msg.queue,
            queueIndex: msg.queueIndex,
            isPlaying: msg.isPlaying,
            positionSecs: msg.positionSecs,
            durationSecs: msg.durationSecs,
            volume: msg.volume,
            isShuffled: msg.isShuffled,
            repeatMode: msg.repeatMode,
            sentAtMs: msg.sentAtMs,
          },
        };
        const next = prev.filter((d) => d.deviceId !== msg.deviceId);
        return [...next, updated];
      });
      if (connectTargetIdRef.current === msg.deviceId) {
        const elapsed = msg.isPlaying ? Math.max(0, (Date.now() - msg.sentAtMs) / 1000) : 0;
        setRemoteLivePosSecs(
          msg.durationSecs > 0
            ? Math.min(msg.durationSecs, msg.positionSecs + elapsed)
            : msg.positionSecs + elapsed
        );
      }
    } else if (msg.type === "command") {
      if (msg.targetDeviceId !== connectDeviceIdRef.current) return;
      void executeIncomingConnectCommandRef.current(msg.payload);
    }
  }, []);

  const handleStartConnect = useCallback(
    async (inputCode?: string) => {
      const code = inputCode?.trim()
        ? normalizeConnectCode(inputCode)
        : connectCode || generateConnectCode();

      if (connectClientRef.current) {
        connectClientRef.current.disconnect();
        connectClientRef.current = null;
      }

      setConnectCode(code);
      setConnectActive(true);
      setConnectStatus("connecting");
      setConnectStatusError(null);
      setConnectDevices([]);

      try {
        localStorage.setItem(CONNECT_CODE_STORAGE_KEY, code);
        localStorage.setItem(CONNECT_ENABLED_STORAGE_KEY, "1");
      } catch {
        // ignore
      }

      const client = new ConnectClient(code, connectRelayUrl, {
        onStatusChange: (status, detail) => {
          setConnectStatus(status);
          if (detail) setConnectStatusError(detail);
        },
        onConnected: () => {
          client.send({
            type: "announce",
            deviceId: connectDeviceIdRef.current,
            deviceName: connectDeviceNameRef.current,
            deviceKind: isMobilePlatformRef.current ? "mobile" : "desktop",
            sentAtMs: Date.now(),
          });
          client.send({
            type: "request_state",
            senderId: connectDeviceIdRef.current,
            sentAtMs: Date.now(),
          });
          broadcastConnectStateRef.current();
        },
        onMessage: handleConnectMessage,
      });

      connectClientRef.current = client;
      await client.connect();
      showToast(t("connect.toastEnabled", { code }));
    },
    [connectCode, connectRelayUrl, handleConnectMessage, showToast, t]
  );

  const handleStopConnect = useCallback(() => {
    if (connectClientRef.current) {
      connectClientRef.current.send({
        type: "offline",
        deviceId: connectDeviceIdRef.current,
        sentAtMs: Date.now(),
      });
      connectClientRef.current.disconnect();
      connectClientRef.current = null;
    }
    setConnectActive(false);
    setConnectStatus("idle");
    setConnectStatusError(null);
    setConnectDevices([]);
    setConnectTargetDeviceId(null);
    try {
      localStorage.setItem(CONNECT_ENABLED_STORAGE_KEY, "0");
    } catch {
      // ignore
    }
  }, []);

  const handleRegenerateConnectCode = useCallback(() => {
    const nextCode = generateConnectCode();
    void handleStartConnect(nextCode);
  }, [handleStartConnect]);

  const handleSelectConnectTarget = useCallback(
    (deviceId: string | null) => {
      setConnectTargetDeviceId(deviceId);
      if (deviceId === null) {
        showToast(t("connect.toastReturnedLocal"));
      } else {
        const dev = connectDevicesRef.current.find((d) => d.deviceId === deviceId);
        if (dev?.state) {
          const elapsed = dev.state.isPlaying
            ? Math.max(0, (Date.now() - dev.state.sentAtMs) / 1000)
            : 0;
          setRemoteLivePosSecs(dev.state.positionSecs + elapsed);
        }
        showToast(t("connect.toastControlling", { device: dev?.deviceName ?? "PC" }));
      }
    },
    [showToast, t]
  );

  const handleConnectHandoffToLocal = useCallback(
    async (remoteDeviceId: string) => {
      const dev = connectDevicesRef.current.find((d) => d.deviceId === remoteDeviceId);
      if (!dev?.state?.track) return;
      const elapsed = dev.state.isPlaying
        ? Math.max(0, (Date.now() - dev.state.sentAtMs) / 1000)
        : 0;
      const resumePos = Math.max(0, dev.state.positionSecs + elapsed);

      connectClientRef.current?.send({
        type: "command",
        targetDeviceId: remoteDeviceId,
        senderId: connectDeviceIdRef.current,
        senderName: connectDeviceNameRef.current,
        payload: { action: "pause" },
        sentAtMs: Date.now(),
      });

      setConnectTargetDeviceId(null);
      const handoffQueue = dev.state.queue.length > 0 ? dev.state.queue : [dev.state.track];
      const handoffIdx = Math.max(0, Math.min(dev.state.queueIndex, handoffQueue.length - 1));
      await startTrackAtIndex(handoffQueue, handoffIdx, {
        forceLocal: true,
        startPositionSecs: resumePos,
      });
      showToast(t("connect.toastHandoffPulled"));
    },
    [showToast, startTrackAtIndex, t]
  );

  const handleConnectHandoffToRemote = useCallback(
    async (remoteDeviceId: string) => {
      const dev = connectDevicesRef.current.find((d) => d.deviceId === remoteDeviceId);
      if (!currentTrack || !connectClientRef.current) return;
      const compacted = compactJamQueue(queue, queueIndex);
      connectClientRef.current.send({
        type: "command",
        targetDeviceId: remoteDeviceId,
        senderId: connectDeviceIdRef.current,
        senderName: connectDeviceNameRef.current,
        payload: {
          action: "play_queue",
          tracks: compacted.queue,
          index: compacted.queueIndex,
          startPositionSecs: positionSecs,
        },
        sentAtMs: Date.now(),
      });

      // Pause local playback smoothly
      if (isPlaying) {
        if (connection.mode === "connected" && isTauriRuntime()) {
          if (isMobilePlatformRef.current) {
            mobileAudio.pause();
          } else {
            await api.audioPause().catch(() => {});
          }
        }
        setIsPlaying(false);
      }
      setConnectTargetDeviceId(remoteDeviceId);
      showToast(t("connect.toastHandoffSent", { device: dev?.deviceName ?? "PC" }));
    },
    [connection.mode, currentTrack, isPlaying, positionSecs, queue, queueIndex, showToast, t]
  );

  // Auto-reconnect LiquidSonic Connect on startup if previously enabled
  const connectAutoStartedRef = useRef(false);
  useEffect(() => {
    if (connectAutoStartedRef.current) return;
    connectAutoStartedRef.current = true;
    try {
      const enabled = localStorage.getItem(CONNECT_ENABLED_STORAGE_KEY) === "1";
      const savedCode = localStorage.getItem(CONNECT_CODE_STORAGE_KEY);
      if (enabled && savedCode) {
        void handleStartConnect(savedCode);
      }
    } catch {
      // ignore
    }
  }, [handleStartConnect]);

  // Broadcast local playback state to paired Connect devices whenever state changes + heartbeat
  useEffect(() => {
    if (!connectActive || connectStatus !== "connected") return;
    broadcastConnectState();
  }, [
    connectActive,
    connectStatus,
    currentTrack?.id,
    isPlaying,
    volume,
    isShuffled,
    repeatMode,
    queue.length,
    queueIndex,
    broadcastConnectState,
  ]);

  useEffect(() => {
    if (!connectActive || connectStatus !== "connected") return;
    const heartbeat = window.setInterval(() => {
      connectClientRef.current?.send({
        type: "announce",
        deviceId: connectDeviceIdRef.current,
        deviceName: connectDeviceNameRef.current,
        deviceKind: isMobilePlatformRef.current ? "mobile" : "desktop",
        sentAtMs: Date.now(),
      });
      broadcastConnectStateRef.current();
      const cutoff = Date.now() - 40_000;
      setConnectDevices((prev) => prev.filter((d) => d.lastSeenMs >= cutoff));
    }, 10_000);
    return () => window.clearInterval(heartbeat);
  }, [connectActive, connectStatus]);

  // Smoothly tick remote device progress bar while controlling PC
  const activeRemoteDevice = useMemo(
    () => connectDevices.find((d) => d.deviceId === connectTargetDeviceId) ?? null,
    [connectDevices, connectTargetDeviceId]
  );
  const activeRemoteState = activeRemoteDevice?.state ?? null;

  useEffect(() => {
    if (!activeRemoteState) return;
    const elapsed = activeRemoteState.isPlaying
      ? Math.max(0, (Date.now() - activeRemoteState.sentAtMs) / 1000)
      : 0;
    const initial =
      activeRemoteState.durationSecs > 0
        ? Math.min(activeRemoteState.durationSecs, activeRemoteState.positionSecs + elapsed)
        : activeRemoteState.positionSecs + elapsed;
    setRemoteLivePosSecs(initial);

    if (!activeRemoteState.isPlaying) return;
    const tick = window.setInterval(() => {
      setRemoteLivePosSecs((prev) => {
        const next = prev + 0.5;
        return activeRemoteState.durationSecs > 0
          ? Math.min(activeRemoteState.durationSecs, next)
          : next;
      });
    }, 500);
    return () => window.clearInterval(tick);
  }, [activeRemoteState]);

  // Effective player display state (shows live PC playback when controlling PC via Connect!)
  const displayTrack = activeRemoteState ? activeRemoteState.track : currentTrack;
  const displayIsPlaying = activeRemoteState ? activeRemoteState.isPlaying : isPlaying;
  const displayPositionSecs = activeRemoteState ? remoteLivePosSecs : positionSecs;
  const displayDurationSecs = activeRemoteState ? activeRemoteState.durationSecs : durationSecs;
  const displayVolume = activeRemoteState ? activeRemoteState.volume : volume;
  const displayIsShuffled = activeRemoteState ? activeRemoteState.isShuffled : isShuffled;
  const displayRepeatMode = activeRemoteState ? activeRemoteState.repeatMode : repeatMode;
  const displayQueue = activeRemoteState ? activeRemoteState.queue : queue;
  const displayQueueIndex = activeRemoteState ? activeRemoteState.queueIndex : queueIndex;
  const connectControllingName = activeRemoteDevice ? activeRemoteDevice.deviceName : null;

  const handleToggleShuffle = () => {
    if (connectTargetIdRef.current && connectClientRef.current) {
      connectClientRef.current.send({
        type: "command",
        targetDeviceId: connectTargetIdRef.current,
        senderId: connectDeviceIdRef.current,
        senderName: connectDeviceNameRef.current,
        payload: { action: "toggle_shuffle" },
        sentAtMs: Date.now(),
      });
      return;
    }
    setIsShuffled((s) => !s);
  };

  const cycleRepeat = () => {
    if (connectTargetIdRef.current && connectClientRef.current) {
      connectClientRef.current.send({
        type: "command",
        targetDeviceId: connectTargetIdRef.current,
        senderId: connectDeviceIdRef.current,
        senderName: connectDeviceNameRef.current,
        payload: { action: "cycle_repeat" },
        sentAtMs: Date.now(),
      });
      return;
    }
    setRepeatMode((prev) => (prev === "off" ? "all" : prev === "all" ? "one" : "off"));
  };

  const toggleDrawer = (drawer: "queue" | "lyrics") => {
    setShowJamDrawer(false);
    setShowConnectDrawer(false);
    setActiveDrawer((prev) => (prev === drawer ? null : drawer));
  };

  const renderAlbumGrid = (title: string, items: AlbumSummary[]) => (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold tracking-tight text-white">{title}</h2>
        <span className="text-xs text-white/50">
          {t("sidebar.albumCount", { count: items.length })}
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {items.map((album) => {
          const cover = resolveCover(album.coverArt);
          return (
            <button
              key={album.id}
              onClick={() => handleSelectAlbum(album)}
              className="glass-card group flex flex-col gap-2.5 rounded-2xl p-3 text-left hover:bg-white/12 transition"
            >
              <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-white/15 bg-white/10">
                {cover ? (
                  <img
                    src={cover}
                    alt={album.name}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Disc3 className="h-10 w-10 text-white/40" />
                  </div>
                )}
                <div className="absolute bottom-2 right-2 flex h-9 w-9 translate-y-1 items-center justify-center rounded-full bg-white text-[#0b0916] opacity-0 shadow-lg transition group-hover:translate-y-0 group-hover:opacity-100">
                  <Play className="h-4 w-4 fill-current translate-x-[1px]" />
                </div>
              </div>
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold text-white">{album.name}</div>
                <div className="truncate text-[11.5px] text-white/55">
                  {album.artist}
                  {album.year ? ` • ${album.year}` : ""}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden text-white">
      {/* Dynamic Liquid Glass Ambient Radial Background (zero-cost pure radial gradients) */}
      <div className="liquid-ambient-bg" aria-hidden="true" />

      {/* Custom Frameless Titlebar */}
      <Titlebar
        connection={connection}
        discordStatus={discordStatus}
        isRefreshing={isRefreshing}
        isMobile={isMobilePlatform}
        connectActive={connectActive}
        connectControllingName={connectControllingName}
        jamActive={jamRole !== null}
        jamMemberCount={jamMembers.length}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onGoBack={handleGoBack}
        onGoForward={handleGoForward}
        onRefresh={handleRefreshLibrary}
        onToggleConnect={() => {
          setActiveDrawer(null);
          setShowJamDrawer(false);
          setShowConnectDrawer((prev) => !prev);
        }}
        onToggleJam={() => {
          setActiveDrawer(null);
          setShowConnectDrawer(false);
          setShowJamDrawer((prev) => !prev);
        }}
        onOpenShortcuts={() => setShowShortcutsModal(true)}
        onOpenLogin={handleOpenSettings}
      />

      {/* Subtle Liquid Glass Toast Notification */}
      {toastMessage && (
        <div className="glass-floating pointer-events-none fixed right-5 top-14 z-50 rounded-full px-4 py-1.5 text-xs font-medium text-white/95">
          {toastMessage}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          activeNav={activeNav}
          selectedPlaylistId={selectedPlaylistId}
          playlists={playlists}
          pinnedIds={pinnedIds}
          coverMap={coverMap}
          searchQuery={searchQuery}
          searchInputRef={searchInputRef}
          connection={connection}
          onSearchChange={handleSearchChange}
          onSelectNav={(nav) => navigateToSection(nav)}
          onSelectPlaylist={(id) => handleSelectPlaylist(id)}
          onCreatePlaylist={() => openCreatePlaylistModal(null)}
          onOpenLogin={() => handleOpenSettings("server")}
        />

        {/* Right Main Workspace (Content + Floating Player centered inside main area) */}
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Scrollable Content Viewport */}
          <main className="relative flex-1 overflow-y-auto px-4 pt-4 pb-40 md:px-7 md:pt-6 md:pb-28">
          {audioError && (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-rose-400/30 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-100 backdrop-blur-md">
              <span>{audioError}</span>
              <button
                onClick={() => setAudioError(null)}
                className="ml-3 rounded-md bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20"
              >
                {t("common.close")}
              </button>
            </div>
          )}

          {(activeNav === "playlist" || activeNav === "album") && (
            <div>
              <PlaylistHero
                collection={activeCollection}
                resolvedCover={resolveCover(activeCollection.coverArt)}
                isPinned={pinnedIds.includes(activeCollection.id)}
                justAddedToQueue={justAddedToQueue}
                onPlayAll={() => startTrackAtIndex(activeCollection.tracks, 0)}
                onShufflePlay={handleShufflePlayCollection}
                onAddAllToQueue={handleAddCollectionToQueue}
                onTogglePin={
                  activeCollection.kind === "playlist"
                    ? () => handleTogglePin(activeCollection.id)
                    : undefined
                }
                onDeletePlaylist={
                  activeCollection.kind === "playlist"
                    ? () => handleDeletePlaylist(activeCollection.id, activeCollection.title)
                    : undefined
                }
              />
              <TrackTable
                tracks={activeCollection.tracks}
                playlists={playlists}
                currentTrackId={currentTrack?.id}
                isPlaying={isPlaying}
                coverMap={coverMap}
                onPlayTrack={(_track, idx) => startTrackAtIndex(activeCollection.tracks, idx)}
                onPlayNext={handlePlayNext}
                onAddToQueue={handleAddToQueue}
                onAddToPlaylist={handleAddTrackToPlaylist}
                onCreatePlaylistWithTrack={(track) => openCreatePlaylistModal(track)}
                onRemoveFromPlaylist={
                  activeCollection.kind === "playlist" ? handleRemoveTrackFromPlaylist : undefined
                }
              />
            </div>
          )}

          {activeNav === "home" && (
            <div className="flex flex-col gap-8">
              <div className="glass-card relative overflow-hidden rounded-3xl p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-violet-200">
                      <Sparkles className="h-3 w-3" />
                      <span>{t("home.badge")}</span>
                    </div>
                    <h2 className="text-2xl font-bold tracking-tight">
                      {t("home.welcome", {
                        name:
                          connection.mode === "demo"
                            ? t("common.demoListener")
                            : connection.username,
                      })}
                    </h2>
                    <p className="mt-1 text-xs text-white/65">{t("home.subtitle")}</p>
                  </div>
                  <button
                    onClick={handleStartRadio}
                    className="flex shrink-0 items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-[#0c0a18] shadow-lg hover:bg-white/90 transition"
                  >
                    <Radio className="h-3.5 w-3.5" />
                    <span>{t("home.quickShuffle")}</span>
                  </button>
                </div>
              </div>

              {renderAlbumGrid(t("home.recentlyAddedAlbums"), sortedAlbums.slice(0, 10))}
              {recentPlayedAlbums.length > 0 &&
                renderAlbumGrid(t("home.recentlyPlayedAlbums"), recentPlayedAlbums.slice(0, 10))}
            </div>
          )}

          {activeNav === "explore" && (
            <div className="flex flex-col gap-8">
              <div>
                <h2 className="mb-4 text-2xl font-bold tracking-tight">{t("sidebar.explore")}</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {playlists.map((pl) => {
                    const cover = resolveCover(pl.coverArt);
                    return (
                      <button
                        key={pl.id}
                        onClick={() => handleSelectPlaylist(pl.id)}
                        className="glass-card group flex flex-col gap-3 rounded-2xl p-3.5 text-left hover:bg-white/12 transition"
                      >
                        <div className="aspect-square w-full overflow-hidden rounded-xl border border-white/15 bg-white/10">
                          {cover ? (
                            <img
                              src={cover}
                              alt={pl.name}
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center">
                              <Music2 className="h-10 w-10 text-white/40" />
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="truncate text-sm font-semibold text-white">{pl.name}</div>
                          <div className="line-clamp-2 mt-0.5 text-[11.5px] text-white/55">
                            {pl.comment ?? t("sidebar.songCount", { count: pl.songCount })}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
              {renderAlbumGrid(t("explore.featuredAlbums"), sortedAlbums.slice(0, 20))}
            </div>
          )}

          {activeNav === "radio" && (
            <div className="flex flex-col gap-6">
              <div className="glass-card flex flex-col items-start gap-4 rounded-3xl p-8">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-400 to-fuchsia-600 shadow-lg">
                  <Radio className="h-7 w-7 text-white" />
                </div>
                <div>
                  <h2 className="text-2xl font-bold">{t("radio.title")}</h2>
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-white/65">
                    {t("radio.subtitle")}
                  </p>
                </div>
                <button
                  onClick={handleStartRadio}
                  className="flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-xs font-bold text-[#0c0a18] hover:bg-white/90 transition"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>{t("radio.startButton")}</span>
                </button>
              </div>
              <TrackTable
                tracks={sortedSongs.slice(0, 80)}
                playlists={playlists}
                currentTrackId={currentTrack?.id}
                isPlaying={isPlaying}
                coverMap={coverMap}
                onPlayTrack={(_track, idx) => startTrackAtIndex(sortedSongs, idx)}
                onPlayNext={handlePlayNext}
                onAddToQueue={handleAddToQueue}
                onAddToPlaylist={handleAddTrackToPlaylist}
                onCreatePlaylistWithTrack={(track) => openCreatePlaylistModal(track)}
              />
            </div>
          )}

          {(activeNav === "recent" || activeNav === "albums") && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {activeNav === "recent" ? t("sidebar.recentlyAdded") : t("sidebar.albums")}
                  </h2>
                  <p className="text-xs text-white/50">
                    {t("library.totalAlbums", { count: albums.length })}
                  </p>
                </div>

                {activeNav === "albums" && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/12 bg-white/[0.06] p-1">
                    <ArrowUpDown className="ml-2 mr-1 h-3.5 w-3.5 text-white/45" />
                    {(
                      [
                        { key: "newest", label: t("sort.newest") },
                        { key: "name", label: t("sort.az") },
                        { key: "artist", label: t("sort.artist") },
                        { key: "year", label: t("sort.year") },
                      ] as { key: AlbumSortKey; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        onClick={() => setAlbumSort(opt.key)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                          albumSort === opt.key
                            ? "bg-white/18 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
                            : "text-white/60 hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {(() => {
                const list =
                  activeNav === "recent"
                    ? [...albums].sort((a, b) => (b.created ?? "").localeCompare(a.created ?? ""))
                    : sortedAlbums;
                const sliced = list.slice(0, visibleAlbumsCount);
                return (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                      {sliced.map((album) => {
                        const cover = resolveCover(album.coverArt);
                        return (
                          <button
                            key={album.id}
                            onClick={() => handleSelectAlbum(album)}
                            className="glass-card group flex flex-col gap-2.5 rounded-2xl p-3 text-left hover:bg-white/12 transition"
                          >
                            <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-white/15 bg-white/10">
                              {cover ? (
                                <img
                                  src={cover}
                                  alt={album.name}
                                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center">
                                  <Disc3 className="h-10 w-10 text-white/40" />
                                </div>
                              )}
                              <div className="absolute bottom-2 right-2 flex h-9 w-9 translate-y-1 items-center justify-center rounded-full bg-white text-[#0b0916] opacity-0 shadow-lg transition group-hover:translate-y-0 group-hover:opacity-100">
                                <Play className="h-4 w-4 fill-current translate-x-[1px]" />
                              </div>
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-semibold text-white">
                                {album.name}
                              </div>
                              <div className="truncate text-[11.5px] text-white/55">
                                {album.artist}
                                {album.year ? ` • ${album.year}` : ""}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {list.length > visibleAlbumsCount && (
                      <div className="flex items-center justify-center gap-3 pt-2">
                        <button
                          onClick={() => setVisibleAlbumsCount((c) => c + 50)}
                          className="glass-pill rounded-full px-5 py-2 text-xs font-semibold text-white"
                        >
                          {t("library.showMoreAlbums", {
                            remaining: list.length - visibleAlbumsCount,
                          })}
                        </button>
                        <button
                          onClick={() => setVisibleAlbumsCount(list.length)}
                          className="rounded-full border border-white/12 px-4 py-2 text-xs font-medium text-white/70 hover:bg-white/10 hover:text-white transition"
                        >
                          {t("library.showAll")}
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {activeNav === "artists" && (
            <div className="flex flex-col gap-5">
              {selectedArtist ? (
                <>
                  <div className="flex items-center gap-4">
                    <button
                      onClick={() => setSelectedArtist(null)}
                      className="glass-pill flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white"
                      title={t("library.backToArtists")}
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    {(() => {
                      const artistCover =
                        resolveCover(selectedArtist.artist.coverArt) ??
                        resolveCover(selectedArtist.albums[0]?.coverArt);
                      return (
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-white/20 bg-white/10 shadow-lg">
                          {artistCover ? (
                            <img
                              src={artistCover}
                              alt={selectedArtist.artist.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center">
                              <Mic2 className="h-7 w-7 text-white/45" />
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    <div>
                      <h2 className="text-2xl font-bold tracking-tight">
                        {selectedArtist.artist.name}
                      </h2>
                      <p className="text-xs text-white/55">
                        {t("sidebar.albumCount", { count: selectedArtist.albums.length })}
                      </p>
                    </div>
                  </div>
                  {renderAlbumGrid(t("common.albums"), selectedArtist.albums)}
                  {(() => {
                    const artistNameLower = selectedArtist.artist.name.toLowerCase();
                    const artistSongs = allSongs.filter(
                      (s) => s.artist.toLowerCase() === artistNameLower
                    );
                    if (artistSongs.length === 0) return null;
                    return (
                      <div>
                        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-white/55">
                          {t("common.songs")}
                        </h3>
                        <TrackTable
                          tracks={artistSongs}
                          playlists={playlists}
                          currentTrackId={currentTrack?.id}
                          isPlaying={isPlaying}
                          coverMap={coverMap}
                          onPlayTrack={(_track, idx) => startTrackAtIndex(artistSongs, idx)}
                          onPlayNext={handlePlayNext}
                          onAddToQueue={handleAddToQueue}
                          onAddToPlaylist={handleAddTrackToPlaylist}
                          onCreatePlaylistWithTrack={(track) => openCreatePlaylistModal(track)}
                        />
                      </div>
                    );
                  })()}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <h2 className="text-2xl font-bold tracking-tight">{t("sidebar.artists")}</h2>
                    <span className="text-xs text-white/50">
                      {t("library.artistCount", { count: artists.length })}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                    {artists.map((artist) => {
                      const cover = resolveCover(artist.coverArt);
                      return (
                        <button
                          key={artist.id}
                          onClick={() => handleSelectArtist(artist)}
                          className="glass-card flex flex-col items-center gap-3 rounded-2xl p-4 text-center hover:bg-white/15 transition"
                        >
                          <div className="h-24 w-24 overflow-hidden rounded-full border border-white/20 bg-white/10 shadow-lg">
                            {cover ? (
                              <img
                                src={cover}
                                alt={artist.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Mic2 className="h-8 w-8 text-white/45" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 w-full">
                            <div className="truncate text-sm font-semibold text-white">
                              {artist.name}
                            </div>
                            <div className="text-[11px] text-white/50">
                              {t("sidebar.albumCount", { count: artist.albumCount })}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {activeNav === "songs" && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">{t("sidebar.songs")}</h2>
                  <p className="text-xs text-white/50">
                    {t("library.totalSongs", { count: sortedSongs.length })}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-white/12 bg-white/[0.06] p-1">
                    <ArrowUpDown className="ml-2 mr-1 h-3.5 w-3.5 text-white/45" />
                    {(
                      [
                        { key: "newest", label: t("sort.newest") },
                        { key: "title", label: t("sort.songAz") },
                        { key: "artist", label: t("sort.artist") },
                        { key: "album", label: t("sort.album") },
                        { key: "duration", label: t("sort.duration") },
                      ] as { key: SongSortKey; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        onClick={() => setSongSort(opt.key)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                          songSort === opt.key
                            ? "bg-white/18 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
                            : "text-white/60 hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={() => startTrackAtIndex(sortedSongs, 0)}
                    className="glass-pill flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>{t("library.playAll")}</span>
                  </button>
                </div>
              </div>

              <TrackTable
                tracks={sortedSongs.slice(0, visibleSongsCount)}
                playlists={playlists}
                currentTrackId={currentTrack?.id}
                isPlaying={isPlaying}
                coverMap={coverMap}
                showAddedDate={songSort === "newest"}
                onPlayTrack={(_track, idx) => startTrackAtIndex(sortedSongs, idx)}
                onPlayNext={handlePlayNext}
                onAddToQueue={handleAddToQueue}
                onAddToPlaylist={handleAddTrackToPlaylist}
                onCreatePlaylistWithTrack={(track) => openCreatePlaylistModal(track)}
              />

              {sortedSongs.length > visibleSongsCount && (
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    onClick={() => setVisibleSongsCount((c) => c + 120)}
                    className="glass-pill rounded-full px-5 py-2 text-xs font-semibold text-white"
                  >
                    {t("library.showMoreSongs", {
                      remaining: sortedSongs.length - visibleSongsCount,
                    })}
                  </button>
                  <button
                    onClick={() => setVisibleSongsCount(sortedSongs.length)}
                    className="rounded-full border border-white/12 px-4 py-2 text-xs font-medium text-white/70 hover:bg-white/10 hover:text-white transition"
                  >
                    {t("library.showAll")}
                  </button>
                </div>
              )}
            </div>
          )}

          {activeNav === "search" && (
            <div className="flex flex-col gap-6">
              {/* Mobile Inline Search Box (< md) */}
              <div className="relative md:hidden">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
                <input
                  ref={mobileSearchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder={t("sidebar.searchPlaceholder")}
                  className="w-full rounded-2xl border border-white/15 bg-white/[0.08] py-2.5 pl-10 pr-4 text-sm text-white placeholder-white/45 outline-none focus:border-white/30"
                />
              </div>

              {searchQuery.trim() && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Search className="h-5 w-5 text-white/60" />
                    <h2 className="text-xl md:text-2xl font-bold tracking-tight">
                      {t("search.resultsFor", { query: searchQuery })}
                    </h2>
                  </div>
                </div>
              )}

              {/* Compact Local Lyrics Index Status & Controls (Connected Navidrome Mode) */}
              {connection.mode === "connected" && isTauriRuntime() && allSongs.length > 0 && (
                <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5 text-xs text-white/75">
                    {lyricsIndexStatus?.isIndexing ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-violet-300" />
                    ) : (
                      <MessageSquareQuote className="h-4 w-4 shrink-0 text-violet-300" />
                    )}
                    <div className="min-w-0">
                      <div className="truncate font-medium text-white/90">
                        {lyricsIndexStatus?.isIndexing
                          ? t("search.lyricsIndexing", {
                              processed: lyricsIndexStatus.processedInRun,
                              pending: lyricsIndexStatus.pendingInRun,
                              withLyrics: lyricsIndexStatus.songsWithLyrics,
                            })
                          : lyricsIndexStatus && lyricsIndexStatus.indexedSongs > 0
                            ? t("search.lyricsIndexReady", {
                                withLyrics: lyricsIndexStatus.songsWithLyrics,
                                indexed: lyricsIndexStatus.indexedSongs,
                                total: Math.max(allSongs.length, lyricsIndexStatus.totalSongs),
                              })
                            : t("search.noLyricIndexHint")}
                      </div>
                      {lyricsIndexStatus?.isIndexing && lyricsIndexStatus.pendingInRun > 0 && (
                        <div className="mt-1.5 h-1.5 w-48 max-w-full overflow-hidden rounded-full bg-white/15">
                          <div
                            className="h-full rounded-full bg-violet-400 transition-[width] duration-300"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.round(
                                  (lyricsIndexStatus.processedInRun /
                                    Math.max(1, lyricsIndexStatus.pendingInRun)) *
                                    100
                                )
                              )}%`,
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {lyricsIndexStatus?.isIndexing ? (
                      <button
                        onClick={() => void stopLyricsIndexing()}
                        className="flex items-center gap-1.5 rounded-full border border-rose-400/35 bg-rose-500/15 px-3 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25 transition"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        <span>{t("search.stopIndexing")}</span>
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => void startLyricsIndexing(false, false)}
                          className="glass-pill rounded-full px-3 py-1.5 text-[11px] font-semibold text-white"
                        >
                          {t("search.indexNavidrome")}
                        </button>
                        <button
                          onClick={() => void startLyricsIndexing(true, false)}
                          className="rounded-full border border-violet-300/30 bg-violet-500/15 px-3 py-1.5 text-[11px] font-semibold text-violet-100 hover:bg-violet-500/25 transition"
                        >
                          {t("search.indexWithLrclib")}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Matched in Lyrics Section */}
              {resolvedLyricHits.length > 0 && (
                <div>
                  <div className="mb-3 flex items-center gap-2">
                    <MessageSquareQuote className="h-4 w-4 text-violet-300" />
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-white/65">
                      {t("search.matchedInLyrics")} ({resolvedLyricHits.length})
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {resolvedLyricHits.map(({ hit, track }, idx) => {
                      const cover = resolveCover(track.coverArt);
                      const badge = formatAudioBadge(track.suffix, track.bitRate);
                      const isCurrent = currentTrack?.id === track.id;
                      const jumpSecs =
                        typeof hit.startMs === "number" ? Math.max(0, hit.startMs / 1000 - 0.4) : 0;
                      const hitTracks = resolvedLyricHits.map((x) => x.track);

                      return (
                        <button
                          key={`${hit.songId}-${idx}`}
                          onClick={() =>
                            startTrackAtIndex(hitTracks, idx, {
                              startPositionSecs: jumpSecs > 0 ? jumpSecs : undefined,
                            })
                          }
                          className={`group flex items-start gap-3.5 rounded-2xl border p-3.5 text-left transition ${
                            isCurrent
                              ? "glass-active-row border-white/25"
                              : "glass-card hover:bg-white/10"
                          }`}
                        >
                          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-white/10">
                            {cover ? (
                              <img
                                src={cover}
                                alt={track.title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Music2 className="h-5 w-5 text-white/45" />
                              </div>
                            )}
                            <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 group-hover:opacity-100 transition">
                              <Play className="h-5 w-5 fill-white text-white translate-x-[1px]" />
                            </div>
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate text-sm font-semibold text-white">
                                  {track.title}
                                </span>
                                {badge && (
                                  <span className="shrink-0 rounded border border-white/15 bg-white/10 px-1.5 py-[1px] text-[9.5px] font-semibold text-white/75">
                                    {badge}
                                  </span>
                                )}
                              </div>
                              {typeof hit.startMs === "number" && (
                                <span
                                  title={t("search.jumpToLine", {
                                    time: formatTime(hit.startMs / 1000),
                                  })}
                                  className="shrink-0 inline-flex items-center gap-1 rounded-full border border-violet-300/35 bg-violet-500/20 px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-violet-100"
                                >
                                  <Play className="h-2.5 w-2.5 fill-current" />
                                  {formatTime(hit.startMs / 1000)}
                                </span>
                              )}
                            </div>

                            <div className="truncate text-xs text-white/55">
                              {track.artist}
                              {track.album ? ` — ${track.album}` : ""}
                            </div>

                            <div className="mt-2 rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs leading-relaxed">
                              {hit.prevLine && (
                                <div className="truncate text-[11px] text-white/35">
                                  {hit.prevLine}
                                </div>
                              )}
                              <div className="font-semibold text-white">“{hit.matchedLine}”</div>
                              {hit.nextLine && (
                                <div className="truncate text-[11px] text-white/45">
                                  {hit.nextLine}
                                </div>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {searchResults && searchResults.albums.length > 0 && (
                renderAlbumGrid(t("common.albums"), searchResults.albums)
              )}

              {(!searchResults ||
                searchResults.songs.length > 0 ||
                (searchResults.albums.length === 0 &&
                  searchResults.artists.length === 0 &&
                  resolvedLyricHits.length === 0)) && (
                <div>
                  <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-white/55">
                    {t("common.songs")}
                  </h3>
                  <TrackTable
                    tracks={searchResults?.songs ?? []}
                    playlists={playlists}
                    currentTrackId={currentTrack?.id}
                    isPlaying={isPlaying}
                    coverMap={coverMap}
                    onPlayTrack={(_track, idx) =>
                      startTrackAtIndex(searchResults?.songs ?? [], idx)
                    }
                    onPlayNext={handlePlayNext}
                    onAddToQueue={handleAddToQueue}
                    onAddToPlaylist={handleAddTrackToPlaylist}
                    onCreatePlaylistWithTrack={(track) => openCreatePlaylistModal(track)}
                  />
                </div>
              )}

              {searchResults && searchResults.artists.length > 0 && (
                <div>
                  <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-white/55">
                    {t("sidebar.artists")}
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                    {searchResults.artists.map((artist) => {
                      const fallbackAlbum =
                        searchResults.albums.find(
                          (a) => a.artist.toLowerCase() === artist.name.toLowerCase()
                        ) ??
                        albums.find((a) => a.artist.toLowerCase() === artist.name.toLowerCase());
                      const cover =
                        resolveCover(artist.coverArt) ?? resolveCover(fallbackAlbum?.coverArt);

                      return (
                        <button
                          key={artist.id}
                          onClick={() => handleSelectArtist(artist)}
                          className="glass-card flex flex-col items-center gap-3 rounded-2xl p-4 text-center hover:bg-white/15 transition"
                        >
                          <div className="h-24 w-24 overflow-hidden rounded-full border border-white/20 bg-white/10 shadow-lg">
                            {cover ? (
                              <img
                                src={cover}
                                alt={artist.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Mic2 className="h-8 w-8 text-white/45" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 w-full">
                            <div className="truncate text-sm font-semibold text-white">
                              {artist.name}
                            </div>
                            <div className="text-[11px] text-white/50">
                              {t("sidebar.albumCount", { count: artist.albumCount })}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
          </main>

          {/* Subtle bottom ambient tint so album covers still refract vibrantly through the Liquid Glass pill */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-16 bg-gradient-to-t from-[#080612]/35 to-transparent"
          />

          {/* Floating Liquid Glass Bottom Player Capsule (centered in main pane, never overlaps Sidebar) */}
          <FloatingPlayer
            currentTrack={displayTrack}
            resolvedCover={resolveCover(displayTrack?.coverArt)}
            isPlaying={displayIsPlaying}
            isLoading={activeRemoteState ? false : isLoadingAudio}
            positionSecs={displayPositionSecs}
            durationSecs={displayDurationSecs}
            volume={displayVolume}
            isShuffled={displayIsShuffled}
            repeatMode={displayRepeatMode}
            activeDrawer={activeDrawer}
            connectActive={connectActive}
            connectControllingName={connectControllingName}
            onToggleConnect={() => {
              setActiveDrawer(null);
              setShowJamDrawer(false);
              setShowConnectDrawer((prev) => !prev);
            }}
            onReturnLocalConnect={() => handleSelectConnectTarget(null)}
            onTogglePlay={handleTogglePlay}
            onNext={() => handleNext()}
            onPrevious={() => handlePrevious()}
            onSeek={(secs) => handleSeek(secs)}
            onVolumeChange={(v) => handleVolumeChange(v)}
            onToggleShuffle={handleToggleShuffle}
            onCycleRepeat={cycleRepeat}
            onToggleDrawer={toggleDrawer}
            onOpenFullscreen={() => {
              setActiveDrawer(null);
              setIsFullscreenPlayer(true);
            }}
          />
        </div>
      </div>

      {/* Mobile Bottom Navigation Bar (< md) */}
      <MobileNavBar
        activeNav={activeNav}
        playlists={playlists}
        connectActive={connectActive}
        connectControlling={Boolean(connectControllingName)}
        onSelectNav={(nav) => navigateToSection(nav)}
        onSelectPlaylist={(id) => handleSelectPlaylist(id)}
        onCreatePlaylist={() => openCreatePlaylistModal(null)}
        onOpenConnect={() => {
          setActiveDrawer(null);
          setShowJamDrawer(false);
          setShowConnectDrawer(true);
        }}
        onOpenSettings={() => handleOpenSettings("server")}
        onFocusSearch={() => {
          window.setTimeout(() => mobileSearchInputRef.current?.focus(), 60);
        }}
      />

      {/* Apple Music-Style Fullscreen Now Playing + Synced Lyrics */}
      <FullscreenPlayer
        isOpen={isFullscreenPlayer}
        isMobile={isMobilePlatform}
        currentTrack={displayTrack}
        resolvedCover={resolveCover(displayTrack?.coverArt)}
        isPlaying={displayIsPlaying}
        isLoading={activeRemoteState ? false : isLoadingAudio}
        positionSecs={displayPositionSecs}
        durationSecs={displayDurationSecs}
        volume={displayVolume}
        isShuffled={displayIsShuffled}
        repeatMode={displayRepeatMode}
        structuredLyrics={structuredLyrics}
        loadingLyrics={loadingLyrics}
        onClose={() => setIsFullscreenPlayer(false)}
        onTogglePlay={handleTogglePlay}
        onNext={() => handleNext()}
        onPrevious={() => handlePrevious()}
        onSeek={(secs) => handleSeek(secs)}
        onVolumeChange={(v) => handleVolumeChange(v)}
        onToggleShuffle={handleToggleShuffle}
        onCycleRepeat={cycleRepeat}
      />

      {/* Queue / Lyrics Side Drawer */}
      <QueueLyricsDrawer
        mode={activeDrawer}
        currentTrack={displayTrack}
        queue={displayQueue}
        queueIndex={displayQueueIndex}
        lyrics={lyrics}
        loadingLyrics={loadingLyrics}
        coverMap={coverMap}
        onClose={() => setActiveDrawer(null)}
        onPlayFromQueue={(idx) => {
          if (connectTargetIdRef.current && connectClientRef.current) {
            connectClientRef.current.send({
              type: "command",
              targetDeviceId: connectTargetIdRef.current,
              senderId: connectDeviceIdRef.current,
              senderName: connectDeviceNameRef.current,
              payload: { action: "play_index", index: idx },
              sentAtMs: Date.now(),
            });
            return;
          }
          void startTrackAtIndex(queue, idx);
        }}
        onRemoveFromQueue={(idx) => {
          setQueue((prev) => prev.filter((_, i) => i !== idx));
          if (idx < queueIndex) {
            setQueueIndex((i) => Math.max(0, i - 1));
          }
        }}
      />

      {/* LiquidSonic Connect (PC <-> Mobile Remote Control) Drawer */}
      <ConnectDrawer
        isOpen={showConnectDrawer}
        onClose={() => setShowConnectDrawer(false)}
        isActive={connectActive}
        status={connectStatus}
        statusError={connectStatusError}
        connectCode={connectCode}
        deviceName={connectDeviceName}
        selfDeviceKind={selfConnectDeviceKind}
        remoteDevices={connectDevices}
        activeTargetDeviceId={connectTargetDeviceId}
        relayUrl={connectRelayUrl}
        onChangeRelayUrl={(url) => {
          setConnectRelayUrl(url);
          try {
            localStorage.setItem(CONNECT_RELAY_STORAGE_KEY, url);
          } catch {
            // ignore
          }
        }}
        onChangeDeviceName={(name) => {
          setConnectDeviceName(name);
          try {
            localStorage.setItem(CONNECT_NAME_STORAGE_KEY, name);
          } catch {
            // ignore
          }
        }}
        onStartConnect={(code) => void handleStartConnect(code)}
        onStopConnect={handleStopConnect}
        onRegenerateCode={handleRegenerateConnectCode}
        onSelectTargetDevice={handleSelectConnectTarget}
        onHandoffToLocal={(devId) => void handleConnectHandoffToLocal(devId)}
        onHandoffToRemote={(devId) => void handleConnectHandoffToRemote(devId)}
      />

      {/* LiquidSonic Jam (Listen Together) Drawer */}
      <JamDrawer
        isOpen={showJamDrawer}
        active={jamRole !== null}
        role={jamRole}
        roomCode={jamRoomCode}
        status={jamStatus}
        statusError={jamStatusError}
        members={jamMembers}
        selfClientId={selfClientIdRef.current}
        allowGuestControl={jamAllowGuestControl}
        relayUrl={jamRelayUrl}
        onClose={() => setShowJamDrawer(false)}
        onStartJam={handleStartJam}
        onJoinJam={handleJoinJam}
        onLeaveJam={handleLeaveJam}
        onResync={handleResyncJam}
        onToggleAllowGuestControl={setJamAllowGuestControl}
        onRelayUrlChange={handleJamRelayUrlChange}
      />

      {/* Create New Playlist Modal */}
      <CreatePlaylistModal
        isOpen={showCreatePlaylistModal}
        initialTrack={createPlaylistInitialTrack}
        onClose={() => setShowCreatePlaylistModal(false)}
        onCreate={handleCreatePlaylist}
      />

      {/* Keyboard & Mouse Shortcuts Cheatsheet Modal */}
      <ShortcutsModal
        isOpen={showShortcutsModal}
        onClose={() => setShowShortcutsModal(false)}
      />

      {/* First-Launch / Server Switch & Discord RPC Liquid Glass Modal */}
      <LoginModal
        isOpen={showLoginModal}
        initialTab={loginModalTab}
        connection={connection}
        discordSettings={discordSettings}
        discordStatus={discordStatus}
        canClose={true}
        onClose={() => setShowLoginModal(false)}
        onConnect={handleConnectServer}
        onUseDemo={handleUseDemo}
        onDisconnect={handleDisconnect}
        onSaveDiscord={handleSaveDiscordSettings}
      />
    </div>
  );
}
