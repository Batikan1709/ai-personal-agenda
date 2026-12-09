import { analyzeFood } from "@/lib/gemini";
import { setRequestAiKey } from "@/lib/gemini";
import { todayIstanbul, aiAuth } from "@/lib/server";

export const maxDuration = 60;

/** Yemek kaydı: metin ve/veya fotoğrafı Gemini'ye gönderir, sonucu günlüğe yazar. */
export async function POST(req: Request) {
  const gate = await aiAuth(req);
  if (gate.error) return gate.error;
  const { auth } = gate;
  setRequestAiKey(gate.key);

  const body = (await req.json()) as { text?: string; imageBase64?: string; mimeType?: string };
  if (!body.text?.trim() && !body.imageBase64) {
    return Response.json({ error: "Bir şey yaz veya fotoğraf ekle" }, { status: 400 });
  }
  if (body.imageBase64 && body.imageBase64.length > 2_000_000) {
    return Response.json({ error: "Fotoğraf çok büyük" }, { status: 413 });
  }

  const localTime = new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit",
  }).format(new Date());

  let analysis;
  try {
    analysis = await analyzeFood({ ...body, localTime });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Yapay zeka şu an cevap veremedi, tekrar dene" }, { status: 502 });
  }

  const t = analysis.totals;
  const { data, error } = await auth.db
    .from("food_logs")
    .insert({
      user_id: auth.user.id,
      log_date: todayIstanbul(),
      meal_type: analysis.meal_type,
      source: body.imageBase64 ? "foto" : "metin",
      raw_text: body.text ?? null,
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
}
