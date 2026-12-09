"use client";
import { useEffect, useState } from "react";
import { Card, PageTitle } from "@/components/ui";
import { EventList } from "@/components/EventList";
import { supabase } from "@/lib/supabase";
import { refreshEvents, useEvents, type AgendaEvent } from "@/lib/data";

type Mail = { id: string; subject: string; summary: string; category: string; course: string | null; received_at: string };

export default function AgendaPage() {
  const { events } = useEvents();
  const [mails, setMails] = useState<Mail[]>([]);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<AgendaEvent["type"]>("odev");
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const since = new Date(Date.now() - 14 * 86400000).toISOString();
    supabase()
      .from("emails")
      .select("id,subject,summary,category,course,received_at")
      .eq("is_critical", true)
      .gte("received_at", since)
      .order("received_at", { ascending: false })
      .limit(20)
      .then(({ data }) => setMails((data as Mail[]) ?? []));
  }, [events.length]);

  async function add() {
    if (!title.trim() || !when) return;
    setBusy(true);
    const { data: u } = await supabase().auth.getUser();
    const { data } = await supabase()
      .from("agenda_events")
      .insert({ user_id: u.user!.id, title: title.trim(), type, starts_at: new Date(when).toISOString() })
      .select("id")
      .single();
    if (data) await supabase().rpc("add_event_reminders", { p_event: data.id });
    setTitle("");
    setWhen("");
    setBusy(false);
    await refreshEvents();
  }

  return (
    <>
      <PageTitle sub="Okul">Ajanda</PageTitle>
      <Card>
        <h2 className="mb-1 font-semibold">Yaklaşanlar</h2>
        <EventList events={events} />
      </Card>

      <Card className="space-y-2">
        <h2 className="font-semibold">Elle ekle</h2>
        <input
          value={title} onChange={(e) => setTitle(e.target.value)} placeholder="örn. Fizik vizesi"
          className="w-full rounded-xl border border-line bg-bg px-3 py-2 outline-none focus:border-accent"
        />
        <div className="flex gap-2">
          <select
            value={type} onChange={(e) => setType(e.target.value as AgendaEvent["type"])}
            className="rounded-xl border border-line bg-bg px-3 py-2"
          >
            <option value="odev">Ödev</option>
            <option value="sinav">Sınav</option>
            <option value="antrenman">Antrenman</option>
            <option value="diger">Diğer</option>
          </select>
          <input
            type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2"
          />
        </div>
        <button onClick={add} disabled={busy || !title.trim() || !when} className="w-full rounded-xl bg-accent py-2.5 font-semibold text-white disabled:opacity-50">
          Ekle
        </button>
        <p className="text-xs text-muted">1 gün ve 3 saat önce hatırlatma gelir.</p>
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold">Son önemli okul mailleri</h2>
        {mails.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted">Henüz yok. Bağlantıyı Profil &gt; Okul maili bölümünden kurabilirsin.</p>
        ) : (
          <ul className="divide-y divide-line">
            {mails.map((m) => (
              <li key={m.id} className="py-2.5">
                <p className="text-xs text-muted">
                  {new Date(m.received_at).toLocaleDateString("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" })}
                  {m.course ? ` · ${m.course}` : ""}
                </p>
                <p className="font-medium">{m.subject}</p>
                <p className="text-sm text-muted">{m.summary}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
