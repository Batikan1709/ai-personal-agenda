"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/supabase";
import { Card } from "./ui";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "kontrol" | "desteklenmiyor" | "anaekran" | "kapali" | "acik" | "engelli";

export function PushSettings() {
  const [state, setState] = useState<State>("kontrol");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setState(standalone ? "desteklenmiyor" : "anaekran");
        return;
      }
      if (Notification.permission === "denied") return setState("engelli");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "acik" : "kapali");
    })();
  }, []);

  async function enable() {
    setBusy(true);
    setMsg(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState("engelli");
        return;
      }
      const { publicKey } = await api<{ publicKey: string }>("/api/push/key", {});
      const reg = await navigator.serviceWorker.ready;
      const old = await reg.pushManager.getSubscription();
      if (old) await old.unsubscribe();
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      await api("/api/push/subscribe", { subscription: sub.toJSON(), device: navigator.userAgent.includes("iPhone") ? "iPhone" : "Tarayıcı" });
      setState("acik");
      setMsg("Bildirimler açıldı.");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/push/test", {});
      setMsg("Deneme bildirimi gönderildi.");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Bildirimler</h2>
      {state === "anaekran" && (
        <p className="text-sm text-muted">Bildirimler için uygulamayı Safari&apos;den ana ekrana ekleyip oradan açman gerekiyor.</p>
      )}
      {state === "desteklenmiyor" && <p className="text-sm text-muted">Bu cihaz bildirimleri desteklemiyor (iOS 16.4 veya üstü gerekir).</p>}
      {state === "engelli" && (
        <p className="text-sm text-muted">Bildirim izni kapalı. iPhone Ayarlar &gt; Bildirimler &gt; Ajanda&apos;dan açabilirsin.</p>
      )}
      {state === "kapali" && (
        <button onClick={enable} disabled={busy} className="w-full rounded-xl bg-accent py-3 font-semibold text-white disabled:opacity-50">
          {busy ? "…" : "Bildirimleri aç"}
        </button>
      )}
      {state === "acik" && (
        <div className="flex gap-2">
          <span className="flex-1 self-center text-sm">Bu cihazda açık ✓</span>
          <button onClick={test} disabled={busy} className="rounded-full bg-line px-3 py-1.5 text-sm font-medium disabled:opacity-50">
            Deneme gönder
          </button>
          <button onClick={enable} disabled={busy} className="rounded-full bg-line px-3 py-1.5 text-sm font-medium disabled:opacity-50">
            Yenile
          </button>
        </div>
      )}
      {msg && <p className="text-sm text-muted">{msg}</p>}
    </Card>
  );
}
