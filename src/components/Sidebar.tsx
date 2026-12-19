import type { RefObject } from "react";
import {
  Clock,
  Compass,
  Disc3,
  Home,
  ListMusic,
  Mic2,
  Music2,
  Pin,
  Plus,
  Radio,
  Search,
  Server,
  Settings2,
  X,
} from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { ConnectionState, NavSection, PlaylistSummary } from "../types/music";

interface SidebarProps {
  activeNav: NavSection;
  selectedPlaylistId?: string | null;
  playlists: PlaylistSummary[];
  pinnedIds: string[];
  coverMap: Record<string, string>;
  searchQuery: string;
  searchInputRef?: RefObject<HTMLInputElement>;
  connection: ConnectionState;
  onSearchChange: (q: string) => void;
  onSelectNav: (nav: NavSection) => void;
  onSelectPlaylist: (id: string) => void;
  onCreatePlaylist: () => void;
  onOpenLogin: () => void;
}

export function Sidebar({
  activeNav,
  selectedPlaylistId,
  playlists,
  pinnedIds,
  coverMap,
  searchQuery,
  searchInputRef,
  connection,
  onSearchChange,
  onSelectNav,
  onSelectPlaylist,
  onCreatePlaylist,
  onOpenLogin,
}: SidebarProps) {
  const { t } = useI18n();
  const pinnedPlaylists = playlists.filter((pl) => pinnedIds.includes(pl.id));

  const mainNavItems: { id: NavSection; label: string; icon: typeof Home }[] = [
    { id: "home", label: t("sidebar.home"), icon: Home },
    { id: "explore", label: t("sidebar.explore"), icon: Compass },
    { id: "radio", label: t("sidebar.radio"), icon: Radio },
  ];

  const libraryItems: { id: NavSection; label: string; icon: typeof Clock }[] = [
    { id: "recent", label: t("sidebar.recentlyAdded"), icon: Clock },
    { id: "artists", label: t("sidebar.artists"), icon: Mic2 },
    { id: "albums", label: t("sidebar.albums"), icon: Disc3 },
    { id: "songs", label: t("sidebar.songs"), icon: Music2 },
  ];

  const resolveCover = (coverArt?: string | null) => {
    if (!coverArt) return null;
    if (coverArt.startsWith("data:") || coverArt.startsWith("http")) return coverArt;
    return coverMap[coverArt] ?? null;
  };

  const displayUsername =
    connection.mode === "demo" ? t("common.demoListener") : connection.username;

  return (
    <aside className="glass-panel relative z-20 hidden md:flex w-64 shrink-0 flex-col justify-between px-3.5 py-4">
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pr-1">
        {/* Brand Logo */}
        <div className="flex items-center gap-2.5 px-1.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-violet-400/90 via-fuchsia-500/80 to-indigo-600 shadow-[0_6px_18px_rgba(139,92,246,0.45)] border border-white/25">
            <Music2 className="h-4 w-4 text-white" />
          </div>
          <div>
            <h1 className="text-[15px] font-semibold tracking-tight text-white">LiquidSonic</h1>
            <p className="text-[10px] font-medium tracking-wider uppercase text-white/45">
              {t("app.subtitle")}
            </p>
          </div>
        </div>

        {/* Quick Search */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/45" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onFocus={() => {
              if (searchQuery.trim()) onSelectNav("search");
            }}
            placeholder={t("sidebar.searchPlaceholder")}
            className="w-full rounded-xl border border-white/12 bg-white/[0.07] py-2 pl-9 pr-8 text-xs text-white placeholder:text-white/40 outline-none backdrop-blur-md focus:border-white/30 focus:bg-white/[0.12] transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label={t("sidebar.clearSearch")}
              className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-white/45 hover:bg-white/15 hover:text-white transition"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Main Navigation */}
        <nav className="flex flex-col gap-0.5">
          {mainNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectNav(item.id)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium transition ${
                  active
                    ? "bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] border border-white/15"
                    : "text-white/70 hover:bg-white/[0.07] hover:text-white border border-transparent"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Library Section */}
        <div className="flex flex-col gap-3">
          <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-white/40">
            {t("sidebar.library")}
          </div>

          {/* Pinned Playlists */}
          {pinnedPlaylists.length > 0 && (
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1.5 px-2.5 text-[11px] font-medium text-white/50">
                <Pin className="h-3 w-3" />
                <span>{t("sidebar.pinned")}</span>
              </div>
              <div className="flex flex-col gap-1">
                {pinnedPlaylists.map((pl) => {
                  const active = activeNav === "playlist" && selectedPlaylistId === pl.id;
                  const thumb = resolveCover(pl.coverArt);
                  return (
                    <button
                      key={pl.id}
                      onClick={() => onSelectPlaylist(pl.id)}
                      className={`group flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition ${
                        active
                          ? "bg-white/15 text-white border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                          : "text-white/75 hover:bg-white/[0.08] hover:text-white border border-transparent"
                      }`}
                    >
                      <div className="h-8 w-8 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-white/10">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={pl.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <ListMusic className="h-3.5 w-3.5 text-white/60" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-medium leading-tight">
                          {pl.name}
                        </div>
                        <div className="truncate text-[10.5px] text-white/45">
                          {t("sidebar.songCount", { count: pl.songCount })}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Library Links */}
          <div className="flex flex-col gap-0.5">
            {libraryItems.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectNav(item.id)}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium transition ${
                    active
                      ? "bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] border border-white/15"
                      : "text-white/70 hover:bg-white/[0.07] hover:text-white border border-transparent"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* All Playlists + Create New Playlist Button */}
          <div className="flex flex-col gap-1 pt-1">
            <div className="flex items-center justify-between px-2.5">
              <span className="text-[11px] font-medium text-white/45">
                {t("common.playlists")}
              </span>
              <button
                type="button"
                onClick={onCreatePlaylist}
                title={t("playlist.newPlaylist")}
                aria-label={t("playlist.newPlaylist")}
                className="flex h-5 w-5 items-center justify-center rounded-md text-white/50 hover:bg-white/15 hover:text-white transition"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            {playlists.map((pl) => {
              const active = activeNav === "playlist" && selectedPlaylistId === pl.id;
              return (
                <button
                  key={pl.id}
                  onClick={() => onSelectPlaylist(pl.id)}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-1.5 text-left text-[12.5px] transition ${
                    active
                      ? "bg-white/14 text-white font-medium"
                      : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <ListMusic className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  <span className="truncate">{pl.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Connected Server Status & Profile Card */}
      <div className="pt-3 mt-2 border-t border-white/10">
        <button
          onClick={onOpenLogin}
          className="glass-card group flex w-full items-center gap-2.5 rounded-2xl p-2.5 text-left hover:bg-white/12 transition"
        >
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-white/20 to-white/5 border border-white/15 text-xs font-semibold text-white">
            {displayUsername.slice(0, 2).toUpperCase()}
            <span
              className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#120e24] ${
                connection.mode === "connected" ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-semibold text-white">
                {displayUsername}
              </span>
            </div>
            <div className="flex items-center gap-1 text-[10.5px] text-white/55 truncate">
              <Server className="h-2.5 w-2.5 shrink-0" />
              <span className="truncate">
                {connection.mode === "connected"
                  ? connection.serverUrl.replace(/^https?:\/\//, "")
                  : t("common.demoServerConnect")}
              </span>
            </div>
          </div>
          <Settings2 className="h-4 w-4 shrink-0 text-white/45 group-hover:text-white transition" />
        </button>
      </div>
    </aside>
  );
}
