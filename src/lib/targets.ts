export type Profile = {
  height_cm: number | null;
  weight_kg: number | null;
  age: number | null;
  sex: "erkek" | "kadin" | null;
  goal: "yag_yakimi" | "kas_kazanimi" | "koruma";
  activity_level: "dusuk" | "orta" | "yuksek";
  kcal_target: number | null;
  protein_g: number | null;
  carb_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
  sugar_g: number | null;
  sodium_mg: number | null;
  school_email?: string | null;
  ingest_token?: string | null;
};

const ACTIVITY = { dusuk: 1.3, orta: 1.5, yuksek: 1.7 } as const;
const GOAL_KCAL = { yag_yakimi: -450, kas_kazanimi: 300, koruma: 0 } as const;
const PROTEIN_PER_KG = { yag_yakimi: 2.0, kas_kazanimi: 1.8, koruma: 1.6 } as const;

/** Boy/kilo/yaş/hedefe göre önerilen günlük hedefler (Mifflin-St Jeor). */
export function suggestTargets(p: Profile) {
  if (!p.height_cm || !p.weight_kg || !p.age || !p.sex) return null;
  const bmr =
    10 * p.weight_kg + 6.25 * p.height_cm - 5 * p.age + (p.sex === "erkek" ? 5 : -161);
  const kcal = Math.round((bmr * ACTIVITY[p.activity_level] + GOAL_KCAL[p.goal]) / 10) * 10;
  const protein = Math.round(p.weight_kg * PROTEIN_PER_KG[p.goal]);
  const fat = Math.round((kcal * 0.27) / 9);
  const carb = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal_target: kcal, protein_g: protein, carb_g: carb, fat_g: fat };
}
