import { generateVAPIDKeys, sendNotification } from "web-push";

// Web Push için iletişim adresi (uygulamanın adresi veya mailto:). .env içinde APP_URL olarak verilir.
export const VAPID_SUBJECT = process.env.APP_URL ?? "https://example.com";

export { generateVAPIDKeys };

type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };
type Vapid = { public_key: string; private_key: string };

/** Bildirimleri tüm cihazlara gönderir; süresi dolmuş abonelikleri döndürür. */
export async function pushAll(
  subs: Sub[],
  vapid: Vapid,
  messages: { title: string; body?: string | null; url?: string | null }[],
): Promise<{ sent: number; expired: string[] }> {
  const expired = new Set<string>();
  let sent = 0;
  for (const msg of messages) {
    for (const sub of subs) {
      if (expired.has(sub.endpoint)) continue;
      try {
        await sendNotification(sub, JSON.stringify(msg), {
          TTL: 60 * 60 * 24,
          urgency: "high",
          vapidDetails: { subject: VAPID_SUBJECT, publicKey: vapid.public_key, privateKey: vapid.private_key },
        });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) expired.add(sub.endpoint);
        else console.error("push error", code, (e as Error).message);
      }
    }
  }
  return { sent, expired: [...expired] };
}
