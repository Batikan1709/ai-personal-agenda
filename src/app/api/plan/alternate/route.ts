import { alternateRecipe, mealRow, totalsOf, trainingContext, type PlanIngredient, type PlanMacros } from "@/lib/diet";
import { aiErrorMessage, runWithAiKey } from "@/lib/gemini";
import { aiAuth, todayIstanbul } from "@/lib/server";

export const maxDuration = 60;

/**
 * "Başka tarif öner": sadece seçilen öğünü, aynı kalori/makro hedefini koruyarak farklı bir tarifle değiştirir.
 * Mevcut tarif, günün diğer öğünleri ve daha önce reddedilen tarifler tekrar önerilmez.
 */
export async function POST(req: Request) {
  const gate = await aiAuth(req);
  if (gate.error) return gate.error;
  const { auth } = gate;
  return runWithAiKey(gate.key, async () => {
    const raw = (await req.json().catch(() => null)) as { planId?: unknown } | null;
    if (!raw || typeof raw.planId !== "string" || raw.planId.length > 64) return Response.json({ error: "Geçersiz istek" }, { status: 400 });

    const { data: row } = await auth.db.from("meal_plans").select("*").eq("id", raw.planId).maybeSingle();
    if (!row) return Response.json({ error: "Öğün bulunamadı" }, { status: 404 });
    if (row.status === "yendi") return Response.json({ error: "Yenmiş öğün değiştirilemez" }, { status: 400 });

    const today = todayIstanbul();
    const [{ data: profile }, { data: workouts }, { data: pantry }, { data: others }] = await Promise.all([
      auth.db.from("profile").select("goal").maybeSingle(),
      auth.db.from("workouts").select("kcal_burned,intensity").eq("log_date", today),
      auth.db.from("pantry_items").select("name,quantity,unit,status").neq("status", "bitti"),
      auth.db.from("meal_plans").select("id,title").eq("plan_date", row.plan_date),
    ]);

    const macros = (row.macros ?? {}) as PlanMacros;
    const ingredients = (row.ingredients ?? []) as PlanIngredient[];
    // Hedef: öğünün mevcut toplamı (plan oluşturulurken kodda bölünen hedefe göre üretilmişti).
    const target = ingredients.length
      ? totalsOf(ingredients)
      : { kcal: Number(macros.kcal) || 0, protein_g: Number(macros.protein_g) || 0, carb_g: Number(macros.carb_g) || 0, fat_g: Number(macros.fat_g) || 0 };
    if (target.kcal < 50) return Response.json({ error: "Bu öğünün hedefi hesaplanamadı, planı yenile" }, { status: 400 });

    const currentTitle = String(row.title ?? "");
    const prev = Array.isArray(macros.prev_titles) ? macros.prev_titles.map(String) : [];
    const avoid = [...new Set([...prev, ...(others ?? []).filter((o) => o.id !== row.id).map((o) => String(o.title ?? ""))])]
      .filter(Boolean)
      .slice(-10);

    let r;
    try {
      r = await alternateRecipe({
        meal_type: row.meal_type,
        goal: (profile as { goal?: string } | null)?.goal ?? "koruma",
        current_title: currentTitle,
        avoid_titles: avoid,
        target,
        pantry: pantry ?? [],
        training: trainingContext(workouts ?? []),
      });
    } catch (e) {
      console.error(e);
      return Response.json({ error: aiErrorMessage(e) }, { status: 502 });
    }

    const prevTitles = [...prev.filter((t) => t !== currentTitle), currentTitle].filter(Boolean).slice(-6);
    const { error } = await auth.db
      .from("meal_plans")
      .update({ ...mealRow(r, { prev_titles: prevTitles }), status: "degisti" })
      .eq("id", row.id);
    if (error) return Response.json({ error: "Öğün güncellenemedi" }, { status: 500 });
    return Response.json({ note: r.note });
  });
}
