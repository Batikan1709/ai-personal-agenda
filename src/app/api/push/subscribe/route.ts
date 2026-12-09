import { isAllowedPushEndpoint } from "@/lib/push";
import { userFromRequest } from "@/lib/server";

/** iPhone'un bildirim adresini kaydeder. */
export async function POST(req: Request) {
  const auth = await userFromRequest(req);
  if (!auth) return Response.json({ error: "Giriş gerekli" }, { status: 401 });
  const { subscription, device } = (await req.json()) as {
    subscription?: { endpoint: string; keys: { p256dh: string; auth: string } };
    device?: string;
  };
  if (
    !subscription?.endpoint || !subscription.keys ||
    typeof subscription.keys.p256dh !== "string" || typeof subscription.keys.auth !== "string" ||
    !isAllowedPushEndpoint(subscription.endpoint)
  ) {
    return Response.json({ error: "Geçersiz abonelik" }, { status: 400 });
  }
  const { error } = await auth.db.from("push_subscriptions").upsert(
    {
      user_id: auth.user.id, endpoint: subscription.endpoint,
      keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
      device_name: typeof device === "string" ? device.slice(0, 100) : null,
    },
    { onConflict: "endpoint" },
  );
  if (error) return Response.json({ error: "Kaydedilemedi" }, { status: 500 });
  return Response.json({ ok: true });
}
