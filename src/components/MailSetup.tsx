"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { refreshProfile, useProfile } from "@/lib/data";
import { Card } from "./ui";

function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function scriptCode(token: string, school: string, origin: string) {
  return `// Ajanda - okul maili köprüsü. Bu kodu değiştirmeden yapıştır.
const AJANDA_URL = '${origin}/api/ingest';
const TOKEN = '${token}';
const OKUL_ADRESI = '${school}';
const OKUL_ALANI = '${school.split("@")[1] ?? ""}';

// 1) Önce bunu bir kez çalıştır: her dakika çalışacak zamanlayıcıyı kurar.
function kurulum() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('kontrol').timeBased().everyMinutes(1).create();
  kontrol();
}

// 2) Her dakika: yeni okul maillerini gönderir ve zamanı gelen hatırlatmaları tetikler.
function kontrol() {
  var etiket = GmailApp.getUserLabelByName('Ajanda') || GmailApp.createLabel('Ajanda');
  // Okul adresine gelenler + okul alan adından gelen/okul listelerine gidenler (ders listeleri, Moodle vb.)
  var sorgu = '{to:' + OKUL_ADRESI + ' from:' + OKUL_ALANI + ' to:' + OKUL_ALANI + ' cc:' + OKUL_ALANI + '}';
  var konular = GmailApp.search(sorgu + ' -label:Ajanda newer_than:3d', 0, 10);
  var mesajlar = [];
  konular.forEach(function (k) {
    k.getMessages().forEach(function (m) {
      mesajlar.push({ id: m.getId(), from: m.getFrom(), subject: m.getSubject(),
                      date: m.getDate().toISOString(), body: m.getPlainBody().slice(0, 4000) });
    });
  });
  var cevap = UrlFetchApp.fetch(AJANDA_URL, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ token: TOKEN, messages: mesajlar.slice(0, 15) })
  });
  if (cevap.getResponseCode() !== 200) { console.log(cevap.getContentText()); return; }
  var islenen = JSON.parse(cevap.getContentText()).processed || [];
  konular.forEach(function (k) {
    var hepsi = k.getMessages().every(function (m) { return islenen.indexOf(m.getId()) >= 0; });
    if (hepsi) k.addLabel(etiket);
  });
}
`;
}

export function MailSetup() {
  const { profile } = useProfile();
  const [school, setSchool] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const schoolValue = school ?? profile?.school_email ?? "";
  const ready = !!profile?.ingest_token && !!profile?.school_email;

  async function save(regenerate: boolean) {
    setBusy(true);
    setError(null);
    try {
      const { data } = await supabase().auth.getUser();
      if (!data.user) return;
      const token = regenerate || !profile?.ingest_token ? newToken() : profile.ingest_token;
      const { error } = await supabase()
        .from("profile")
        .update({ school_email: schoolValue.trim().toLowerCase(), ingest_token: token })
        .eq("user_id", data.user.id);
      if (error) throw error;
      await refreshProfile();
      setSchool(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!profile?.ingest_token || !profile.school_email) return;
    await navigator.clipboard.writeText(scriptCode(profile.ingest_token, profile.school_email, window.location.origin));
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  if (!profile) return null;

  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Okul maili bağlantısı</h2>
      <p className="text-sm text-muted">
        Okul mailin Gmail&apos;e yönleniyor. Gmail&apos;deki küçük bir otomasyon yeni okul maillerini buraya gönderir; önemli olanlar ajandana
        eklenir ve bildirim gelir.
      </p>
      <label className="block">
        <span className="text-xs text-muted">Okul e-posta adresin</span>
        <input
          type="email" value={schoolValue} onChange={(e) => setSchool(e.target.value)} placeholder="ad.soyad@okul.edu.tr"
          className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 outline-none focus:border-accent"
        />
      </label>
      <button
        onClick={() => save(false)} disabled={busy || !schoolValue.includes("@")}
        className="w-full rounded-xl bg-accent py-3 font-semibold text-white disabled:opacity-50"
      >
        {ready ? "Adresi güncelle" : "Bağlantı kodunu oluştur"}
      </button>
      {ready && (
        <div className="space-y-2">
          <button onClick={copy} className="w-full rounded-xl bg-line py-3 font-semibold">
            {copied ? "Kopyalandı ✓" : "Gmail otomasyon kodunu kopyala"}
          </button>
          <button onClick={() => save(true)} disabled={busy} className="w-full text-sm text-muted">
            Anahtarı yenile (eski kod çalışmayı bırakır)
          </button>
        </div>
      )}
      {error && <p className="text-sm text-[var(--fat)]">{error}</p>}
    </Card>
  );
}
