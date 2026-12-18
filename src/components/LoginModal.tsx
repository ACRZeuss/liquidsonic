import { FormEvent, useEffect, useState } from "react";
import {
  CheckCircle2,
  Disc,
  Globe,
  KeyRound,
  Loader2,
  LogOut,
  Music2,
  Server,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { Locale } from "../i18n/translations";
import type { ConnectionState, DiscordRpcStatus, DiscordSettings } from "../types/music";

interface LoginModalProps {
  isOpen: boolean;
  initialTab?: "server" | "discord";
  connection: ConnectionState;
  discordSettings: DiscordSettings;
  discordStatus: DiscordRpcStatus;
  canClose: boolean;
  onClose: () => void;
  onConnect: (
    serverUrl: string,
    username: string,
    password: string,
    remember: boolean
  ) => Promise<void>;
  onUseDemo: () => void;
  onDisconnect: () => Promise<void>;
  onSaveDiscord: (settings: DiscordSettings) => Promise<void>;
}

export function LoginModal({
  isOpen,
  initialTab = "server",
  connection,
  discordSettings,
  discordStatus,
  canClose,
  onClose,
  onConnect,
  onUseDemo,
  onDisconnect,
  onSaveDiscord,
}: LoginModalProps) {
  const { locale, setLocale, t } = useI18n();
  const [activeTab, setActiveTab] = useState<"server" | "discord">(initialTab);
  const [serverUrl, setServerUrl] = useState(
    connection.mode === "connected" ? connection.serverUrl : "https://music.example.com"
  );
  const [username, setUsername] = useState(
    connection.mode === "connected" ? connection.username : ""
  );
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [rpcEnabled, setRpcEnabled] = useState(discordSettings.enabled);
  const [rpcClientId, setRpcClientId] = useState(discordSettings.clientId);
  const [savingRpc, setSavingRpc] = useState(false);
  const [rpcSavedMsg, setRpcSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setRpcEnabled(discordSettings.enabled);
      setRpcClientId(discordSettings.clientId);
      setRpcSavedMsg(null);
      setError(null);
    }
  }, [isOpen, initialTab, discordSettings]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!serverUrl.trim() || !username.trim() || !password) {
      setError(t("modal.validationRequired"));
      return;
    }

    setSubmitting(true);
    try {
      await onConnect(serverUrl.trim(), username.trim(), password, remember);
      setPassword("");
      onClose();
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveDiscordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSavingRpc(true);
    setRpcSavedMsg(null);
    try {
      await onSaveDiscord({
        enabled: rpcEnabled,
        clientId: rpcClientId.trim(),
      });
      setRpcSavedMsg(t("modal.discordSaved"));
    } finally {
      setSavingRpc(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-md">
      <div className="glass-floating relative w-full max-w-md rounded-3xl p-6 text-white">
        {canClose && (
          <button
            onClick={onClose}
            aria-label={t("common.close")}
            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-xl text-white/55 hover:bg-white/12 hover:text-white transition"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        {/* Header */}
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-400 via-fuchsia-500 to-indigo-600 shadow-[0_8px_24px_rgba(139,92,246,0.5)] border border-white/25">
            <Music2 className="h-5 w-5 text-white" />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight">{t("modal.title")}</h2>
            <p className="text-xs text-white/60">{t("modal.subtitle")}</p>
          </div>
        </div>

        {/* Language Selector Strip */}
        <div className="mb-4 flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.05] px-3.5 py-2">
          <div className="flex items-center gap-2 text-xs font-medium text-white/75">
            <Globe className="h-3.5 w-3.5 text-violet-300" />
            <span>{t("common.language")}</span>
          </div>
          <div className="flex items-center gap-1 rounded-xl bg-white/[0.06] p-0.5">
            {(
              [
                { code: "en", label: "English" },
                { code: "tr", label: "Türkçe" },
              ] as { code: Locale; label: string }[]
            ).map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => setLocale(lang.code)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  locale === lang.code
                    ? "bg-white text-[#0c0a18] shadow-sm"
                    : "text-white/65 hover:text-white"
                }`}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </div>

        {/* Liquid Glass Segmented Tabs */}
        <div className="mb-5 grid grid-cols-2 gap-1 rounded-2xl border border-white/12 bg-white/[0.06] p-1">
          <button
            type="button"
            onClick={() => setActiveTab("server")}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
              activeTab === "server"
                ? "bg-white/18 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]"
                : "text-white/60 hover:text-white"
            }`}
          >
            <Server className="h-3.5 w-3.5" />
            <span>{t("modal.tabServer")}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("discord")}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
              activeTab === "discord"
                ? "bg-white/18 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]"
                : "text-white/60 hover:text-white"
            }`}
          >
            <Disc className="h-3.5 w-3.5" />
            <span>{t("modal.tabDiscord")}</span>
          </button>
        </div>

        {activeTab === "server" ? (
          <>
            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                  {t("modal.serverUrl")}
                </span>
                <div className="relative">
                  <Server className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                  <input
                    type="url"
                    value={serverUrl}
                    onChange={(e) => setServerUrl(e.target.value)}
                    placeholder={t("modal.serverUrlPlaceholder")}
                    className="w-full rounded-xl border border-white/15 bg-white/[0.07] py-2.5 pl-10 pr-3 text-xs text-white placeholder:text-white/35 outline-none focus:border-white/35 focus:bg-white/[0.12] transition"
                  />
                </div>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                  {t("modal.username")}
                </span>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={t("modal.usernamePlaceholder")}
                    className="w-full rounded-xl border border-white/15 bg-white/[0.07] py-2.5 pl-10 pr-3 text-xs text-white placeholder:text-white/35 outline-none focus:border-white/35 focus:bg-white/[0.12] transition"
                  />
                </div>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                  {t("modal.password")}
                </span>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-white/15 bg-white/[0.07] py-2.5 pl-10 pr-3 text-xs text-white placeholder:text-white/35 outline-none focus:border-white/35 focus:bg-white/[0.12] transition"
                  />
                </div>
              </label>

              <label className="flex items-center gap-2 pt-0.5 text-xs text-white/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-violet-500"
                />
                <span>{t("modal.rememberKeyring")}</span>
              </label>

              {error && (
                <div className="rounded-xl border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-xs font-bold text-[#0c0a18] shadow-[0_12px_28px_-8px_rgba(255,255,255,0.45)] hover:bg-white/90 disabled:opacity-60 transition"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{t("modal.connecting")}</span>
                  </>
                ) : (
                  <span>{t("modal.connectButton")}</span>
                )}
              </button>
            </form>

            <div className="my-4 flex items-center gap-3 text-[11px] text-white/40">
              <div className="h-px flex-1 bg-white/10" />
              <span>{t("common.or")}</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  onUseDemo();
                  onClose();
                }}
                className="glass-pill flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold text-white"
              >
                <Sparkles className="h-3.5 w-3.5 text-violet-300" />
                <span>{t("modal.exploreDemo")}</span>
              </button>

              {connection.mode === "connected" && (
                <button
                  type="button"
                  onClick={async () => {
                    await onDisconnect();
                    onClose();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-400/20 bg-rose-500/10 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20 transition"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t("modal.disconnect")}</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <form onSubmit={handleSaveDiscordSubmit} className="flex flex-col gap-4">
            {/* Live Status Card */}
            <div className="flex items-center justify-between rounded-2xl border border-white/12 bg-white/[0.06] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    !discordStatus.enabled
                      ? "bg-white/30"
                      : discordStatus.connected
                        ? "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]"
                        : "bg-amber-400"
                  }`}
                />
                <div>
                  <div className="text-xs font-semibold text-white">
                    {!discordStatus.enabled
                      ? t("modal.discordOff")
                      : discordStatus.connected
                        ? t("modal.discordConnected")
                        : t("modal.discordWaiting")}
                  </div>
                  <div className="text-[11px] text-white/55">
                    {discordStatus.error
                      ? discordStatus.error
                      : discordStatus.connected
                        ? t("modal.discordSharing")
                        : t("modal.discordAutoConnect")}
                  </div>
                </div>
              </div>
            </div>

            {/* Enable Toggle */}
            <label className="flex items-center justify-between rounded-2xl border border-white/12 bg-white/[0.05] px-4 py-3 cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-white">
                  {t("modal.discordEnableTitle")}
                </div>
                <div className="text-[11px] text-white/55">
                  {t("modal.discordEnableSubtitle")}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={rpcEnabled}
                onClick={() => setRpcEnabled((v) => !v)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                  rpcEnabled ? "bg-indigo-500" : "bg-white/20"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                    rpcEnabled ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </label>

            {/* Discord Application ID */}
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                {t("modal.discordAppId")}
              </span>
              <input
                type="text"
                value={rpcClientId}
                onChange={(e) => setRpcClientId(e.target.value)}
                placeholder={t("modal.discordAppIdPlaceholder")}
                className="w-full rounded-xl border border-white/15 bg-white/[0.07] px-3.5 py-2.5 text-xs font-mono text-white placeholder:text-white/35 outline-none focus:border-white/35 focus:bg-white/[0.12] transition"
              />
              <span className="text-[11px] leading-relaxed text-white/50">
                {t("modal.discordHintPrefix")}{" "}
                <strong className="text-white/75">discord.com/developers/applications</strong>{" "}
                {t("modal.discordHintSuffix")}
              </span>
            </label>

            {rpcSavedMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{rpcSavedMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={savingRpc}
              className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-xs font-bold text-[#0c0a18] shadow-[0_12px_28px_-8px_rgba(255,255,255,0.45)] hover:bg-white/90 disabled:opacity-60 transition"
            >
              {savingRpc ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t("modal.saving")}</span>
                </>
              ) : (
                <span>{t("modal.saveAndConnect")}</span>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
