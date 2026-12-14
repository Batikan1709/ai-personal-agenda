import { aiErrorMessage, analyzeWorkout } from "@/lib/gemini";
import { runWithAiKey } from "@/lib/gemini";
import { aiAuth, recordDate } from "@/lib/server";

export const maxDuration = 60;

/** Antrenman kaydı: metni Gemini ile analiz eder, yakılan kaloriyi hesaplar ve kaydeder. */
export async function POST(req: Request) {
  const gate = await aiAuth(req);
  if (gate.error) return gate.error;
  const { auth } = gate;
  return runWithAiKey(gate.key, async () => {

    const raw = (await req.json().catch(() => null)) as { text?: unknown; date?: unknown } | null;
    if (!raw || (raw.text != null && typeof raw.text !== "string")) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
    const text = raw.text as string | undefined;
    const logDate = recordDate(raw.date);
    if (!logDate) return Response.json({ error: "Geçersiz tarih" }, { status: 400 });
    if (text && text.length > 2000) return Response.json({ error: "Metin çok uzun (en fazla 2000 karakter)" }, { status: 400 });
    if (!text?.trim()) return Response.json({ error: "Ne yaptığını yaz" }, { status: 400 });

    const { data: profile } = await auth.db.from("profile").select("*").maybeSingle();
    if (!profile?.weight_kg) {
      return Response.json({ error: "Önce Profil'de kilonu gir" }, { status: 400 });
    }

    let a;
    try {
      a = await analyzeWorkout(text.trim(), profile);
    } catch (e) {
      console.error(e);
      return Response.json({ error: aiErrorMessage(e) }, { status: 502 });
    }

    const { data, error } = await auth.db
      .from("workouts")
      .insert({
        user_id: auth.user.id,
        log_date: logDate,
        raw_text: text.trim(),
        segments: a.segments,
        kcal_burned: a.total_kcal_burned,
        intensity: a.intensity,
        intensity_score: a.intensity_score,
        notes: a.notes,
      })
      .select()
      .single();
    if (error) {
      console.error(error);
      return Response.json({ error: "Kayıt veritabanına yazılamadı" }, { status: 500 });
    }
    return Response.json({ workout: data });
  });
}
