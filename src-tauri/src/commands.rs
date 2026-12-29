use std::sync::Arc;

use tauri::State;

use crate::audio::{AudioBackend, PlaybackStatus};
use crate::auth::{
    clear_credentials, load_credentials, save_credentials, Credentials, SavedServerInfo,
};
use crate::discord::{DiscordRpcManager, DiscordRpcStatus, PresencePayload};
use crate::lyrics_index::{IndexSongInput, LyricSearchHit, LyricsIndexManager, LyricsIndexStatus};
use crate::media_controls::{OsMediaManager, OsMediaPayload};
use crate::subsonic::{
    AlbumDetail, AlbumSummary, ArtistSummary, PingResult, PlaylistDetail, PlaylistSummary,
    SearchResults, StructuredLyrics, SubsonicClient, Track,
};

pub struct AppState {
    pub subsonic: SubsonicClient,
    pub audio: Arc<dyn AudioBackend>,
    pub discord: DiscordRpcManager,
    pub os_media: OsMediaManager,
    pub lyrics_index: LyricsIndexManager,
}

#[tauri::command]
pub async fn connect_server(
    state: State<'_, AppState>,
    server_url: String,
    username: String,
    password: String,
    remember: bool,
) -> Result<PingResult, String> {
    let creds = Credentials {
        server_url: server_url.trim().trim_end_matches('/').to_string(),
        username: username.trim().to_string(),
        password,
    };

    let ping = state
        .subsonic
        .ping_with_credentials(&creds)
        .await
        .map_err(|e| e.to_string())?;

    if remember {
        save_credentials(&creds).map_err(|e| e.to_string())?;
    }

    state.subsonic.set_credentials(Some(creds)).await;
    Ok(ping)
}

#[tauri::command]
pub async fn restore_session(
    state: State<'_, AppState>,
) -> Result<Option<(SavedServerInfo, PingResult)>, String> {
    let creds_opt = load_credentials().map_err(|e| e.to_string())?;
    let Some(creds) = creds_opt else {
        return Ok(None);
    };

    let ping = state
        .subsonic
        .ping_with_credentials(&creds)
        .await
        .map_err(|e| e.to_string())?;

    let info = creds.to_public();
    state.subsonic.set_credentials(Some(creds)).await;
    Ok(Some((info, ping)))
}

#[tauri::command]
pub async fn disconnect_server(state: State<'_, AppState>) -> Result<(), String> {
    let _ = state.audio.stop();
    state.lyrics_index.stop_indexing();
    state.subsonic.set_credentials(None).await;
    clear_credentials().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_ping(state: State<'_, AppState>) -> Result<PingResult, String> {
    state.subsonic.ping().await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_get_playlists(
    state: State<'_, AppState>,
) -> Result<Vec<PlaylistSummary>, String> {
    state
        .subsonic
        .get_playlists()
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_get_playlist(
    state: State<'_, AppState>,
    id: String,
) -> Result<PlaylistDetail, String> {
    state
        .subsonic
        .get_playlist(&id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_create_playlist(
    state: State<'_, AppState>,
    name: String,
    song_ids: Option<Vec<String>>,
) -> Result<Option<PlaylistSummary>, String> {
    let ids = song_ids.unwrap_or_default();
    state
        .subsonic
        .create_playlist(&name, &ids)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_add_songs_to_playlist(
    state: State<'_, AppState>,
    playlist_id: String,
    song_ids: Vec<String>,
) -> Result<(), String> {
    state
        .subsonic
        .add_songs_to_playlist(&playlist_id, &song_ids)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_remove_song_from_playlist(
    state: State<'_, AppState>,
    playlist_id: String,
    song_index: u32,
) -> Result<(), String> {
    state
        .subsonic
        .remove_song_from_playlist(&playlist_id, song_index)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_delete_playlist(
    state: State<'_, AppState>,
    playlist_id: String,
) -> Result<(), String> {
    state
        .subsonic
        .delete_playlist(&playlist_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_get_album_list2(
    state: State<'_, AppState>,
    list_type: String,
    size: Option<u32>,
    offset: Option<u32>,
) -> Result<Vec<AlbumSummary>, String> {
    state
        .subsonic
        .get_album_list2(&list_type, size.unwrap_or(24), offset.unwrap_or(0))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_get_all_albums(
    state: State<'_, AppState>,
    list_type: Option<String>,
    max_count: Option<u32>,
) -> Result<Vec<AlbumSummary>, String> {
    state
        .subsonic
        .get_all_albums(
            list_type.as_deref().unwrap_or("newest"),
            max_count.unwrap_or(20_000),
        )
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_get_artists(
    state: State<'_, AppState>,
) -> Result<Vec<ArtistSummary>, String> {
    state
        .subsonic
        .get_artists()
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_get_artist_albums(
    state: State<'_, AppState>,
    artist_id: String,
) -> Result<Vec<AlbumSummary>, String> {
    state
        .subsonic
        .get_artist_albums(&artist_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_get_all_songs(
    state: State<'_, AppState>,
    max_count: Option<u32>,
) -> Result<Vec<Track>, String> {
    state
        .subsonic
        .get_all_songs(max_count.unwrap_or(50_000))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_get_album(
    state: State<'_, AppState>,
    id: String,
) -> Result<AlbumDetail, String> {
    state
        .subsonic
        .get_album(&id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_get_cover_art(
    state: State<'_, AppState>,
    cover_id: String,
    size: Option<u32>,
) -> Result<String, String> {
    state
        .subsonic
        .get_cover_art(&cover_id, size)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_search3(
    state: State<'_, AppState>,
    query: String,
) -> Result<SearchResults, String> {
    state
        .subsonic
        .search3(&query)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_get_lyrics(
    state: State<'_, AppState>,
    artist: String,
    title: String,
) -> Result<Option<String>, String> {
    state
        .subsonic
        .get_lyrics(&artist, &title)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_get_structured_lyrics(
    state: State<'_, AppState>,
    song_id: String,
    artist: String,
    title: String,
    album: String,
    duration: Option<u64>,
) -> Result<Option<StructuredLyrics>, String> {
    let res = state
        .subsonic
        .get_structured_lyrics(&song_id, &artist, &title, &album, duration)
        .await;
    if let Some(creds) = state.subsonic.get_credentials().await {
        state
            .lyrics_index
            .upsert_song_lyrics(&creds.normalized_url(), &song_id, res.as_ref(), true)
            .await;
    }
    Ok(res)
}

#[tauri::command]
pub async fn lyrics_index_status(state: State<'_, AppState>) -> Result<LyricsIndexStatus, String> {
    let server_url = state
        .subsonic
        .get_credentials()
        .await
        .map(|c| c.normalized_url());
    Ok(state.lyrics_index.status(server_url.as_deref()).await)
}

#[tauri::command]
pub async fn lyrics_index_start(
    state: State<'_, AppState>,
    songs: Vec<IndexSongInput>,
    include_lrclib: bool,
    force_reindex: bool,
) -> Result<LyricsIndexStatus, String> {
    let Some(creds) = state.subsonic.get_credentials().await else {
        return Err("Sunucuya bağlı değil".to_string());
    };
    Ok(state
        .lyrics_index
        .start_indexing(
            state.subsonic.clone(),
            creds.normalized_url(),
            songs,
            include_lrclib,
            force_reindex,
        )
        .await)
}

#[tauri::command]
pub fn lyrics_index_stop(state: State<'_, AppState>) {
    state.lyrics_index.stop_indexing();
}

#[tauri::command]
pub async fn lyrics_search(
    state: State<'_, AppState>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<LyricSearchHit>, String> {
    let Some(creds) = state.subsonic.get_credentials().await else {
        return Ok(Vec::new());
    };
    Ok(state
        .lyrics_index
        .search_lyrics(&creds.normalized_url(), &query, limit.unwrap_or(30))
        .await)
}

#[tauri::command]
pub async fn subsonic_clear_cache(state: State<'_, AppState>) -> Result<(), String> {
    state.subsonic.clear_cover_cache().await;
    Ok(())
}

#[tauri::command]
pub async fn subsonic_scrobble(
    state: State<'_, AppState>,
    track_id: String,
    submission: bool,
    time_ms: Option<u64>,
) -> Result<(), String> {
    state
        .subsonic
        .scrobble(&track_id, submission, time_ms)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subsonic_get_stream_url(
    state: State<'_, AppState>,
    track_id: String,
) -> Result<String, String> {
    state
        .subsonic
        .build_stream_url(&track_id)
        .await
        .map_err(|e| e.to_string())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformInfo {
    pub os: String,
    pub is_mobile: bool,
}

#[tauri::command]
pub fn get_platform_info() -> PlatformInfo {
    PlatformInfo {
        os: std::env::consts::OS.to_string(),
        is_mobile: cfg!(any(target_os = "android", target_os = "ios")),
    }
}

#[tauri::command]
pub async fn audio_play_track(
    state: State<'_, AppState>,
    track_id: String,
    duration_hint: Option<f64>,
) -> Result<(), String> {
    let stream_url = state
        .subsonic
        .build_stream_url(&track_id)
        .await
        .map_err(|e| e.to_string())?;

    state
        .audio
        .play_stream(stream_url, track_id, duration_hint)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn audio_preload_track(
    state: State<'_, AppState>,
    track_id: String,
) -> Result<(), String> {
    let stream_url = state
        .subsonic
        .build_stream_url(&track_id)
        .await
        .map_err(|e| e.to_string())?;

    state
        .audio
        .preload_stream(stream_url, track_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn audio_pause(state: State<'_, AppState>) -> Result<(), String> {
    state.audio.pause().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn audio_resume(state: State<'_, AppState>) -> Result<(), String> {
    state.audio.resume().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn audio_stop(state: State<'_, AppState>) -> Result<(), String> {
    state.audio.stop().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn audio_seek(state: State<'_, AppState>, position_secs: f64) -> Result<(), String> {
    state.audio.seek(position_secs).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn audio_set_volume(state: State<'_, AppState>, volume: f32) -> Result<(), String> {
    state.audio.set_volume(volume).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn audio_status(state: State<'_, AppState>) -> PlaybackStatus {
    state.audio.status()
}

#[tauri::command]
pub fn discord_configure(
    state: State<'_, AppState>,
    enabled: bool,
    client_id: String,
) -> DiscordRpcStatus {
    state.discord.configure(enabled, client_id);
    state.discord.status()
}

#[tauri::command]
pub fn discord_update_presence(state: State<'_, AppState>, payload: PresencePayload) {
    state.discord.update_presence(payload);
}

#[tauri::command]
pub fn discord_clear_presence(state: State<'_, AppState>) {
    state.discord.clear();
}

#[tauri::command]
pub fn discord_status(state: State<'_, AppState>) -> DiscordRpcStatus {
    state.discord.status()
}

#[tauri::command]
pub fn media_update_controls(state: State<'_, AppState>, payload: OsMediaPayload) {
    state.os_media.update(&payload);
}

#[tauri::command]
pub fn media_clear_controls(state: State<'_, AppState>) {
    state.os_media.clear();
}
