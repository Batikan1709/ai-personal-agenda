/** Tarih yardımcıları: tüm tarihler "YYYY-AA-GG" metni olarak, İstanbul gününe göre tutulur. */

export function todayIstanbul(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
}

const toUtc = (d: string) => new Date(`${d}T00:00:00Z`);
const fromUtc = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(d: string, n: number): string {
  const x = toUtc(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fromUtc(x);
}

/** İki tarih arasındaki gün farkı (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86_400_000);
}

/** Tarihin bulunduğu haftanın pazartesisi. */
export function mondayOf(d: string): string {
  const dow = (toUtc(d).getUTCDay() + 6) % 7; // Pzt=0 … Paz=6
  return addDays(d, -dow);
}

export function isValidDate(d: unknown): d is string {
  return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(toUtc(d).getTime()) && fromUtc(toUtc(d)) === d;
}

export function formatDate(d: string, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("tr-TR", { ...opts, timeZone: "UTC" }).format(toUtc(d));
}

export const SHORT_DAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
export function shortDay(d: string): string {
  return SHORT_DAYS[(toUtc(d).getUTCDay() + 6) % 7];
}
