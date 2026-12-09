"use client";
import { supabase } from "@/lib/supabase";
import { EVENT_LABEL, refreshEvents, type AgendaEvent } from "@/lib/data";

const TYPE_COLOR: Record<AgendaEvent["type"], string> = {
  odev: "var(--carb)", sinav: "var(--fat)", iptal: "var(--muted)", duyuru: "var(--kcal)",
  antrenman: "var(--protein)", diger: "var(--muted)",
};

export function relativeDay(iso: string) {
  const fmt = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(d);
  const day = fmt(new Date(iso));
  const today = fmt(new Date());
  const tomorrow = fmt(new Date(Date.now() + 86400000));
  if (day === today) return "Bugün";
  if (day === tomorrow) return "Yarın";
  return new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
}

function time(e: AgendaEvent) {
  if (e.all_day) return "Tüm gün";
  return new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" }).format(new Date(e.starts_at));
}

export function EventList({ events, compact = false }: { events: AgendaEvent[]; compact?: boolean }) {
  async function done(id: string) {
    await supabase().from("agenda_events").update({ done: true }).eq("id", id);
    await supabase().from("notifications").delete().eq("event_id", id).eq("sent", false);
    await refreshEvents();
  }
  if (!events.length) return <p className="py-4 text-center text-sm text-muted">Yaklaşan bir şey yok.</p>;
  return (
    <ul className="divide-y divide-line">
      {events.map((e) => (
        <li key={e.id} className="flex items-center gap-3 py-2.5">
          <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: TYPE_COLOR[e.type] }} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{e.title}</p>
            <p className="text-xs text-muted">
              {relativeDay(e.starts_at)} · {time(e)} · {EVENT_LABEL[e.type]}
              {e.course ? ` · ${e.course}` : ""}
              {e.source_email ? " · ✉︎" : ""}
            </p>
          </div>
          {!compact && (
            <button onClick={() => done(e.id)} className="shrink-0 rounded-full bg-line px-3 py-1 text-sm" aria-label="Tamamlandı">
              ✓
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
