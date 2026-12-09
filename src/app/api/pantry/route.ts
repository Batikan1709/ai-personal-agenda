import { parsePantry } from "@/lib/diet";
import { setRequestAiKey } from "@/lib/gemini";
import { aiAuth } from "@/lib/server";

export const maxDuration = 60;

/** Kilere malzeme ekler: metin veya fotoğraftan Gemini ile ayıklar; aynı isim varsa günceller. */
export async function POST(req: Request) {
  const gate = await aiAuth(req);
  if (gate.error) return gate.error;
  const { auth } = gate;
  setRequestAiKey(gate.key);
  const body = (await req.json()) as { text?: string; imageBase64?: string; mimeType?: string };
  if (!body.text?.trim() && !body.imageBase64) return Response.json({ error: "Bir şey yaz veya fotoğraf ekle" }, { status: 400 });
  if (body.imageBase64 && body.imageBase64.length > 2_000_000) return Response.json({ error: "Fotoğraf çok büyük" }, { status: 413 });

  let items;
  try {
    items = await parsePantry(
      body.text ?? "",
      body.imageBase64 ? { data: body.imageBase64, mimeType: body.mimeType ?? "image/jpeg" } : undefined,
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Yapay zeka şu an cevap veremedi, tekrar dene" }, { status: 502 });
  }

  const { data: existing } = await auth.db.from("pantry_items").select("id,name");
  const byName = new Map((existing ?? []).map((r) => [String(r.name).toLocaleLowerCase("tr"), r.id as string]));
  for (const it of items) {
    const row = {
      name: it.name, category: it.category, quantity: it.quantity, unit: it.unit, per100: it.per100,
      status: "var", updated_at: new Date().toISOString(),
    };
    const id = byName.get(it.name.toLocaleLowerCase("tr"));
    const { error } = id
      ? await auth.db.from("pantry_items").update(row).eq("id", id)
      : await auth.db.from("pantry_items").insert({ ...row, user_id: auth.user.id });
    if (error) {
      console.error(error);
      return Response.json({ error: "Kiler kaydedilemedi" }, { status: 500 });
    }
  }
  return Response.json({ added: items.length });
}
