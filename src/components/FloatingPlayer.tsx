import { useRef, useState } from "react";
import {
  ListMusic,
  Loader2,
  Maximize2,
  MessageSquareQuote,
  MonitorSmartphone,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { RepeatMode, Track } from "../types/music";
import { formatAudioBadge, formatTime } from "../utils/format";

interface FloatingPlayerProps {
  currentTrack: Track | null;
  resolvedCover?: string | null;
  isPlaying: boolean;
  isLoading: boolean;
  positionSecs: number;
  durationSecs: number;
  volume: number;
  isShuffled: boolean;
  repeatMode: RepeatMode;
  activeDrawer: "queue" | "lyrics" | null;
  connectActive?: boolean;
  connectControllingName?: string | null;
  onToggleConnect?: () => void;
  onReturnLocalConnect?: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (secs: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleDrawer: (drawer: "queue" | "lyrics") => void;
  onOpenFullscreen: () => void;
}

export function FloatingPlayer({
  currentTrack,
  resolvedCover,
  isPlaying,
  isLoading,
  positionSecs,
  durationSecs,
  volume,
  isShuffled,
  repeatMode,
  activeDrawer,
  connectActive = false,
  connectControllingName = null,
  onToggleConnect,
  onReturnLocalConnect,
  onTogglePlay,
  onNext,
  onPrevious,
  onSeek,
  onVolumeChange,
  onToggleShuffle,
  onCycleRepeat,
  onToggleDrawer,
  onOpenFullscreen,
}: FloatingPlayerProps) {
  const { t } = useI18n();
  const [prevVolume, setPrevVolume] = useState(0.85);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showVolumePopover, setShowVolumePopover] = useState(false);
  const volumeTrackRef = useRef<HTMLDivElement>(null);

  const updateVolumeFromPointer = (clientY: number) => {
    const track = volumeTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const ratio = 1 - (clientY - rect.top) / rect.height;
    const clamped = Math.min(1, Math.max(0, Number(ratio.toFixed(2))));
    onVolumeChange(clamped);
  };

  const safeDuration = durationSecs > 0 ? durationSecs : currentTrack?.duration ?? 0;
  const progressPercent = safeDuration > 0 ? Math.min(100, (positionSecs / safeDuration) * 100) : 0;
  const badge = formatAudioBadge(currentTrack?.suffix, currentTrack?.bitRate);

  const handleToggleMute = () => {
    if (volume > 0) {
      setPrevVolume(volume);
      onVolumeChange(0);
    } else {
      onVolumeChange(prevVolume > 0.05 ? prevVolume : 0.8);
    }
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[76px] md:bottom-4 z-30 flex flex-col items-center gap-1.5 px-3 md:px-6">
      {/* Active Remote Control Banner (Spotify Connect style) */}
      {connectControllingName && (
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-950/80 px-3 py-1 text-[11px] font-medium text-emerald-100 shadow-lg backdrop-blur-xl">
          <MonitorSmartphone className="h-3.5 w-3.5 text-emerald-300" />
          <span>{t("connect.controllingBanner", { device: connectControllingName })}</span>
          {onReturnLocalConnect && (
            <button
              onClick={onReturnLocalConnect}
              className="ml-1 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-400/30 transition"
            >
              {t("connect.returnLocal")}
            </button>
          )}
        </div>
      )}

      {/* Mobile Compact Mini-Player (< md) */}
      <div className="glass-liquid-pill pointer-events-auto relative flex md:hidden w-full items-center gap-2.5 overflow-hidden rounded-2xl px-3 py-2">
        {/* Hairline bottom progress indicator */}
        <div className="pointer-events-none absolute inset-x-3 bottom-0 h-[2.5px] overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full bg-white/90 transition-[width] duration-200"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <button
          type="button"
          onClick={onOpenFullscreen}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-white/20 bg-white/10">
            {resolvedCover ? (
              <img
                src={resolvedCover}
                alt={currentTrack?.title ?? t("player.coverAlt")}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Music2 className="h-4 w-4 text-white/50" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold text-white">
              {currentTrack ? currentTrack.title : t("player.selectTrack")}
            </div>
            <div className="truncate text-[11px] text-white/60">
              {currentTrack ? currentTrack.artist : "LiquidSonic"}
            </div>
          </div>
        </button>

        {onToggleConnect && (
          <button
            onClick={onToggleConnect}
            title={t("connect.pillTooltip")}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
              connectControllingName || connectActive
                ? "text-emerald-300 bg-emerald-500/15"
                : "text-white/70 hover:bg-white/10"
            }`}
          >
            <MonitorSmartphone className="h-4 w-4" />
          </button>
        )}

        <button
          onClick={onTogglePlay}
          title={isPlaying ? t("player.pause") : t("player.play")}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white active:scale-90 transition"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="h-4.5 w-4.5 fill-current" />
          ) : (
            <Play className="h-4.5 w-4.5 fill-current translate-x-[1px]" />
          )}
        </button>

        <button
          onClick={onNext}
          title={t("player.next")}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/80 active:scale-90 transition"
        >
          <SkipForward className="h-4 w-4 fill-current" />
        </button>
      </div>

      {/* Desktop Liquid Glass Stadium Pill (>= md) */}
      <div className="glass-liquid-pill pointer-events-auto relative hidden md:grid w-full max-w-[880px] grid-cols-[1fr_minmax(300px,1.65fr)_1fr] items-center gap-4 rounded-full px-5 py-2.5">
        {/* Left: Playback Controls */}
        <div className="flex shrink-0 items-center justify-start gap-1">
          <button
            onClick={onToggleShuffle}
            title={t("player.shuffle")}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
              isShuffled
                ? "bg-white/20 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]"
                : "text-white/55 hover:bg-white/12 hover:text-white"
            }`}
          >
            <Shuffle className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={onPrevious}
            title={t("player.previous")}
            className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 hover:bg-white/12 hover:text-white active:scale-90 transition"
          >
            <SkipBack className="h-[18px] w-[18px] fill-current" />
          </button>

          <button
            onClick={onTogglePlay}
            title={isPlaying ? t("player.pause") : t("player.play")}
            className="flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/15 active:scale-90 transition"
          >
            {isLoading ? (
              <Loader2 className="h-5 w-5 animate-spin text-white/90" />
            ) : isPlaying ? (
              <Pause className="h-6 w-6 fill-current drop-shadow-[0_2px_10px_rgba(255,255,255,0.35)]" />
            ) : (
              <Play className="h-6 w-6 fill-current translate-x-[1.5px] drop-shadow-[0_2px_10px_rgba(255,255,255,0.35)]" />
            )}
          </button>

          <button
            onClick={onNext}
            title={t("player.next")}
            className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 hover:bg-white/12 hover:text-white active:scale-90 transition"
          >
            <SkipForward className="h-[18px] w-[18px] fill-current" />
          </button>

          <button
            onClick={onCycleRepeat}
            title={t("player.repeat", { mode: repeatMode })}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
              repeatMode !== "off"
                ? "bg-white/20 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]"
                : "text-white/55 hover:bg-white/12 hover:text-white"
            }`}
          >
            {repeatMode === "one" ? (
              <Repeat1 className="h-3.5 w-3.5" />
            ) : (
              <Repeat className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Center: Seamless Now Playing Info & Progress */}
        <div className="flex min-w-0 items-center gap-3 px-1">
          <button
            type="button"
            onClick={onOpenFullscreen}
            title={t("player.openFullscreen")}
            className="group/art relative h-10 w-10 shrink-0 overflow-hidden rounded-full border border-white/25 bg-white/10 shadow-[0_6px_16px_rgba(0,0,0,0.45)] cursor-pointer"
          >
            {resolvedCover ? (
              <img
                src={resolvedCover}
                alt={currentTrack?.title ?? t("player.coverAlt")}
                className="h-full w-full object-cover transition group-hover/art:scale-110"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Music2 className="h-4 w-4 text-white/50" />
              </div>
            )}
            <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 group-hover/art:opacity-100 transition">
              <Maximize2 className="h-3.5 w-3.5 text-white" />
            </div>
          </button>

          <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[13px] font-semibold tracking-tight text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)]">
                {currentTrack ? currentTrack.title : t("player.selectTrack")}
              </span>
              {badge && (
                <span className="shrink-0 rounded-full border border-white/25 bg-white/15 px-1.5 py-[1px] text-[9px] font-bold tracking-wider text-white/95">
                  {badge}
                </span>
              )}
              {currentTrack && (
                <span className="hidden sm:inline min-w-0 truncate text-[11.5px] font-medium text-white/65">
                  · {currentTrack.artist}
                  {currentTrack.album ? ` — ${currentTrack.album}` : ""}
                </span>
              )}
            </div>

            {/* Interactive Slim Progress Bar (supports mouse wheel ±5s scrubbing) */}
            <div
              onWheel={(e) => {
                if (!currentTrack) return;
                e.preventDefault();
                const delta = e.deltaY < 0 ? 5 : -5;
                const next = Math.min(safeDuration, Math.max(0, positionSecs + delta));
                onSeek(next);
              }}
              className="group/prog flex items-center gap-2"
            >
              <span className="w-7 text-[10px] font-medium tabular-nums text-white/75">
                {formatTime(positionSecs)}
              </span>
              <div className="relative flex h-3 flex-1 items-center">
                <div className="pointer-events-none absolute left-0 top-1/2 h-[4px] w-full -translate-y-1/2 overflow-hidden rounded-full bg-white/30 ring-1 ring-black/20 transition-all group-hover/prog:h-[5.5px]">
                  <div
                    className="h-full rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.85)] transition-[width] duration-150"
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
              <span className="w-7 text-right text-[10px] font-medium tabular-nums text-white/75">
                {formatTime(safeDuration)}
              </span>
            </div>
          </div>
        </div>

        {/* Right: More, Lyrics, Queue, Volume, Fullscreen */}
        <div className="relative flex shrink-0 items-center justify-end gap-1">
          <div className="relative">
            <button
              onClick={() => setShowMoreMenu((prev) => !prev)}
              title={t("player.more")}
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/70 hover:bg-white/12 hover:text-white transition"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {showMoreMenu && currentTrack && (
              <div className="glass-floating absolute bottom-12 right-0 w-52 rounded-2xl p-2.5 text-xs text-white/85">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/45">
                  {t("player.audioInfo")}
                </div>
                <div className="px-2 py-1">
                  {t("player.format")}:{" "}
                  <span className="font-semibold text-white">
                    {currentTrack.suffix?.toUpperCase() ?? "FLAC"}
                  </span>
                </div>
                {currentTrack.bitRate && (
                  <div className="px-2 py-1">
                    {t("player.bitRate")}:{" "}
                    <span className="font-semibold text-white">{currentTrack.bitRate} kbps</span>
                  </div>
                )}
                {currentTrack.genre && (
                  <div className="px-2 py-1">
                    {t("player.genre")}:{" "}
                    <span className="font-semibold text-white">{currentTrack.genre}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {onToggleConnect && (
            <button
              onClick={onToggleConnect}
              title={t("connect.pillTooltip")}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                connectControllingName
                  ? "bg-emerald-500/25 text-emerald-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]"
                  : connectActive
                    ? "text-emerald-300 hover:bg-white/15"
                    : "text-white/75 hover:bg-white/15 hover:text-white"
              }`}
            >
              <MonitorSmartphone className="h-4 w-4" />
            </button>
          )}

          <button
            onClick={() => onToggleDrawer("lyrics")}
            title={t("player.lyrics")}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
              activeDrawer === "lyrics"
                ? "bg-white/22 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]"
                : "text-white/75 hover:bg-white/12 hover:text-white"
            }`}
          >
            <MessageSquareQuote className="h-4 w-4" />
          </button>

          <button
            onClick={() => onToggleDrawer("queue")}
            title={t("player.queue")}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
              activeDrawer === "queue"
                ? "bg-white/22 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]"
                : "text-white/75 hover:bg-white/12 hover:text-white"
            }`}
          >
            <ListMusic className="h-4 w-4" />
          </button>

          {/* Compact Volume Button + Vertical Pop-Up Liquid Glass Slider on Hover */}
          <div
            onMouseEnter={() => setShowVolumePopover(true)}
            onMouseLeave={() => setShowVolumePopover(false)}
            onWheel={(e) => {
              e.preventDefault();
              const step = e.shiftKey ? 0.05 : 0.02;
              const delta = e.deltaY < 0 ? step : -step;
              onVolumeChange(Math.min(1, Math.max(0, Number((volume + delta).toFixed(2)))));
            }}
            className="relative flex items-center"
          >
            {showVolumePopover && (
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 pb-2.5 z-40">
                <div className="glass-popover flex flex-col items-center gap-2.5 rounded-full px-3 py-3.5">
                  <span className="text-[10.5px] font-bold tabular-nums text-white">
                    {Math.round(volume * 100)}%
                  </span>
                  <div
                    ref={volumeTrackRef}
                    role="slider"
                    aria-label={t("player.volumeLabel")}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(volume * 100)}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      updateVolumeFromPointer(e.clientY);
                    }}
                    onPointerMove={(e) => {
                      if (e.buttons === 1) {
                        updateVolumeFromPointer(e.clientY);
                      }
                    }}
                    className="relative flex h-28 w-5 cursor-pointer items-center justify-center touch-none"
                  >
                    <div className="relative h-full w-2 overflow-hidden rounded-full bg-white/30 ring-1 ring-black/25">
                      <div
                        className="absolute inset-x-0 bottom-0 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.85)]"
                        style={{ height: `${Math.round(volume * 100)}%` }}
                      />
                    </div>
                    <div
                      className="pointer-events-none absolute left-1/2 h-3.5 w-3.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)] ring-1 ring-black/20"
                      style={{ bottom: `${Math.round(volume * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            <button
              onClick={handleToggleMute}
              title={`${volume === 0 ? t("player.unmute") : t("player.mute")} (${Math.round(volume * 100)}%)`}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                showVolumePopover
                  ? "bg-white/18 text-white"
                  : "text-white/80 hover:bg-white/12 hover:text-white"
              }`}
            >
              {volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
          </div>

          <button
            onClick={onOpenFullscreen}
            title={t("player.openFullscreen")}
            className="ml-0.5 flex h-8 w-8 items-center justify-center rounded-full text-white/75 hover:bg-white/14 hover:text-white transition"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
