import { useEffect, useState } from "react";
import { Check, Music, Pin, Play, Plus, Shuffle, Trash2 } from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { CollectionView } from "../types/music";

interface PlaylistHeroProps {
  collection: CollectionView;
  resolvedCover?: string | null;
  isPinned: boolean;
  justAddedToQueue: boolean;
  onPlayAll: () => void;
  onShufflePlay: () => void;
  onAddAllToQueue: () => void;
  onTogglePin?: () => void;
  onDeletePlaylist?: () => void;
}

export function PlaylistHero({
  collection,
  resolvedCover,
  isPinned,
  justAddedToQueue,
  onPlayAll,
  onShufflePlay,
  onAddAllToQueue,
  onTogglePin,
  onDeletePlaylist,
}: PlaylistHeroProps) {
  const { t } = useI18n();
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
  }, [collection.id]);

  return (
    <section className="flex flex-col gap-6 sm:flex-row sm:items-end pb-7">
      {/* Large Rounded Artwork with Soft Shadow */}
      <div className="relative h-52 w-52 shrink-0 overflow-hidden rounded-3xl border border-white/20 bg-white/10 shadow-[0_28px_60px_-14px_rgba(0,0,0,0.72),0_0_0_1px_rgba(255,255,255,0.12)]">
        {resolvedCover ? (
          <img
            src={resolvedCover}
            alt={collection.title}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-violet-500/40 to-indigo-900/60">
            <Music className="h-16 w-16 text-white/60" />
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 rounded-3xl ring-1 ring-inset ring-white/25" />
      </div>

      {/* Right Metadata & Glass Pill Actions */}
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-white/80 backdrop-blur-md">
            {collection.kind === "playlist" ? t("common.playlist") : t("common.album")}
          </span>
          <span className="text-xs font-medium text-white/60">{collection.meta}</span>
        </div>

        <h2 className="truncate text-3xl sm:text-4xl font-bold tracking-tight text-white drop-shadow-[0_2px_16px_rgba(0,0,0,0.35)]">
          {collection.title}
        </h2>

        <p className="text-sm font-medium text-white/85">{collection.subtitle}</p>

        {collection.description && (
          <p className="max-w-2xl line-clamp-2 text-xs leading-relaxed text-white/65">
            {collection.description}
          </p>
        )}

        {/* Action Pill Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <button
            onClick={onShufflePlay}
            className="glass-pill flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold text-white"
          >
            <Shuffle className="h-3.5 w-3.5" />
            <span>{t("hero.shuffle")}</span>
          </button>

          <button
            onClick={onPlayAll}
            className="flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-xs font-bold text-[#0c0a18] shadow-[0_12px_30px_-6px_rgba(255,255,255,0.45)] hover:bg-white/90 active:scale-[0.97] transition"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{t("hero.play")}</span>
          </button>

          <button
            onClick={onAddAllToQueue}
            title={t("hero.addAllToQueue")}
            className="glass-pill flex h-9 w-9 items-center justify-center rounded-full text-white"
          >
            {justAddedToQueue ? (
              <Check className="h-4 w-4 text-emerald-300" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
          </button>

          {onTogglePin && (
            <button
              onClick={onTogglePin}
              title={isPinned ? t("hero.unpinTooltip") : t("hero.pinTooltip")}
              className={`glass-pill flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium ${
                isPinned ? "text-violet-200 border-violet-300/35 bg-violet-500/20" : "text-white/80"
              }`}
            >
              <Pin className="h-3.5 w-3.5" />
              <span>{isPinned ? t("hero.pinned") : t("hero.pin")}</span>
            </button>
          )}

          {onDeletePlaylist && (
            <button
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  window.setTimeout(() => setConfirmDelete(false), 3500);
                } else {
                  setConfirmDelete(false);
                  onDeletePlaylist();
                }
              }}
              title={t("playlist.deletePlaylist")}
              className={`glass-pill flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition ${
                confirmDelete
                  ? "border-rose-400/50 bg-rose-500/30 text-rose-100"
                  : "text-white/65 hover:text-rose-200"
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {confirmDelete && <span>{t("playlist.deleteConfirmButton")}</span>}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
