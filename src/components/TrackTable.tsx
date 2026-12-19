import { useEffect, useState } from "react";
import {
  ChevronRight,
  Clock,
  FolderPlus,
  ListEnd,
  ListMusic,
  ListPlus,
  Music2,
  Pause,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { PlaylistSummary, Track } from "../types/music";
import { formatAddedDate, formatAudioBadge, formatTime } from "../utils/format";

interface TrackTableProps {
  tracks: Track[];
  playlists?: PlaylistSummary[];
  currentTrackId?: string | null;
  isPlaying: boolean;
  coverMap: Record<string, string>;
  showAddedDate?: boolean;
  onPlayTrack: (track: Track, index: number) => void;
  onPlayNext?: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onAddToPlaylist?: (playlistId: string, track: Track) => void;
  onCreatePlaylistWithTrack?: (track: Track) => void;
  onRemoveFromPlaylist?: (index: number, track: Track) => void;
}

interface ContextMenuState {
  x: number;
  y: number;
  track: Track;
  index: number;
}

export function TrackTable({
  tracks,
  playlists = [],
  currentTrackId,
  isPlaying,
  coverMap,
  showAddedDate = false,
  onPlayTrack,
  onPlayNext,
  onAddToQueue,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  onRemoveFromPlaylist,
}: TrackTableProps) {
  const { locale, t } = useI18n();
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [showPlaylistSubmenu, setShowPlaylistSubmenu] = useState(false);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => {
      setContextMenu(null);
      setShowPlaylistSubmenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [contextMenu]);

  const resolveCover = (coverArt?: string | null) => {
    if (!coverArt) return null;
    if (coverArt.startsWith("data:") || coverArt.startsWith("http")) return coverArt;
    return coverMap[coverArt] ?? null;
  };

  if (tracks.length === 0) {
    return (
      <div className="glass-card flex flex-col items-center justify-center rounded-2xl py-16 text-center">
        <Music2 className="mb-3 h-10 w-10 text-white/30" />
        <p className="text-sm font-medium text-white/70">{t("table.empty")}</p>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col gap-1">
      {/* Header Row (Desktop >= md) */}
      <div
        className={`hidden md:grid items-center gap-4 px-4 pb-2 text-[11px] font-semibold uppercase tracking-wider text-white/45 border-b border-white/[0.08] ${
          showAddedDate
            ? "grid-cols-[minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_96px_84px]"
            : "grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_84px]"
        }`}
      >
        <div>{t("table.song")}</div>
        <div>{t("table.artist")}</div>
        <div>{t("table.album")}</div>
        {showAddedDate && <div className="text-right">{t("table.added")}</div>}
        <div className="flex items-center justify-end gap-1">
          <Clock className="h-3.5 w-3.5" />
          <span>{t("table.duration")}</span>
        </div>
      </div>

      {/* Track Rows */}
      <div className="flex flex-col gap-1 pt-1">
        {tracks.map((track, idx) => {
          const isCurrent = currentTrackId === track.id;
          const cover = resolveCover(track.coverArt);
          const badge = formatAudioBadge(track.suffix, track.bitRate);
          const addedLabel = showAddedDate ? formatAddedDate(track.created, locale) : null;

          return (
            <div
              key={`${track.id}-${idx}`}
              onDoubleClick={() => onPlayTrack(track, idx)}
              onClick={() => onPlayTrack(track, idx)}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onAddToQueue(track);
                }
              }}
              onMouseDown={(e) => {
                if (e.button === 1) e.preventDefault();
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                const menuW = 224;
                const menuH = 260;
                const x = Math.min(e.clientX, window.innerWidth - menuW - 12);
                const y = Math.min(e.clientY, window.innerHeight - menuH - 12);
                setShowPlaylistSubmenu(false);
                setContextMenu({ x, y, track, index: idx });
              }}
              className={`group grid cursor-pointer items-center gap-3 md:gap-4 rounded-xl px-2.5 md:px-4 py-2.5 transition grid-cols-[minmax(0,1fr)_auto] ${
                showAddedDate
                  ? "md:grid-cols-[minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_96px_84px]"
                  : "md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_84px]"
              } ${
                isCurrent
                  ? "glass-active-row text-white"
                  : "border border-transparent hover:bg-white/[0.07] text-white/85"
              }`}
            >
              {/* Track Cover + Title */}
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-white/10">
                  {cover ? (
                    <img
                      src={cover}
                      alt={track.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Music2 className="h-4 w-4 text-white/50" />
                    </div>
                  )}

                  {isCurrent && isPlaying ? (
                    <div className="absolute inset-0 flex items-center justify-center gap-[3px] bg-black/50 backdrop-blur-[2px]">
                      <span className="h-3.5 w-[3px] origin-bottom rounded-full bg-white animate-eq-1" />
                      <span className="h-4 w-[3px] origin-bottom rounded-full bg-white animate-eq-2" />
                      <span className="h-3 w-[3px] origin-bottom rounded-full bg-white animate-eq-3" />
                    </div>
                  ) : (
                    <div
                      className={`absolute inset-0 flex items-center justify-center bg-black/45 transition-opacity ${
                        isCurrent ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      {isCurrent && isPlaying ? (
                        <Pause className="h-4 w-4 fill-white text-white" />
                      ) : (
                        <Play className="h-4 w-4 fill-white text-white translate-x-[1px]" />
                      )}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`truncate text-[13.5px] font-medium ${
                        isCurrent ? "text-white font-semibold" : "text-white/92"
                      }`}
                    >
                      {track.title}
                    </span>
                    {badge && (
                      <span className="shrink-0 rounded border border-white/15 bg-white/[0.08] px-1.5 py-[1px] text-[9.5px] font-semibold tracking-wider text-white/70">
                        {badge}
                      </span>
                    )}
                  </div>
                  <div className="md:hidden truncate text-[11.5px] text-white/55">
                    {track.artist}
                    {track.album ? ` · ${track.album}` : ""}
                  </div>
                </div>
              </div>

              {/* Artist (Desktop) */}
              <div className="hidden md:block truncate text-[13px] text-white/65 group-hover:text-white/85">
                {track.artist}
              </div>

              {/* Album (Desktop) */}
              <div className="hidden md:block truncate text-[13px] text-white/55 group-hover:text-white/80">
                {track.album}
              </div>

              {/* Added Date (Desktop) */}
              {showAddedDate && (
                <div className="hidden md:block truncate text-right text-[11.5px] text-white/50">
                  {addedLabel ?? "—"}
                </div>
              )}

              {/* Duration + Queue Quick Add */}
              <div className="flex items-center justify-end gap-2">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddToQueue(track);
                  }}
                  title={t("table.addToQueue")}
                  className="opacity-0 group-hover:opacity-100 flex h-7 w-7 items-center justify-center rounded-lg text-white/65 hover:bg-white/15 hover:text-white transition"
                >
                  <ListPlus className="h-3.5 w-3.5" />
                </button>
                <span className="w-10 text-right text-xs tabular-nums text-white/55">
                  {formatTime(track.duration)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Liquid Glass Right-Click Context Menu */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="glass-popover fixed z-50 w-56 rounded-2xl p-1.5 text-xs text-white"
        >
          <div className="truncate border-b border-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white/60">
            {contextMenu.track.title}
          </div>

          <button
            type="button"
            onClick={() => {
              onPlayTrack(contextMenu.track, contextMenu.index);
              setContextMenu(null);
            }}
            className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-white/15 transition"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{t("context.playNow")}</span>
          </button>

          {onPlayNext && (
            <button
              type="button"
              onClick={() => {
                onPlayNext(contextMenu.track);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-white/15 transition"
            >
              <ListEnd className="h-3.5 w-3.5" />
              <span>{t("context.playNext")}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onAddToQueue(contextMenu.track);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-white/15 transition"
          >
            <ListPlus className="h-3.5 w-3.5" />
            <span>{t("context.addToQueue")}</span>
          </button>

          {/* Add to Playlist expandable section */}
          {(onAddToPlaylist || onCreatePlaylistWithTrack) && (
            <div className="mt-1 border-t border-white/10 pt-1">
              <button
                type="button"
                onClick={() => setShowPlaylistSubmenu((v) => !v)}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-white/15 transition"
              >
                <span className="flex items-center gap-2.5">
                  <FolderPlus className="h-3.5 w-3.5 text-violet-300" />
                  <span>{t("playlist.addToPlaylist")}</span>
                </span>
                <ChevronRight
                  className={`h-3.5 w-3.5 text-white/55 transition-transform ${
                    showPlaylistSubmenu ? "rotate-90" : ""
                  }`}
                />
              </button>

              {showPlaylistSubmenu && (
                <div className="mt-1 flex max-h-44 flex-col gap-0.5 overflow-y-auto rounded-xl bg-black/25 p-1">
                  {onCreatePlaylistWithTrack && (
                    <button
                      type="button"
                      onClick={() => {
                        onCreatePlaylistWithTrack(contextMenu.track);
                        setContextMenu(null);
                        setShowPlaylistSubmenu(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left font-semibold text-violet-200 hover:bg-white/15 transition"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t("playlist.newPlaylist")}</span>
                    </button>
                  )}
                  {playlists.length === 0 ? (
                    <div className="px-2 py-1.5 text-[11px] text-white/45">
                      {t("playlist.noPlaylists")}
                    </div>
                  ) : (
                    playlists.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => {
                          onAddToPlaylist?.(pl.id, contextMenu.track);
                          setContextMenu(null);
                          setShowPlaylistSubmenu(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-white/85 hover:bg-white/15 hover:text-white transition"
                      >
                        <ListMusic className="h-3 w-3 shrink-0 text-white/50" />
                        <span className="truncate">{pl.name}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* Remove from current Playlist */}
          {onRemoveFromPlaylist && (
            <div className="mt-1 border-t border-white/10 pt-1">
              <button
                type="button"
                onClick={() => {
                  onRemoveFromPlaylist(contextMenu.index, contextMenu.track);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-rose-300 hover:bg-rose-500/20 transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t("playlist.removeFromPlaylist")}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
