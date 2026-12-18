import { Keyboard, Mouse, X } from "lucide-react";
import { useI18n } from "../i18n/I18nContext";

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function KeyCap({ children }: { children: string }) {
  return (
    <kbd className="inline-flex min-w-[24px] items-center justify-center rounded-lg border border-white/20 bg-white/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-white/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]">
      {children}
    </kbd>
  );
}

export function ShortcutsModal({ isOpen, onClose }: ShortcutsModalProps) {
  const { t } = useI18n();

  if (!isOpen) return null;

  const playbackRows = [
    { keys: ["Space", "K"], label: t("shortcuts.playPause") },
    { keys: ["← / →", "J / L"], label: t("shortcuts.seek5") },
    { keys: ["Ctrl + ←/→", "P / N"], label: t("shortcuts.prevNext") },
    { keys: ["↑ / ↓"], label: t("shortcuts.volume") },
    { keys: ["M"], label: t("shortcuts.mute") },
    { keys: ["S", "R"], label: t("shortcuts.shuffleRepeat") },
  ];

  const navRows = [
    { keys: ["Ctrl + K", "/"], label: t("shortcuts.focusSearch") },
    { keys: ["Alt + ←/→"], label: t("shortcuts.historyNav") },
    { keys: ["F", "F11"], label: t("shortcuts.fullscreen") },
    { keys: ["Q", "Y"], label: t("shortcuts.queueLyrics") },
    { keys: ["F5", "Ctrl + R"], label: t("shortcuts.refreshLib") },
  ];

  const mouseRows = [
    { title: t("shortcuts.mouseSide"), desc: t("shortcuts.mouseSideDesc") },
    { title: t("shortcuts.mouseWheelVol"), desc: t("shortcuts.mouseWheelVolDesc") },
    { title: t("shortcuts.mouseRightClick"), desc: t("shortcuts.mouseRightClickDesc") },
    { title: t("shortcuts.mouseMiddleClick"), desc: t("shortcuts.mouseMiddleClickDesc") },
    { title: t("shortcuts.mouseTitlebarDbl"), desc: t("shortcuts.mouseTitlebarDblDesc") },
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-floating relative max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-3xl p-6 text-white"
      >
        <button
          onClick={onClose}
          aria-label={t("common.close")}
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-xl text-white/55 hover:bg-white/12 hover:text-white transition"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header */}
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/20 bg-white/10">
            <Keyboard className="h-5 w-5 text-violet-300" />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight">{t("shortcuts.title")}</h2>
            <p className="text-xs text-white/60">{t("shortcuts.subtitle")}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Keyboard Playback */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-200/90">
              <Keyboard className="h-3.5 w-3.5" />
              <span>{t("shortcuts.playback")}</span>
            </div>
            <div className="flex flex-col gap-2.5">
              {playbackRows.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-white/75">{row.label}</span>
                  <div className="flex shrink-0 items-center gap-1">
                    {row.keys.map((k) => (
                      <KeyCap key={k}>{k}</KeyCap>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Keyboard Navigation */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-200/90">
              <Keyboard className="h-3.5 w-3.5" />
              <span>{t("shortcuts.navigation")}</span>
            </div>
            <div className="flex flex-col gap-2.5">
              {navRows.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-white/75">{row.label}</span>
                  <div className="flex shrink-0 items-center gap-1">
                    {row.keys.map((k) => (
                      <KeyCap key={k}>{k}</KeyCap>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Mouse Controls */}
        <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-200/90">
            <Mouse className="h-3.5 w-3.5" />
            <span>{t("shortcuts.mouse")}</span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {mouseRows.map((row) => (
              <div
                key={row.title}
                className="flex flex-col gap-0.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2"
              >
                <span className="text-xs font-semibold text-white">{row.title}</span>
                <span className="text-[11px] text-white/55">{row.desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
