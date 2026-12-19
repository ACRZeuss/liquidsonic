import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ChevronLeft,
  ChevronRight,
  Disc,
  Globe,
  Keyboard,
  Maximize2,
  Minimize2,
  Minus,
  MonitorSmartphone,
  Radio,
  RefreshCw,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import { isTauriRuntime } from "../services/api";
import type { ConnectionState, DiscordRpcStatus } from "../types/music";

interface TitlebarProps {
  connection: ConnectionState;
  discordStatus: DiscordRpcStatus;
  isRefreshing: boolean;
  isMobile?: boolean;
  connectActive: boolean;
  connectControllingName?: string | null;
  jamActive: boolean;
  jamMemberCount: number;
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
  onRefresh: () => void;
  onToggleConnect: () => void;
  onToggleJam: () => void;
  onOpenShortcuts: () => void;
  onOpenLogin: (initialTab?: "server" | "discord") => void;
}

export function Titlebar({
  connection,
  discordStatus,
  isRefreshing,
  isMobile = false,
  connectActive,
  connectControllingName,
  jamActive,
  jamMemberCount,
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
  onRefresh,
  onToggleConnect,
  onToggleJam,
  onOpenShortcuts,
  onOpenLogin,
}: TitlebarProps) {
  const { locale, toggleLocale, t } = useI18n();
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const win = getCurrentWindow();
    win.isMaximized().then(setIsMaximized).catch(() => {});
  }, []);

  const handleMinimize = async () => {
    if (!isTauriRuntime()) return;
    await getCurrentWindow().minimize();
  };

  const handleToggleMaximize = async () => {
    if (!isTauriRuntime()) return;
    const win = getCurrentWindow();
    await win.toggleMaximize();
    const max = await win.isMaximized();
    setIsMaximized(max);
  };

  const handleClose = async () => {
    if (!isTauriRuntime()) return;
    await getCurrentWindow().close();
  };

  return (
    <header
      data-tauri-drag-region
      onDoubleClick={(e) => {
        if (isMobile || (e.target as HTMLElement).closest("button")) return;
        handleToggleMaximize();
      }}
      style={isMobile ? { paddingTop: "env(safe-area-inset-top, 0px)" } : undefined}
      className="relative z-30 flex min-h-11 shrink-0 items-center justify-between gap-2 px-3 md:px-4 border-b border-white/[0.06] bg-white/[0.02] backdrop-blur-md"
    >
      {/* Left: History Back/Forward + Server, Discord RPC, Connect, Jam & Refresh pills */}
      <div data-tauri-drag-region className="flex min-w-0 items-center gap-1.5 md:gap-2 overflow-x-auto no-scrollbar py-1.5">
        <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-white/10 bg-white/[0.05] p-0.5">
          <button
            onClick={onGoBack}
            disabled={!canGoBack}
            title={t("titlebar.back")}
            aria-label={t("titlebar.back")}
            className="flex h-6 w-6 items-center justify-center rounded-full text-white/75 hover:bg-white/15 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent transition"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onGoForward}
            disabled={!canGoForward}
            title={t("titlebar.forward")}
            aria-label={t("titlebar.forward")}
            className="flex h-6 w-6 items-center justify-center rounded-full text-white/75 hover:bg-white/15 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent transition"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          onClick={() => onOpenLogin("server")}
          className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-white/80 hover:bg-white/15 hover:text-white transition"
          title={t("titlebar.manageServer")}
        >
          {connection.mode === "connected" ? (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
              <Radio className="h-3 w-3 text-emerald-300" />
              <span className="max-w-[90px] truncate">{connection.serverType}</span>
            </>
          ) : (
            <>
              <Sparkles className="h-3 w-3 text-violet-300" />
              <span>{t("common.demoMode")}</span>
            </>
          )}
        </button>

        {!isMobile && (
          <button
            onClick={() => onOpenLogin("discord")}
            className="hidden md:flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white/75 hover:bg-white/15 hover:text-white transition"
            title={t("titlebar.discordSettings")}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                !discordStatus.enabled
                  ? "bg-white/30"
                  : discordStatus.connected
                    ? "bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.95)]"
                    : "bg-amber-400"
              }`}
            />
            <Disc className="h-3 w-3 text-indigo-300" />
            <span>
              {!discordStatus.enabled
                ? t("titlebar.discord")
                : discordStatus.connected
                  ? t("titlebar.discordRpc")
                  : t("titlebar.discordWaiting")}
            </span>
          </button>
        )}

        <button
          onClick={onToggleConnect}
          className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
            connectControllingName
              ? "border-emerald-400/55 bg-emerald-500/25 text-emerald-100 shadow-[0_0_16px_rgba(16,185,129,0.3)]"
              : connectActive
                ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-100"
                : "border-white/15 bg-white/[0.06] text-white/75 hover:bg-white/15 hover:text-white"
          }`}
          title={t("connect.pillTooltip")}
        >
          {connectActive && (
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)] animate-pulse" />
          )}
          <MonitorSmartphone className="h-3 w-3 text-emerald-300" />
          <span className="max-w-[110px] truncate">
            {connectControllingName ? connectControllingName : t("connect.pill")}
          </span>
        </button>

        <button
          onClick={onToggleJam}
          className={`hidden sm:flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
            jamActive
              ? "border-fuchsia-400/45 bg-fuchsia-500/20 text-fuchsia-100 shadow-[0_0_16px_rgba(217,70,239,0.28)]"
              : "border-white/15 bg-white/[0.06] text-white/75 hover:bg-white/15 hover:text-white"
          }`}
          title={t("jam.pillTooltip")}
        >
          {jamActive && (
            <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400 shadow-[0_0_8px_rgba(232,121,249,0.95)] animate-pulse" />
          )}
          <Users className="h-3 w-3 text-fuchsia-300" />
          <span>{jamActive ? `${t("jam.pill")} · ${jamMemberCount}` : t("jam.pill")}</span>
        </button>

        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white/75 hover:bg-white/15 hover:text-white disabled:opacity-60 transition"
          title={t("titlebar.refreshTooltip")}
        >
          <RefreshCw
            className={`h-3 w-3 text-white/80 ${isRefreshing ? "animate-spin" : ""}`}
          />
          <span className="hidden sm:inline">
            {isRefreshing ? t("titlebar.refreshing") : t("titlebar.refresh")}
          </span>
        </button>
      </div>

      {/* Center subtle drag title (desktop only) */}
      <div
        data-tauri-drag-region
        className="hidden lg:block pointer-events-none select-none text-xs font-medium tracking-wide text-white/45"
      >
        LiquidSonic
      </div>

      {/* Right shortcuts + language switch + minimal window controls */}
      <div className="flex shrink-0 items-center gap-1.5">
        {!isMobile && (
          <button
            onClick={onOpenShortcuts}
            title={t("titlebar.shortcuts")}
            aria-label={t("titlebar.shortcuts")}
            className="hidden md:flex h-7 w-7 items-center justify-center rounded-lg text-white/60 hover:bg-white/15 hover:text-white transition"
          >
            <Keyboard className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          onClick={toggleLocale}
          title={t("titlebar.switchLanguage")}
          className="flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-white/70 hover:bg-white/15 hover:text-white transition"
        >
          <Globe className="h-3 w-3" />
          <span>{locale.toUpperCase()}</span>
        </button>

        {!isMobile && (
          <>
            <button
              onClick={handleMinimize}
              aria-label={t("common.minimize")}
              className="hidden md:flex h-7 w-7 items-center justify-center rounded-lg text-white/65 hover:bg-white/15 hover:text-white transition"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleToggleMaximize}
              aria-label={isMaximized ? t("common.restore") : t("common.maximize")}
              className="hidden md:flex h-7 w-7 items-center justify-center rounded-lg text-white/65 hover:bg-white/15 hover:text-white transition"
            >
              {isMaximized ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              onClick={handleClose}
              aria-label={t("common.closeToTray")}
              title={t("common.closeToTray")}
              className="hidden md:flex h-7 w-7 items-center justify-center rounded-lg text-white/65 hover:bg-rose-500/80 hover:text-white transition"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>
    </header>
  );
}
