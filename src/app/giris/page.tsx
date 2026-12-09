"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

/** E-posta + şifre ile giriş. (iPhone'da ana ekran uygulaması e-posta bağlantılarını Safari'de açtığı için bağlantıyla giriş kullanmıyoruz.) */
export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"giris" | "kayit">("giris");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const creds = { email: email.trim(), password };
    const { data, error } =
      mode === "giris"
        ? await supabase().auth.signInWithPassword(creds)
        : await supabase().auth.signUp(creds);
    setBusy(false);
    if (error) {
      setError(
        error.message.includes("Invalid login")
          ? "E-posta veya şifre hatalı."
          : error.message.includes("Signups not allowed")
            ? "Yeni hesap açma kapalı."
            : error.message,
      );
      return;
    }
    if (!data.session) {
      setError("Hesap oluştu. E-postana gelen onay bağlantısına tıkla, sonra giriş yap.");
      setMode("giris");
      return;
    }
    router.replace("/");
  }

  return (
    <main className="safe-top mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h1 className="text-3xl font-bold">Ajanda</h1>
        <p className="text-muted">{mode === "giris" ? "Hesabına giriş yap." : "İlk kez kullanıyorsan hesabını oluştur."}</p>
        <input
          type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)}
          placeholder="E-posta"
          className="rounded-2xl border border-line bg-card px-4 py-3 outline-none focus:border-accent"
        />
        <input
          type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "giris" ? "current-password" : "new-password"}
          placeholder="Şifre (en az 8 karakter)"
          className="rounded-2xl border border-line bg-card px-4 py-3 outline-none focus:border-accent"
        />
        <button
          type="submit" disabled={busy}
          className="rounded-2xl bg-accent py-3.5 font-semibold text-white disabled:opacity-40"
        >
          {busy ? "…" : mode === "giris" ? "Giriş yap" : "Hesap oluştur"}
        </button>
        <button
          type="button" onClick={() => { setMode(mode === "giris" ? "kayit" : "giris"); setError(null); }}
          className="text-sm text-muted"
        >
          {mode === "giris" ? "Hesabın yok mu? Oluştur" : "Zaten hesabın var mı? Giriş yap"}
        </button>
        {error && <p className="text-sm text-[var(--fat)]">{error}</p>}
      </form>
    </main>
  );
}
