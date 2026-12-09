"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Member = { email: string; is_owner: boolean };

/** Sadece uygulamanın sahibine görünür: arkadaş e-postalarını ekleyip çıkarır. */
export function Members() {
  const [owner, setOwner] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase().from("app_members").select("email,is_owner").order("added_at");
    setMembers((data as Member[]) ?? []);
  }, []);

  useEffect(() => {
    supabase().rpc("is_owner").then(({ data }) => {
      if (data === true) {
        setOwner(true);
        load();
      }
    });
  }, [load]);

  async function add() {
    const e = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return setError("Geçerli bir e-posta yaz");
    const { error } = await supabase().from("app_members").insert({ email: e });
    if (error) return setError(error.code === "23505" ? "Bu kişi zaten listede" : "Eklenemedi");
    setError(null);
    setEmail("");
    load();
  }
  async function remove(e: string) {
    await supabase().from("app_members").delete().eq("email", e);
    load();
  }

  if (!owner) return null;
  const link = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <section className="space-y-3 rounded-2xl bg-card p-4">
      <h2 className="font-semibold">Arkadaşlarınla paylaş</h2>
      <p className="text-sm text-muted">
        E-postasını eklediğin kişiler {link} adresinden aynı e-postayla kayıt olup uygulamayı kullanabilir. Herkesin verisi ayrıdır.
      </p>
      <div className="flex gap-2">
        <input
          type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="arkadas@gmail.com"
          className="h-11 min-w-0 flex-1 rounded-2xl border border-line bg-bg px-4 outline-none focus:border-accent"
        />
        <button onClick={add} className="h-11 shrink-0 rounded-full bg-accent px-4 font-semibold text-white">Ekle</button>
      </div>
      {error && <p className="text-sm text-[var(--fat)]">{error}</p>}
      <ul className="divide-y divide-line text-sm">
        {members.map((m) => (
          <li key={m.email} className="flex items-center justify-between py-2">
            <span className="truncate">{m.email}{m.is_owner ? " (sen)" : ""}</span>
            {!m.is_owner && <button onClick={() => remove(m.email)} className="text-[var(--fat)]">Çıkar</button>}
          </li>
        ))}
      </ul>
      {members.length > 1 && (
        <button
          onClick={() => navigator.share?.({ title: "Ajanda", text: "Beslenme ve ajanda uygulamamı dene:", url: link }) ?? navigator.clipboard.writeText(link)}
          className="w-full rounded-full bg-line py-2 text-sm font-semibold"
        >
          Linki paylaş
        </button>
      )}
    </section>
  );
}
