import { createClient } from "@supabase/supabase-js";
import { analyzeMail, runWithAiKey } from "@/lib/gemini";
import { pushAll } from "@/lib/push";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/config";

export const maxDuration = 60;

type InMessage = { id: string; from: string; subject: string; date: string; body: string };

/**
 * Gmail otomasyonu (Google Apps Script) her dakika burayı çağırır:
 * 1) Yeni okul maillerini Gemini ile ayıklar, kritik olanları ajandaya ve bildirim kuyruğuna ekler.
 * 2) Zamanı gelen bildirimleri iPhone'a gönderir.
 * Kimlik doğrulama: uygulamanın Profil ekranında üretilen kişisel anahtar (token).
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { token?: string; messages?: InMessage[] } | null;
  const token = body?.token;
  if (!token || token.length < 32) return Response.json({ error: "anahtar yok" }, { status: 401 });
  const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });

  const started = Date.now();
  const messages = (body.messages ?? []).slice(0, 15);
  const processed: string[] = [];
  let critical = 0;

  // Kullanıcının Gemini anahtarı: sahip sunucudakini, diğerleri Profil'de girdiklerini kullanır.
  let key: string | undefined;
  if (messages.length) {
    const { data: ai } = await db.rpc("ingest_ai_key", { p_token: token });
    const a = ai as { key: string | null; owner: boolean } | null;
    key = (a?.owner ? process.env.GEMINI_API_KEY : undefined) ?? a?.key ?? undefined;
  }

  if (messages.length && key) {
    const { data: known, error } = await db.rpc("ingest_known_ids", { p_token: token, p_ids: messages.map((m) => m.id) });
    if (error) return Response.json({ error: "anahtar geçersiz" }, { status: 401 });
    const knownSet = new Set<string>((known as string[]) ?? []);
    for (const m of messages) {
      if (knownSet.has(m.id)) { processed.push(m.id); continue; }
      if (Date.now() - started > 45_000) break; // kalanlar bir sonraki dakikaya
      try {
        const a = await runWithAiKey(key, () => analyzeMail(m));
        const { error: saveErr } = await db.rpc("ingest_save", {
          p_token: token,
          p_email: {
            gmail_id: m.id, sender: m.from, subject: m.subject, received_at: m.date,
            is_critical: a.is_critical, category: a.category, course: a.course ?? null, summary: a.summary,
          },
          p_events: a.is_critical ? a.events : [],
        });
        if (saveErr) throw saveErr;
        if (a.is_critical) critical++;
        processed.push(m.id);
      } catch (e) {
        console.error("mail işlenemedi", m.id, e);
      }
    }
  }

  // Zamanı gelen bildirimler
  const { data: due, error: dueErr } = await db.rpc("ingest_due", { p_token: token });
  if (dueErr) return Response.json({ error: "anahtar geçersiz" }, { status: 401 });
  const d = due as {
    notifications: { title: string; body: string | null; url: string | null }[];
    subscriptions: { endpoint: string; keys: { p256dh: string; auth: string } }[];
    vapid: { public_key: string; private_key: string } | null;
  };
  let sent = 0;
  if (d.notifications.length && d.subscriptions.length && d.vapid) {
    const r = await pushAll(d.subscriptions, d.vapid, d.notifications);
    sent = r.sent;
    for (const endpoint of r.expired) {
      await db.rpc("ingest_drop_subscription", { p_token: token, p_endpoint: endpoint });
    }
  }

  return Response.json({ processed, critical, notifications_sent: sent });
}
