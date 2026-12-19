import { useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ChevronDown,
  Loader2,
  Maximize2,
  MessageSquareQuote,
  Minimize2,
  Minus,
  Music,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import { isTauriRuntime } from "../services/api";
import type { RepeatMode, StructuredLyrics, Track } from "../types/music";
import { formatAudioBadge, formatTime } from "../utils/format";

interface FullscreenPlayerProps {
  isOpen: boolean;
  currentTrack: Track | null;
  resolvedCover?: string | null;
  isPlaying: boolean;
  isLoading: boolean;
  positionSecs: number;
  durationSecs: number;
  volume: number;
  isShuffled: boolean;
  repeatMode: RepeatMode;
  structuredLyrics: StructuredLyrics | null;
  loadingLyrics: boolean;
  isMobile?: boolean;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (secs: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
}

export function FullscreenPlayer({
  isOpen,
  currentTrack,
  resolvedCover,
  isPlaying,
  isLoading,
  positionSecs,
  durationSecs,
  volume,
  isShuffled,
  repeatMode,
  structuredLyrics,
  loadingLyrics,
  isMobile = false,
  onClose,
  onTogglePlay,
  onNext,
  onPrevious,
  onSeek,
  onVolumeChange,
  onToggleShuffle,
  onCycleRepeat,
}: FullscreenPlayerProps) {
  const { t } = useI18n();
  const [osFullscreen, setOsFullscreen] = useState(false);
  const [showLyricsPane, setShowLyricsPane] = useState(true);
  const [mobileView, setMobileView] = useState<"player" | "lyrics">("player");
  const [prevVolume, setPrevVolume] = useState(0.85);
  const artworkRef = useRef<HTMLDivElement | null>(null);
  const lyricsContainerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLElement | null>(null);

  const safeDuration = durationSecs > 0 ? durationSecs : currentTrack?.duration ?? 0;
  const progressPercent = safeDuration > 0 ? Math.min(100, (positionSecs / safeDuration) * 100) : 0;
  const badge = formatAudioBadge(currentTrack?.suffix, currentTrack?.bitRate);

  useEffect(() => {
    if (!isOpen) return;

    if (isTauriRuntime()) {
      getCurrentWindow()
        .isFullscreen()
        .then(setOsFullscreen)
        .catch(() => {});
    }

    const onKeyDown = async (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (isTauriRuntime()) {
          const win = getCurrentWindow();
          if (await win.isFullscreen().catch(() => false)) {
            await win.setFullscreen(false).catch(() => {});
            setOsFullscreen(false);
          }
        }
        onClose();
      } else if (e.key === "F11") {
        e.preventDefault();
        if (isTauriRuntime()) {
          const win = getCurrentWindow();
          const cur = await win.isFullscreen().catch(() => false);
          await win.setFullscreen(!cur).catch(() => {});
          setOsFullscreen(!cur);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const activeLyricIndex = useMemo(() => {
    if (!structuredLyrics?.synced || structuredLyrics.lines.length === 0) return -1;
    const posMs = positionSecs * 1000 + 250;
    let active = -1;
    for (let i = 0; i < structuredLyrics.lines.length; i++) {
      const start = structuredLyrics.lines[i].startMs;
      if (typeof start === "number" && start <= posMs) {
        active = i;
      } else if (typeof start === "number" && start > posMs) {
        break;
      }
    }
    return active;
  }, [structuredLyrics, positionSecs]);

  // Align the active lyric line vertically with the exact center of the album artwork
  useEffect(() => {
    if (!isOpen || !showLyricsPane) return;

    const alignToArtworkCenter = (behavior: ScrollBehavior) => {
      const container = lyricsContainerRef.current;
      const el = activeLineRef.current;
      if (!container || !el) return;

      const containerRect = container.getBoundingClientRect();
      const artworkRect = artworkRef.current?.getBoundingClientRect();
      const targetScreenY =
        artworkRect && artworkRect.height > 0
          ? artworkRect.top + artworkRect.height / 2
          : containerRect.top + containerRect.height * 0.4;

      const elRect = el.getBoundingClientRect();
      const elCenterY = elRect.top + elRect.height / 2;
      const targetScrollTop = container.scrollTop + (elCenterY - targetScreenY);

      container.scrollTo({
        top: Math.max(0, targetScrollTop),
        behavior,
      });
    };

    const rafId = requestAnimationFrame(() => alignToArtworkCenter("smooth"));
    const onResize = () => alignToArtworkCenter("auto");
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
    };
  }, [activeLyricIndex, isOpen, showLyricsPane, currentTrack?.id, structuredLyrics]);

  if (!isOpen) return null;

  const handleClose = async () => {
    if (isTauriRuntime()) {
      const win = getCurrentWindow();
      if (await win.isFullscreen().catch(() => false)) {
        await win.setFullscreen(false).catch(() => {});
        setOsFullscreen(false);
      }
    }
    onClose();
  };

  const handleToggleOsFullscreen = async () => {
    if (!isTauriRuntime()) return;
    const win = getCurrentWindow();
    const next = !osFullscreen;
    await win.setFullscreen(next).catch(() => {});
    setOsFullscreen(next);
  };

  const handleMinimize = async () => {
    if (!isTauriRuntime()) return;
    await getCurrentWindow().minimize();
  };

  const handleToggleMaximize = async () => {
    if (!isTauriRuntime()) return;
    await getCurrentWindow().toggleMaximize();
  };

  const handleWindowClose = async () => {
    if (!isTauriRuntime()) return;
    await getCurrentWindow().close();
  };

  const handleToggleMute = () => {
    if (volume > 0) {
      setPrevVolume(volume);
      onVolumeChange(0);
    } else {
      onVolumeChange(prevVolume > 0.05 ? prevVolume : 0.8);
    }
  };

  const lines = structuredLyrics?.lines ?? [];
  const isBeforeFirstLine =
    Boolean(structuredLyrics?.synced) &&
    lines.length > 0 &&
    activeLyricIndex === -1;

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#0a0814] text-white">
      {/* Rich Ambient Backdrop (GPU-friendly radial mesh + soft cover tint) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 72% 72% at 22% 48%, rgb(var(--bg-accent-1) / 0.58) 0%, rgb(var(--bg-accent-1) / 0.16) 48%, transparent 78%), radial-gradient(ellipse 70% 70% at 78% 52%, rgb(var(--bg-accent-2) / 0.52) 0%, rgb(var(--bg-accent-2) / 0.14) 50%, transparent 78%), linear-gradient(180deg, rgba(10, 8, 18, 0.35) 0%, rgba(10, 8, 18, 0.58) 100%)",
          }}
        />
      </div>

      {/* Minimal Floating Top Bar */}
      <div
        data-tauri-drag-region
        style={isMobile ? { paddingTop: "calc(env(safe-area-inset-top, 0px) + 6px)" } : undefined}
        className="relative z-20 flex min-h-12 shrink-0 items-center justify-between px-3 pt-1.5"
      >
        <button
          onClick={handleClose}
          title={t("player.exitFullscreen")}
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-black/25 text-white/75 backdrop-blur-xl hover:bg-white/15 hover:text-white transition"
        >
          <ChevronDown className="h-4 w-4" />
        </button>

        {/* Mobile View Switcher (Player / Lyrics) */}
        <div className="flex md:hidden items-center gap-1 rounded-full border border-white/15 bg-black/30 p-1 backdrop-blur-xl">
          <button
            onClick={() => setMobileView("player")}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
              mobileView === "player" ? "bg-white/20 text-white" : "text-white/60"
            }`}
          >
            {t("mobile.coverTab")}
          </button>
          <button
            onClick={() => setMobileView("lyrics")}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
              mobileView === "lyrics" ? "bg-white/20 text-white" : "text-white/60"
            }`}
          >
            {t("mobile.lyricsTab")}
          </button>
        </div>

        <div className="flex items-center gap-0.5 rounded-xl border border-white/10 bg-black/25 p-1 backdrop-blur-xl">
          <button
            onClick={() => setShowLyricsPane((v) => !v)}
            title={showLyricsPane ? t("player.hideLyrics") : t("player.showLyrics")}
            className={`hidden md:flex h-7 w-7 items-center justify-center rounded-lg transition ${
              showLyricsPane
                ? "bg-white/15 text-white"
                : "text-white/60 hover:bg-white/10 hover:text-white"
            }`}
          >
            <MessageSquareQuote className="h-3.5 w-3.5" />
          </button>

          {!isMobile && (
            <>
              <button
                onClick={handleToggleOsFullscreen}
                title={osFullscreen ? t("player.exitOsFullscreen") : t("player.enterOsFullscreen")}
                className="hidden md:flex h-7 w-7 items-center justify-center rounded-lg text-white/65 hover:bg-white/15 hover:text-white transition"
              >
                {osFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>

              <div className="hidden md:block mx-0.5 h-3.5 w-px bg-white/15" />

              <button
                onClick={handleMinimize}
                aria-label={t("common.minimize")}
                className="hidden md:flex h-7 w-7 items-center justify-center rounded-lg text-white/65 hover:bg-white/15 hover:text-white transition"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={handleToggleMaximize}
                aria-label={t("common.maximize")}
                className="hidden md:flex h-7 w-7 items-center justify-center rounded-lg text-white/65 hover:bg-white/15 hover:text-white transition"
              >
                <Square className="h-3 w-3" />
              </button>
              <button
                onClick={handleWindowClose}
                aria-label={t("common.close")}
                className="hidden md:flex h-7 w-7 items-center justify-center rounded-lg text-white/65 hover:bg-rose-500/80 hover:text-white transition"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Centered Split Stage */}
      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center px-5 pb-6 md:px-14 md:pb-8 lg:px-20">
        <div
          className={`flex h-full w-full max-w-[1340px] items-center ${
            showLyricsPane ? "md:gap-10 lg:gap-16" : "justify-center"
          }`}
        >
          {/* Left Column: Large Artwork + Track Info + Clean Controls */}
          <div
            className={`${
              mobileView === "player" ? "flex" : "hidden md:flex"
            } flex-col items-center justify-center transition-all duration-500 ${
              showLyricsPane ? "w-full md:w-[42%] lg:w-[40%] shrink-0" : "w-full max-w-md"
            }`}
          >
            <div className="w-full max-w-[360px]">
              <div
                ref={artworkRef}
                className={`relative aspect-square w-full overflow-hidden rounded-2xl border border-white/15 bg-white/10 shadow-[0_32px_70px_-14px_rgba(0,0,0,0.75)] transition-transform duration-700 ${
                  isPlaying ? "scale-100" : "scale-[0.95] opacity-90"
                }`}
              >
                {resolvedCover ? (
                  <img
                    src={resolvedCover}
                    alt={currentTrack?.title ?? t("player.coverAlt")}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-violet-500/35 to-indigo-900/60">
                    <Music2 className="h-20 w-20 text-white/50" />
                  </div>
                )}
              </div>

              <div className="mt-6 flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-2xl font-bold tracking-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.35)]">
                    {currentTrack ? currentTrack.title : t("player.noTrackSelected")}
                  </h1>
                  {badge && (
                    <span className="shrink-0 rounded-md border border-white/20 bg-white/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white/85">
                      {badge}
                    </span>
                  )}
                </div>
                <p className="truncate text-[15px] font-medium text-white/55">
                  {currentTrack ? currentTrack.artist : "LiquidSonic"}
                  {currentTrack?.album ? ` — ${currentTrack.album}` : ""}
                </p>
              </div>

              {/* Slim Interactive Progress Bar (mouse wheel ±5s) */}
              <div
                onWheel={(e) => {
                  if (!currentTrack) return;
                  e.preventDefault();
                  const delta = e.deltaY < 0 ? 5 : -5;
                  const next = Math.min(safeDuration, Math.max(0, positionSecs + delta));
                  onSeek(next);
                }}
                className="group/fprog mt-5 flex flex-col gap-1.5"
              >
                <div className="relative flex h-3 w-full items-center">
                  <div className="pointer-events-none absolute left-0 top-1/2 h-[4px] w-full -translate-y-1/2 overflow-hidden rounded-full bg-white/25 transition-all group-hover/fprog:h-[6px]">
                    <div
                      className="h-full rounded-full bg-white/90 shadow-[0_0_12px_rgba(255,255,255,0.65)] transition-[width] duration-150"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, safeDuration)}
                    step={0.5}
                    value={Math.min(positionSecs, Math.max(1, safeDuration))}
                    onChange={(e) => onSeek(Number(e.target.value))}
                    disabled={!currentTrack}
                    className="liquid-slider relative z-10 w-full"
                    aria-label={t("player.progressLabel")}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-medium tabular-nums text-white/45">
                  <span>{formatTime(positionSecs)}</span>
                  <span>-{formatTime(Math.max(0, safeDuration - positionSecs))}</span>
                </div>
              </div>

              {/* Clean Minimal Transport Controls */}
              <div className="mt-3 flex items-center justify-between">
                <button
                  onClick={onToggleShuffle}
                  title={t("player.shuffle")}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
                    isShuffled
                      ? "bg-white/20 text-white"
                      : "text-white/45 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Shuffle className="h-4 w-4" />
                </button>

                <div className="flex items-center gap-3">
                  <button
                    onClick={onPrevious}
                    title={t("player.previous")}
                    className="flex h-10 w-10 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white active:scale-90 transition"
                  >
                    <SkipBack className="h-5 w-5 fill-current" />
                  </button>

                  <button
                    onClick={onTogglePlay}
                    title={isPlaying ? t("player.pause") : t("player.play")}
                    className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 border border-white/20 text-white backdrop-blur-md hover:bg-white/25 active:scale-95 transition"
                  >
                    {isLoading ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : isPlaying ? (
                      <Pause className="h-6 w-6 fill-current" />
                    ) : (
                      <Play className="h-6 w-6 fill-current translate-x-[1.5px]" />
                    )}
                  </button>

                  <button
                    onClick={onNext}
                    title={t("player.next")}
                    className="flex h-10 w-10 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white active:scale-90 transition"
                  >
                    <SkipForward className="h-5 w-5 fill-current" />
                  </button>
                </div>

                <button
                  onClick={onCycleRepeat}
                  title={t("player.repeat", { mode: repeatMode })}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
                    repeatMode !== "off"
                      ? "bg-white/20 text-white"
                      : "text-white/45 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {repeatMode === "one" ? (
                    <Repeat1 className="h-4 w-4" />
                  ) : (
                    <Repeat className="h-4 w-4" />
                  )}
                </button>
              </div>

              {/* Subtle Volume Bar (mouse wheel ±2%, Shift ±5%) */}
              <div
                onWheel={(e) => {
                  e.preventDefault();
                  const step = e.shiftKey ? 0.05 : 0.02;
                  const delta = e.deltaY < 0 ? step : -step;
                  onVolumeChange(Math.min(1, Math.max(0, Number((volume + delta).toFixed(2)))));
                }}
                className="mt-4 flex items-center gap-2.5 opacity-75 hover:opacity-100 transition"
              >
                <button
                  onClick={handleToggleMute}
                  className="text-white/70 hover:text-white transition"
                  title={volume === 0 ? t("player.unmute") : t("player.mute")}
                >
                  {volume === 0 ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <div className="relative flex h-4 flex-1 items-center">
                  <div className="pointer-events-none absolute left-0 top-1/2 h-[3.5px] w-full -translate-y-1/2 overflow-hidden rounded-full bg-white/25">
                    <div
                      className="h-full rounded-full bg-white/85"
                      style={{ width: `${Math.round(volume * 100)}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={volume}
                    onChange={(e) => onVolumeChange(Number(e.target.value))}
                    className="liquid-slider relative z-10 w-full"
                    aria-label={t("player.volumeLabel")}
                  />
                </div>
                <span className="w-8 text-right text-[11px] font-medium tabular-nums text-white/55">
                  {Math.round(volume * 100)}%
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Apple Music / Spotify-Style Synced Lyrics Stage */}
          {(showLyricsPane || mobileView === "lyrics") && (
            <div
              className={`${
                mobileView === "lyrics" ? "flex w-full" : "hidden"
              } ${showLyricsPane ? "md:flex" : "md:hidden"} h-full min-h-0 flex-1 flex-col justify-center`}
            >
              {loadingLyrics ? (
                <div className="flex items-center gap-3 text-white/45">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span className="text-lg font-semibold">{t("player.loadingLyrics")}</span>
                </div>
              ) : lines.length > 0 ? (
                <div
                  ref={lyricsContainerRef}
                  className="lyrics-fade-mask no-scrollbar relative h-[86vh] overflow-y-auto px-6 pt-[38vh] pb-[56vh]"
                >
                  <div className="flex flex-col gap-7">
                    {isBeforeFirstLine && (
                      <div
                        ref={(node) => {
                          activeLineRef.current = node;
                        }}
                        className="flex items-center gap-2 text-white drop-shadow-[0_0_18px_rgba(255,255,255,0.65)] animate-pulse"
                      >
                        <Music className="h-8 w-8" />
                      </div>
                    )}

                    {lines.map((line, idx) => {
                      const isSynced = Boolean(structuredLyrics?.synced);
                      const isActive = isSynced && idx === activeLyricIndex;
                      const isPast = isSynced && activeLyricIndex > idx;
                      const cleanText = line.text.replace(/^(?:v\d+|bg)\s*:\s*/i, "").trim();
                      const isInstrumental = cleanText === "";

                      return (
                        <button
                          key={`${idx}-${line.startMs ?? "plain"}`}
                          ref={
                            isActive
                              ? (node) => {
                                  activeLineRef.current = node;
                                }
                              : undefined
                          }
                          type="button"
                          onClick={() => {
                            if (typeof line.startMs === "number") {
                              onSeek(line.startMs / 1000);
                            }
                          }}
                          className={`text-left transition-all duration-300 ease-out origin-left ${
                            typeof line.startMs === "number"
                              ? "cursor-pointer"
                              : "cursor-default"
                          } ${
                            isActive
                              ? "text-white scale-[1.03] opacity-100 drop-shadow-[0_4px_26px_rgba(255,255,255,0.34)]"
                              : isSynced
                                ? isPast
                                  ? "text-white/25 hover:text-white/75 hover:underline underline-offset-4 decoration-white/40"
                                  : "text-white/60 hover:text-white/95 hover:underline underline-offset-4 decoration-white/50"
                                : "text-white/75"
                          }`}
                        >
                          {isInstrumental ? (
                            <span
                              className={`inline-flex items-center ${
                                isActive ? "animate-pulse text-white" : "text-white/30"
                              }`}
                            >
                              <Music className="h-7 w-7" />
                            </span>
                          ) : (
                            <span className="block text-3xl lg:text-[38px] font-bold leading-[1.3] tracking-tight">
                              {cleanText}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-start gap-3 px-4 text-white/35">
                  <Music className="h-10 w-10 opacity-75" />
                  <p className="text-2xl font-bold tracking-tight text-white/40">
                    {t("player.lyricsNotFound")}
                  </p>
                  <p className="text-xs text-white/35">{t("player.lyricsNotFoundHint")}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
