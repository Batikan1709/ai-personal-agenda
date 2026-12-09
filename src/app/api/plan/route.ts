import { planMeals } from "@/lib/diet";
import { dynamicTargets } from "@/lib/score";
import { runWithAiKey } from "@/lib/gemini";
import { todayIstanbul, aiAuth } from "@/lib/server";
import type { Profile } from "@/lib/targets";

export const maxDuration = 60;

const ORDER = ["kahvalti", "ogle", "ara", "aksam"] as const;

/**
 * Bugünün kalan öğünlerini planlar: güne özel hedeften (antrenman dahil) yenenleri düşer,
 * kilerdeki malzemeleri önceleyerek Gemini'den plan alır. Önceki "planlandı" kayıtların yerine geçer.
 */
export async function POST(req: Request) {
  const gate = await aiAuth(req);
  if (gate.error) return gate.error;
  const { auth } = gate;
  return runWithAiKey(gate.key, async () => {
    const raw = (await req.json().catch(() => null)) as { wishes?: unknown } | null;
    if (!raw || (raw.wishes != null && typeof raw.wishes !== "string")) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
    const wishes = raw.wishes as string | undefined;
    if (wishes && wishes.length > 2000) return Response.json({ error: "Metin çok uzun (en fazla 2000 karakter)" }, { status: 400 });
    const today = todayIstanbul();

    const [{ data: profile }, { data: logs }, { data: workouts }, { data: pantry }, { data: plans }] = await Promise.all([
      auth.db.from("profile").select("*").maybeSingle(),
      auth.db.from("food_logs").select("meal_type,kcal,protein_g,carb_g,fat_g").eq("log_date", today),
      auth.db.from("workouts").select("kcal_burned").eq("log_date", today),
      auth.db.from("pantry_items").select("name,quantity,unit,status").neq("status", "bitti"),
      auth.db.from("meal_plans").select("meal_type,status").eq("plan_date", today),
    ]);
    const p = profile as Profile | null;
    if (!p?.kcal_target) return Response.json({ error: "Önce Profil'de hedeflerini kaydet" }, { status: 400 });

    const burned = (workouts ?? []).reduce((a, w) => a + Number(w.kcal_burned), 0);
    const target = dynamicTargets(p, burned);
    const eaten = (logs ?? []).reduce(
      (a, l) => ({
        kcal: a.kcal + Number(l.kcal), protein_g: a.protein_g + Number(l.protein_g),
        carb_g: a.carb_g + Number(l.carb_g), fat_g: a.fat_g + Number(l.fat_g),
      }),
      { kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0 },
    );
    const remaining = {
      kcal: Math.round(target.kcal - eaten.kcal),
      protein_g: Math.round(target.protein_g - eaten.protein_g),
      carb_g: Math.round(target.carb_g - eaten.carb_g),
      fat_g: Math.round(target.fat_g - eaten.fat_g),
    };
    if (remaining.kcal < 150) return Response.json({ error: "Bugünkü kalori hedefin zaten dolmuş görünüyor" }, { status: 400 });

    // Saate göre geçmiş öğünleri atla; zaten yenmiş veya planı "yendi" olan öğünleri tekrar planlama.
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", hour12: false }).format(new Date()));
    const done = new Set<string>([
      ...(logs ?? []).map((l) => l.meal_type as string).filter((m) => m !== "ara"),
      ...(plans ?? []).filter((x) => x.status === "yendi").map((x) => x.meal_type as string),
    ]);
    let meals = ORDER.filter((m) => !done.has(m));
    if (hour >= 11) meals = meals.filter((m) => m !== "kahvalti");
    if (hour >= 16) meals = meals.filter((m) => m !== "ogle");
    if (!meals.length) meals = ["ara"];

    let plan;
    try {
      plan = await planMeals({ goal: p.goal, remaining, mealsToPlan: meals, pantry: pantry ?? [], wishes: wishes?.trim() || undefined });
    } catch (e) {
      console.error(e);
      return Response.json({ error: "Yapay zeka şu an cevap veremedi, tekrar dene" }, { status: 502 });
    }

    await auth.db.from("meal_plans").delete().eq("plan_date", today).neq("status", "yendi");
    const { error } = await auth.db.from("meal_plans").insert(
      plan.meals.map((m) => ({
        user_id: auth.user.id, plan_date: today, meal_type: m.meal_type, title: m.title,
        ingredients: m.ingredients, macros: { ...m.totals, recipe: m.recipe }, status: "planlandi",
      })),
    );
    if (error) {
      console.error(error);
      return Response.json({ error: "Plan kaydedilemedi" }, { status: 500 });
    }
    return Response.json({ note: plan.note, remaining });
  });
}
