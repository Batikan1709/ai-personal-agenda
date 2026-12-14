import { ThinkingLevel } from "@google/genai";
import { COMMON_RULES, MODELS, generateJson, sumItems } from "./gemini";

const num = { type: "number" };
const macro4 = { kcal: num, protein_g: num, carb_g: num, fat_g: num };
const macroReq = ["kcal", "protein_g", "carb_g", "fat_g"];

export type Macros = { kcal: number; protein_g: number; carb_g: number; fat_g: number };
export type PlanIngredient = Macros & { name: string; amount_g: number; in_pantry: boolean };
export type PlannedMeal = {
  meal_type: "kahvalti" | "ogle" | "aksam" | "ara";
  title: string;
  recipe: string;
  ingredients: PlanIngredient[];
  totals: Macros;
};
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
const MEAL = {
  type: "object",
  properties: {
    meal_type: { type: "string", enum: ["kahvalti", "ogle", "aksam", "ara"] },
    title: { type: "string" },
    recipe: { type: "string" },
    ingredients: { type: "array", items: INGREDIENT },
    totals: TOTALS,
  },
  required: ["meal_type", "title", "recipe", "ingredients", "totals"],
};

// ---------- Kiler: metin veya fotoğraftan malzeme listesi ----------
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
  pantry: { name: string; quantity: number | null; unit: string; status: string }[];
  wishes?: string;
}) {
  const mealTargets = splitTargets(ctx.remaining, ctx.mealsToPlan);
  const system = `Sen bir spor diyetisyenisin. Kullanıcının bugün kalan öğünlerini planlıyorsun.
- Planlanacak öğünler ve her birinin hedefi (kodda hesaplandı, değiştirme) "mealTargets" içinde. Her öğün kendi hedefine yakın olsun
  (kalori ±%10, protein hedefin altında kalmasın).
- Öncelikle kilerdeki ("var" veya "az") malzemeleri kullan ve "in_pantry" true yap. Kilerde olmayan malzeme gerekirse
  sadece yaygın ve ucuz olanları seç ve "in_pantry" false yap. Kilerdeki miktarları aşma.
- Türk mutfağına uygun, pratik (en fazla 20-25 dk) yemekler seç. "recipe" 1-3 kısa cümle hazırlanış.
- Gramajlar çiğ ağırlık; besin değerleri gramaja göre hesaplanmış olsun ve "totals" malzemelerin toplamı olsun.
- "note" planı bir cümlede özetlesin (örn. kalan proteini nasıl tamamladığı).
${COMMON_RULES}`;
  const r = await generateJson<{ meals: PlannedMeal[]; note: string }>(
    MODELS.fast, system, JSON.stringify({ ...ctx, mealTargets }), PLAN_SCHEMA,
  );
  for (const m of r.meals) m.totals = totalsOf(m.ingredients);
  return r;
}

// ---------- Eksik malzeme yerine değişim ----------
const SUB_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    recipe: { type: "string" },
    ingredients: { type: "array", items: INGREDIENT },
    totals: TOTALS,
    note: { type: "string" },
  },
  required: ["title", "recipe", "ingredients", "totals", "note"],
};

export async function substituteIngredient(ctx: {
  meal: { title: string; recipe: string; ingredients: PlanIngredient[]; totals: Macros };
  missing: string;
  pantry: { name: string; quantity: number | null; unit: string; status: string }[];
}) {
  const system = `Kullanıcının planlanmış bir öğünü var ama "${ctx.missing}" malzemesi evde yok.
Bu malzemeyi kilerdeki ("var" veya "az") malzemelerden biri veya birkaçıyla değiştir.
- "target" öğünün korunacak toplamıdır (kodda hesaplandı). Yeni toplam kalorisi ±%5, proteini ±5 g, karbonhidrat ve yağı ±%15 içinde kalsın. Gerekirse diğer malzemelerin
  gramajlarını da ayarla. Eksik malzemeyi listede tekrar kullanma.
- Kilerde uygun bir şey yoksa en yaygın, kolay bulunan alternatifi öner ve "in_pantry" false yap.
- Öğünün adı ve hazırlanışı yeni malzemelere uysun. "totals" malzemelerin toplamı olsun.
- "note" bir cümlede neyi neyle değiştirdiğini ve makroların nasıl korunduğunu anlatsın.
${COMMON_RULES}`;
  const r = await generateJson<{ title: string; recipe: string; ingredients: PlanIngredient[]; totals: Macros; note: string }>(
    MODELS.fast, system, JSON.stringify({ ...ctx, target: totalsOf(ctx.meal.ingredients) }), SUB_SCHEMA,
  );
  r.totals = totalsOf(r.ingredients);
  return r;
}
