import { aiErrorMessage, analyzeFood } from "@/lib/gemini";
import { runWithAiKey } from "@/lib/gemini";
import { aiAuth, recordDate } from "@/lib/server";

export const maxDuration = 60;

/** Yemek kaydı: metin ve/veya fotoğrafı Gemini'ye gönderir, sonucu günlüğe yazar. */
export async function POST(req: Request) {
  const gate = await aiAuth(req);
  if (gate.error) return gate.error;
  const { auth } = gate;
  return runWithAiKey(gate.key, async () => {

    const body = (await req.json().catch(() => null)) as { text?: unknown; imageBase64?: unknown; mimeType?: unknown; date?: unknown } | null;
    if (!body || typeof body !== "object") return Response.json({ error: "Geçersiz istek" }, { status: 400 });
    if (body.text != null && typeof body.text !== "string") return Response.json({ error: "Geçersiz istek" }, { status: 400 });
    if (body.imageBase64 != null && typeof body.imageBase64 !== "string") return Response.json({ error: "Geçersiz istek" }, { status: 400 });
    if (typeof body.text === "string" && body.text.length > 2000) return Response.json({ error: "Metin çok uzun (en fazla 2000 karakter)" }, { status: 400 });
    if (body.mimeType != null && !["image/jpeg", "image/png", "image/webp", "image/heic"].includes(String(body.mimeType))) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
    const logDate = recordDate(body.date);
    if (!logDate) return Response.json({ error: "Geçersiz tarih" }, { status: 400 });
    const input = { text: body.text as string | undefined, imageBase64: body.imageBase64 as string | undefined, mimeType: body.mimeType as string | undefined };
    if (!input.text?.trim() && !input.imageBase64) {
      return Response.json({ error: "Bir şey yaz veya fotoğraf ekle" }, { status: 400 });
    }
    if (input.imageBase64 && input.imageBase64.length > 2_000_000) {
      return Response.json({ error: "Fotoğraf çok büyük" }, { status: 413 });
    }

    const localTime = new Intl.DateTimeFormat("tr-TR", {
      timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit",
    }).format(new Date());

    let analysis;
    try {
      analysis = await analyzeFood({ ...input, localTime });
    } catch (e) {
      console.error(e);
      return Response.json({ error: aiErrorMessage(e) }, { status: 502 });
    }

    const t = analysis.totals;
    const { data, error } = await auth.db
      .from("food_logs")
      .insert({
        user_id: auth.user.id,
        log_date: logDate,
        meal_type: analysis.meal_type,
        source: input.imageBase64 ? "foto" : "metin",
        raw_text: input.text ?? null,
        items: analysis.items,
        kcal: t.kcal, protein_g: t.protein_g, carb_g: t.carb_g, fat_g: t.fat_g, fiber_g: t.fiber_g,
        micros: analysis.micros,
        confidence: analysis.confidence,
        assumptions: analysis.assumptions,
      })
      .select()
      .single();
    if (error) {
      console.error(error);
      return Response.json({ error: "Kayıt veritabanına yazılamadı" }, { status: 500 });
    }
    return Response.json({ log: data });
  });
}
