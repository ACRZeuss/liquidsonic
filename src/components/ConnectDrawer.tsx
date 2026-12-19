import { useState } from "react";
import {
  ArrowLeftRight,
  Check,
  Copy,
  Laptop,
  Loader2,
  MonitorSmartphone,
  Power,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wifi,
  X,
} from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { ConnectDeviceInfo, ConnectDeviceKind } from "../services/connectService";

interface ConnectDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  isActive: boolean;
  status: "idle" | "connecting" | "connected" | "reconnecting" | "error";
  statusError: string | null;
  connectCode: string;
  deviceName: string;
  selfDeviceKind: ConnectDeviceKind;
  remoteDevices: ConnectDeviceInfo[];
  activeTargetDeviceId: string | null; // null = local device
  relayUrl: string;
  onChangeRelayUrl: (url: string) => void;
  onChangeDeviceName: (name: string) => void;
  onStartConnect: (code?: string) => void;
  onStopConnect: () => void;
  onRegenerateCode: () => void;
  onSelectTargetDevice: (deviceId: string | null) => void;
  onHandoffToLocal: (remoteDeviceId: string) => void;
  onHandoffToRemote: (remoteDeviceId: string) => void;
}

export function ConnectDrawer({
  isOpen,
  onClose,
  isActive,
  status,
  statusError,
  connectCode,
  deviceName,
  selfDeviceKind,
  remoteDevices,
  activeTargetDeviceId,
  relayUrl,
  onChangeRelayUrl,
  onChangeDeviceName,
  onStartConnect,
  onStopConnect,
  onRegenerateCode,
  onSelectTargetDevice,
  onHandoffToLocal,
  onHandoffToRemote,
}: ConnectDrawerProps) {
  const { t } = useI18n();
  const [joinInput, setJoinInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  if (!isOpen) return null;

  const handleCopyCode = async () => {
    if (!connectCode) return;
    try {
      await navigator.clipboard.writeText(connectCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const statusBadge = () => {
    if (status === "connected") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 border border-emerald-300/30 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200">
          <ShieldCheck className="h-3 w-3" />
          {t("connect.statusConnected")}
        </span>
      );
    }
    if (status === "connecting" || status === "reconnecting") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-300/30 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
          <Loader2 className="h-3 w-3 animate-spin" />
          {status === "connecting" ? t("connect.statusConnecting") : t("jam.statusReconnecting")}
        </span>
      );
    }
    if (status === "error") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-400/15 border border-rose-300/30 px-2.5 py-0.5 text-[11px] font-medium text-rose-200">
          {statusError || t("jam.statusError")}
        </span>
      );
    }
    return null;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-sm"
      onClick={onClose}
    >
      <aside
        className="glass-popover flex h-full w-full max-w-[390px] flex-col border-l border-white/15 p-5 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/80 to-cyan-500/80 shadow-lg">
              <MonitorSmartphone className="h-4.5 w-4.5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight">{t("connect.title")}</h2>
              <p className="text-[11px] text-white/55">{t("connect.subtitle")}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-white/65 hover:bg-white/10 hover:text-white transition"
            aria-label={t("common.close")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-1 flex-col gap-4 overflow-y-auto pr-0.5">
          {/* Device Name */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
              {t("connect.deviceNameLabel")}
            </label>
            <input
              type="text"
              value={deviceName}
              onChange={(e) => onChangeDeviceName(e.target.value)}
              placeholder={selfDeviceKind === "mobile" ? "LiquidSonic Mobile" : "LiquidSonic PC"}
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white placeholder-white/35 outline-none focus:border-emerald-400/60"
            />
          </div>

          {!isActive ? (
            <>
              {/* Start / Enable Connect on this device */}
              <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-4">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Wifi className="h-4 w-4 text-emerald-300" />
                  <span>{t("connect.enableTitle")}</span>
                </div>
                <p className="mt-1.5 text-xs text-white/60 leading-relaxed">
                  {t("connect.enableDesc")}
                </p>
                <button
                  onClick={() => onStartConnect(connectCode || undefined)}
                  className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#0c0a18] hover:bg-white/90 active:scale-[0.98] transition"
                >
                  <MonitorSmartphone className="h-4 w-4" />
                  <span>
                    {connectCode
                      ? t("connect.reconnectWithCode", { code: connectCode })
                      : t("connect.enableButton")}
                  </span>
                </button>
              </div>

              {/* Pair with another device using code */}
              <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-4">
                <div className="text-sm font-semibold">{t("connect.pairTitle")}</div>
                <p className="mt-1 text-xs text-white/60">{t("connect.pairDesc")}</p>
                <div className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={joinInput}
                    onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && joinInput.trim()) {
                        onStartConnect(joinInput.trim());
                      }
                    }}
                    placeholder={t("connect.codePlaceholder")}
                    className="flex-1 rounded-xl border border-white/15 bg-black/30 px-3 py-2 font-mono text-xs tracking-wider text-white placeholder-white/35 outline-none focus:border-emerald-400/60"
                  />
                  <button
                    onClick={() => {
                      if (joinInput.trim()) onStartConnect(joinInput.trim());
                    }}
                    disabled={!joinInput.trim()}
                    className="glass-pill rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    {t("connect.pairButton")}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Active Pairing Code Card */}
              <div className="rounded-2xl border border-emerald-300/25 bg-emerald-500/10 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200/80">
                    {t("connect.pairingCode")}
                  </span>
                  {statusBadge()}
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5">
                  <span className="font-mono text-lg font-bold tracking-[0.14em] text-white">
                    {connectCode}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={handleCopyCode}
                      className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/20 transition"
                      title={t("jam.copyCode")}
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-300" />
                          <span>{t("jam.copied")}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>{t("jam.copyCode")}</span>
                        </>
                      )}
                    </button>
                    <button
                      onClick={onRegenerateCode}
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-white/75 hover:bg-white/20 hover:text-white transition"
                      title={t("connect.regenerateCode")}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-white/60">{t("connect.pairingHint")}</p>
              </div>

              {/* Device Picker List (Spotify Connect Style) */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                    {t("connect.selectDevice")}
                  </span>
                  <span className="text-[11px] text-white/45">
                    {remoteDevices.length + 1}
                  </span>
                </div>

                {/* Local Device */}
                <button
                  onClick={() => onSelectTargetDevice(null)}
                  className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${
                    activeTargetDeviceId === null
                      ? "border-emerald-400/45 bg-emerald-500/15"
                      : "border-white/10 bg-white/[0.04] hover:bg-white/[0.08]"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        activeTargetDeviceId === null
                          ? "bg-emerald-400/20 text-emerald-200"
                          : "bg-white/10 text-white/70"
                      }`}
                    >
                      {selfDeviceKind === "mobile" ? (
                        <Smartphone className="h-4.5 w-4.5" />
                      ) : (
                        <Laptop className="h-4.5 w-4.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">
                        {deviceName || (selfDeviceKind === "mobile" ? "LiquidSonic Mobile" : "LiquidSonic PC")}
                      </div>
                      <div className="text-[11px] text-emerald-200/80">
                        {t("connect.thisDevice")}
                      </div>
                    </div>
                  </div>
                  {activeTargetDeviceId === null && (
                    <span className="shrink-0 rounded-full bg-emerald-400/25 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                      {t("connect.activeBadge")}
                    </span>
                  )}
                </button>

                {/* Remote Paired Devices */}
                {remoteDevices.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-4 text-center text-xs text-white/50">
                    {t("connect.waitingDevices")}
                  </div>
                ) : (
                  remoteDevices.map((dev) => {
                    const isSelected = activeTargetDeviceId === dev.deviceId;
                    return (
                      <div
                        key={dev.deviceId}
                        className={`rounded-2xl border p-3.5 transition ${
                          isSelected
                            ? "border-emerald-400/50 bg-emerald-500/15"
                            : "border-white/10 bg-white/[0.04] hover:bg-white/[0.08]"
                        }`}
                      >
                        <button
                          onClick={() => onSelectTargetDevice(dev.deviceId)}
                          className="flex w-full items-center justify-between gap-3 text-left"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                                isSelected
                                  ? "bg-emerald-400/25 text-emerald-200"
                                  : "bg-white/10 text-white/75"
                              }`}
                            >
                              {dev.deviceKind === "mobile" ? (
                                <Smartphone className="h-4.5 w-4.5" />
                              ) : (
                                <Laptop className="h-4.5 w-4.5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-white">
                                {dev.deviceName}
                              </div>
                              <div className="truncate text-[11px] text-white/55">
                                {dev.state?.track
                                  ? `${dev.state.isPlaying ? "▶ " : "⏸ "}${dev.state.track.title} — ${dev.state.track.artist}`
                                  : t("connect.readyToControl")}
                              </div>
                            </div>
                          </div>
                          {isSelected ? (
                            <span className="shrink-0 rounded-full bg-emerald-400/25 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                              {t("connect.controllingBadge")}
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white/75">
                              {t("connect.controlButton")}
                            </span>
                          )}
                        </button>

                        {/* Handoff Actions */}
                        <div className="mt-2.5 flex items-center gap-2 border-t border-white/10 pt-2.5">
                          <button
                            onClick={() => onHandoffToRemote(dev.deviceId)}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white/85 hover:bg-white/15 transition"
                          >
                            <ArrowLeftRight className="h-3 w-3" />
                            <span>{t("connect.sendToDevice")}</span>
                          </button>
                          {dev.state?.track && (
                            <button
                              onClick={() => onHandoffToLocal(dev.deviceId)}
                              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white/85 hover:bg-white/15 transition"
                            >
                              <ArrowLeftRight className="h-3 w-3" />
                              <span>{t("connect.pullToHere")}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Stop Connect Button */}
              <button
                onClick={onStopConnect}
                className="mt-auto flex items-center justify-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition"
              >
                <Power className="h-3.5 w-3.5" />
                <span>{t("connect.disconnect")}</span>
              </button>
            </>
          )}

          {/* Optional Custom Relay */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
            <button
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-medium text-white/65 hover:text-white transition"
            >
              <span>{t("jam.advancedRelay")}</span>
              <span>{showAdvanced ? "−" : "+"}</span>
            </button>
            {showAdvanced && (
              <div className="mt-2.5 flex flex-col gap-1.5">
                <input
                  type="text"
                  value={relayUrl}
                  onChange={(e) => onChangeRelayUrl(e.target.value)}
                  placeholder={t("jam.relayPlaceholder")}
                  className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white placeholder-white/35 outline-none focus:border-emerald-400/60"
                />
                <p className="text-[10px] text-white/45">{t("jam.relayHint")}</p>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
