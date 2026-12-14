import { aiErrorMessage, testAiKey } from "@/lib/gemini";
import { isOwner, userFromRequest } from "@/lib/server";

export const maxDuration = 60;

/** Durum: sahip mi, kendi anahtarı kayıtlı mı (anahtarın kendisi asla geri gönderilmez). */
export async function GET(req: Request) {
  const auth = await userFromRequest(req);
  if (!auth) return Response.json({ error: "Giriş gerekli" }, { status: 401 });
  const { data } = await auth.db.from("user_ai_keys").select("updated_at").maybeSingle();
  return Response.json({ owner: isOwner(auth.user), saved: Boolean(data), updated_at: data?.updated_at ?? null });
}

/** Anahtarı kaydeder (önce çalıştığını test eder) veya { key: null } ile siler. */
export async function POST(req: Request) {
  const auth = await userFromRequest(req);
  if (!auth) return Response.json({ error: "Giriş gerekli" }, { status: 401 });
  const raw = (await req.json().catch(() => null)) as { key?: unknown } | null;
  if (!raw || (raw.key !== null && typeof raw.key !== "string")) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
  const key = raw.key as string | null;
  if (key === null) {
    await auth.db.from("user_ai_keys").delete().eq("user_id", auth.user.id);
    return Response.json({ saved: false });
  }
  const k = key?.trim() ?? "";
  if (k.length < 20 || k.length > 200 || /\s/.test(k)) return Response.json({ error: "Anahtar geçersiz görünüyor" }, { status: 400 });
  try {
    await testAiKey(k);
  } catch (e) {
    console.error("anahtar testi başarısız", (e as Error).message?.slice(0, 120));
    const status = (e as { status?: number }).status;
    const error = status === 429 || (status ?? 0) >= 500
      ? aiErrorMessage(e)
      : "Bu anahtar çalışmadı. AI Studio'dan kopyaladığın anahtarı kontrol et.";
    return Response.json({ error }, { status: 400 });
  }
  const { error } = await auth.db
    .from("user_ai_keys")
    .upsert({ user_id: auth.user.id, api_key: k, updated_at: new Date().toISOString() });
  if (error) return Response.json({ error: "Kaydedilemedi" }, { status: 500 });
  return Response.json({ saved: true });
}
