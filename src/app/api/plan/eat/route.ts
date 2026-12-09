import type { PlanIngredient } from "@/lib/diet";
import { todayIstanbul, userFromRequest } from "@/lib/server";

/** Planlanan öğünü "yedim" olarak yemek günlüğüne ekler. */
export async function POST(req: Request) {
  const auth = await userFromRequest(req);
  if (!auth) return Response.json({ error: "Giriş gerekli" }, { status: 401 });
  const raw = (await req.json().catch(() => null)) as { planId?: unknown } | null;
  if (!raw || typeof raw.planId !== "string") return Response.json({ error: "Geçersiz istek" }, { status: 400 });
  const planId = raw.planId;
  const { data: row } = await auth.db.from("meal_plans").select("*").eq("id", planId ?? "").maybeSingle();
  if (!row) return Response.json({ error: "Öğün bulunamadı" }, { status: 404 });
  if (row.status === "yendi") return Response.json({ ok: true });

  const items = (row.ingredients as PlanIngredient[]).map((i) => ({
    name: i.name, amount_g: i.amount_g, kcal: i.kcal, protein_g: i.protein_g, carb_g: i.carb_g, fat_g: i.fat_g, fiber_g: 0,
  }));
  const m = row.macros as { kcal: number; protein_g: number; carb_g: number; fat_g: number };
  const { error } = await auth.db.from("food_logs").insert({
    user_id: auth.user.id, log_date: todayIstanbul(), meal_type: row.meal_type, source: "metin",
    raw_text: `Plandan: ${row.title}`, items,
    kcal: m.kcal, protein_g: m.protein_g, carb_g: m.carb_g, fat_g: m.fat_g, fiber_g: 0,
    confidence: 0.85, assumptions: ["Diyet planındaki gramajlarla eklendi"],
  });
  if (error) return Response.json({ error: "Günlüğe eklenemedi" }, { status: 500 });
  await auth.db.from("meal_plans").update({ status: "yendi" }).eq("id", row.id);
  return Response.json({ ok: true });
}
