"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<"yukleniyor" | "hazir" | "izinsiz">("yukleniyor");

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
    supabase().auth.getSession().then(async ({ data }) => {
      if (!data.session) return router.replace("/giris");
      const { data: member, error } = await supabase().rpc("is_member");
      // Liste henüz kurulmamışsa (eski veritabanı) kimseyi dışarıda bırakma.
      setState(error || member === true ? "hazir" : "izinsiz");
    });
    const { data: sub } = supabase().auth.onAuthStateChange((_e, session) => {
      if (!session) router.replace("/giris");
    });
    return () => sub.subscription.unsubscribe();
  }, [router]);

  if (state === "yukleniyor") {
    return <div className="flex min-h-dvh items-center justify-center text-muted">Yükleniyor…</div>;
  }
  if (state === "izinsiz") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-lg font-semibold">Bu uygulamaya henüz erişimin yok</p>
        <p className="text-sm text-muted">Uygulamayı seninle paylaşan kişiden, e-postanı arkadaş listesine eklemesini iste. Sonra tekrar giriş yap.</p>
        <button onClick={() => supabase().auth.signOut()} className="rounded-full bg-line px-5 py-2 font-semibold">Çıkış yap</button>
      </div>
    );
  }
  return <>{children}</>;
}
