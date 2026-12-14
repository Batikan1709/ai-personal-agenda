import { runWithAiKey, scoreFeedback } from "@/lib/gemini";
import { computeScore, dynamicTargets } from "@/lib/score";
import { recordDate, requireAiKey, todayIstanbul, userFromRequest } from "@/lib/server";
import type { Profile } from "@/lib/targets";

export const maxDuration = 60;

/** Bugünün skorunu hesaplar (kodla), Gemini'den kısa geri bildirim alır ve günlük özete yazar. */
export async function POST(req: Request) {
  const auth = await userFromRequest(req);
  if (!auth) return Response.json({ error: "Giriş gerekli" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { date?: unknown } | null;
  const date = recordDate(body?.date);
  if (!date) return Response.json({ error: "Geçersiz tarih" }, { status: 400 });
  const isToday = date === todayIstanbul();
  const aiKey = await requireAiKey(auth).catch(() => null);

  const [{ data: profile }, { data: foods }, { data: workouts }] = await Promise.all([
    auth.db.from("profile").select("*").maybeSingle(),
    auth.db.from("food_logs").select("kcal,protein_g,carb_g,fat_g").eq("log_date", date),
    auth.db.from("workouts").select("kcal_burned,intensity_score,segments").eq("log_date", date),
  ]);
  if (!profile?.kcal_target) return Response.json({ error: "Önce Profil'de hedeflerini gir" }, { status: 400 });

  const eaten = (foods ?? []).reduce(
    (a, f) => ({
      kcal: a.kcal + Number(f.kcal), protein_g: a.protein_g + Number(f.protein_g),
      carb_g: a.carb_g + Number(f.carb_g), fat_g: a.fat_g + Number(f.fat_g),
    }),
    { kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0 },
  );
  const burned = (workouts ?? []).reduce((a, w) => a + Number(w.kcal_burned), 0);
  const minutes = (workouts ?? []).reduce(
    (a, w) => a + (w.segments as { duration_min: number }[]).reduce((s, x) => s + Number(x.duration_min), 0), 0,
  );
  const intensity = Math.max(0, ...(workouts ?? []).map((w) => Number(w.intensity_score ?? 0)));
  const target = dynamicTargets(profile as Profile, burned);
  const { score, breakdown } = computeScore(eaten, target, workouts?.length ? { minutes, intensity_score: intensity } : null);

  const hour = !isToday ? "gün bitti (geçmiş gün)" : new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" }).format(new Date());
  let fb = { headline: "Skor hesaplandı", feedback: [] as string[] };
  if (aiKey) try {
    fb = await runWithAiKey(aiKey, () => scoreFeedback({
      saat: hour, hedef_turu: profile.goal, skor: score, puan_dagilimi: breakdown,
      alinan: eaten, guncel_hedef: target, antrenman: { yakilan_kcal: burned, dakika: minutes, yogunluk_1_10: intensity },
    }));
  } catch (e) {
    console.error(e);
  }

  const row = {
    user_id: auth.user.id, log_date: date,
    dyn_kcal_target: target.kcal,
    dyn_macros: { protein_g: target.protein_g, carb_g: target.carb_g, fat_g: target.fat_g },
    eaten, burned_kcal: burned, score, breakdown,
    headline: fb.headline, feedback: fb.feedback, updated_at: new Date().toISOString(),
  };
  const { error } = await auth.db.from("daily_summary").upsert(row);
  if (error) {
    console.error(error);
    return Response.json({ error: "Skor kaydedilemedi" }, { status: 500 });
  }
  return Response.json({ summary: row });
}
