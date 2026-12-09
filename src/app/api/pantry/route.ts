import { parsePantry } from "@/lib/diet";
import { runWithAiKey } from "@/lib/gemini";
import { aiAuth } from "@/lib/server";

export const maxDuration = 60;

/** Kilere malzeme ekler: metin veya fotoğraftan Gemini ile ayıklar; aynı isim varsa günceller. */
export async function POST(req: Request) {
  const gate = await aiAuth(req);
  if (gate.error) return gate.error;
  const { auth } = gate;
  return runWithAiKey(gate.key, async () => {
    const body = (await req.json().catch(() => null)) as { text?: unknown; imageBase64?: unknown; mimeType?: unknown } | null;
    if (!body || typeof body !== "object") return Response.json({ error: "Geçersiz istek" }, { status: 400 });
    if (body.text != null && typeof body.text !== "string") return Response.json({ error: "Geçersiz istek" }, { status: 400 });
    if (body.imageBase64 != null && typeof body.imageBase64 !== "string") return Response.json({ error: "Geçersiz istek" }, { status: 400 });
    if (typeof body.text === "string" && body.text.length > 2000) return Response.json({ error: "Metin çok uzun (en fazla 2000 karakter)" }, { status: 400 });
    if (body.mimeType != null && !["image/jpeg", "image/png", "image/webp", "image/heic"].includes(String(body.mimeType))) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
    const input = { text: body.text as string | undefined, imageBase64: body.imageBase64 as string | undefined, mimeType: body.mimeType as string | undefined };
    if (!input.text?.trim() && !input.imageBase64) return Response.json({ error: "Bir şey yaz veya fotoğraf ekle" }, { status: 400 });
    if (input.imageBase64 && input.imageBase64.length > 2_000_000) return Response.json({ error: "Fotoğraf çok büyük" }, { status: 413 });

    let items;
    try {
      items = await parsePantry(
        input.text ?? "",
        input.imageBase64 ? { data: input.imageBase64, mimeType: input.mimeType ?? "image/jpeg" } : undefined,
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
  });
}
