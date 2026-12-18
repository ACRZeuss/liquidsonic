use std::collections::{HashMap, VecDeque};
use std::io::{self, Read, Seek, SeekFrom};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    mpsc::{self, Sender},
    Arc, Condvar, Mutex,
};
use std::thread;
use std::time::{Duration, Instant};

use rodio::{Decoder, OutputStream, Sink, Source};
use tauri::{AppHandle, Emitter};

use crate::audio::{AudioBackend, AudioError, PlaybackStatus};

/// Start decoding as soon as 64 KB arrives (instant playback without waiting for full FLAC).
const INITIAL_BUFFER_BYTES: usize = 64 * 1024;
/// Keep current track + next preloaded track in memory to stay lightweight on RAM.
const MAX_CACHED_STREAMS: usize = 2;

/// Maps linear UI slider [0.0..1.0] to a perceptual logarithmic-like gain curve (v^2.8)
/// so low volume levels (1%–25%) are whisper-quiet and finely controllable.
#[inline]
fn perceptual_gain(linear_vol: f32) -> f32 {
    let v = linear_vol.clamp(0.0, 1.0);
    if v <= 0.001 {
        0.0
    } else {
        v.powf(2.8)
    }
}

struct StreamBuffer {
    data: Vec<u8>,
    content_length: Option<u64>,
    finished: bool,
    cancelled: bool,
    error: Option<String>,
}

impl StreamBuffer {
    fn new() -> Self {
        Self {
            data: Vec::with_capacity(256 * 1024),
            content_length: None,
            finished: false,
            cancelled: false,
            error: None,
        }
    }
}

type SharedStream = Arc<(Mutex<StreamBuffer>, Condvar)>;

/// Progressive Read + Seek wrapper that feeds bytes to rodio/symphonia while HTTP download continues.
struct ProgressiveReader {
    shared: SharedStream,
    pos: u64,
}

impl ProgressiveReader {
    fn new(shared: SharedStream) -> Self {
        Self { shared, pos: 0 }
    }
}

impl Read for ProgressiveReader {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        let (lock, cvar) = &*self.shared;
        let mut guard = lock
            .lock()
            .map_err(|_| io::Error::new(io::ErrorKind::Other, "stream mutex poisoned"))?;

        loop {
            let pos = self.pos as usize;
            if pos < guard.data.len() {
                let available = guard.data.len() - pos;
                let to_copy = available.min(out.len());
                out[..to_copy].copy_from_slice(&guard.data[pos..pos + to_copy]);
                self.pos += to_copy as u64;
                return Ok(to_copy);
            }

            if guard.cancelled {
                return Ok(0);
            }

            if let Some(ref err) = guard.error {
                return Err(io::Error::new(io::ErrorKind::UnexpectedEof, err.clone()));
            }

            if guard.finished {
                return Ok(0);
            }

            guard = cvar
                .wait(guard)
                .map_err(|_| io::Error::new(io::ErrorKind::Other, "stream condvar poisoned"))?;
        }
    }
}

impl Seek for ProgressiveReader {
    fn seek(&mut self, style: SeekFrom) -> io::Result<u64> {
        let (lock, _) = &*self.shared;
        let guard = lock
            .lock()
            .map_err(|_| io::Error::new(io::ErrorKind::Other, "stream mutex poisoned"))?;

        let target: i64 = match style {
            SeekFrom::Start(p) => p as i64,
            SeekFrom::Current(delta) => self.pos as i64 + delta,
            SeekFrom::End(delta) => {
                if let Some(len) = guard.content_length {
                    len as i64 + delta
                } else if guard.finished {
                    guard.data.len() as i64 + delta
                } else {
                    return Err(io::Error::new(
                        io::ErrorKind::Unsupported,
                        "Akış boyutu henüz bilinmiyor",
                    ));
                }
            }
        };

        if target < 0 {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "Negatif konuma sarma yapılamaz",
            ));
        }

        self.pos = target as u64;
        Ok(self.pos)
    }
}

struct StreamCache {
    entries: HashMap<String, SharedStream>,
    order: VecDeque<String>,
}

impl StreamCache {
    fn new() -> Self {
        Self {
            entries: HashMap::new(),
            order: VecDeque::new(),
        }
    }

    fn get(&self, track_id: &str) -> Option<SharedStream> {
        let stream = self.entries.get(track_id)?;
        let guard = stream.0.lock().ok()?;
        if guard.cancelled || guard.error.is_some() {
            return None;
        }
        Some(Arc::clone(stream))
    }

    fn insert(&mut self, track_id: String, stream: SharedStream) {
        if let Some(pos) = self.order.iter().position(|id| id == &track_id) {
            self.order.remove(pos);
        }
        self.entries.insert(track_id.clone(), stream);
        self.order.push_back(track_id);

        while self.order.len() > MAX_CACHED_STREAMS {
            if let Some(evicted_id) = self.order.pop_front() {
                if let Some(old) = self.entries.remove(&evicted_id) {
                    if let Ok(mut buf) = old.0.lock() {
                        if !buf.finished {
                            buf.cancelled = true;
                            old.1.notify_all();
                        }
                    }
                }
            }
        }
    }

    fn remove(&mut self, track_id: &str) {
        self.entries.remove(track_id);
        if let Some(pos) = self.order.iter().position(|id| id == track_id) {
            self.order.remove(pos);
        }
    }
}

enum AudioCommand {
    PrepareLoading,
    LoadStream {
        generation: u64,
        track_id: String,
        stream: SharedStream,
        duration_hint: Option<f64>,
    },
    Pause,
    Resume,
    Stop,
    Seek(f64),
    SetVolume(f32),
}

struct SharedState {
    track_id: Option<String>,
    is_playing: bool,
    is_loading: bool,
    base_position_secs: f64,
    started_at: Option<Instant>,
    duration_secs: f64,
    volume: f32,
    error: Option<String>,
}

impl Default for SharedState {
    fn default() -> Self {
        Self {
            track_id: None,
            is_playing: false,
            is_loading: false,
            base_position_secs: 0.0,
            started_at: None,
            duration_secs: 0.0,
            volume: 0.85,
            error: None,
        }
    }
}

impl SharedState {
    fn current_position(&self) -> f64 {
        let mut pos = self.base_position_secs;
        if self.is_playing {
            if let Some(started) = self.started_at {
                pos += started.elapsed().as_secs_f64();
            }
        }
        if self.duration_secs > 0.0 {
            pos.clamp(0.0, self.duration_secs)
        } else {
            pos.max(0.0)
        }
    }

    fn snapshot(&self) -> PlaybackStatus {
        PlaybackStatus {
            track_id: self.track_id.clone(),
            is_playing: self.is_playing,
            is_loading: self.is_loading,
            position_secs: self.current_position(),
            duration_secs: self.duration_secs,
            volume: self.volume,
            error: self.error.clone(),
        }
    }
}

pub struct RodioSymphoniaBackend {
    tx: Sender<AudioCommand>,
    state: Arc<Mutex<SharedState>>,
    generation: Arc<AtomicU64>,
    cache: Arc<Mutex<StreamCache>>,
    active_stream: Arc<Mutex<Option<SharedStream>>>,
    http: reqwest::Client,
}

impl RodioSymphoniaBackend {
    pub fn new(app_handle: AppHandle) -> Self {
        let (tx, rx) = mpsc::channel::<AudioCommand>();
        let state = Arc::new(Mutex::new(SharedState::default()));
        let generation = Arc::new(AtomicU64::new(0));
        let cache = Arc::new(Mutex::new(StreamCache::new()));
        let active_stream: Arc<Mutex<Option<SharedStream>>> = Arc::new(Mutex::new(None));

        let thread_state = Arc::clone(&state);
        let thread_gen = Arc::clone(&generation);

        thread::Builder::new()
            .name("liquidsonic-audio".to_string())
            .spawn(move || {
                let output = OutputStream::try_default();
                let (_stream, handle) = match output {
                    Ok(pair) => pair,
                    Err(err) => {
                        if let Ok(mut st) = thread_state.lock() {
                            st.error = Some(format!("Ses aygıtı açılamadı: {}", err));
                        }
                        return;
                    }
                };

                let mut active_sink: Option<Sink> = None;
                let mut active_thread_stream: Option<SharedStream> = None;
                let mut current_volume: f32 = 0.85;
                let mut notified_ended = true;

                loop {
                    // Block with zero CPU wakeups when idle/paused; poll every 160ms only while playing
                    let next_cmd = if active_sink.as_ref().map(|s| !s.is_paused()).unwrap_or(false)
                        && !notified_ended
                    {
                        rx.recv_timeout(Duration::from_millis(160))
                    } else {
                        rx.recv().map_err(|_| mpsc::RecvTimeoutError::Disconnected)
                    };

                    match next_cmd {
                        Ok(cmd) => match cmd {
                            AudioCommand::PrepareLoading => {
                                if let Some(sink) = active_sink.take() {
                                    sink.stop();
                                }
                                active_thread_stream = None;
                                notified_ended = true;
                            }
                            AudioCommand::LoadStream {
                                generation: req_gen,
                                track_id,
                                stream,
                                duration_hint,
                            } => {
                                if req_gen != thread_gen.load(Ordering::SeqCst) {
                                    continue;
                                }

                                if let Some(sink) = active_sink.take() {
                                    sink.stop();
                                }

                                let reader = ProgressiveReader::new(Arc::clone(&stream));
                                match Decoder::new(reader) {
                                    Ok(source) => {
                                        if req_gen != thread_gen.load(Ordering::SeqCst) {
                                            continue;
                                        }

                                        let decoded_dur = source
                                            .total_duration()
                                            .map(|d| d.as_secs_f64())
                                            .filter(|&d| d > 0.0)
                                            .or(duration_hint)
                                            .unwrap_or(0.0);

                                        match Sink::try_new(&handle) {
                                            Ok(sink) => {
                                                sink.set_volume(perceptual_gain(current_volume));
                                                sink.append(source);
                                                sink.play();
                                                active_sink = Some(sink);
                                                active_thread_stream = Some(stream);
                                                notified_ended = false;

                                                if let Ok(mut st) = thread_state.lock() {
                                                    st.track_id = Some(track_id);
                                                    st.is_playing = true;
                                                    st.is_loading = false;
                                                    st.base_position_secs = 0.0;
                                                    st.started_at = Some(Instant::now());
                                                    st.duration_secs = decoded_dur;
                                                    st.error = None;
                                                }
                                            }
                                            Err(err) => {
                                                if let Ok(mut st) = thread_state.lock() {
                                                    st.is_loading = false;
                                                    st.is_playing = false;
                                                    st.error = Some(format!("Sink hatası: {}", err));
                                                }
                                            }
                                        }
                                    }
                                    Err(err) => {
                                        if req_gen == thread_gen.load(Ordering::SeqCst) {
                                            if let Ok(mut st) = thread_state.lock() {
                                                st.is_loading = false;
                                                st.is_playing = false;
                                                st.error =
                                                    Some(format!("Çözümleme hatası: {}", err));
                                            }
                                        }
                                    }
                                }
                            }
                            AudioCommand::Pause => {
                                if let Some(sink) = &active_sink {
                                    sink.pause();
                                }
                                if let Ok(mut st) = thread_state.lock() {
                                    st.base_position_secs = st.current_position();
                                    st.started_at = None;
                                    st.is_playing = false;
                                }
                            }
                            AudioCommand::Resume => {
                                if let Some(sink) = &active_sink {
                                    sink.play();
                                    if let Ok(mut st) = thread_state.lock() {
                                        st.started_at = Some(Instant::now());
                                        st.is_playing = true;
                                    }
                                }
                            }
                            AudioCommand::Stop => {
                                if let Some(sink) = active_sink.take() {
                                    sink.stop();
                                }
                                active_thread_stream = None;
                                notified_ended = true;
                                if let Ok(mut st) = thread_state.lock() {
                                    st.is_playing = false;
                                    st.is_loading = false;
                                    st.base_position_secs = 0.0;
                                    st.started_at = None;
                                }
                            }
                            AudioCommand::Seek(pos_secs) => {
                                let clamped = pos_secs.max(0.0);
                                let target_dur = Duration::from_secs_f64(clamped);

                                let direct_ok = if let Some(sink) = &active_sink {
                                    sink.try_seek(target_dur).is_ok()
                                } else {
                                    false
                                };

                                if direct_ok {
                                    if let Ok(mut st) = thread_state.lock() {
                                        st.base_position_secs = clamped;
                                        if st.is_playing {
                                            st.started_at = Some(Instant::now());
                                        }
                                        st.error = None;
                                    }
                                } else if let Some(stream) = active_thread_stream.as_ref() {
                                    // Fallback when initial stream lacked Content-Length or seektable:
                                    // re-open Decoder on the buffered stream (now seekable or via skip_duration).
                                    let was_playing = active_sink
                                        .as_ref()
                                        .map(|s| !s.is_paused())
                                        .unwrap_or(true);

                                    let reader = ProgressiveReader::new(Arc::clone(stream));
                                    match Decoder::new(reader) {
                                        Ok(mut source) => {
                                            let seek_succeeded = source.try_seek(target_dur).is_ok();
                                            match Sink::try_new(&handle) {
                                                Ok(new_sink) => {
                                                    new_sink.set_volume(perceptual_gain(
                                                        current_volume,
                                                    ));
                                                    if seek_succeeded {
                                                        new_sink.append(source);
                                                    } else {
                                                        new_sink.append(
                                                            source.skip_duration(target_dur),
                                                        );
                                                    }
                                                    if was_playing {
                                                        new_sink.play();
                                                    } else {
                                                        new_sink.pause();
                                                    }
                                                    if let Some(old) = active_sink.replace(new_sink) {
                                                        old.stop();
                                                    }
                                                    notified_ended = false;
                                                    if let Ok(mut st) = thread_state.lock() {
                                                        st.base_position_secs = clamped;
                                                        st.started_at = if was_playing {
                                                            Some(Instant::now())
                                                        } else {
                                                            None
                                                        };
                                                        st.is_playing = was_playing;
                                                        st.error = None;
                                                    }
                                                }
                                                Err(err) => {
                                                    if let Ok(mut st) = thread_state.lock() {
                                                        st.error =
                                                            Some(format!("Sink hatası: {}", err));
                                                    }
                                                }
                                            }
                                        }
                                        Err(err) => {
                                            if let Ok(mut st) = thread_state.lock() {
                                                st.error =
                                                    Some(format!("Sarma hatası: {}", err));
                                            }
                                        }
                                    }
                                }
                            }
                            AudioCommand::SetVolume(vol) => {
                                current_volume = vol.clamp(0.0, 1.0);
                                if let Some(sink) = &active_sink {
                                    sink.set_volume(perceptual_gain(current_volume));
                                }
                                if let Ok(mut st) = thread_state.lock() {
                                    st.volume = current_volume;
                                }
                            }
                        },
                        Err(mpsc::RecvTimeoutError::Timeout) => {
                            if let Some(sink) = &active_sink {
                                if sink.empty() && !notified_ended {
                                    notified_ended = true;
                                    let ended_track_id = if let Ok(mut st) = thread_state.lock() {
                                        st.is_playing = false;
                                        st.started_at = None;
                                        st.base_position_secs = st.duration_secs;
                                        st.track_id.clone()
                                    } else {
                                        None
                                    };
                                    let _ = app_handle.emit("audio://track-ended", ended_track_id);
                                }
                            }
                        }
                        Err(mpsc::RecvTimeoutError::Disconnected) => break,
                    }
                }
            })
            .expect("Failed to spawn LiquidSonic audio thread");

        Self {
            tx,
            state,
            generation,
            cache,
            active_stream,
            http: reqwest::Client::builder()
                .user_agent("LiquidSonic/0.1.0")
                .pool_max_idle_per_host(6)
                .build()
                .expect("Failed to build audio HTTP client"),
        }
    }

    fn spawn_stream_download(
        &self,
        url: String,
        track_id: String,
        stream: SharedStream,
        play_on_ready: Option<(u64, Option<f64>)>,
    ) {
        let http = self.http.clone();
        let tx = self.tx.clone();
        let state = Arc::clone(&self.state);
        let gen_ref = Arc::clone(&self.generation);
        let cache = Arc::clone(&self.cache);

        tauri::async_runtime::spawn(async move {
            let mut dispatched_play = false;

            let resp = match http.get(&url).send().await {
                Ok(r) => r,
                Err(err) => {
                    let msg = format!("Sunucuya bağlanılamadı: {}", err);
                    if let Ok(mut buf) = stream.0.lock() {
                        buf.error = Some(msg.clone());
                        stream.1.notify_all();
                    }
                    if let Ok(mut c) = cache.lock() {
                        c.remove(&track_id);
                    }
                    if let Some((req_gen, _)) = play_on_ready {
                        if req_gen == gen_ref.load(Ordering::SeqCst) {
                            if let Ok(mut st) = state.lock() {
                                st.is_loading = false;
                                st.error = Some(msg);
                            }
                        }
                    }
                    return;
                }
            };

            if !resp.status().is_success() {
                let msg = format!("Akış HTTP hatası: {}", resp.status());
                if let Ok(mut buf) = stream.0.lock() {
                    buf.error = Some(msg.clone());
                    stream.1.notify_all();
                }
                if let Ok(mut c) = cache.lock() {
                    c.remove(&track_id);
                }
                if let Some((req_gen, _)) = play_on_ready {
                    if req_gen == gen_ref.load(Ordering::SeqCst) {
                        if let Ok(mut st) = state.lock() {
                            st.is_loading = false;
                            st.error = Some(msg);
                        }
                    }
                }
                return;
            }

            if let Some(len) = resp.content_length() {
                if let Ok(mut buf) = stream.0.lock() {
                    buf.content_length = Some(len);
                    // Pre-reserve up to 4 MB chunks safely without huge upfront allocation
                    let reserve = (len as usize).min(4 * 1024 * 1024);
                    if reserve > buf.data.capacity() {
                        let additional = reserve - buf.data.len();
                        buf.data.reserve(additional);
                    }
                }
            }

            let mut resp = resp;
            loop {
                // Stop downloading immediately if this stream was cancelled
                if let Ok(buf) = stream.0.lock() {
                    if buf.cancelled {
                        return;
                    }
                }

                match resp.chunk().await {
                    Ok(Some(chunk)) => {
                        let current_len = if let Ok(mut buf) = stream.0.lock() {
                            if buf.cancelled {
                                return;
                            }
                            buf.data.extend_from_slice(&chunk);
                            let len = buf.data.len();
                            stream.1.notify_all();
                            len
                        } else {
                            return;
                        };

                        if !dispatched_play {
                            if let Some((req_gen, duration_hint)) = play_on_ready {
                                if current_len >= INITIAL_BUFFER_BYTES {
                                    dispatched_play = true;
                                    if req_gen == gen_ref.load(Ordering::SeqCst) {
                                        let _ = tx.send(AudioCommand::LoadStream {
                                            generation: req_gen,
                                            track_id: track_id.clone(),
                                            stream: Arc::clone(&stream),
                                            duration_hint,
                                        });
                                    }
                                }
                            }
                        }
                    }
                    Ok(None) => {
                        if let Ok(mut buf) = stream.0.lock() {
                            buf.finished = true;
                            stream.1.notify_all();
                        }

                        if !dispatched_play {
                            if let Some((req_gen, duration_hint)) = play_on_ready {
                                if req_gen == gen_ref.load(Ordering::SeqCst) {
                                    let _ = tx.send(AudioCommand::LoadStream {
                                        generation: req_gen,
                                        track_id: track_id.clone(),
                                        stream: Arc::clone(&stream),
                                        duration_hint,
                                    });
                                }
                            }
                        }
                        break;
                    }
                    Err(err) => {
                        let msg = format!("Akış okunamadı: {}", err);
                        if let Ok(mut buf) = stream.0.lock() {
                            buf.error = Some(msg.clone());
                            stream.1.notify_all();
                        }
                        if let Ok(mut c) = cache.lock() {
                            c.remove(&track_id);
                        }
                        if let Some((req_gen, _)) = play_on_ready {
                            if req_gen == gen_ref.load(Ordering::SeqCst) {
                                if let Ok(mut st) = state.lock() {
                                    st.is_loading = false;
                                    st.error = Some(msg);
                                }
                            }
                        }
                        break;
                    }
                }
            }
        });
    }
}

impl AudioBackend for RodioSymphoniaBackend {
    fn play_stream(
        &self,
        url: String,
        track_id: String,
        duration_hint: Option<f64>,
    ) -> Result<(), AudioError> {
        let req_gen = self.generation.fetch_add(1, Ordering::SeqCst) + 1;

        // Immediately silence old playback & abort any unfinished superseded active download
        let _ = self.tx.send(AudioCommand::PrepareLoading);

        if let Ok(mut st) = self.state.lock() {
            st.track_id = Some(track_id.clone());
            st.is_loading = true;
            st.is_playing = false;
            st.base_position_secs = 0.0;
            st.started_at = None;
            st.duration_secs = duration_hint.unwrap_or(0.0);
            st.error = None;
        }

        // Check if this track is already cached or preloading in memory!
        let cached_stream = self
            .cache
            .lock()
            .ok()
            .and_then(|c| c.get(&track_id));

        // Cancel previous active stream if it's still downloading and different from the new one
        if let Ok(mut prev_guard) = self.active_stream.lock() {
            if let Some(prev) = prev_guard.take() {
                let is_same = cached_stream
                    .as_ref()
                    .map(|s| Arc::ptr_eq(s, &prev))
                    .unwrap_or(false);
                if !is_same {
                    if let Ok(mut buf) = prev.0.lock() {
                        if !buf.finished {
                            buf.cancelled = true;
                            prev.1.notify_all();
                        }
                    }
                }
            }
        }

        if let Some(existing_stream) = cached_stream {
            if let Ok(mut prev_guard) = self.active_stream.lock() {
                *prev_guard = Some(Arc::clone(&existing_stream));
            }
            // Immediately dispatch to audio thread — ProgressiveReader starts as soon as bytes exist!
            self.tx
                .send(AudioCommand::LoadStream {
                    generation: req_gen,
                    track_id,
                    stream: existing_stream,
                    duration_hint,
                })
                .map_err(|e| AudioError::Channel(e.to_string()))?;
            return Ok(());
        }

        // Start a brand-new progressive stream & cache it
        let stream: SharedStream = Arc::new((Mutex::new(StreamBuffer::new()), Condvar::new()));
        if let Ok(mut c) = self.cache.lock() {
            c.insert(track_id.clone(), Arc::clone(&stream));
        }
        if let Ok(mut prev_guard) = self.active_stream.lock() {
            *prev_guard = Some(Arc::clone(&stream));
        }

        self.spawn_stream_download(url, track_id, stream, Some((req_gen, duration_hint)));
        Ok(())
    }

    fn preload_stream(&self, url: String, track_id: String) -> Result<(), AudioError> {
        if let Ok(c) = self.cache.lock() {
            if c.get(&track_id).is_some() {
                return Ok(());
            }
        }

        let stream: SharedStream = Arc::new((Mutex::new(StreamBuffer::new()), Condvar::new()));
        if let Ok(mut c) = self.cache.lock() {
            c.insert(track_id.clone(), Arc::clone(&stream));
        }

        self.spawn_stream_download(url, track_id, stream, None);
        Ok(())
    }

    fn pause(&self) -> Result<(), AudioError> {
        self.tx
            .send(AudioCommand::Pause)
            .map_err(|e| AudioError::Channel(e.to_string()))
    }

    fn resume(&self) -> Result<(), AudioError> {
        self.tx
            .send(AudioCommand::Resume)
            .map_err(|e| AudioError::Channel(e.to_string()))
    }

    fn stop(&self) -> Result<(), AudioError> {
        self.generation.fetch_add(1, Ordering::SeqCst);
        if let Ok(mut prev_guard) = self.active_stream.lock() {
            if let Some(prev) = prev_guard.take() {
                if let Ok(mut buf) = prev.0.lock() {
                    if !buf.finished {
                        buf.cancelled = true;
                        prev.1.notify_all();
                    }
                }
            }
        }
        self.tx
            .send(AudioCommand::Stop)
            .map_err(|e| AudioError::Channel(e.to_string()))
    }

    fn seek(&self, position_secs: f64) -> Result<(), AudioError> {
        self.tx
            .send(AudioCommand::Seek(position_secs))
            .map_err(|e| AudioError::Channel(e.to_string()))
    }

    fn set_volume(&self, volume: f32) -> Result<(), AudioError> {
        self.tx
            .send(AudioCommand::SetVolume(volume))
            .map_err(|e| AudioError::Channel(e.to_string()))
    }

    fn status(&self) -> PlaybackStatus {
        self.state
            .lock()
            .map(|st| st.snapshot())
            .unwrap_or_default()
    }
}
