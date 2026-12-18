import { ListMusic, MessageSquareQuote, Music2, Trash2, X } from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { Track } from "../types/music";
import { formatTime } from "../utils/format";

interface QueueLyricsDrawerProps {
  mode: "queue" | "lyrics" | null;
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  lyrics: string | null;
  loadingLyrics: boolean;
  coverMap: Record<string, string>;
  onClose: () => void;
  onPlayFromQueue: (index: number) => void;
  onRemoveFromQueue: (index: number) => void;
}

export function QueueLyricsDrawer({
  mode,
  currentTrack,
  queue,
  queueIndex,
  lyrics,
  loadingLyrics,
  coverMap,
  onClose,
  onPlayFromQueue,
  onRemoveFromQueue,
}: QueueLyricsDrawerProps) {
  const { t } = useI18n();

  if (!mode) return null;

  const resolveCover = (coverArt?: string | null) => {
    if (!coverArt) return null;
    if (coverArt.startsWith("data:") || coverArt.startsWith("http")) return coverArt;
    return coverMap[coverArt] ?? null;
  };

  return (
    <aside className="glass-floating fixed right-4 top-14 bottom-24 z-30 flex w-80 flex-col overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          {mode === "queue" ? (
            <>
              <ListMusic className="h-4 w-4 text-violet-300" />
              <span>{t("drawer.queueTitle", { count: queue.length })}</span>
            </>
          ) : (
            <>
              <MessageSquareQuote className="h-4 w-4 text-violet-300" />
              <span>{t("drawer.lyricsTitle")}</span>
            </>
          )}
        </div>
        <button
          onClick={onClose}
          aria-label={t("common.close")}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-white/60 hover:bg-white/12 hover:text-white transition"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {mode === "queue" ? (
        <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-1">
          {queue.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center text-center px-4">
              <Music2 className="mb-2 h-8 w-8 text-white/30" />
              <p className="text-xs text-white/55">{t("drawer.queueEmpty")}</p>
            </div>
          ) : (
            queue.map((track, idx) => {
              const active = idx === queueIndex;
              const cover = resolveCover(track.coverArt);
              return (
                <div
                  key={`${track.id}-${idx}`}
                  onClick={() => onPlayFromQueue(idx)}
                  className={`group flex cursor-pointer items-center gap-2.5 rounded-xl p-2 transition ${
                    active
                      ? "bg-white/15 border border-white/15 text-white"
                      : "border border-transparent hover:bg-white/[0.08] text-white/80"
                  }`}
                >
                  <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white/10 border border-white/10">
                    {cover ? (
                      <img src={cover} alt={track.title} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Music2 className="h-3.5 w-3.5 text-white/45" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium">{track.title}</div>
                    <div className="truncate text-[10.5px] text-white/50">{track.artist}</div>
                  </div>
                  <span className="text-[10.5px] tabular-nums text-white/45">
                    {formatTime(track.duration)}
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveFromQueue(idx);
                    }}
                    className="opacity-0 group-hover:opacity-100 flex h-6 w-6 items-center justify-center rounded-md text-white/50 hover:bg-rose-500/30 hover:text-rose-200 transition"
                    title={t("drawer.removeFromQueue")}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {currentTrack ? (
            <>
              <div className="mb-4 pb-3 border-b border-white/10">
                <div className="text-sm font-semibold text-white">{currentTrack.title}</div>
                <div className="text-xs text-white/55">{currentTrack.artist}</div>
              </div>
              {loadingLyrics ? (
                <p className="text-xs text-white/55 animate-pulse">{t("player.loadingLyrics")}</p>
              ) : lyrics ? (
                <p className="whitespace-pre-line text-[13.5px] leading-7 text-white/85 font-medium">
                  {lyrics}
                </p>
              ) : (
                <p className="text-xs text-white/50 leading-relaxed">
                  {t("player.lyricsNotFoundHint")}
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-white/50">{t("drawer.playForLyrics")}</p>
          )}
        </div>
      )}
    </aside>
  );
}
