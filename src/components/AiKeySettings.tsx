"use client";
import { useEffect, useState } from "react";
import { api, supabase } from "@/lib/supabase";

type Status = { owner: boolean; saved: boolean };

/** Arkadaşlar kendi ücretsiz Gemini anahtarını girer; anahtar kaydedildikten sonra ekranda bir daha gösterilmez. */
export function AiKeySettings() {
  const [status, setStatus] = useState<Status | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    supabase().auth.getSession().then(async ({ data }) => {
      const res = await fetch("/api/ai-key", { headers: { Authorization: `Bearer ${data.session?.access_token}` } });
      if (res.ok) setStatus(await res.json());
    });
  }, []);

  async function save(value: string | null) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ saved: boolean }>("/api/ai-key", { key: value });
      setStatus((s) => (s ? { ...s, saved: r.saved } : s));
      setKey("");
      setMsg({ ok: true, text: r.saved ? "Anahtar çalışıyor ve kaydedildi." : "Anahtar silindi." });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  if (!status) return null;
  if (status.owner) {
    return (
      <section className="space-y-1 rounded-2xl bg-card p-4">
        <h2 className="font-semibold">Gemini anahtarı</h2>
        <p className="text-sm text-muted">Sen uygulamanın sahibisin; yapay zeka senin sunucudaki anahtarınla çalışıyor. Arkadaşların kendi anahtarlarını kullanır.</p>
      </section>
    );
  }
  return (
    <section className="space-y-3 rounded-2xl bg-card p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">Gemini anahtarım</h2>
        <span className={`text-xs font-semibold ${status.saved ? "text-[var(--protein)]" : "text-[var(--fat)]"}`}>
          {status.saved ? "Kayıtlı ✓" : "Girilmedi"}
        </span>
      </div>
      <p className="text-sm text-muted">
        Yemek analizi, diyet planı, antrenman ve mail özellikleri senin kendi ücretsiz Gemini anahtarınla çalışır.
      </p>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li><a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="font-medium text-accent">aistudio.google.com/apikey</a> adresini aç ve Google hesabınla gir.</li>
        <li>&ldquo;Create API key&rdquo; de, oluşan anahtarı kopyala.</li>
        <li>Aşağıya yapıştırıp Kaydet&apos;e bas.</li>
      </ol>
      <p className="text-xs text-muted">
        Ücretsiz kalması için o hesapta faturalandırmayı (billing) açma. Anahtarın sadece senin hesabına bağlıdır, diğer kullanıcılar göremez.
      </p>
      <div className="flex gap-2">
        <input
          type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)}
          placeholder={status.saved ? "Yeni anahtarla değiştir" : "AIza…"}
          className="h-11 min-w-0 flex-1 rounded-2xl border border-line bg-bg px-4 outline-none focus:border-accent"
        />
        <button onClick={() => save(key)} disabled={busy || key.trim().length < 20} className="h-11 shrink-0 rounded-full bg-accent px-4 font-semibold text-white disabled:opacity-40">
          {busy ? "…" : "Kaydet"}
        </button>
      </div>
      {msg && <p className={`text-sm ${msg.ok ? "text-[var(--protein)]" : "text-[var(--fat)]"}`}>{msg.text}</p>}
      {status.saved && (
        <button onClick={() => save(null)} disabled={busy} className="text-sm font-medium text-[var(--fat)]">Anahtarımı sil</button>
      )}
    </section>
  );
}
