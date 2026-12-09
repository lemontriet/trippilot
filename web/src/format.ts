import type { Lang } from "./types.ts";

/** Arabic text with Western digits (0-9), so numbers read the same in both languages. */
const locale = (lang: Lang) => (lang === "ar" ? "ar-u-nu-latn" : "en-US");

export function formatNumber(lang: Lang, n: number, digits = 2): string {
  return new Intl.NumberFormat(locale(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
}

export function formatDate(lang: Lang, isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat(locale(lang), { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(d);
}

/** Add days to a yyyy-mm-dd date string. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00`);
  d.setDate(d.getDate() + days);
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayIso(): string {
  return addDays(new Date().toISOString().slice(0, 10), 0);
}

/** 435 -> "7h 15m" style text pieces, kept numeric so the caller can translate the units. */
export function splitDuration(totalMin: number): { h: number; m: number } {
  return { h: Math.floor(totalMin / 60), m: Math.round(totalMin % 60) };
}
