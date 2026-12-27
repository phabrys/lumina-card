// Mise en forme des nombres, des durées et des listes de mots.

import type { Translate } from "./i18n.js";

/** « 45 s », « 1:24 », « 1 h 05 » */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  if (total < 60) return `${total} s`;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours} h ${String(minutes).padStart(2, "0")}`;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function formatClock(date: Date, language: string): string {
  return date.toLocaleTimeString(language, { hour: "2-digit", minute: "2-digit" });
}

/** Nombre dans la langue de l'interface, avec au plus `digits` décimales (et au moins `minDigits`). */
export function formatNumber(value: number, language: string, digits = 0, minDigits = 0): string {
  return value.toLocaleString(language, { maximumFractionDigits: digits, minimumFractionDigits: minDigits });
}

export function formatValue(value: number, step: number, language: string): string {
  const digits = step < 1 ? Math.min(2, String(step).split(".")[1]?.length ?? 1) : 0;
  return formatNumber(value, language, digits, digits);
}

/** « 15/10 » */
export function formatDay(date: Date, language: string): string {
  return date.toLocaleDateString(language, { day: "2-digit", month: "2-digit" });
}

/** « depuis 14:05 » le jour même, « depuis le 15/10 » avant. */
export function formatSince(date: Date, now: Date, language: string, t: Translate): string {
  if (date.toDateString() === now.toDateString()) return t("since_time", { h: formatClock(date, language) });
  return t("since_day", { d: formatDay(date, language) });
}

/** « lumière, ventilateur et clim », avec une majuscule initiale. */
export function joinWords(words: string[], and: string): string {
  const text =
    words.length > 1 ? `${words.slice(0, -1).join(", ")} ${and} ${words[words.length - 1]}` : (words[0] ?? "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Durée lisible : « 45 s », « 2 min 30 s », « 15 min », « 1 h 30 ». */
export function formatDelay(seconds: number, t: Translate): string {
  const total = Math.round(seconds);
  if (total < 60) return t("d_s", { n: total });
  if (total < 3600) {
    const m = Math.floor(total / 60);
    const sec = total % 60;
    return sec ? `${t("d_min", { n: m })} ${t("d_s", { n: sec })}` : t("d_min", { n: m });
  }
  const minutes = Math.round(total / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${t("d_h", { n: h })} ${String(m).padStart(2, "0")}` : t("d_h", { n: h });
}

/** Réglage en secondes ou en minutes, en durée lisible (900 s → « 15 min ») ; null pour les autres unités. */
export function formatDuration(value: number, unit: string | undefined, t: Translate): string | null {
  const seconds = unit === "s" ? value : unit === "min" ? value * 60 : null;
  return seconds === null ? null : formatDelay(seconds, t);
}
