import { pushAll } from "@/lib/push";
import { userFromRequest } from "@/lib/server";

/** Kayıtlı cihazlara deneme bildirimi gönderir. */
export async function POST(req: Request) {
  const auth = await userFromRequest(req);
  if (!auth) return Response.json({ error: "Giriş gerekli" }, { status: 401 });
  const [{ data: subs }, { data: vapid }] = await Promise.all([
    auth.db.from("push_subscriptions").select("endpoint,keys"),
    auth.db.from("push_keys").select("public_key,private_key").maybeSingle(),
  ]);
  if (!subs?.length || !vapid) return Response.json({ error: "Önce bildirimleri aç" }, { status: 400 });
  const r = await pushAll(subs, vapid, [{ title: "Ajanda", body: "Bildirimler çalışıyor ✓", url: "/" }]);
  for (const endpoint of r.expired) await auth.db.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (!r.sent) return Response.json({ error: "Bildirim gönderilemedi, bildirimleri yeniden aç" }, { status: 500 });
  return Response.json({ sent: r.sent });
}
