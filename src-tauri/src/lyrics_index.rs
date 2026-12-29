use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{
    atomic::{AtomicBool, AtomicUsize, Ordering},
    Arc,
};

use serde::{Deserialize, Serialize};
use tokio::sync::{RwLock, Semaphore};

use crate::subsonic::{LyricLine, StructuredLyrics, SubsonicClient};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexSongInput {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexedLyricEntry {
    pub lines: Vec<LyricLine>,
    pub has_lyrics: bool,
    pub checked_lrclib: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct LyricsStoreFile {
    version: u32,
    /// Map of normalized server URL -> (song_id -> IndexedLyricEntry)
    servers: HashMap<String, HashMap<String, IndexedLyricEntry>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricSearchHit {
    pub song_id: String,
    pub matched_line: String,
    pub prev_line: Option<String>,
    pub next_line: Option<String>,
    pub start_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsIndexStatus {
    pub is_indexing: bool,
    pub indexed_songs: usize,
    pub songs_with_lyrics: usize,
    pub total_songs: usize,
    pub processed_in_run: usize,
    pub pending_in_run: usize,
}

/// Normalizes text with Turkish case handling (`İ` -> `i`, `I` -> `ı`) and strips punctuation.
fn normalize_exact(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut last_space = true;
    for ch in input.chars() {
        let mapped = match ch {
            'İ' => 'i',
            'I' => 'ı',
            _ => ch,
        };
        for lc in mapped.to_lowercase() {
            if lc.is_alphanumeric() {
                out.push(lc);
                last_space = false;
            } else if !last_space {
                out.push(' ');
                last_space = true;
            }
        }
    }
    out.trim().to_string()
}

/// Diacritic-insensitive ASCII-folded normalization so `"gun yuzu"` matches `"gün yüzü"`.
fn normalize_folded(input: &str) -> String {
    let exact = normalize_exact(input);
    let mut out = String::with_capacity(exact.len());
    for ch in exact.chars() {
        let folded = match ch {
            'ç' => 'c',
            'ğ' => 'g',
            'ı' => 'i',
            'ö' => 'o',
            'ş' => 's',
            'ü' => 'u',
            'â' | 'à' | 'á' | 'ä' | 'ã' => 'a',
            'ê' | 'è' | 'é' | 'ë' => 'e',
            'î' | 'ì' | 'í' | 'ï' => 'i',
            'ô' | 'ò' | 'ó' | 'õ' => 'o',
            'û' | 'ù' | 'ú' => 'u',
            'ñ' => 'n',
            _ => ch,
        };
        out.push(folded);
    }
    out
}

pub struct LyricsIndexManager {
    store_path: Option<PathBuf>,
    store: Arc<RwLock<LyricsStoreFile>>,
    is_indexing: Arc<AtomicBool>,
    cancel_flag: Arc<AtomicBool>,
    processed_in_run: Arc<AtomicUsize>,
    pending_in_run: Arc<AtomicUsize>,
    total_songs_hint: Arc<AtomicUsize>,
}

impl LyricsIndexManager {
    pub fn new(app_data_dir: Option<PathBuf>) -> Self {
        let store_path = app_data_dir.map(|d| d.join("lyrics_index.json"));
        let initial = store_path
            .as_ref()
            .and_then(|p| std::fs::read_to_string(p).ok())
            .and_then(|raw| serde_json::from_str::<LyricsStoreFile>(&raw).ok())
            .unwrap_or_else(|| LyricsStoreFile {
                version: 1,
                servers: HashMap::new(),
            });

        Self {
            store_path,
            store: Arc::new(RwLock::new(initial)),
            is_indexing: Arc::new(AtomicBool::new(false)),
            cancel_flag: Arc::new(AtomicBool::new(false)),
            processed_in_run: Arc::new(AtomicUsize::new(0)),
            pending_in_run: Arc::new(AtomicUsize::new(0)),
            total_songs_hint: Arc::new(AtomicUsize::new(0)),
        }
    }

    async fn persist_store(store: &Arc<RwLock<LyricsStoreFile>>, path: &Option<PathBuf>) {
        let Some(p) = path.as_ref() else {
            return;
        };
        if let Some(parent) = p.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let snapshot = store.read().await.clone();
        let p_clone = p.clone();
        let _ = tokio::task::spawn_blocking(move || {
            if let Ok(json) = serde_json::to_string(&snapshot) {
                let tmp = p_clone.with_extension("json.tmp");
                if std::fs::write(&tmp, json).is_ok() {
                    let _ = std::fs::rename(&tmp, &p_clone);
                }
            }
        })
        .await;
    }

    pub async fn upsert_song_lyrics(
        &self,
        server_url: &str,
        song_id: &str,
        lyrics: Option<&StructuredLyrics>,
        checked_lrclib: bool,
    ) {
        if server_url.is_empty() || song_id.is_empty() || song_id.starts_with("mock-") {
            return;
        }
        let lines: Vec<LyricLine> = lyrics
            .map(|l| {
                l.lines
                    .iter()
                    .filter(|ln| !ln.text.trim().is_empty())
                    .cloned()
                    .collect()
            })
            .unwrap_or_default();
        let has_lyrics = !lines.is_empty();

        {
            let mut guard = self.store.write().await;
            let server_map = guard.servers.entry(server_url.to_string()).or_default();
            let prev_lrclib = server_map
                .get(song_id)
                .map(|e| e.checked_lrclib)
                .unwrap_or(false);
            server_map.insert(
                song_id.to_string(),
                IndexedLyricEntry {
                    lines,
                    has_lyrics,
                    checked_lrclib: checked_lrclib || prev_lrclib,
                },
            );
        }

        if has_lyrics {
            Self::persist_store(&self.store, &self.store_path).await;
        }
    }

    pub async fn status(&self, server_url: Option<&str>) -> LyricsIndexStatus {
        let guard = self.store.read().await;
        let (indexed_songs, songs_with_lyrics) = server_url
            .and_then(|u| guard.servers.get(u))
            .map(|m| {
                let with_lyrics = m.values().filter(|e| e.has_lyrics).count();
                (m.len(), with_lyrics)
            })
            .unwrap_or((0, 0));

        LyricsIndexStatus {
            is_indexing: self.is_indexing.load(Ordering::Relaxed),
            indexed_songs,
            songs_with_lyrics,
            total_songs: self.total_songs_hint.load(Ordering::Relaxed).max(indexed_songs),
            processed_in_run: self.processed_in_run.load(Ordering::Relaxed),
            pending_in_run: self.pending_in_run.load(Ordering::Relaxed),
        }
    }

    pub fn stop_indexing(&self) {
        self.cancel_flag.store(true, Ordering::SeqCst);
    }

    pub async fn start_indexing(
        &self,
        subsonic: SubsonicClient,
        server_url: String,
        songs: Vec<IndexSongInput>,
        include_lrclib: bool,
        force_reindex: bool,
    ) -> LyricsIndexStatus {
        // Cancel any previous run first
        if self.is_indexing.load(Ordering::SeqCst) {
            self.cancel_flag.store(true, Ordering::SeqCst);
            tokio::time::sleep(std::time::Duration::from_millis(80)).await;
        }

        self.total_songs_hint.store(songs.len(), Ordering::Relaxed);

        let to_process: Vec<IndexSongInput> = {
            let guard = self.store.read().await;
            let server_map = guard.servers.get(&server_url);
            songs
                .into_iter()
                .filter(|s| {
                    if force_reindex {
                        return true;
                    }
                    match server_map.and_then(|m| m.get(&s.id)) {
                        None => true,
                        Some(entry) => include_lrclib && !entry.has_lyrics && !entry.checked_lrclib,
                    }
                })
                .collect()
        };

        if to_process.is_empty() {
            return self.status(Some(&server_url)).await;
        }

        self.cancel_flag.store(false, Ordering::SeqCst);
        self.is_indexing.store(true, Ordering::SeqCst);
        self.processed_in_run.store(0, Ordering::Relaxed);
        self.pending_in_run.store(to_process.len(), Ordering::Relaxed);

        let store = Arc::clone(&self.store);
        let store_path = self.store_path.clone();
        let is_indexing = Arc::clone(&self.is_indexing);
        let cancel_flag = Arc::clone(&self.cancel_flag);
        let processed_in_run = Arc::clone(&self.processed_in_run);

        let concurrency = if include_lrclib { 2 } else { 6 };
        let semaphore = Arc::new(Semaphore::new(concurrency));

        let server_url_bg = server_url.clone();
        tauri::async_runtime::spawn(async move {
            let mut handles = Vec::new();
            let mut batch_count = 0usize;

            for song in to_process {
                if cancel_flag.load(Ordering::SeqCst) {
                    break;
                }
                let Ok(permit) = semaphore.clone().acquire_owned().await else {
                    break;
                };
                if cancel_flag.load(Ordering::SeqCst) {
                    drop(permit);
                    break;
                }

                let client = subsonic.clone();
                let store_c = Arc::clone(&store);
                let cancel_c = Arc::clone(&cancel_flag);
                let processed_c = Arc::clone(&processed_in_run);
                let server_c = server_url_bg.clone();

                let handle = tauri::async_runtime::spawn(async move {
                    let _permit = permit;
                    if cancel_c.load(Ordering::SeqCst) {
                        return;
                    }

                    let fetched = if include_lrclib {
                        client
                            .get_structured_lyrics(
                                &song.id,
                                &song.artist,
                                &song.title,
                                &song.album,
                                song.duration,
                            )
                            .await
                    } else {
                        client.get_navidrome_lyrics_only(&song.id).await
                    };

                    let lines: Vec<LyricLine> = fetched
                        .map(|l| {
                            l.lines
                                .into_iter()
                                .filter(|ln| !ln.text.trim().is_empty())
                                .collect()
                        })
                        .unwrap_or_default();
                    let has_lyrics = !lines.is_empty();

                    {
                        let mut guard = store_c.write().await;
                        let server_map = guard.servers.entry(server_c).or_default();
                        let prev_lrclib = server_map
                            .get(&song.id)
                            .map(|e| e.checked_lrclib)
                            .unwrap_or(false);
                        server_map.insert(
                            song.id,
                            IndexedLyricEntry {
                                lines,
                                has_lyrics,
                                checked_lrclib: include_lrclib || prev_lrclib,
                            },
                        );
                    }
                    processed_c.fetch_add(1, Ordering::Relaxed);
                });

                handles.push(handle);
                batch_count += 1;

                // Drain & checkpoint every 45 songs so progress is saved incrementally
                if batch_count >= 45 {
                    for h in handles.drain(..) {
                        let _ = h.await;
                    }
                    Self::persist_store(&store, &store_path).await;
                    batch_count = 0;
                }
            }

            for h in handles {
                let _ = h.await;
            }
            Self::persist_store(&store, &store_path).await;
            is_indexing.store(false, Ordering::SeqCst);
        });

        self.status(Some(&server_url)).await
    }

    pub async fn search_lyrics(
        &self,
        server_url: &str,
        query: &str,
        limit: usize,
    ) -> Vec<LyricSearchHit> {
        let q_exact = normalize_exact(query);
        let q_folded = normalize_folded(query);
        if q_folded.len() < 2 {
            return Vec::new();
        }
        let q_words: Vec<&str> = q_folded.split_whitespace().collect();

        let guard = self.store.read().await;
        let Some(server_map) = guard.servers.get(server_url) else {
            return Vec::new();
        };

        let mut scored: Vec<(u8, LyricSearchHit)> = Vec::new();

        for (song_id, entry) in server_map {
            if !entry.has_lyrics || entry.lines.is_empty() {
                continue;
            }

            let mut best_for_song: Option<(u8, LyricSearchHit)> = None;

            for (idx, line) in entry.lines.iter().enumerate() {
                let line_exact = normalize_exact(&line.text);
                let line_folded = normalize_folded(&line.text);

                // Also check adjacent two-line window when query spans a line break
                let combined_folded = if idx + 1 < entry.lines.len() {
                    format!("{} {}", line_folded, normalize_folded(&entry.lines[idx + 1].text))
                } else {
                    String::new()
                };

                let rank = if line_exact.contains(&q_exact) {
                    3u8
                } else if line_folded.contains(&q_folded) {
                    2u8
                } else if !combined_folded.is_empty() && combined_folded.contains(&q_folded) {
                    2u8
                } else if q_words.len() >= 2 && q_words.iter().all(|w| line_folded.contains(w)) {
                    1u8
                } else {
                    0u8
                };

                if rank > 0 {
                    let prev_line = if idx > 0 {
                        Some(entry.lines[idx - 1].text.clone())
                    } else {
                        None
                    };
                    let next_line = if idx + 1 < entry.lines.len() {
                        Some(entry.lines[idx + 1].text.clone())
                    } else {
                        None
                    };

                    let candidate = (
                        rank,
                        LyricSearchHit {
                            song_id: song_id.clone(),
                            matched_line: line.text.clone(),
                            prev_line,
                            next_line,
                            start_ms: line.start_ms,
                        },
                    );

                    if best_for_song.as_ref().map(|(r, _)| rank > *r).unwrap_or(true) {
                        best_for_song = Some(candidate);
                        if rank == 3 {
                            break;
                        }
                    }
                }
            }

            if let Some(hit) = best_for_song {
                scored.push(hit);
            }
        }

        // Highest match quality first (exact Turkish match > folded phrase > all-words match)
        scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.song_id.cmp(&b.1.song_id)));
        scored.into_iter().take(limit).map(|(_, hit)| hit).collect()
    }
}
