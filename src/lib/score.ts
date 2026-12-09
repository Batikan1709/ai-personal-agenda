import type { Profile } from "./targets";

export type Totals = { kcal: number; protein_g: number; carb_g: number; fat_g: number };

/** Antrenmanda yakılan kalorinin hedefe ne kadarının eklendiği (hedefe göre). */
const BURN_SHARE = { yag_yakimi: 0.5, koruma: 0.75, kas_kazanimi: 1 } as const;

/** Güne özel hedef: temel hedef + yakılan kalorinin bir kısmı. Ek kalori önce karbonhidrata, biraz da proteine gider. */
export function dynamicTargets(p: Profile, burnedKcal: number) {
  const base = {
    kcal: p.kcal_target ?? 0,
    protein_g: p.protein_g ?? 0,
    carb_g: p.carb_g ?? 0,
    fat_g: p.fat_g ?? 0,
  };
  const extra = Math.round(burnedKcal * BURN_SHARE[p.goal ?? "koruma"]);
  const trained = burnedKcal >= 100;
  const extraProtein = trained ? Math.round((p.weight_kg ?? 70) * 0.2) : 0;
  const extraCarb = Math.max(0, Math.round((extra - extraProtein * 4) / 4));
  return {
    kcal: base.kcal + extra,
    protein_g: base.protein_g + extraProtein,
    carb_g: base.carb_g + extraCarb,
    fat_g: base.fat_g,
    extra_kcal: extra,
  };
}

function closeness(value: number, target: number, tolerance: number) {
  if (target <= 0) return 0;
  const diff = Math.abs(value - target) / target;
  if (diff <= tolerance) return 1;
  return Math.max(0, 1 - (diff - tolerance) / (1 - tolerance));
}

/**
 * Günlük Performans Skoru (0-100)
 * - Kalori uyumu 40: hedefe ±%10 içinde tam puan
 * - Makro uyumu 35: protein 20 (hedefin altı cezalı, üstü değil), karbonhidrat 8, yağ 7
 * - Antrenman 25: yoğunluk ve süreye göre; antrenman yoksa dinlenme günü olarak 10
 */
export function computeScore(
  eaten: Totals,
  target: Totals,
  training: { minutes: number; intensity_score: number } | null,
) {
  const calorie = Math.round(40 * closeness(eaten.kcal, target.kcal, 0.1));
  const proteinRatio = target.protein_g > 0 ? Math.min(eaten.protein_g / target.protein_g, 1) : 0;
  const macro = Math.round(
    20 * proteinRatio +
      8 * closeness(eaten.carb_g, target.carb_g, 0.15) +
      7 * closeness(eaten.fat_g, target.fat_g, 0.15),
  );
  let trainingPts = 10;
  if (training && training.minutes > 0) {
    const dur = Math.min(training.minutes / 45, 1);
    const inten = Math.min(training.intensity_score / 7, 1);
    trainingPts = Math.round(10 + 15 * (0.5 * dur + 0.5 * inten));
  }
  return {
    score: Math.min(100, calorie + macro + trainingPts),
    breakdown: { calorie, macro, training: trainingPts },
  };
}
