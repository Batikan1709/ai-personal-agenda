import { generateVAPIDKeys } from "@/lib/push";
import { userFromRequest } from "@/lib/server";

/** Bu kullanıcının bildirim imza anahtarının herkese açık kısmını verir; yoksa oluşturur. */
export async function POST(req: Request) {
  const auth = await userFromRequest(req);
  if (!auth) return Response.json({ error: "Giriş gerekli" }, { status: 401 });
  const { data } = await auth.db.from("push_keys").select("public_key").maybeSingle();
  if (data) return Response.json({ publicKey: data.public_key });
  const keys = generateVAPIDKeys();
  const { error } = await auth.db
    .from("push_keys")
    .insert({ user_id: auth.user.id, public_key: keys.publicKey, private_key: keys.privateKey });
  if (error) return Response.json({ error: "Anahtar oluşturulamadı" }, { status: 500 });
  return Response.json({ publicKey: keys.publicKey });
}
