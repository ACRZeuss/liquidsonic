import type { Locale } from "../i18n/translations";

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatTotalDuration(seconds: number, locale: Locale = "en"): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return locale === "tr" ? "0 dk" : "0 min";
  }
  const totalMins = Math.round(seconds / 60);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (locale === "tr") {
    return hours > 0 ? `${hours} sa ${mins} dk` : `${mins} dk`;
  }
  return hours > 0 ? `${hours} hr ${mins} min` : `${mins} min`;
}

export function formatAudioBadge(suffix?: string | null, bitRate?: number | null): string | null {
  const fmt = suffix?.toUpperCase();
  if (!fmt) return null;
  if (fmt === "FLAC" || fmt === "ALAC" || fmt === "WAV" || fmt === "AIFF") {
    return fmt;
  }
  if (bitRate && bitRate >= 256) {
    return `${fmt} ${bitRate}`;
  }
  return fmt;
}

export function formatAddedDate(iso?: string | null, locale: Locale = "en"): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const diffMs = Date.now() - date.getTime();
  const diffDays = Math.floor(diffMs / 86_400_000);
  if (diffDays <= 0) return locale === "tr" ? "Bugün" : "Today";
  if (diffDays === 1) return locale === "tr" ? "Dün" : "Yesterday";
  if (diffDays < 7) {
    return locale === "tr" ? `${diffDays} gün önce` : `${diffDays}d ago`;
  }
  return date.toLocaleDateString(locale === "tr" ? "tr-TR" : "en-US", {
    day: "numeric",
    month: "short",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
}
