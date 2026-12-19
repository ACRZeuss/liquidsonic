#[cfg(desktop)]
pub mod rodio_backend;

use serde::{Deserialize, Serialize};
use thiserror::Error;

#[allow(dead_code)]
#[derive(Debug, Error)]
pub enum AudioError {
    #[error("Ses çıkış aygıtı başlatılamadı: {0}")]
    OutputInit(String),
    #[error("Ses akışı indirilemedi: {0}")]
    StreamFetch(String),
    #[error("Ses formatı çözümlenemedi: {0}")]
    Decode(String),
    #[error("Konumlama (seek) desteklenmiyor veya başarısız: {0}")]
    Seek(String),
    #[error("Ses motoru iletişim hatası: {0}")]
    Channel(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackStatus {
    pub track_id: Option<String>,
    pub is_playing: bool,
    pub is_loading: bool,
    pub position_secs: f64,
    pub duration_secs: f64,
    pub volume: f32,
    pub error: Option<String>,
}

impl Default for PlaybackStatus {
    fn default() -> Self {
        Self {
            track_id: None,
            is_playing: false,
            is_loading: false,
            position_secs: 0.0,
            duration_secs: 0.0,
            volume: 0.85,
            error: None,
        }
    }
}

/// Modular AudioBackend trait so rodio+symphonia or future gapless engines can be swapped cleanly.
pub trait AudioBackend: Send + Sync {
    fn play_stream(
        &self,
        url: String,
        track_id: String,
        duration_hint: Option<f64>,
    ) -> Result<(), AudioError>;
    fn preload_stream(&self, url: String, track_id: String) -> Result<(), AudioError>;
    fn pause(&self) -> Result<(), AudioError>;
    fn resume(&self) -> Result<(), AudioError>;
    fn stop(&self) -> Result<(), AudioError>;
    fn seek(&self, position_secs: f64) -> Result<(), AudioError>;
    fn set_volume(&self, volume: f32) -> Result<(), AudioError>;
    fn status(&self) -> PlaybackStatus;
}

/// Lightweight no-op backend used on mobile targets where native HTML5 Audio + MediaSession handles playback.
#[cfg(not(desktop))]
pub struct NoopAudioBackend;

#[cfg(not(desktop))]
impl NoopAudioBackend {
    pub fn new() -> Self {
        Self
    }
}

#[cfg(not(desktop))]
impl AudioBackend for NoopAudioBackend {
    fn play_stream(
        &self,
        _url: String,
        _track_id: String,
        _duration_hint: Option<f64>,
    ) -> Result<(), AudioError> {
        Ok(())
    }

    fn preload_stream(&self, _url: String, _track_id: String) -> Result<(), AudioError> {
        Ok(())
    }

    fn pause(&self) -> Result<(), AudioError> {
        Ok(())
    }

    fn resume(&self) -> Result<(), AudioError> {
        Ok(())
    }

    fn stop(&self) -> Result<(), AudioError> {
        Ok(())
    }

    fn seek(&self, _position_secs: f64) -> Result<(), AudioError> {
        Ok(())
    }

    fn set_volume(&self, _volume: f32) -> Result<(), AudioError> {
        Ok(())
    }

    fn status(&self) -> PlaybackStatus {
        PlaybackStatus::default()
    }
}
