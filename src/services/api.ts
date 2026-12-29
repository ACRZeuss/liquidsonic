import { invoke } from "@tauri-apps/api/core";
import type {
  AlbumDetail,
  AlbumSummary,
  ArtistSummary,
  DiscordPresencePayload,
  DiscordRpcStatus,
  LyricSearchHit,
  LyricsIndexStatus,
  PingResult,
  PlaybackStatus,
  PlaylistDetail,
  PlaylistSummary,
  SavedServerInfo,
  SearchResults,
  StructuredLyrics,
  Track,
} from "../types/music";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export const api = {
  connectServer(
    serverUrl: string,
    username: string,
    password: string,
    remember = true
  ): Promise<PingResult> {
    return invoke<PingResult>("connect_server", {
      serverUrl,
      username,
      password,
      remember,
    });
  },

  restoreSession(): Promise<[SavedServerInfo, PingResult] | null> {
    return invoke<[SavedServerInfo, PingResult] | null>("restore_session");
  },

  disconnectServer(): Promise<void> {
    return invoke("disconnect_server");
  },

  ping(): Promise<PingResult> {
    return invoke<PingResult>("subsonic_ping");
  },

  getPlaylists(): Promise<PlaylistSummary[]> {
    return invoke<PlaylistSummary[]>("subsonic_get_playlists");
  },

  getPlaylist(id: string): Promise<PlaylistDetail> {
    return invoke<PlaylistDetail>("subsonic_get_playlist", { id });
  },

  createPlaylist(name: string, songIds?: string[]): Promise<PlaylistSummary | null> {
    return invoke<PlaylistSummary | null>("subsonic_create_playlist", { name, songIds });
  },

  addSongsToPlaylist(playlistId: string, songIds: string[]): Promise<void> {
    return invoke("subsonic_add_songs_to_playlist", { playlistId, songIds });
  },

  removeSongFromPlaylist(playlistId: string, songIndex: number): Promise<void> {
    return invoke("subsonic_remove_song_from_playlist", { playlistId, songIndex });
  },

  deletePlaylist(playlistId: string): Promise<void> {
    return invoke("subsonic_delete_playlist", { playlistId });
  },

  getAlbumList2(
    listType: "recent" | "newest" | "frequent" | "random" | "alphabeticalByName",
    size = 24,
    offset = 0
  ): Promise<AlbumSummary[]> {
    return invoke<AlbumSummary[]>("subsonic_get_album_list2", {
      listType,
      size,
      offset,
    });
  },

  getAllAlbums(
    listType: "newest" | "recent" | "alphabeticalByName" = "newest",
    maxCount = 20000
  ): Promise<AlbumSummary[]> {
    return invoke<AlbumSummary[]>("subsonic_get_all_albums", {
      listType,
      maxCount,
    });
  },

  getArtists(): Promise<ArtistSummary[]> {
    return invoke<ArtistSummary[]>("subsonic_get_artists");
  },

  getArtistAlbums(artistId: string): Promise<AlbumSummary[]> {
    return invoke<AlbumSummary[]>("subsonic_get_artist_albums", { artistId });
  },

  getAllSongs(maxCount = 50000): Promise<Track[]> {
    return invoke<Track[]>("subsonic_get_all_songs", { maxCount });
  },

  getAlbum(id: string): Promise<AlbumDetail> {
    return invoke<AlbumDetail>("subsonic_get_album", { id });
  },

  getCoverArt(coverId: string, size = 512): Promise<string> {
    return invoke<string>("subsonic_get_cover_art", { coverId, size });
  },

  search3(query: string): Promise<SearchResults> {
    return invoke<SearchResults>("subsonic_search3", { query });
  },

  getLyrics(artist: string, title: string): Promise<string | null> {
    return invoke<string | null>("subsonic_get_lyrics", { artist, title });
  },

  getStructuredLyrics(
    songId: string,
    artist: string,
    title: string,
    album: string,
    duration?: number
  ): Promise<StructuredLyrics | null> {
    return invoke<StructuredLyrics | null>("subsonic_get_structured_lyrics", {
      songId,
      artist,
      title,
      album,
      duration,
    });
  },

  lyricsIndexStatus(): Promise<LyricsIndexStatus> {
    return invoke<LyricsIndexStatus>("lyrics_index_status");
  },

  lyricsIndexStart(
    songs: { id: string; title: string; artist: string; album: string; duration?: number | null }[],
    includeLrclib = false,
    forceReindex = false
  ): Promise<LyricsIndexStatus> {
    return invoke<LyricsIndexStatus>("lyrics_index_start", {
      songs,
      includeLrclib,
      forceReindex,
    });
  },

  lyricsIndexStop(): Promise<void> {
    return invoke("lyrics_index_stop");
  },

  searchLyrics(query: string, limit = 30): Promise<LyricSearchHit[]> {
    return invoke<LyricSearchHit[]>("lyrics_search", { query, limit });
  },

  clearCoverCache(): Promise<void> {
    return invoke("subsonic_clear_cache");
  },

  scrobble(trackId: string, submission: boolean, timeMs?: number): Promise<void> {
    return invoke("subsonic_scrobble", {
      trackId,
      submission,
      timeMs: timeMs ?? null,
    });
  },

  getStreamUrl(trackId: string): Promise<string> {
    return invoke<string>("subsonic_get_stream_url", { trackId });
  },

  getPlatformInfo(): Promise<{ os: string; isMobile: boolean }> {
    return invoke<{ os: string; isMobile: boolean }>("get_platform_info");
  },

  audioPlayTrack(trackId: string, durationHint?: number): Promise<void> {
    return invoke("audio_play_track", { trackId, durationHint });
  },

  audioPreloadTrack(trackId: string): Promise<void> {
    return invoke("audio_preload_track", { trackId });
  },

  audioPause(): Promise<void> {
    return invoke("audio_pause");
  },

  audioResume(): Promise<void> {
    return invoke("audio_resume");
  },

  audioStop(): Promise<void> {
    return invoke("audio_stop");
  },

  audioSeek(positionSecs: number): Promise<void> {
    return invoke("audio_seek", { positionSecs });
  },

  audioSetVolume(volume: number): Promise<void> {
    return invoke("audio_set_volume", { volume });
  },

  audioStatus(): Promise<PlaybackStatus> {
    return invoke<PlaybackStatus>("audio_status");
  },

  discordConfigure(enabled: boolean, clientId: string): Promise<DiscordRpcStatus> {
    return invoke<DiscordRpcStatus>("discord_configure", { enabled, clientId });
  },

  discordUpdatePresence(payload: DiscordPresencePayload): Promise<void> {
    return invoke("discord_update_presence", { payload });
  },

  discordClearPresence(): Promise<void> {
    return invoke("discord_clear_presence");
  },

  discordStatus(): Promise<DiscordRpcStatus> {
    return invoke<DiscordRpcStatus>("discord_status");
  },

  mediaUpdateControls(payload: {
    title: string;
    artist: string;
    album: string;
    coverDataUri?: string | null;
    positionSecs: number;
    durationSecs: number;
    isPlaying: boolean;
  }): Promise<void> {
    return invoke("media_update_controls", { payload });
  },

  mediaClearControls(): Promise<void> {
    return invoke("media_clear_controls");
  },
};
