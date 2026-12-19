import type { PlaybackStatus, Track } from "../types/music";

export interface MobileAudioCallbacks {
  onEnded?: () => void;
  onNext?: () => void;
  onPrevious?: () => void;
  onPlay?: () => void;
  onPause?: () => void;
  onSeek?: (secs: number) => void;
  onStatusChange?: (status: PlaybackStatus) => void;
}

/**
 * Native WebView HTML5 <audio> + MediaSession engine for Android & iOS.
 * Provides hardware-accelerated FLAC/MP3/AAC/OGG playback plus native Android
 * notification bar / lockscreen & iOS Control Center controls via navigator.mediaSession.
 */
class MobileAudioEngine {
  private audio: HTMLAudioElement | null = null;
  private currentTrackId: string | null = null;
  private durationHint = 0;
  private linearVolume = 0.85;
  private isLoading = false;
  private lastError: string | null = null;
  private callbacks: MobileAudioCallbacks = {};
  private mediaSessionBound = false;

  private ensureAudio(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const el = new Audio();
    el.preload = "auto";
    el.volume = this.perceptualGain(this.linearVolume);

    el.addEventListener("loadstart", () => {
      this.isLoading = true;
      this.lastError = null;
      this.emitStatus();
    });

    el.addEventListener("canplay", () => {
      this.isLoading = false;
      this.emitStatus();
    });

    el.addEventListener("playing", () => {
      this.isLoading = false;
      this.lastError = null;
      this.updateMediaSessionState("playing");
      this.syncPositionState();
      this.emitStatus();
    });

    el.addEventListener("pause", () => {
      this.updateMediaSessionState("paused");
      this.syncPositionState();
      this.emitStatus();
    });

    el.addEventListener("waiting", () => {
      this.isLoading = true;
      this.emitStatus();
    });

    el.addEventListener("timeupdate", () => {
      this.syncPositionState();
      this.emitStatus();
    });

    el.addEventListener("loadedmetadata", () => {
      this.syncPositionState();
      this.emitStatus();
    });

    el.addEventListener("ended", () => {
      this.isLoading = false;
      this.updateMediaSessionState("paused");
      this.emitStatus();
      this.callbacks.onEnded?.();
    });

    el.addEventListener("error", () => {
      this.isLoading = false;
      const errCode = el.error?.code;
      this.lastError =
        el.error?.message || `Audio stream playback error (code ${errCode ?? "unknown"})`;
      this.emitStatus();
    });

    this.audio = el;
    this.bindMediaSessionHandlers();
    return el;
  }

  private perceptualGain(vol: number): number {
    const clamped = Math.max(0, Math.min(1, vol));
    if (clamped <= 0.001) return 0;
    return Math.pow(clamped, 2.8);
  }

  private bindMediaSessionHandlers() {
    if (this.mediaSessionBound || typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    this.mediaSessionBound = true;
    const ms = navigator.mediaSession;

    const tryHandle = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Not all WebViews support every action
      }
    };

    tryHandle("play", () => {
      this.callbacks.onPlay?.();
    });
    tryHandle("pause", () => {
      this.callbacks.onPause?.();
    });
    tryHandle("nexttrack", () => {
      this.callbacks.onNext?.();
    });
    tryHandle("previoustrack", () => {
      this.callbacks.onPrevious?.();
    });
    tryHandle("seekto", (details) => {
      if (typeof details.seekTime === "number" && Number.isFinite(details.seekTime)) {
        this.callbacks.onSeek?.(details.seekTime);
      }
    });
    tryHandle("seekbackward", (details) => {
      const offset = details.seekOffset ?? 10;
      const current = this.audio?.currentTime ?? 0;
      this.callbacks.onSeek?.(Math.max(0, current - offset));
    });
    tryHandle("seekforward", (details) => {
      const offset = details.seekOffset ?? 10;
      const current = this.audio?.currentTime ?? 0;
      const dur = this.getDuration();
      this.callbacks.onSeek?.(Math.min(dur > 0 ? dur : current + offset, current + offset));
    });
  }

  private updateMediaSessionState(state: MediaSessionPlaybackState) {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.playbackState = state;
    } catch {
      // ignore
    }
  }

  private syncPositionState() {
    if (
      typeof navigator === "undefined" ||
      !("mediaSession" in navigator) ||
      typeof navigator.mediaSession.setPositionState !== "function"
    ) {
      return;
    }
    const dur = this.getDuration();
    const pos = this.audio?.currentTime ?? 0;
    if (dur > 0 && Number.isFinite(dur) && pos >= 0 && pos <= dur) {
      try {
        navigator.mediaSession.setPositionState({
          duration: dur,
          playbackRate: 1,
          position: pos,
        });
      } catch {
        // ignore transient invalid state
      }
    }
  }

  public setCallbacks(callbacks: MobileAudioCallbacks) {
    this.callbacks = callbacks;
  }

  public updateMetadata(track: Track, coverUrl?: string | null) {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (typeof MediaMetadata === "undefined") return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album,
        artwork: coverUrl
          ? [{ src: coverUrl, sizes: "512x512", type: "image/jpeg" }]
          : [],
      });
    } catch {
      // ignore
    }
  }

  public async playUrl(url: string, track: Track, coverUrl?: string | null): Promise<void> {
    const el = this.ensureAudio();
    this.currentTrackId = track.id;
    this.durationHint = track.duration || 0;
    this.isLoading = true;
    this.lastError = null;
    this.updateMetadata(track, coverUrl);
    this.emitStatus();

    el.src = url;
    el.currentTime = 0;
    try {
      await el.play();
    } catch (err) {
      this.isLoading = false;
      this.lastError = err instanceof Error ? err.message : String(err);
      this.emitStatus();
      throw err;
    }
  }

  public pause(): void {
    this.audio?.pause();
  }

  public async resume(): Promise<void> {
    if (!this.audio) return;
    await this.audio.play();
  }

  public stop(): void {
    if (!this.audio) return;
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.audio.load();
    this.currentTrackId = null;
    this.isLoading = false;
    this.updateMediaSessionState("none");
    this.emitStatus();
  }

  public seek(secs: number): void {
    if (!this.audio) return;
    const dur = this.getDuration();
    const target = Math.max(0, dur > 0 ? Math.min(dur, secs) : secs);
    this.audio.currentTime = target;
    this.syncPositionState();
    this.emitStatus();
  }

  public setVolume(vol: number): void {
    this.linearVolume = Math.max(0, Math.min(1, vol));
    if (this.audio) {
      this.audio.volume = this.perceptualGain(this.linearVolume);
    }
  }

  private getDuration(): number {
    const raw = this.audio?.duration;
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
      return raw;
    }
    return this.durationHint;
  }

  public getStatus(): PlaybackStatus {
    const el = this.audio;
    return {
      trackId: this.currentTrackId,
      isPlaying: Boolean(el && !el.paused && !el.ended),
      isLoading: this.isLoading,
      positionSecs: el?.currentTime ?? 0,
      durationSecs: this.getDuration(),
      volume: this.linearVolume,
      error: this.lastError,
    };
  }

  private emitStatus() {
    this.callbacks.onStatusChange?.(this.getStatus());
  }
}

export const mobileAudio = new MobileAudioEngine();
