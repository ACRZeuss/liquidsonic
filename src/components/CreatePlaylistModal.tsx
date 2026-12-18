import { FormEvent, useEffect, useState } from "react";
import { ListPlus, Loader2, Music2, X } from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { Track } from "../types/music";

interface CreatePlaylistModalProps {
  isOpen: boolean;
  initialTrack: Track | null;
  onClose: () => void;
  onCreate: (name: string, initialTrack: Track | null) => Promise<void>;
}

export function CreatePlaylistModal({
  isOpen,
  initialTrack,
  onClose,
  onCreate,
}: CreatePlaylistModalProps) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName("");
      setSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onCreate(name.trim(), initialTrack);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-floating relative w-full max-w-sm rounded-3xl p-6 text-white"
      >
        <button
          onClick={onClose}
          aria-label={t("common.close")}
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-xl text-white/55 hover:bg-white/12 hover:text-white transition"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/20 bg-white/10">
            <ListPlus className="h-5 w-5 text-violet-300" />
          </div>
          <div>
            <h2 className="text-base font-bold tracking-tight">{t("playlist.createTitle")}</h2>
            {initialTrack && (
              <p className="mt-0.5 flex items-center gap-1 text-[11px] text-white/60">
                <Music2 className="h-3 w-3 shrink-0 text-violet-300" />
                <span className="truncate max-w-[220px]">
                  {t("playlist.withInitialTrack", { title: initialTrack.title })}
                </span>
              </p>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("playlist.namePlaceholder")}
            className="w-full rounded-xl border border-white/15 bg-white/[0.08] px-3.5 py-2.5 text-xs text-white placeholder:text-white/35 outline-none focus:border-white/35 focus:bg-white/[0.12] transition"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/12 px-4 py-2 text-xs font-medium text-white/70 hover:bg-white/10 hover:text-white transition"
            >
              {t("common.close")}
            </button>
            <button
              type="submit"
              disabled={!name.trim() || submitting}
              className="flex items-center gap-1.5 rounded-xl bg-white px-5 py-2 text-xs font-bold text-[#0c0a18] hover:bg-white/90 disabled:opacity-50 transition"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{t("playlist.creating")}</span>
                </>
              ) : (
                <span>{t("playlist.createButton")}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
