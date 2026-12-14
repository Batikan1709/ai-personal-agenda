import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config";
import { daysBetween, isValidDate } from "./dates";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { NoAiKeyError } from "./gemini";

/** İstekteki oturum anahtarını doğrular; kullanıcının yetkisiyle çalışan bir veritabanı bağlantısı döndürür. */
export async function userFromRequest(
  req: Request,
): Promise<{ db: SupabaseClient; user: User } | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const db = createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    },
  );
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  // Sahip (ALLOWED_EMAIL) her zaman girer; diğerleri sahibin Profil'den eklediği listede olmalı.
  // ALLOWED_EMAIL eksik olsa bile kapalı kal: sahip dışında herkes için üyelik kontrolü zorunlu.
  const owner = process.env.ALLOWED_EMAIL?.toLowerCase();
  if (!owner || data.user.email?.toLowerCase() !== owner) {
    const { data: member } = await db.rpc("is_member");
    if (member !== true) return null;
  }
  return { db, user: data.user };
}

export function todayIstanbul(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
}

/** Sahibin e-postası (ALLOWED_EMAIL). */
export function isOwner(user: User) {
  const owner = process.env.ALLOWED_EMAIL?.toLowerCase();
  return Boolean(owner && user.email?.toLowerCase() === owner);
}

/**
 * Bu istekte kullanılacak Gemini anahtarını seçer: sahip sunucudaki anahtarı, diğerleri Profil'de girdikleri
 * kendi anahtarlarını kullanır. Anahtar yoksa NoAiKeyError fırlatır.
 * Dönen anahtar rotada runWithAiKey(key, async () => ...) ile kullanılır.
 */
export async function requireAiKey(auth: { db: SupabaseClient; user: User }): Promise<string> {
  let key: string | undefined;
  if (isOwner(auth.user)) key = process.env.GEMINI_API_KEY;
  if (!key) {
    const { data } = await auth.db.from("user_ai_keys").select("api_key").maybeSingle();
    key = data?.api_key ?? undefined;
  }
  if (!key) throw new NoAiKeyError();
  return key;
}

/** AI rotaları için: giriş + anahtar kontrolü; sorun varsa hazır hata cevabı döndürür. */
export async function aiAuth(req: Request) {
  const auth = await userFromRequest(req);
  if (!auth) return { error: Response.json({ error: "Giriş gerekli" }, { status: 401 }) } as const;
  try {
    return { auth, key: await requireAiKey(auth) } as const;
  } catch (e) {
    return { error: Response.json({ error: (e as Error).message, code: "no_ai_key" }, { status: 403 }) } as const;
  }
}

/**
 * İstekte gönderilen kayıt tarihi: boşsa bugün. Gelecek bir tarih veya 1 yıldan eski bir tarih kabul edilmez (null).
 */
export function recordDate(raw: unknown): string | null {
  const today = todayIstanbul();
  if (raw == null || raw === "") return today;
  if (!isValidDate(raw)) return null;
  const diff = daysBetween(raw, today);
  return diff >= 0 && diff <= 366 ? raw : null;
}
