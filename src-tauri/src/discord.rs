#[cfg(desktop)]
use std::collections::HashMap;
#[cfg(desktop)]
use std::sync::{
    mpsc::{self, Sender},
    Arc, Mutex,
};
#[cfg(desktop)]
use std::thread;
#[cfg(desktop)]
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[cfg(desktop)]
use discord_rich_presence::{
    activity::{Activity, ActivityType, Assets, StatusDisplayType, Timestamps},
    DiscordIpc, DiscordIpcClient,
};
use serde::{Deserialize, Serialize};
#[cfg(desktop)]
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresencePayload {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub format_badge: Option<String>,
    pub position_secs: f64,
    pub duration_secs: f64,
    pub is_playing: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordRpcStatus {
    pub enabled: bool,
    pub connected: bool,
    pub has_client_id: bool,
    pub error: Option<String>,
}

#[cfg(desktop)]
mod desktop_rpc {
    use super::*;

enum DiscordCommand {
    Configure {
        enabled: bool,
        client_id: String,
    },
    Update {
        payload: PresencePayload,
        artwork_url: Option<String>,
    },
    Clear,
}

struct SharedDiscordState {
    enabled: bool,
    connected: bool,
    client_id: String,
    error: Option<String>,
}

pub struct DiscordRpcManager {
    tx: Sender<DiscordCommand>,
    state: Arc<Mutex<SharedDiscordState>>,
    artwork_cache: Arc<Mutex<HashMap<String, Option<String>>>>,
    http: reqwest::Client,
}

impl DiscordRpcManager {
    pub fn new() -> Self {
        let (tx, rx) = mpsc::channel::<DiscordCommand>();
        let state = Arc::new(Mutex::new(SharedDiscordState {
            enabled: false,
            connected: false,
            client_id: String::new(),
            error: None,
        }));
        let artwork_cache = Arc::new(Mutex::new(HashMap::new()));

        let thread_state = Arc::clone(&state);

        thread::Builder::new()
            .name("liquidsonic-discord-rpc".to_string())
            .spawn(move || {
                let mut enabled = false;
                let mut client_id = String::new();
                let mut client: Option<DiscordIpcClient> = None;
                let mut connected = false;
                let mut last_payload: Option<(PresencePayload, Option<String>)> = None;

                let sync_status = |st: &Arc<Mutex<SharedDiscordState>>,
                                   en: bool,
                                   conn: bool,
                                   cid: &str,
                                   err: Option<String>| {
                    if let Ok(mut guard) = st.lock() {
                        guard.enabled = en;
                        guard.connected = conn;
                        guard.client_id = cid.to_string();
                        guard.error = err;
                    }
                };

                let disconnect_client = |client_slot: &mut Option<DiscordIpcClient>,
                                         conn: &mut bool| {
                    if let Some(mut c) = client_slot.take() {
                        let _ = c.clear_activity();
                        let _ = c.close();
                    }
                    *conn = false;
                };

                let ensure_connected = |client_slot: &mut Option<DiscordIpcClient>,
                                        conn: &mut bool,
                                        cid: &str|
                 -> Result<(), String> {
                    if cid.trim().is_empty() {
                        return Err("Discord Application ID girilmedi".to_string());
                    }
                    if *conn && client_slot.is_some() {
                        return Ok(());
                    }
                    let mut c = DiscordIpcClient::new(cid.trim());
                    match c.connect() {
                        Ok(()) => {
                            *client_slot = Some(c);
                            *conn = true;
                            Ok(())
                        }
                        Err(e) => {
                            *client_slot = None;
                            *conn = false;
                            Err(format!("Discord IPC bağlantısı kurulamadı: {}", e))
                        }
                    }
                };

                let apply_presence = |c: &mut DiscordIpcClient,
                                      payload: &PresencePayload,
                                      artwork_url: Option<&str>|
                 -> Result<(), String> {
                    if !payload.is_playing {
                        return c
                            .clear_activity()
                            .map_err(|e| format!("Aktivite temizlenemedi: {}", e));
                    }

                    let title = if payload.title.trim().len() >= 2 {
                        payload.title.trim().to_string()
                    } else {
                        format!("{} ", payload.title.trim())
                    };

                    let artist = if payload.artist.trim().len() >= 2 {
                        payload.artist.trim().to_string()
                    } else {
                        "Bilinmeyen Sanatçı".to_string()
                    };

                    let large_text = match &payload.format_badge {
                        Some(badge) if !badge.is_empty() => {
                            format!("{} • {}", payload.album, badge)
                        }
                        _ => payload.album.clone(),
                    };

                    let now_ms = SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .unwrap_or_default()
                        .as_millis() as i64;
                    let pos_ms = (payload.position_secs.max(0.0) * 1000.0) as i64;
                    let dur_ms = (payload.duration_secs.max(1.0) * 1000.0) as i64;
                    let start_ms = now_ms - pos_ms;
                    let end_ms = start_ms + dur_ms;

                    let mut assets = Assets::new().large_text(&large_text);
                    if let Some(url) = artwork_url {
                        if url.starts_with("https://") {
                            assets = assets.large_image(url);
                        }
                    }

                    let activity = Activity::new()
                        .activity_type(ActivityType::Listening)
                        .status_display_type(StatusDisplayType::State)
                        .name("LiquidSonic")
                        .details(&title)
                        .state(&artist)
                        .assets(assets)
                        .timestamps(Timestamps::new().start(start_ms).end(end_ms));

                    c.set_activity(activity)
                        .map_err(|e| format!("Aktivite gönderilemedi: {}", e))
                };

                loop {
                    match rx.recv_timeout(Duration::from_secs(12)) {
                        Ok(cmd) => match cmd {
                            DiscordCommand::Configure {
                                enabled: new_en,
                                client_id: new_id,
                            } => {
                                let trimmed_id = new_id.trim().to_string();
                                let id_changed = trimmed_id != client_id;
                                enabled = new_en;
                                client_id = trimmed_id;

                                if !enabled || client_id.is_empty() {
                                    disconnect_client(&mut client, &mut connected);
                                    let err = if enabled && client_id.is_empty() {
                                        Some("Discord Application ID girin".to_string())
                                    } else {
                                        None
                                    };
                                    sync_status(&thread_state, enabled, false, &client_id, err);
                                    continue;
                                }

                                if id_changed {
                                    disconnect_client(&mut client, &mut connected);
                                }

                                match ensure_connected(&mut client, &mut connected, &client_id) {
                                    Ok(()) => {
                                        if let (Some(c), Some((ref p, ref art))) =
                                            (client.as_mut(), &last_payload)
                                        {
                                            let _ = apply_presence(c, p, art.as_deref());
                                        }
                                        sync_status(&thread_state, enabled, true, &client_id, None);
                                    }
                                    Err(err) => {
                                        sync_status(
                                            &thread_state,
                                            enabled,
                                            false,
                                            &client_id,
                                            Some(err),
                                        );
                                    }
                                }
                            }
                            DiscordCommand::Update {
                                payload,
                                artwork_url,
                            } => {
                                last_payload = Some((payload.clone(), artwork_url.clone()));
                                if !enabled || client_id.is_empty() {
                                    continue;
                                }

                                if let Err(err) =
                                    ensure_connected(&mut client, &mut connected, &client_id)
                                {
                                    sync_status(
                                        &thread_state,
                                        enabled,
                                        false,
                                        &client_id,
                                        Some(err),
                                    );
                                    continue;
                                }

                                if let Some(c) = client.as_mut() {
                                    if let Err(_first_err) =
                                        apply_presence(c, &payload, artwork_url.as_deref())
                                    {
                                        // Discord may have restarted — attempt one clean reconnect
                                        disconnect_client(&mut client, &mut connected);
                                        match ensure_connected(
                                            &mut client,
                                            &mut connected,
                                            &client_id,
                                        ) {
                                            Ok(()) => {
                                                if let Some(c2) = client.as_mut() {
                                                    if let Err(err2) = apply_presence(
                                                        c2,
                                                        &payload,
                                                        artwork_url.as_deref(),
                                                    ) {
                                                        sync_status(
                                                            &thread_state,
                                                            enabled,
                                                            false,
                                                            &client_id,
                                                            Some(err2),
                                                        );
                                                    } else {
                                                        sync_status(
                                                            &thread_state,
                                                            enabled,
                                                            true,
                                                            &client_id,
                                                            None,
                                                        );
                                                    }
                                                }
                                            }
                                            Err(err) => {
                                                sync_status(
                                                    &thread_state,
                                                    enabled,
                                                    false,
                                                    &client_id,
                                                    Some(err),
                                                );
                                            }
                                        }
                                    } else {
                                        sync_status(&thread_state, enabled, true, &client_id, None);
                                    }
                                }
                            }
                            DiscordCommand::Clear => {
                                last_payload = None;
                                if let Some(c) = client.as_mut() {
                                    let _ = c.clear_activity();
                                }
                            }
                        },
                        Err(mpsc::RecvTimeoutError::Timeout) => {
                            // Periodically auto-connect if Discord was launched after LiquidSonic
                            if enabled && !client_id.is_empty() && !connected {
                                if ensure_connected(&mut client, &mut connected, &client_id).is_ok()
                                {
                                    if let (Some(c), Some((ref p, ref art))) =
                                        (client.as_mut(), &last_payload)
                                    {
                                        let _ = apply_presence(c, p, art.as_deref());
                                    }
                                    sync_status(&thread_state, enabled, true, &client_id, None);
                                }
                            }
                        }
                        Err(mpsc::RecvTimeoutError::Disconnected) => {
                            disconnect_client(&mut client, &mut connected);
                            break;
                        }
                    }
                }
            })
            .expect("Failed to spawn LiquidSonic Discord RPC thread");

        Self {
            tx,
            state,
            artwork_cache,
            http: reqwest::Client::builder()
                .user_agent("LiquidSonic/0.1.0")
                .timeout(Duration::from_millis(2500))
                .build()
                .expect("Failed to build Discord artwork HTTP client"),
        }
    }

    pub fn configure(&self, enabled: bool, client_id: String) {
        let _ = self.tx.send(DiscordCommand::Configure { enabled, client_id });
    }

    pub fn clear(&self) {
        let _ = self.tx.send(DiscordCommand::Clear);
    }

    pub fn status(&self) -> DiscordRpcStatus {
        self.state
            .lock()
            .map(|g| DiscordRpcStatus {
                enabled: g.enabled,
                connected: g.connected,
                has_client_id: !g.client_id.trim().is_empty(),
                error: g.error.clone(),
            })
            .unwrap_or(DiscordRpcStatus {
                enabled: false,
                connected: false,
                has_client_id: false,
                error: None,
            })
    }

    /// Updates Discord Rich Presence and resolves public album artwork asynchronously without
    /// ever leaking private Navidrome URLs or Subsonic auth tokens to Discord.
    pub fn update_presence(&self, payload: PresencePayload) {
        let enabled = self.state.lock().map(|g| g.enabled).unwrap_or(false);
        if !enabled {
            return;
        }

        if !payload.is_playing {
            let _ = self.tx.send(DiscordCommand::Update {
                payload,
                artwork_url: None,
            });
            return;
        }

        let cache_key = format!(
            "{}::{}",
            payload.artist.trim().to_lowercase(),
            payload.album.trim().to_lowercase()
        );

        let cached = self
            .artwork_cache
            .lock()
            .ok()
            .and_then(|c| c.get(&cache_key).cloned());

        if let Some(artwork_url) = cached {
            let _ = self.tx.send(DiscordCommand::Update {
                payload,
                artwork_url,
            });
            return;
        }

        // Send immediately without waiting for network, then enrich with cover art if found
        let _ = self.tx.send(DiscordCommand::Update {
            payload: payload.clone(),
            artwork_url: None,
        });

        let http = self.http.clone();
        let tx = self.tx.clone();
        let cache = Arc::clone(&self.artwork_cache);

        tauri::async_runtime::spawn(async move {
            let query = format!("{} {}", payload.artist, payload.album);
            let fetched_url = lookup_public_artwork(&http, &query).await;

            if let Ok(mut c) = cache.lock() {
                if c.len() > 120 {
                    c.clear();
                }
                c.insert(cache_key, fetched_url.clone());
            }

            if fetched_url.is_some() {
                let _ = tx.send(DiscordCommand::Update {
                    payload,
                    artwork_url: fetched_url,
                });
            }
        });
    }
}

async fn lookup_public_artwork(http: &reqwest::Client, term: &str) -> Option<String> {
    let resp = http
        .get("https://itunes.apple.com/search")
        .query(&[("term", term), ("entity", "album"), ("limit", "1")])
        .send()
        .await
        .ok()?;
    let json: Value = resp.json().await.ok()?;
    let raw_url = json
        .get("results")?
        .as_array()?
        .first()?
        .get("artworkUrl100")?
        .as_str()?;

    Some(raw_url.replace("100x100bb", "512x512bb"))
}
}

#[cfg(desktop)]
pub use desktop_rpc::DiscordRpcManager;

#[cfg(not(desktop))]
pub struct DiscordRpcManager;

#[cfg(not(desktop))]
impl DiscordRpcManager {
    pub fn new() -> Self {
        Self
    }

    pub fn configure(&self, _enabled: bool, _client_id: String) {}

    pub fn status(&self) -> DiscordRpcStatus {
        DiscordRpcStatus {
            enabled: false,
            connected: false,
            has_client_id: false,
            error: None,
        }
    }

    pub fn clear(&self) {}

    pub fn update_presence(&self, _payload: PresencePayload) {}
}
