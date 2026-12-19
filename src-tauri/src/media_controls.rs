use std::ffi::c_void;
#[cfg(desktop)]
use std::sync::Mutex;
#[cfg(desktop)]
use std::time::Duration;

#[cfg(desktop)]
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use serde::{Deserialize, Serialize};
#[cfg(desktop)]
use souvlaki::{
    MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition, PlatformConfig,
};
use tauri::AppHandle;
#[cfg(desktop)]
use tauri::Emitter;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OsMediaPayload {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub cover_data_uri: Option<String>,
    pub position_secs: f64,
    pub duration_secs: f64,
    pub is_playing: bool,
}

#[cfg(desktop)]
mod desktop_media {
    use super::*;

pub struct OsMediaManager {
    controls: Mutex<Option<MediaControls>>,
    last_cover_hash: Mutex<Option<u64>>,
    last_cover_url: Mutex<Option<String>>,
}

impl OsMediaManager {
    pub fn new(app_handle: AppHandle, hwnd: Option<*mut c_void>) -> Self {
        let config = PlatformConfig {
            display_name: "LiquidSonic",
            dbus_name: "com.liquidsonic.app",
            hwnd,
        };

        let controls = match MediaControls::new(config) {
            Ok(mut mc) => {
                let handle = app_handle.clone();
                if let Err(err) = mc.attach(move |event: MediaControlEvent| match event {
                    MediaControlEvent::Play => {
                        let _ = handle.emit("media://play", ());
                    }
                    MediaControlEvent::Pause | MediaControlEvent::Stop => {
                        let _ = handle.emit("media://pause", ());
                    }
                    MediaControlEvent::Toggle => {
                        let _ = handle.emit("media://play-pause", ());
                    }
                    MediaControlEvent::Next => {
                        let _ = handle.emit("media://next", ());
                    }
                    MediaControlEvent::Previous => {
                        let _ = handle.emit("media://previous", ());
                    }
                    MediaControlEvent::SetPosition(MediaPosition(dur)) => {
                        let _ = handle.emit("media://seek", dur.as_secs_f64());
                    }
                    _ => {}
                }) {
                    eprintln!("OS media controls attach error: {}", err);
                    None
                } else {
                    Some(mc)
                }
            }
            Err(err) => {
                eprintln!("OS media controls init error: {}", err);
                None
            }
        };

        Self {
            controls: Mutex::new(controls),
            last_cover_hash: Mutex::new(None),
            last_cover_url: Mutex::new(None),
        }
    }

    fn resolve_cover_file_url(&self, data_uri: Option<&str>) -> Option<String> {
        let uri = data_uri?;
        if !uri.starts_with("data:image/") {
            return None;
        }
        // Windows SMTC does not support SVG thumbnails
        if uri.starts_with("data:image/svg") {
            return None;
        }

        let (header, b64) = uri.split_once(",")?;
        if !header.contains(";base64") {
            return None;
        }

        // Fast lightweight fingerprint so we don't rewrite the temp file on every play/pause
        let hash = simple_hash(b64);
        if let Ok(last) = self.last_cover_hash.lock() {
            if *last == Some(hash) {
                if let Ok(cached_url) = self.last_cover_url.lock() {
                    if cached_url.is_some() {
                        return cached_url.clone();
                    }
                }
            }
        }

        let bytes = BASE64.decode(b64).ok()?;
        let ext = if header.contains("image/png") {
            "png"
        } else if header.contains("image/webp") {
            "webp"
        } else {
            "jpg"
        };

        let path = std::env::temp_dir().join(format!("liquidsonic_smtc_cover.{}", ext));
        std::fs::write(&path, &bytes).ok()?;
        let file_url = format!("file://{}", path.to_string_lossy());

        if let Ok(mut last) = self.last_cover_hash.lock() {
            *last = Some(hash);
        }
        if let Ok(mut cached_url) = self.last_cover_url.lock() {
            *cached_url = Some(file_url.clone());
        }

        Some(file_url)
    }

    pub fn update(&self, payload: &OsMediaPayload) {
        let cover_url = self.resolve_cover_file_url(payload.cover_data_uri.as_deref());
        let Ok(mut guard) = self.controls.lock() else {
            return;
        };
        let Some(mc) = guard.as_mut() else {
            return;
        };

        let duration = if payload.duration_secs > 0.0 {
            Some(Duration::from_secs_f64(payload.duration_secs))
        } else {
            None
        };

        let metadata = MediaMetadata {
            title: Some(payload.title.as_str()),
            artist: Some(payload.artist.as_str()),
            album: Some(payload.album.as_str()),
            cover_url: cover_url.as_deref(),
            duration,
        };
        let _ = mc.set_metadata(metadata);

        let progress = Some(MediaPosition(Duration::from_secs_f64(
            payload.position_secs.max(0.0),
        )));
        let playback = if payload.is_playing {
            MediaPlayback::Playing { progress }
        } else {
            MediaPlayback::Paused { progress }
        };
        let _ = mc.set_playback(playback);
    }

    pub fn clear(&self) {
        if let Ok(mut guard) = self.controls.lock() {
            if let Some(mc) = guard.as_mut() {
                let _ = mc.set_playback(MediaPlayback::Stopped);
            }
        }
    }
}

fn simple_hash(s: &str) -> u64 {
    let bytes = s.as_bytes();
    let mut h: u64 = 14695981039346656037;
    // Sample every 16th byte + length for instant O(n/16) fingerprint
    let step = (bytes.len() / 512).max(1);
    let mut i = 0;
    while i < bytes.len() {
        h ^= bytes[i] as u64;
        h = h.wrapping_mul(1099511628211);
        i += step;
    }
    h ^= bytes.len() as u64;
    h
}
}

#[cfg(desktop)]
pub use desktop_media::OsMediaManager;

#[cfg(not(desktop))]
pub struct OsMediaManager;

#[cfg(not(desktop))]
impl OsMediaManager {
    pub fn new(_app_handle: AppHandle, _hwnd: Option<*mut c_void>) -> Self {
        Self
    }

    pub fn update(&self, _payload: &OsMediaPayload) {}

    pub fn clear(&self) {}
}
