import type { DayTotals } from "./data";
import { addDays, daysBetween } from "./dates";

export type WeekDay = {
  date: string;
  target: number;
  eaten: number;
  burned: number;
  /** gelecek: henüz yaşanmadı · bos: geçmiş/bugün ama yemek kaydı yok · kayit: kayıt var */
  state: "gelecek" | "bos" | "kayit";
};

export type WeekReport = {
  days: WeekDay[];
  weeklyTarget: number;
  eatenTotal: number;
  burnedTotal: number;
  /** Tamamlanmış ve kaydı olan günlerde alınan - hedef (negatif = açık). Bugün henüz bitmediği için katılmaz. */
  net: number;
  loggedDays: number;
  /** Bugün bu haftadaysa bugüne ait anlık değerler. */
  todayProgress: { eaten: number; target: number } | null;
  avg: { kcal: number; protein_g: number; carb_g: number; fat_g: number };
  /** Bu hafta içindeysek: bugün dahil kalan gün sayısı ve o günler için günlük ortalama hedef. */
  remaining: { days: number; dailyKcal: number } | null;
};

/**
 * Haftalık kalori hesabı (tamamen kodla, Gemini yok).
 * - Günlük hedef = profildeki kalori hedefi (+ anahtar açıksa o günkü antrenmanda yakılan kalori).
 * - Haftalık hedef = günlük hedef × 7 + (anahtar açıksa) haftanın toplam yakılan kalorisi.
 * - Net fark ve ortalamalar sadece bitmiş ve yemek kaydı olan günlerden hesaplanır (unutulmuş veya yarım gün açığı şişirmesin).
 * - Kalan günler: geçmiş günlerdeki fark kalan günlere eşit dağıtılır; kayıtsız geçmiş günler hedefte kabul edilir.
 */
export function buildWeek(monday: string, today: string, baseKcal: number, includeTraining: boolean, totals: Map<string, DayTotals>): WeekReport {
  const days: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const t = totals.get(date);
    const burned = t?.burned ?? 0;
    const future = date > today;
    return {
      date,
      target: Math.round(baseKcal + (includeTraining ? burned : 0)),
      eaten: Math.round(t?.kcal ?? 0),
      burned: Math.round(burned),
      state: future ? "gelecek" : t && t.entries > 0 ? "kayit" : "bos",
    };
  });
  // Ortalamalar ve net fark sadece bitmiş günlerden: yarım gün açığı olduğundan büyük gösterir.
  const logged = days.filter((d) => d.state === "kayit" && d.date < today);
  const todayDay = days.find((d) => d.date === today);
  const todayProgress = todayDay ? { eaten: todayDay.eaten, target: todayDay.target } : null;
  const burnedTotal = days.reduce((a, d) => a + d.burned, 0);
  const weeklyTarget = Math.round(baseKcal * 7 + (includeTraining ? burnedTotal : 0));
  const eatenTotal = days.reduce((a, d) => a + d.eaten, 0);
  const net = logged.reduce((a, d) => a + d.eaten - d.target, 0);

  const sum = { protein_g: 0, carb_g: 0, fat_g: 0 };
  for (const d of logged) {
    const t = totals.get(d.date)!;
    sum.protein_g += t.protein_g; sum.carb_g += t.carb_g; sum.fat_g += t.fat_g;
  }
  const n = Math.max(logged.length, 1);
  const avg = {
    kcal: logged.length ? Math.round(logged.reduce((a, d) => a + d.eaten, 0) / n) : 0,
    protein_g: Math.round(sum.protein_g / n),
    carb_g: Math.round(sum.carb_g / n),
    fat_g: Math.round(sum.fat_g / n),
  };

  let remaining: WeekReport["remaining"] = null;
  const idx = daysBetween(monday, today);
  if (idx >= 0 && idx <= 6) {
    // Bugünden önceki kayıtlı günlerin farkı + bugün dahil kalan günlerin hedefleri
    const pastDiff = days.slice(0, idx).filter((d) => d.state === "kayit").reduce((a, d) => a + d.eaten - d.target, 0);
    const rest = days.slice(idx);
    const restTarget = rest.reduce((a, d) => a + d.target, 0);
    remaining = { days: rest.length, dailyKcal: Math.round((restTarget - pastDiff) / rest.length) };
  }

  return { days, weeklyTarget, eatenTotal, burnedTotal, net: Math.round(net), loggedDays: logged.length, todayProgress, avg, remaining };
}
