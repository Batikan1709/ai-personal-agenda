import { mealRow, stepsOf, substituteIngredient, type PlanIngredient, type PlanMacros } from "@/lib/diet";
import { aiErrorMessage, runWithAiKey } from "@/lib/gemini";
import { aiAuth } from "@/lib/server";

export const maxDuration = 60;

/** Plandaki bir malzeme evde yoksa: kilerdekilerle değiştirip öğünün kalori ve makrolarını korur. */
export async function POST(req: Request) {
  const gate = await aiAuth(req);
  if (gate.error) return gate.error;
  const { auth } = gate;
  return runWithAiKey(gate.key, async () => {
    const raw = (await req.json().catch(() => null)) as { planId?: unknown; index?: unknown } | null;
    if (!raw || typeof raw.planId !== "string" || !Number.isInteger(raw.index)) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
    const planId = raw.planId as string;
    const index = raw.index as number;

    const { data: row } = await auth.db.from("meal_plans").select("*").eq("id", planId ?? "").maybeSingle();
    if (!row) return Response.json({ error: "Öğün bulunamadı" }, { status: 404 });
    if (row.status === "yendi") return Response.json({ error: "Yenmiş öğün değiştirilemez" }, { status: 400 });
    const ingredients = (row.ingredients ?? []) as PlanIngredient[];
    const missing = ingredients[index ?? -1];
    if (!missing) return Response.json({ error: "Malzeme bulunamadı" }, { status: 400 });

    // Eksik malzeme kilerde "var" görünüyorsa "bitti" yap.
    await auth.db.from("pantry_items").update({ status: "bitti", updated_at: new Date().toISOString() }).ilike("name", missing.name);
    const { data: pantry } = await auth.db.from("pantry_items").select("name,quantity,unit,status").neq("status", "bitti");

    const macros = (row.macros ?? {}) as PlanMacros;
    let r;
    try {
      r = await substituteIngredient({
        meal: {
          title: row.title ?? "", steps: stepsOf(macros), ingredients,
          totals: { kcal: macros.kcal, protein_g: macros.protein_g, carb_g: macros.carb_g, fat_g: macros.fat_g },
        },
        missing: missing.name,
        pantry: pantry ?? [],
      });
    } catch (e) {
      console.error(e);
      return Response.json({ error: aiErrorMessage(e) }, { status: 502 });
    }

    const { error } = await auth.db
      .from("meal_plans")
      .update({ ...mealRow(r, macros.prev_titles ? { prev_titles: macros.prev_titles } : {}), status: "degisti" })
      .eq("id", row.id);
    if (error) return Response.json({ error: "Öğün güncellenemedi" }, { status: 500 });
    return Response.json({ note: r.note });
  });
}
