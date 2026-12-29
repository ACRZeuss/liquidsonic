use std::collections::HashMap;
use std::sync::Arc;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use thiserror::Error;
use tokio::sync::RwLock;

use crate::auth::{generate_subsonic_token, Credentials};

const API_VERSION: &str = "1.16.1";
const CLIENT_NAME: &str = "LiquidSonic";

#[derive(Debug, Error)]
pub enum SubsonicError {
    #[error("Sunucuya bağlı değil")]
    NotConnected,
    #[error("Ağ isteği başarısız: {0}")]
    Http(#[from] reqwest::Error),
    #[error("Subsonic API hatası ({code}): {message}")]
    Api { code: i64, message: String },
    #[error("Geçersiz sunucu yanıtı: {0}")]
    InvalidResponse(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PingResult {
    pub ok: bool,
    pub server_version: String,
    pub server_type: Option<String>,
    pub open_subsonic: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistSummary {
    pub id: String,
    pub name: String,
    pub comment: Option<String>,
    pub owner: Option<String>,
    pub song_count: u32,
    pub duration: u64,
    pub cover_art: Option<String>,
    pub changed: Option<String>,
    pub public: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_id: Option<String>,
    pub duration: u64,
    pub bit_rate: Option<u32>,
    pub suffix: Option<String>,
    pub content_type: Option<String>,
    pub cover_art: Option<String>,
    pub track_number: Option<u32>,
    pub year: Option<u32>,
    pub genre: Option<String>,
    pub is_starred: bool,
    pub created: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistDetail {
    pub playlist: PlaylistSummary,
    pub tracks: Vec<Track>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumSummary {
    pub id: String,
    pub name: String,
    pub artist: String,
    pub song_count: u32,
    pub duration: u64,
    pub cover_art: Option<String>,
    pub year: Option<u32>,
    pub genre: Option<String>,
    pub created: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumDetail {
    pub album: AlbumSummary,
    pub tracks: Vec<Track>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistSummary {
    pub id: String,
    pub name: String,
    pub album_count: u32,
    pub cover_art: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResults {
    pub artists: Vec<ArtistSummary>,
    pub albums: Vec<AlbumSummary>,
    pub songs: Vec<Track>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub start_ms: Option<u64>,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StructuredLyrics {
    pub synced: bool,
    pub lines: Vec<LyricLine>,
    pub source: String,
}

#[derive(Clone)]
pub struct SubsonicClient {
    http: Client,
    credentials: Arc<RwLock<Option<Credentials>>>,
    cover_cache: Arc<RwLock<HashMap<String, String>>>,
    lyrics_cache: Arc<RwLock<HashMap<String, Option<StructuredLyrics>>>>,
}

impl SubsonicClient {
    pub fn new() -> Self {
        let http = Client::builder()
            .user_agent("LiquidSonic/0.1.0")
            .build()
            .expect("Failed to initialize HTTP client");

        Self {
            http,
            credentials: Arc::new(RwLock::new(None)),
            cover_cache: Arc::new(RwLock::new(HashMap::new())),
            lyrics_cache: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub async fn set_credentials(&self, creds: Option<Credentials>) {
        let mut guard = self.credentials.write().await;
        *guard = creds;
        self.cover_cache.write().await.clear();
        self.lyrics_cache.write().await.clear();
    }

    pub async fn get_credentials(&self) -> Option<Credentials> {
        self.credentials.read().await.clone()
    }

    pub async fn clear_cover_cache(&self) {
        self.cover_cache.write().await.clear();
    }

    fn auth_params(creds: &Credentials) -> Vec<(String, String)> {
        let (token, salt) = generate_subsonic_token(&creds.password);
        vec![
            ("u".to_string(), creds.username.clone()),
            ("t".to_string(), token),
            ("s".to_string(), salt),
            ("v".to_string(), API_VERSION.to_string()),
            ("c".to_string(), CLIENT_NAME.to_string()),
            ("f".to_string(), "json".to_string()),
        ]
    }

    async fn request_json_with_creds(
        &self,
        creds: &Credentials,
        endpoint: &str,
        extra_params: &[(&str, String)],
    ) -> Result<Value, SubsonicError> {
        let base_url = creds.normalized_url();
        let url = format!("{}/rest/{}", base_url, endpoint);

        let mut params = Self::auth_params(creds);
        for (k, v) in extra_params {
            params.push(((*k).to_string(), v.clone()));
        }

        let response = self.http.get(&url).query(&params).send().await?;
        let status = response.status();
        let body: Value = response.json().await.map_err(|e| {
            SubsonicError::InvalidResponse(format!("HTTP {} JSON ayrıştırma hatası: {}", status, e))
        })?;

        let root = body
            .get("subsonic-response")
            .ok_or_else(|| SubsonicError::InvalidResponse("subsonic-response eksik".to_string()))?;

        let api_status = root
            .get("status")
            .and_then(|v| v.as_str())
            .unwrap_or("failed");

        if api_status != "ok" {
            let err_obj = root.get("error");
            let code = err_obj
                .and_then(|e| e.get("code"))
                .and_then(|c| c.as_i64())
                .unwrap_or(-1);
            let message = err_obj
                .and_then(|e| e.get("message"))
                .and_then(|m| m.as_str())
                .unwrap_or("Bilinmeyen Subsonic API hatası")
                .to_string();
            return Err(SubsonicError::Api { code, message });
        }

        Ok(root.clone())
    }

    async fn request_json(
        &self,
        endpoint: &str,
        extra_params: &[(&str, String)],
    ) -> Result<Value, SubsonicError> {
        let creds = self
            .get_credentials()
            .await
            .ok_or(SubsonicError::NotConnected)?;
        self.request_json_with_creds(&creds, endpoint, extra_params)
            .await
    }

    pub async fn ping_with_credentials(&self, creds: &Credentials) -> Result<PingResult, SubsonicError> {
        let root = self.request_json_with_creds(creds, "ping", &[]).await?;
        Ok(PingResult {
            ok: true,
            server_version: root
                .get("version")
                .and_then(|v| v.as_str())
                .unwrap_or(API_VERSION)
                .to_string(),
            server_type: root
                .get("type")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            open_subsonic: root
                .get("openSubsonic")
                .and_then(|v| v.as_bool())
                .unwrap_or(false),
        })
    }

    pub async fn ping(&self) -> Result<PingResult, SubsonicError> {
        let creds = self
            .get_credentials()
            .await
            .ok_or(SubsonicError::NotConnected)?;
        self.ping_with_credentials(&creds).await
    }

    pub async fn get_playlists(&self) -> Result<Vec<PlaylistSummary>, SubsonicError> {
        let root = self.request_json("getPlaylists", &[]).await?;
        let items = root
            .get("playlists")
            .and_then(|p| p.get("playlist"))
            .and_then(|arr| arr.as_array())
            .cloned()
            .unwrap_or_default();

        Ok(items.iter().map(parse_playlist_summary).collect())
    }

    pub async fn get_playlist(&self, id: &str) -> Result<PlaylistDetail, SubsonicError> {
        let root = self
            .request_json("getPlaylist", &[("id", id.to_string())])
            .await?;
        let pl = root
            .get("playlist")
            .ok_or_else(|| SubsonicError::InvalidResponse("playlist nesnesi bulunamadı".into()))?;

        let summary = parse_playlist_summary(pl);
        let tracks = pl
            .get("entry")
            .and_then(|e| e.as_array())
            .map(|arr| arr.iter().map(parse_track).collect())
            .unwrap_or_default();

        Ok(PlaylistDetail {
            playlist: summary,
            tracks,
        })
    }

    /// Creates a new playlist on Navidrome/Subsonic via `/rest/createPlaylist`.
    pub async fn create_playlist(
        &self,
        name: &str,
        song_ids: &[String],
    ) -> Result<Option<PlaylistSummary>, SubsonicError> {
        let mut params: Vec<(&str, String)> = vec![("name", name.trim().to_string())];
        for sid in song_ids {
            params.push(("songId", sid.clone()));
        }
        let root = self.request_json("createPlaylist", &params).await?;
        Ok(root.get("playlist").map(parse_playlist_summary))
    }

    /// Adds one or more songs to an existing playlist via `/rest/updatePlaylist`.
    pub async fn add_songs_to_playlist(
        &self,
        playlist_id: &str,
        song_ids: &[String],
    ) -> Result<(), SubsonicError> {
        let mut params: Vec<(&str, String)> = vec![("playlistId", playlist_id.to_string())];
        for sid in song_ids {
            params.push(("songIdToAdd", sid.clone()));
        }
        let _ = self.request_json("updatePlaylist", &params).await?;
        Ok(())
    }

    /// Removes a song at `song_index` from a playlist via `/rest/updatePlaylist`.
    pub async fn remove_song_from_playlist(
        &self,
        playlist_id: &str,
        song_index: u32,
    ) -> Result<(), SubsonicError> {
        let _ = self
            .request_json(
                "updatePlaylist",
                &[
                    ("playlistId", playlist_id.to_string()),
                    ("songIndexToRemove", song_index.to_string()),
                ],
            )
            .await?;
        Ok(())
    }

    /// Deletes a playlist via `/rest/deletePlaylist`.
    pub async fn delete_playlist(&self, playlist_id: &str) -> Result<(), SubsonicError> {
        let _ = self
            .request_json("deletePlaylist", &[("id", playlist_id.to_string())])
            .await?;
        Ok(())
    }

    pub async fn get_album_list2(
        &self,
        list_type: &str,
        size: u32,
        offset: u32,
    ) -> Result<Vec<AlbumSummary>, SubsonicError> {
        let root = self
            .request_json(
                "getAlbumList2",
                &[
                    ("type", list_type.to_string()),
                    ("size", size.to_string()),
                    ("offset", offset.to_string()),
                ],
            )
            .await?;

        let items = root
            .get("albumList2")
            .and_then(|a| a.get("album"))
            .and_then(|arr| arr.as_array())
            .cloned()
            .unwrap_or_default();

        Ok(items.iter().map(parse_album_summary).collect())
    }

    /// Fetches all albums using paginated `getAlbumList2` calls (500 per page).
    pub async fn get_all_albums(
        &self,
        list_type: &str,
        max_count: u32,
    ) -> Result<Vec<AlbumSummary>, SubsonicError> {
        let mut all = Vec::new();
        let mut offset = 0u32;
        let page_size = 500u32;

        while (all.len() as u32) < max_count {
            let batch_size = page_size.min(max_count - all.len() as u32);
            let page = self.get_album_list2(list_type, batch_size, offset).await?;
            let fetched = page.len() as u32;
            all.extend(page);
            if fetched < batch_size {
                break;
            }
            offset += fetched;
        }

        Ok(all)
    }

    /// Fetches all artists via `/rest/getArtists`.
    pub async fn get_artists(&self) -> Result<Vec<ArtistSummary>, SubsonicError> {
        let root = self.request_json("getArtists", &[]).await?;
        let mut artists = Vec::new();

        if let Some(indexes) = root
            .get("artists")
            .and_then(|a| a.get("index"))
            .and_then(|arr| arr.as_array())
        {
            for idx in indexes {
                if let Some(arr) = idx.get("artist").and_then(|v| v.as_array()) {
                    for item in arr {
                        artists.push(parse_artist_summary(item));
                    }
                }
            }
        }

        Ok(artists)
    }

    /// Fetches an artist's albums via `/rest/getArtist`.
    pub async fn get_artist_albums(&self, artist_id: &str) -> Result<Vec<AlbumSummary>, SubsonicError> {
        let root = self
            .request_json("getArtist", &[("id", artist_id.to_string())])
            .await?;
        let items = root
            .get("artist")
            .and_then(|a| a.get("album"))
            .and_then(|arr| arr.as_array())
            .cloned()
            .unwrap_or_default();

        Ok(items.iter().map(parse_album_summary).collect())
    }

    /// Fetches all songs from Navidrome/OpenSubsonic using paginated `search3` (empty query)
    /// and falls back to `getRandomSongs` if the server returns nothing for empty search.
    pub async fn get_all_songs(&self, max_count: u32) -> Result<Vec<Track>, SubsonicError> {
        let mut all = Vec::new();
        let mut offset = 0u32;
        let page_size = 500u32;

        while (all.len() as u32) < max_count {
            let batch_size = page_size.min(max_count - all.len() as u32);
            let root = self
                .request_json(
                    "search3",
                    &[
                        ("query", String::new()),
                        ("artistCount", "0".to_string()),
                        ("albumCount", "0".to_string()),
                        ("songCount", batch_size.to_string()),
                        ("songOffset", offset.to_string()),
                    ],
                )
                .await?;

            let page: Vec<Track> = root
                .get("searchResult3")
                .and_then(|sr| sr.get("song"))
                .and_then(|arr| arr.as_array())
                .map(|arr| arr.iter().map(parse_track).collect())
                .unwrap_or_default();

            let fetched = page.len() as u32;
            all.extend(page);
            if fetched < batch_size {
                break;
            }
            offset += fetched;
        }

        if all.is_empty() {
            if let Ok(root) = self
                .request_json("getRandomSongs", &[("size", "500".to_string())])
                .await
            {
                all = root
                    .get("randomSongs")
                    .and_then(|rs| rs.get("song"))
                    .and_then(|arr| arr.as_array())
                    .map(|arr| arr.iter().map(parse_track).collect())
                    .unwrap_or_default();
            }
        }

        // Default server order: newest added (`created` ISO-8601) first
        all.sort_by(|a, b| b.created.cmp(&a.created));
        Ok(all)
    }

    pub async fn get_album(&self, id: &str) -> Result<AlbumDetail, SubsonicError> {
        let root = self
            .request_json("getAlbum", &[("id", id.to_string())])
            .await?;
        let album_val = root
            .get("album")
            .ok_or_else(|| SubsonicError::InvalidResponse("album nesnesi bulunamadı".into()))?;

        let album = parse_album_summary(album_val);
        let tracks = album_val
            .get("song")
            .and_then(|s| s.as_array())
            .map(|arr| arr.iter().map(parse_track).collect())
            .unwrap_or_default();

        Ok(AlbumDetail { album, tracks })
    }

    pub async fn search3(&self, query: &str) -> Result<SearchResults, SubsonicError> {
        let root = self
            .request_json(
                "search3",
                &[
                    ("query", query.to_string()),
                    ("artistCount", "10".to_string()),
                    ("albumCount", "20".to_string()),
                    ("songCount", "40".to_string()),
                ],
            )
            .await?;

        let sr = root.get("searchResult3");
        let artists = sr
            .and_then(|v| v.get("artist"))
            .and_then(|v| v.as_array())
            .map(|arr| arr.iter().map(parse_artist_summary).collect())
            .unwrap_or_default();
        let albums = sr
            .and_then(|v| v.get("album"))
            .and_then(|v| v.as_array())
            .map(|arr| arr.iter().map(parse_album_summary).collect())
            .unwrap_or_default();
        let songs = sr
            .and_then(|v| v.get("song"))
            .and_then(|v| v.as_array())
            .map(|arr| arr.iter().map(parse_track).collect())
            .unwrap_or_default();

        Ok(SearchResults {
            artists,
            albums,
            songs,
        })
    }

    /// Reports "Now Playing" (`submission = false`) or submits a completed play/scrobble
    /// (`submission = true`) to Navidrome / Subsonic via `/rest/scrobble`.
    pub async fn scrobble(
        &self,
        track_id: &str,
        submission: bool,
        time_ms: Option<u64>,
    ) -> Result<(), SubsonicError> {
        let mut params: Vec<(&str, String)> = vec![
            ("id", track_id.to_string()),
            (
                "submission",
                if submission { "true" } else { "false" }.to_string(),
            ),
        ];
        if let Some(ms) = time_ms {
            params.push(("time", ms.to_string()));
        }

        let _ = self.request_json("scrobble", &params).await?;
        Ok(())
    }

    pub async fn get_lyrics(&self, artist: &str, title: &str) -> Result<Option<String>, SubsonicError> {
        let root = self
            .request_json(
                "getLyrics",
                &[
                    ("artist", artist.to_string()),
                    ("title", title.to_string()),
                ],
            )
            .await?;

        let text = root
            .get("lyrics")
            .and_then(|l| l.get("value"))
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        Ok(text)
    }

    /// Fast Navidrome-only `getLyricsBySongId` lookup used by the background lyrics indexer
    /// (skips external LRCLIB calls so local indexing stays fast and private).
    pub async fn get_navidrome_lyrics_only(&self, song_id: &str) -> Option<StructuredLyrics> {
        if song_id.is_empty() || song_id.starts_with("mock-") {
            return None;
        }
        let root = self
            .request_json("getLyricsBySongId", &[("id", song_id.to_string())])
            .await
            .ok()?;

        let list = root
            .get("lyricsList")
            .and_then(|l| l.get("structuredLyrics"))
            .and_then(|arr| arr.as_array())?;

        let mut best_unsynced: Option<StructuredLyrics> = None;
        for item in list {
            let is_synced = item
                .get("synced")
                .and_then(|b| b.as_bool())
                .unwrap_or(false);
            let lines: Vec<LyricLine> = item
                .get("line")
                .and_then(|arr| arr.as_array())
                .map(|arr| {
                    arr.iter()
                        .map(|l| LyricLine {
                            start_ms: l.get("start").and_then(|s| s.as_u64()),
                            text: clean_lyric_line(
                                l.get("value").and_then(|v| v.as_str()).unwrap_or(""),
                            ),
                        })
                        .filter(|l| !l.text.is_empty())
                        .collect()
                })
                .unwrap_or_default();

            if !lines.is_empty() {
                let parsed = StructuredLyrics {
                    synced: is_synced && lines.iter().any(|l| l.start_ms.is_some()),
                    lines,
                    source: "navidrome".to_string(),
                };
                if parsed.synced {
                    return Some(parsed);
                }
                if best_unsynced.is_none() {
                    best_unsynced = Some(parsed);
                }
            }
        }
        best_unsynced
    }

    /// Fetches synced/plain lyrics via OpenSubsonic `getLyricsBySongId`, falling back to
    /// classic `getLyrics` and public LRCLIB (without sending any server credentials).
    pub async fn get_structured_lyrics(
        &self,
        song_id: &str,
        artist: &str,
        title: &str,
        album: &str,
        duration: Option<u64>,
    ) -> Option<StructuredLyrics> {
        let cache_key = format!("{}::{}::{}", song_id, artist.to_lowercase(), title.to_lowercase());
        if let Some(cached) = self.lyrics_cache.read().await.get(&cache_key) {
            return cached.clone();
        }

        let mut best_unsynced: Option<StructuredLyrics> = None;

        // 1. OpenSubsonic `getLyricsBySongId` (Navidrome native synced/embedded LRC lyrics)
        if !song_id.is_empty() && !song_id.starts_with("mock-") {
            if let Ok(root) = self
                .request_json("getLyricsBySongId", &[("id", song_id.to_string())])
                .await
            {
                if let Some(list) = root
                    .get("lyricsList")
                    .and_then(|l| l.get("structuredLyrics"))
                    .and_then(|arr| arr.as_array())
                {
                    for item in list {
                        let is_synced = item
                            .get("synced")
                            .and_then(|b| b.as_bool())
                            .unwrap_or(false);
                        let lines: Vec<LyricLine> = item
                            .get("line")
                            .and_then(|arr| arr.as_array())
                            .map(|arr| {
                                arr.iter()
                                    .map(|l| LyricLine {
                                        start_ms: l.get("start").and_then(|s| s.as_u64()),
                                        text: clean_lyric_line(
                                            l.get("value")
                                                .and_then(|v| v.as_str())
                                                .unwrap_or(""),
                                        ),
                                    })
                                    .collect()
                            })
                            .unwrap_or_default();

                        if !lines.is_empty() {
                            let parsed = StructuredLyrics {
                                synced: is_synced && lines.iter().any(|l| l.start_ms.is_some()),
                                lines,
                                source: "navidrome".to_string(),
                            };
                            if parsed.synced {
                                self.lyrics_cache
                                    .write()
                                    .await
                                    .insert(cache_key, Some(parsed.clone()));
                                return Some(parsed);
                            } else if best_unsynced.is_none() {
                                best_unsynced = Some(parsed);
                            }
                        }
                    }
                }
            }

            // 2. Classic Subsonic `getLyrics` (may contain LRC timestamps or plain text)
            if let Ok(Some(raw)) = self.get_lyrics(artist, title).await {
                let parsed = parse_lrc_or_plain(&raw, "navidrome");
                if parsed.synced {
                    self.lyrics_cache
                        .write()
                        .await
                        .insert(cache_key, Some(parsed.clone()));
                    return Some(parsed);
                } else if best_unsynced.is_none() && !parsed.lines.is_empty() {
                    best_unsynced = Some(parsed);
                }
            }
        }

        // 3. Public LRCLIB fallback for synced lyrics (only sends artist/title/album/duration)
        if let Some(lrclib) = self.fetch_lrclib_lyrics(artist, title, album, duration).await {
            if lrclib.synced || best_unsynced.is_none() {
                self.lyrics_cache
                    .write()
                    .await
                    .insert(cache_key, Some(lrclib.clone()));
                return Some(lrclib);
            }
        }

        self.lyrics_cache
            .write()
            .await
            .insert(cache_key, best_unsynced.clone());
        best_unsynced
    }

    async fn fetch_lrclib_lyrics(
        &self,
        artist: &str,
        title: &str,
        album: &str,
        duration: Option<u64>,
    ) -> Option<StructuredLyrics> {
        let mut params = vec![
            ("artist_name", artist.to_string()),
            ("track_name", title.to_string()),
        ];
        if !album.is_empty() {
            params.push(("album_name", album.to_string()));
        }
        if let Some(dur) = duration {
            if dur > 0 {
                params.push(("duration", dur.to_string()));
            }
        }

        let resp = self
            .http
            .get("https://lrclib.net/api/get")
            .query(&params)
            .timeout(std::time::Duration::from_secs(4))
            .send()
            .await
            .ok()?;

        if !resp.status().is_success() {
            return None;
        }

        let body: Value = resp.json().await.ok()?;
        if let Some(synced_lrc) = body
            .get("syncedLyrics")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
        {
            let parsed = parse_lrc_or_plain(synced_lrc, "lrclib");
            if !parsed.lines.is_empty() {
                return Some(parsed);
            }
        }

        if let Some(plain) = body
            .get("plainLyrics")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
        {
            let parsed = parse_lrc_or_plain(plain, "lrclib");
            if !parsed.lines.is_empty() {
                return Some(parsed);
            }
        }

        None
    }

    /// Fetches `/rest/getCoverArt` and returns a `data:<mime>;base64,...` URI (cached in memory).
    pub async fn get_cover_art(&self, cover_id: &str, size: Option<u32>) -> Result<String, SubsonicError> {
        let cache_key = format!("{}:{}", cover_id, size.unwrap_or(512));
        if let Some(cached) = self.cover_cache.read().await.get(&cache_key) {
            return Ok(cached.clone());
        }

        let creds = self
            .get_credentials()
            .await
            .ok_or(SubsonicError::NotConnected)?;

        let url = format!("{}/rest/getCoverArt", creds.normalized_url());
        let mut params = Self::auth_params(&creds);
        params.push(("id".to_string(), cover_id.to_string()));
        if let Some(sz) = size {
            params.push(("size".to_string(), sz.to_string()));
        }

        let response = self.http.get(&url).query(&params).send().await?;
        let content_type = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|h| h.to_str().ok())
            .unwrap_or("image/jpeg")
            .split(';')
            .next()
            .unwrap_or("image/jpeg")
            .to_string();

        let bytes = response.bytes().await?;
        if bytes.is_empty() {
            return Err(SubsonicError::InvalidResponse("Boş kapak görseli".into()));
        }

        let data_uri = format!("data:{};base64,{}", content_type, BASE64.encode(&bytes));
        {
            let mut cache = self.cover_cache.write().await;
            if cache.len() >= 80 {
                cache.clear();
            }
            cache.insert(cache_key, data_uri.clone());
        }

        Ok(data_uri)
    }

    /// Builds a direct lossless `/rest/stream` URL for the Rust audio engine.
    pub async fn build_stream_url(&self, track_id: &str) -> Result<String, SubsonicError> {
        let creds = self
            .get_credentials()
            .await
            .ok_or(SubsonicError::NotConnected)?;

        let base_url = format!("{}/rest/stream", creds.normalized_url());
        let mut params = Self::auth_params(&creds);
        params.push(("id".to_string(), track_id.to_string()));
        params.push(("format".to_string(), "raw".to_string()));
        params.push(("estimateContentLength".to_string(), "true".to_string()));

        let req = self.http.get(&base_url).query(&params).build()?;
        Ok(req.url().to_string())
    }
}

fn str_field(val: &Value, key: &str) -> String {
    val.get(key)
        .and_then(|v| {
            v.as_str()
                .map(|s| s.to_string())
                .or_else(|| v.as_i64().map(|n| n.to_string()))
        })
        .unwrap_or_default()
}

fn opt_str_field(val: &Value, key: &str) -> Option<String> {
    val.get(key)
        .and_then(|v| {
            v.as_str()
                .map(|s| s.to_string())
                .or_else(|| v.as_i64().map(|n| n.to_string()))
        })
        .filter(|s| !s.is_empty())
}

fn u64_field(val: &Value, key: &str) -> u64 {
    val.get(key).and_then(|v| v.as_u64()).unwrap_or(0)
}

fn u32_field(val: &Value, key: &str) -> u32 {
    val.get(key).and_then(|v| v.as_u64()).unwrap_or(0) as u32
}

fn parse_playlist_summary(v: &Value) -> PlaylistSummary {
    PlaylistSummary {
        id: str_field(v, "id"),
        name: str_field(v, "name"),
        comment: opt_str_field(v, "comment"),
        owner: opt_str_field(v, "owner"),
        song_count: u32_field(v, "songCount"),
        duration: u64_field(v, "duration"),
        cover_art: opt_str_field(v, "coverArt"),
        changed: opt_str_field(v, "changed"),
        public: v.get("public").and_then(|b| b.as_bool()).unwrap_or(false),
    }
}

fn parse_album_summary(v: &Value) -> AlbumSummary {
    let name = opt_str_field(v, "name")
        .or_else(|| opt_str_field(v, "title"))
        .unwrap_or_else(|| "Bilinmeyen Albüm".to_string());
    AlbumSummary {
        id: str_field(v, "id"),
        name,
        artist: opt_str_field(v, "artist").unwrap_or_else(|| "Bilinmeyen Sanatçı".to_string()),
        song_count: u32_field(v, "songCount"),
        duration: u64_field(v, "duration"),
        cover_art: opt_str_field(v, "coverArt"),
        year: v.get("year").and_then(|y| y.as_u64()).map(|y| y as u32),
        genre: opt_str_field(v, "genre"),
        created: opt_str_field(v, "created"),
    }
}

fn parse_artist_summary(v: &Value) -> ArtistSummary {
    ArtistSummary {
        id: str_field(v, "id"),
        name: str_field(v, "name"),
        album_count: u32_field(v, "albumCount"),
        cover_art: opt_str_field(v, "coverArt"),
    }
}

fn parse_track(v: &Value) -> Track {
    Track {
        id: str_field(v, "id"),
        title: str_field(v, "title"),
        artist: opt_str_field(v, "artist").unwrap_or_else(|| "Bilinmeyen Sanatçı".to_string()),
        album: opt_str_field(v, "album").unwrap_or_else(|| "Bilinmeyen Albüm".to_string()),
        album_id: opt_str_field(v, "albumId"),
        duration: u64_field(v, "duration"),
        bit_rate: v.get("bitRate").and_then(|n| n.as_u64()).map(|n| n as u32),
        suffix: opt_str_field(v, "suffix"),
        content_type: opt_str_field(v, "contentType"),
        cover_art: opt_str_field(v, "coverArt"),
        track_number: v.get("track").and_then(|n| n.as_u64()).map(|n| n as u32),
        year: v.get("year").and_then(|n| n.as_u64()).map(|n| n as u32),
        genre: opt_str_field(v, "genre"),
        is_starred: v.get("starred").is_some(),
        created: opt_str_field(v, "created"),
    }
}

fn clean_lyric_line(raw: &str) -> String {
    let mut s = raw.trim();
    // Strip TTML / Enhanced LRC speaker prefixes like "v1:", "v2:", "bg:"
    if let Some((prefix, rest)) = s.split_once(':') {
        let p = prefix.trim().to_ascii_lowercase();
        let is_voice_tag = p == "bg"
            || (p.starts_with('v') && p.len() >= 2 && p[1..].chars().all(|c| c.is_ascii_digit()));
        if is_voice_tag {
            s = rest.trim();
        }
    }
    s.to_string()
}

fn parse_lrc_timestamp(tag: &str) -> Option<u64> {
    let mut parts = tag.split(':');
    let mins: u64 = parts.next()?.trim().parse().ok()?;
    let sec_part = parts.next()?.trim();
    if let Some((sec_str, frac_str)) = sec_part.split_once('.') {
        let secs: u64 = sec_str.parse().ok()?;
        let frac: u64 = frac_str.parse().ok()?;
        let ms = match frac_str.len() {
            1 => frac * 100,
            2 => frac * 10,
            _ => frac.to_string()[..3].parse().unwrap_or(0),
        };
        Some((mins * 60 + secs) * 1000 + ms)
    } else {
        let secs: u64 = sec_part.parse().ok()?;
        Some((mins * 60 + secs) * 1000)
    }
}

fn parse_lrc_or_plain(raw: &str, source: &str) -> StructuredLyrics {
    let mut synced_lines: Vec<LyricLine> = Vec::new();
    let mut plain_lines: Vec<LyricLine> = Vec::new();

    for line in raw.lines() {
        let trimmed = line.trim();
        let mut rest = trimmed;
        let mut timestamps = Vec::new();

        while rest.starts_with('[') {
            if let Some(close_idx) = rest.find(']') {
                let tag = &rest[1..close_idx];
                if let Some(ms) = parse_lrc_timestamp(tag) {
                    timestamps.push(ms);
                    rest = &rest[close_idx + 1..];
                    continue;
                }
            }
            break;
        }

        if !timestamps.is_empty() {
            let text = clean_lyric_line(rest);
            for ts in timestamps {
                synced_lines.push(LyricLine {
                    start_ms: Some(ts),
                    text: text.clone(),
                });
            }
        } else if !trimmed.is_empty() && !(trimmed.starts_with('[') && trimmed.ends_with(']')) {
            plain_lines.push(LyricLine {
                start_ms: None,
                text: clean_lyric_line(trimmed),
            });
        }
    }

    if !synced_lines.is_empty() {
        synced_lines.sort_by_key(|l| l.start_ms.unwrap_or(0));
        StructuredLyrics {
            synced: true,
            lines: synced_lines,
            source: source.to_string(),
        }
    } else {
        StructuredLyrics {
            synced: false,
            lines: plain_lines,
            source: source.to_string(),
        }
    }
}
