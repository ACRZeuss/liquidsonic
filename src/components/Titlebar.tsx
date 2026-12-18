import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Maximize2, Minimize2, Minus, X, Sparkles, Radio, Disc, RefreshCw } from "lucide-react";
import { isTauriRuntime } from "../services/api";
import type { ConnectionState, DiscordRpcStatus } from "../types/music";

interface TitlebarProps {
  connection: ConnectionState;
  discordStatus: DiscordRpcStatus;
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenLogin: (initialTab?: "server" | "discord") => void;
}

export function Titlebar({
  connection,
  discordStatus,
  isRefreshing,
  onRefresh,
  onOpenLogin,
}: TitlebarProps) {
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
      className="relative z-30 flex h-11 shrink-0 items-center justify-between px-4 border-b border-white/[0.06] bg-white/[0.02] backdrop-blur-md"
    >
      {/* Left draggable space + Server & Discord RPC pills */}
      <div data-tauri-drag-region className="flex items-center gap-2">
        <button
          onClick={() => onOpenLogin("server")}
          className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-white/80 hover:bg-white/15 hover:text-white transition"
          title="Sunucu bağlantısını yönet"
        >
          {connection.mode === "connected" ? (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
              <Radio className="h-3 w-3 text-emerald-300" />
              <span>{connection.serverType}</span>
            </>
          ) : (
            <>
              <Sparkles className="h-3 w-3 text-violet-300" />
              <span>Demo Modu</span>
            </>
          )}
        </button>

        <button
          onClick={() => onOpenLogin("discord")}
          className="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white/75 hover:bg-white/14 hover:text-white transition"
          title="Discord Rich Presence ayarları"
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
              ? "Discord"
              : discordStatus.connected
                ? "Discord RPC"
                : "Discord Bekleniyor"}
          </span>
        </button>

        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          className="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white/75 hover:bg-white/14 hover:text-white disabled:opacity-60 transition"
          title="Sunucudan kütüphaneyi yenile (F5 / Ctrl+R)"
        >
          <RefreshCw
            className={`h-3 w-3 text-white/80 ${isRefreshing ? "animate-spin" : ""}`}
          />
          <span>{isRefreshing ? "Yenileniyor..." : "Yenile"}</span>
        </button>
      </div>

      {/* Center subtle drag title */}
      <div
        data-tauri-drag-region
        className="pointer-events-none select-none text-xs font-medium tracking-wide text-white/45"
      >
        LiquidSonic
      </div>

      {/* Right minimal window controls */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={handleMinimize}
          aria-label="Küçült"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-white/65 hover:bg-white/12 hover:text-white transition"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={handleToggleMaximize}
          aria-label={isMaximized ? "Geri Yükle" : "Büyüt"}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-white/65 hover:bg-white/12 hover:text-white transition"
        >
          {isMaximized ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>
        <button
          onClick={handleClose}
          aria-label="Sistem tepsisine küçült"
          title="Kapat (Sistem tepsisine küçülür)"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-white/65 hover:bg-rose-500/80 hover:text-white transition"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
