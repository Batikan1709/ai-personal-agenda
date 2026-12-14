import { ThinkingLevel } from "@google/genai";
import { COMMON_RULES, MODELS, generateJson, sumItems } from "./gemini";

const num = { type: "number" };
const macro4 = { kcal: num, protein_g: num, carb_g: num, fat_g: num };
const macroReq = ["kcal", "protein_g", "carb_g", "fat_g"];

export type Macros = { kcal: number; protein_g: number; carb_g: number; fat_g: number };
export type PlanIngredient = Macros & { name: string; amount_g: number; in_pantry: boolean };
/** Gemini'nin döndürdüğü tarifli öğün. */
export type PlannedMeal = {
  meal_type: "kahvalti" | "ogle" | "aksam" | "ara";
  recipe_title: string;
  prep_minutes: number;
  ingredients: PlanIngredient[];
  steps: string[];
  totals: Macros;
};
/**
 * meal_plans.macros JSON kolonunun içeriği. Tarif alanları isteğe bağlı:
 * eski (tarifsiz) kayıtlarda sadece "recipe" (1-3 cümle) bulunur.
 */
export type PlanMacros = Macros & {
  recipe?: string;
  prep_minutes?: number;
  steps?: string[];
  /** "Başka tarif öner" ile değiştirilen önceki tarif adları (tekrar önerilmesin diye, en fazla 6). */
  prev_titles?: string[];
};
/** Antrenman bilgisi (kodda özetlenir, Gemini'ye bağlam olarak gider). */
export type TrainingContext = { burned_kcal: number; intensity: "yok" | "hafif" | "orta" | "yuksek" };
type PantryCtx = { name: string; quantity: number | null; unit: string; status: string }[];

export type PantryItemInput = {
  name: string;
  category: string;
  quantity: number | null;
  unit: string;
  per100: Macros;
};
export type PantryRow = PantryItemInput & { id: string; status: "var" | "az" | "bitti" };

const INGREDIENT = {
  type: "object",
  properties: { name: { type: "string" }, amount_g: num, ...macro4, in_pantry: { type: "boolean" } },
  required: ["name", "amount_g", ...macroReq, "in_pantry"],
};
const TOTALS = { type: "object", properties: macro4, required: macroReq };
const STEPS = { type: "array", items: { type: "string" }, minItems: 1, maxItems: 5 };
const PREP = { type: "integer", minimum: 1, maximum: 90 };
const MEAL = {
  type: "object",
  properties: {
    meal_type: { type: "string", enum: ["kahvalti", "ogle", "aksam", "ara"] },
    recipe_title: { type: "string" },
    prep_minutes: PREP,
    ingredients: { type: "array", items: INGREDIENT },
    steps: STEPS,
    totals: TOTALS,
  },
  required: ["meal_type", "recipe_title", "prep_minutes", "ingredients", "steps", "totals"],
};

/** Tarif alanlarını temizler: en fazla 5 kısa adım, makul süre, boş başlık yok. */
function cleanRecipe<T extends { recipe_title: string; prep_minutes: number; steps: string[]; ingredients: PlanIngredient[]; totals: Macros }>(r: T): T {
  r.recipe_title = String(r.recipe_title ?? "").trim().slice(0, 80) || "Öğün";
  r.prep_minutes = Math.min(90, Math.max(1, Math.round(Number(r.prep_minutes) || 15)));
  r.steps = (Array.isArray(r.steps) ? r.steps : [])
    .map((x) => String(x).trim().replace(/^\d+[.)]\s*/, "").slice(0, 220))
    .filter(Boolean)
    .slice(0, 5);
  r.ingredients = Array.isArray(r.ingredients) ? r.ingredients : [];
  r.totals = totalsOf(r.ingredients);
  return r;
}

/** Günün antrenmanlarından toplam yakılan kalori ve en yüksek yoğunluk (kodda). */
export function trainingContext(workouts: { kcal_burned: unknown; intensity: unknown }[]): TrainingContext {
  const rank = { yok: 0, hafif: 1, orta: 2, yuksek: 3 } as const;
  let intensity: TrainingContext["intensity"] = "yok";
  let burned = 0;
  for (const w of workouts) {
    burned += Number(w.kcal_burned) || 0;
    const i = w.intensity as keyof typeof rank;
    if (i in rank && rank[i] > rank[intensity]) intensity = i;
  }
  return { burned_kcal: Math.round(burned), intensity };
}

/** Plan, ikame ve "başka tarif" istemlerinde ortak tarif kuralları. */
const RECIPE_RULES = `Tarif kuralları:
- Öğrenci/sporcu hayatına uygun, pratik tarifler: az bulaşık, tek tava/tencere veya fırın, en fazla 25-30 dk (ara öğün 10 dk).
- "recipe_title" yemeğin kısa adı (örn. "Fırında Baharatlı Tavuk ve Bulgur"). "prep_minutes" hazırlık + pişirme toplam dakika.
- "steps" 3-5 kısa, anlaşılır adım; her adım tek cümle, ısı/süre içersin (örn. "Tavayı orta ateşte 2 dk ısıt."). Numara yazma.
- Antrenman "training" içinde: yoğunluk "orta"/"yuksek" ise antrenman sonrası öğünlerde kolay sindirilen karbonhidrat + yeterli protein,
  "yok"/"hafif" ise daha çok sebze ve lif, daha az rafine karbonhidrat.`;// ---------- Kiler: metin veya fotoğraftan malzeme listesi ----------
const PANTRY_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          category: { type: "string", enum: ["protein", "sut_urunu", "tahil", "sebze", "meyve", "yag_kuruyemis", "baharat_sos", "diger"] },
          quantity: { type: ["number", "null"] },
          unit: { type: "string", enum: ["g", "ml", "adet"] },
          per100: TOTALS,
        },
        required: ["name", "category", "quantity", "unit", "per100"],
      },
    },
  },
  required: ["items"],
};

export async function parsePantry(text: string, image?: { data: string; mimeType: string }) {
  const system = `Kullanıcı evindeki yiyecek malzemelerini yazıyor veya buzdolabı/dolap fotoğrafı gönderiyor.
Her malzemeyi ayrı kalem yap. "name" kısa ve genel olsun (örn. "Tavuk göğsü", "Yulaf", "Yumurta", "Süt").
"quantity" verilen veya fotoğraftan tahmin edilen miktar (g, ml veya adet), bilinmiyorsa null.
"per100" çiğ hâlin 100 g (veya 100 ml) başına besin değeri. Adetli ürünlerde de 100 g başına ver.
${COMMON_RULES}`;
  const r = await generateJson<{ items: PantryItemInput[] }>(
    MODELS.main, system, text.trim() || "Fotoğraftaki yiyecek malzemelerini listele.", PANTRY_SCHEMA, image,
    image ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
  );
  return r.items;
}

// ---------- Günlük plan ----------
const PLAN_SCHEMA = {
  type: "object",
  properties: { meals: { type: "array", items: MEAL }, note: { type: "string" } },
  required: ["meals", "note"],
};

const MACRO_KEYS: (keyof Macros)[] = ["kcal", "protein_g", "carb_g", "fat_g"];
/** Malzemelerden öğün toplamını kodda hesaplar (modelin toplamına güvenmeden). */
export function totalsOf(ingredients: PlanIngredient[]): Macros {
  return sumItems(ingredients, MACRO_KEYS);
}

/** Kalan hedefi öğünlere kodda böler (kahvaltı %25, öğle %35, ara %15, akşam %35; sadece planlanacaklar arasında). */
const MEAL_SHARE: Record<string, number> = { kahvalti: 0.25, ogle: 0.35, ara: 0.15, aksam: 0.35 };
export function splitTargets(remaining: Macros, meals: string[]): Record<string, Macros> {
  const total = meals.reduce((a, m) => a + (MEAL_SHARE[m] ?? 0.2), 0);
  return Object.fromEntries(
    meals.map((m) => {
      const f = (MEAL_SHARE[m] ?? 0.2) / total;
      return [m, Object.fromEntries(MACRO_KEYS.map((k) => [k, Math.round(remaining[k] * f)])) as Macros];
    }),
  );
}

export async function planMeals(ctx: {
  goal: string;
  remaining: Macros;
  mealsToPlan: string[];
  pantry: PantryCtx;
  training: TrainingContext;
  wishes?: string;
}) {
  const mealTargets = splitTargets(ctx.remaining, ctx.mealsToPlan);
  const system = `Sen bir spor diyetisyeni ve pratik yemek tarifleri yazan bir aşçısın. Kullanıcının bugün kalan öğünlerini tarifleriyle planlıyorsun.
- Planlanacak öğünler ve her birinin hedefi (kodda hesaplandı, değiştirme) "mealTargets" içinde. Her öğün kendi hedefine yakın olsun
  (kalori ±%10, protein hedefin altında kalmasın).
- Öncelikle kilerdeki ("var" veya "az") malzemeleri kullan ve "in_pantry" true yap. Kilerde olmayan malzeme gerekirse
  sadece yaygın ve ucuz olanları seç ve "in_pantry" false yap. Kilerdeki miktarları aşma.
- Çeşitlilik: öğünler birbirini tekrar etmesin. Her öğünde farklı ana protein kaynağı ve farklı pişirme yöntemi
  (tava, fırın, haşlama, çiğ/soğuk, tencere) kullanmaya çalış; aynı yemeği iki öğüne koyma.
- Türk mutfağına yakın ama sıkıcı olmayan yemekler seç.
- Gramajlar çiğ ağırlık; besin değerleri gramaja göre hesaplanmış olsun ve "totals" malzemelerin toplamı olsun.
- "note" planı bir cümlede özetlesin (örn. kalan proteini nasıl tamamladığı).
${RECIPE_RULES}
${COMMON_RULES}`;
  const r = await generateJson<{ meals: PlannedMeal[]; note: string }>(
    MODELS.fast, system, JSON.stringify({ ...ctx, mealTargets }), PLAN_SCHEMA, undefined, ThinkingLevel.MINIMAL, 0.6,
  );
  r.meals = (r.meals ?? []).filter((m) => ctx.mealsToPlan.includes(m.meal_type)).map(cleanRecipe);
  return r;
}

/** Tarifli öğünü meal_plans satırının title/ingredients/macros alanlarına çevirir. */
export function mealRow(m: Omit<PlannedMeal, "meal_type">, extra: Partial<PlanMacros> = {}) {
  const macros: PlanMacros = { ...m.totals, prep_minutes: m.prep_minutes, steps: m.steps, ...extra };
  return { title: m.recipe_title, ingredients: m.ingredients, macros };
}

/** Eski kayıtta adım yoksa "recipe" cümlesini tek adım say. */
export function stepsOf(macros: PlanMacros | null | undefined): string[] {
  if (Array.isArray(macros?.steps) && macros.steps.length) return macros.steps;
  return macros?.recipe ? [macros.recipe] : [];
}

// ---------- Eksik malzeme yerine değişim ----------
const SUB_SCHEMA = {
  type: "object",
  properties: {
    recipe_title: { type: "string" },
    prep_minutes: PREP,
    ingredients: { type: "array", items: INGREDIENT },
    steps: STEPS,
    totals: TOTALS,
    note: { type: "string" },
  },
  required: ["recipe_title", "prep_minutes", "ingredients", "steps", "totals", "note"],
};
type RecipeResult = Omit<PlannedMeal, "meal_type"> & { note: string };

export async function substituteIngredient(ctx: {
  meal: { title: string; steps: string[]; ingredients: PlanIngredient[]; totals: Macros };
  missing: string;
  pantry: PantryCtx;
}) {
  const system = `Kullanıcının planlanmış bir öğünü var ama "${ctx.missing}" malzemesi evde yok.
Bu malzemeyi kilerdeki ("var" veya "az") malzemelerden biri veya birkaçıyla değiştir.
- "target" öğünün korunacak toplamıdır (kodda hesaplandı). Yeni toplam kalorisi ±%5, proteini ±5 g, karbonhidrat ve yağı ±%15 içinde kalsın. Gerekirse diğer malzemelerin
  gramajlarını da ayarla. Eksik malzemeyi listede tekrar kullanma.
- Kilerde uygun bir şey yoksa en yaygın, kolay bulunan alternatifi öner ve "in_pantry" false yap.
- Tarifin adı ("recipe_title"), süresi ve adımları ("steps") yeni malzemelere uysun; mümkünse yemeğin karakterini koru. "totals" malzemelerin toplamı olsun.
- "note" bir cümlede neyi neyle değiştirdiğini ve makroların nasıl korunduğunu anlatsın.
${RECIPE_RULES}
${COMMON_RULES}`;
  const r = await generateJson<RecipeResult>(
    MODELS.fast, system, JSON.stringify({ ...ctx, target: totalsOf(ctx.meal.ingredients) }), SUB_SCHEMA,
  );
  return cleanRecipe(r);
}

// ---------- Tek öğün için başka tarif ----------
export async function alternateRecipe(ctx: {
  meal_type: string;
  goal: string;
  current_title: string;
  avoid_titles: string[];
  target: Macros;
  pantry: PantryCtx;
  training: TrainingContext;
}) {
  const system = `Kullanıcı planındaki bir öğünü beğenmedi ve aynı hedefe uyan BAŞKA bir tarif istiyor.
- "current_title" ve "avoid_titles" içindeki yemekleri ve bunların küçük varyasyonlarını (aynı ana malzeme + aynı pişirme yöntemi) ÖNERME.
  Farklı bir ana protein kaynağı veya farklı bir pişirme yöntemi seç.
- "target" bu öğünün hedefidir (kodda hesaplandı). Yeni toplam kalorisi ±%10 içinde olsun, protein hedefin altında kalmasın.
- Öncelikle kilerdeki ("var" veya "az") malzemeleri kullan ve "in_pantry" true yap; kilerde yoksa yaygın ve ucuz malzeme seç ve false yap.
- Öğün türüne ("meal_type") uygun olsun (kahvaltılık, öğle/akşam yemeği veya hafif ara öğün).
- Gramajlar çiğ ağırlık; "totals" malzemelerin toplamı olsun.
- "note" bir cümlede yeni tarifi ve hedefe nasıl uyduğunu anlatsın.
${RECIPE_RULES}
${COMMON_RULES}`;
  const r = await generateJson<RecipeResult>(
    MODELS.fast, system, JSON.stringify(ctx), SUB_SCHEMA, undefined, ThinkingLevel.MINIMAL, 0.9,
  );
  return cleanRecipe(r);
}
