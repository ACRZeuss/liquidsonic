import { useState } from "react";
import {
  Clock,
  Disc3,
  Home,
  Library,
  ListMusic,
  Mic2,
  MonitorSmartphone,
  Music,
  Plus,
  Search,
  Settings,
  X,
} from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { NavSection, PlaylistSummary } from "../types/music";

interface MobileNavBarProps {
  activeNav: NavSection;
  playlists: PlaylistSummary[];
  connectActive: boolean;
  connectControlling: boolean;
  onSelectNav: (nav: NavSection) => void;
  onSelectPlaylist: (id: string) => void;
  onCreatePlaylist: () => void;
  onOpenConnect: () => void;
  onOpenSettings: () => void;
  onFocusSearch: () => void;
}

export function MobileNavBar({
  activeNav,
  playlists,
  connectActive,
  connectControlling,
  onSelectNav,
  onSelectPlaylist,
  onCreatePlaylist,
  onOpenConnect,
  onOpenSettings,
  onFocusSearch,
}: MobileNavBarProps) {
  const { t } = useI18n();
  const [libraryOpen, setLibraryOpen] = useState(false);

  const isLibraryActive =
    activeNav === "recent" ||
    activeNav === "artists" ||
    activeNav === "albums" ||
    activeNav === "songs" ||
    activeNav === "playlist" ||
    activeNav === "album";

  return (
    <>
      {/* Mobile Library Bottom Sheet */}
      {libraryOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-black/55 backdrop-blur-sm md:hidden"
          onClick={() => setLibraryOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)" }}
            className="glass-popover max-h-[76vh] w-full overflow-y-auto rounded-t-3xl border-t border-white/20 p-5 text-white"
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <span className="text-sm font-bold">{t("sidebar.library")}</span>
              <button
                onClick={() => setLibraryOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/75"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {(
                [
                  { id: "recent", label: t("sidebar.recentlyAdded"), icon: Clock },
                  { id: "artists", label: t("sidebar.artists"), icon: Mic2 },
                  { id: "albums", label: t("sidebar.albums"), icon: Disc3 },
                  { id: "songs", label: t("sidebar.songs"), icon: Music },
                ] as { id: NavSection; label: string; icon: typeof Music }[]
              ).map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onSelectNav(item.id);
                      setLibraryOpen(false);
                    }}
                    className={`flex items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-left text-xs font-semibold transition ${
                      active
                        ? "border-white/25 bg-white/15 text-white"
                        : "border-white/10 bg-white/[0.05] text-white/80"
                    }`}
                  >
                    <Icon className="h-4 w-4 text-white/75" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                {t("common.playlist")} ({playlists.length})
              </span>
              <button
                onClick={() => {
                  setLibraryOpen(false);
                  onCreatePlaylist();
                }}
                className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/85"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t("playlist.newPlaylist")}</span>
              </button>
            </div>

            <div className="mt-2 flex flex-col gap-1">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  onClick={() => {
                    onSelectPlaylist(pl.id);
                    setLibraryOpen(false);
                  }}
                  className="flex items-center justify-between rounded-xl px-3 py-2.5 text-left hover:bg-white/10 transition"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ListMusic className="h-4 w-4 shrink-0 text-white/50" />
                    <span className="truncate text-xs font-medium text-white/90">{pl.name}</span>
                  </div>
                  <span className="shrink-0 text-[11px] text-white/45">
                    {t("sidebar.songCount", { count: pl.songCount })}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Fixed Bottom Navigation Dock (Mobile < md) */}
      <nav
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        className="glass-popover fixed inset-x-0 bottom-0 z-30 flex md:hidden items-center justify-around border-t border-white/15 px-2 pt-1.5 pb-1.5"
      >
        <button
          onClick={() => onSelectNav("home")}
          className={`flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-medium transition ${
            activeNav === "home" ? "text-white" : "text-white/55"
          }`}
        >
          <Home className="h-5 w-5" />
          <span>{t("mobile.tabHome")}</span>
        </button>

        <button
          onClick={() => {
            onSelectNav("search");
            onFocusSearch();
          }}
          className={`flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-medium transition ${
            activeNav === "search" ? "text-white" : "text-white/55"
          }`}
        >
          <Search className="h-5 w-5" />
          <span>{t("mobile.tabSearch")}</span>
        </button>

        <button
          onClick={() => setLibraryOpen(true)}
          className={`flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-medium transition ${
            isLibraryActive ? "text-white" : "text-white/55"
          }`}
        >
          <Library className="h-5 w-5" />
          <span>{t("mobile.tabLibrary")}</span>
        </button>

        <button
          onClick={onOpenConnect}
          className={`relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-medium transition ${
            connectControlling
              ? "text-emerald-300"
              : connectActive
                ? "text-emerald-200/90"
                : "text-white/55"
          }`}
        >
          <MonitorSmartphone className="h-5 w-5" />
          <span>{t("mobile.tabConnect")}</span>
          {connectActive && (
            <span className="absolute right-2.5 top-1 h-1.5 w-1.5 rounded-full bg-emerald-400" />
          )}
        </button>

        <button
          onClick={onOpenSettings}
          className="flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-medium text-white/55 transition"
        >
          <Settings className="h-5 w-5" />
          <span>{t("mobile.tabSettings")}</span>
        </button>
      </nav>
    </>
  );
}
