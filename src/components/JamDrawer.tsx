import { FormEvent, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  LogOut,
  Radio,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { JamMember, JamRole } from "../services/jamService";

interface JamDrawerProps {
  isOpen: boolean;
  active: boolean;
  role: JamRole | null;
  roomCode: string;
  status: "idle" | "connecting" | "connected" | "reconnecting" | "error";
  statusError?: string | null;
  members: JamMember[];
  selfClientId: string;
  allowGuestControl: boolean;
  relayUrl: string;
  onClose: () => void;
  onStartJam: () => void;
  onJoinJam: (code: string) => void;
  onLeaveJam: () => void;
  onResync: () => void;
  onToggleAllowGuestControl: (allow: boolean) => void;
  onRelayUrlChange: (url: string) => void;
}

export function JamDrawer({
  isOpen,
  active,
  role,
  roomCode,
  status,
  statusError,
  members,
  selfClientId,
  allowGuestControl,
  relayUrl,
  onClose,
  onStartJam,
  onJoinJam,
  onLeaveJam,
  onResync,
  onToggleAllowGuestControl,
  onRelayUrlChange,
}: JamDrawerProps) {
  const { t } = useI18n();
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  if (!isOpen) return null;

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().replace(/[^a-zA-Z0-9-]/g, "");
    if (cleaned.length < 6) {
      setJoinError(t("jam.enterValidCode"));
      return;
    }
    setJoinError(null);
    onJoinJam(cleaned);
    setJoinCode("");
  };

  const statusLabel =
    status === "connected"
      ? t("jam.statusConnected")
      : status === "reconnecting"
        ? t("jam.statusReconnecting")
        : status === "error"
          ? statusError || t("jam.statusError")
          : t("jam.statusConnecting");

  return (
    <aside className="glass-floating fixed right-4 top-14 bottom-24 z-30 flex w-80 flex-col overflow-hidden rounded-2xl text-white">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Users className="h-4 w-4 text-fuchsia-300" />
          <span>{t("jam.title")}</span>
        </div>
        <button
          onClick={onClose}
          aria-label={t("common.close")}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-white/60 hover:bg-white/12 hover:text-white transition"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        {!active ? (
          <>
            <p className="text-xs leading-relaxed text-white/65">{t("jam.subtitle")}</p>

            {/* Start Jam Card */}
            <div className="rounded-2xl border border-white/15 bg-gradient-to-br from-fuchsia-500/20 via-violet-500/15 to-indigo-500/10 p-4">
              <div className="mb-1.5 flex items-center gap-2">
                <Radio className="h-4 w-4 text-fuchsia-300" />
                <h3 className="text-sm font-bold">{t("jam.startTitle")}</h3>
              </div>
              <p className="mb-3.5 text-[11.5px] leading-relaxed text-white/65">
                {t("jam.startDesc")}
              </p>
              <button
                type="button"
                onClick={onStartJam}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-xs font-bold text-[#0c0a18] shadow-[0_10px_24px_-6px_rgba(255,255,255,0.45)] hover:bg-white/90 active:scale-[0.98] transition"
              >
                <Users className="h-3.5 w-3.5" />
                <span>{t("jam.startButton")}</span>
              </button>
            </div>

            {/* Join Jam Form */}
            <form
              onSubmit={handleJoinSubmit}
              className="flex flex-col gap-2.5 rounded-2xl border border-white/12 bg-white/[0.05] p-4"
            >
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white/70">
                {t("jam.joinTitle")}
              </h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase());
                    setJoinError(null);
                  }}
                  placeholder={t("jam.codePlaceholder")}
                  maxLength={12}
                  className="min-w-0 flex-1 rounded-xl border border-white/15 bg-white/[0.08] px-3 py-2 text-xs font-mono uppercase tracking-wider text-white placeholder:text-white/35 outline-none focus:border-white/35 transition"
                />
                <button
                  type="submit"
                  className="glass-pill shrink-0 rounded-xl px-4 py-2 text-xs font-semibold text-white"
                >
                  {t("jam.joinButton")}
                </button>
              </div>
              {joinError && <p className="text-[11px] text-rose-300">{joinError}</p>}
            </form>

            {/* Collapsible Custom Relay Setting */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="flex w-full items-center justify-between text-[11px] font-medium text-white/60 hover:text-white transition"
              >
                <span>{t("jam.advancedRelay")}</span>
                {showAdvanced ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
              {showAdvanced && (
                <div className="mt-2.5 flex flex-col gap-1.5">
                  <input
                    type="url"
                    value={relayUrl}
                    onChange={(e) => onRelayUrlChange(e.target.value)}
                    placeholder={t("jam.relayPlaceholder")}
                    className="w-full rounded-xl border border-white/15 bg-white/[0.07] px-3 py-2 text-[11.5px] text-white placeholder:text-white/35 outline-none focus:border-white/30"
                  />
                  <p className="text-[10.5px] leading-relaxed text-white/45">
                    {t("jam.relayHint")}
                  </p>
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            {/* Active Room Code & Copy */}
            <div className="rounded-2xl border border-fuchsia-300/25 bg-gradient-to-br from-fuchsia-500/20 via-violet-500/15 to-indigo-500/10 p-4">
              <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-fuchsia-200/80">
                <span>{t("jam.roomCode")}</span>
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-emerald-300" />
                  <span>E2E</span>
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="font-mono text-xl font-bold tracking-widest text-white">
                  {roomCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="glass-pill flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-semibold text-white"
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
              </div>
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-white/75">
                <span
                  className={`h-2 w-2 rounded-full ${
                    status === "connected"
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                      : status === "error"
                        ? "bg-rose-400"
                        : "bg-amber-400 animate-pulse"
                  }`}
                />
                <span className="truncate">{statusLabel}</span>
              </div>
            </div>

            {/* Host Permission Toggle */}
            {role === "host" && (
              <label className="flex items-center justify-between gap-3 rounded-2xl border border-white/12 bg-white/[0.05] px-3.5 py-3 cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-white">
                    {t("jam.allowGuestControl")}
                  </div>
                  <div className="text-[10.5px] text-white/55">
                    {t("jam.allowGuestControlDesc")}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={allowGuestControl}
                  onClick={() => onToggleAllowGuestControl(!allowGuestControl)}
                  className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition ${
                    allowGuestControl ? "bg-fuchsia-500" : "bg-white/20"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition ${
                      allowGuestControl ? "translate-x-5" : "translate-x-1"
                    }`}
                  />
                </button>
              </label>
            )}

            {/* Participants List */}
            <div className="flex flex-col gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                {t("jam.participants", { count: members.length })}
              </div>
              <div className="flex flex-col gap-1.5">
                {members.map((m) => {
                  const isSelf = m.clientId === selfClientId;
                  return (
                    <div
                      key={m.clientId}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-fuchsia-500/50 to-indigo-500/50 border border-white/20 text-[10px] font-bold">
                          {m.username.slice(0, 2).toUpperCase()}
                          <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-[#141026] bg-emerald-400" />
                        </div>
                        <span className="truncate text-xs font-medium text-white">
                          {m.username}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {m.role === "host" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-300/30 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                            <Crown className="h-2.5 w-2.5" />
                            <span>{t("jam.hostBadge")}</span>
                          </span>
                        )}
                        {isSelf && (
                          <span className="rounded-full bg-white/12 px-2 py-0.5 text-[10px] font-medium text-white/75">
                            {t("jam.youBadge")}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11px] leading-relaxed text-white/55">
              {t("jam.sharedQueueHint")}
            </p>

            {/* Bottom Actions */}
            <div className="mt-auto flex flex-col gap-2 pt-2">
              {role === "guest" && (
                <button
                  type="button"
                  onClick={onResync}
                  className="glass-pill flex w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{t("jam.resync")}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onLeaveJam}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-400/25 bg-rose-500/15 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{role === "host" ? t("jam.endSession") : t("jam.leaveSession")}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
