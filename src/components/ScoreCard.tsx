"use client";
import { useState } from "react";
import { api } from "@/lib/supabase";
import { setSummaryLocal, useSelectedDate, type DailySummary } from "@/lib/data";
import { Card, Ring } from "./ui";

function scoreColor(s: number) {
  if (s >= 80) return "var(--protein)";
  if (s >= 60) return "var(--kcal)";
  return "var(--fat)";
}

export function ScoreCard({ summary }: { summary: DailySummary | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { date, isToday } = useSelectedDate();

  async function calculate() {
    setBusy(true);
    setError(null);
    try {
      const { summary } = await api<{ summary: DailySummary }>("/api/score", { date });
      if (summary.log_date === date) setSummaryLocal(summary);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const updated = summary
    ? new Date(summary.updated_at).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" })
    : null;

  return (
    <Card>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{isToday ? "Günlük Performans Skoru" : "O günün skoru"}</h2>
        <button onClick={calculate} disabled={busy} className="rounded-full bg-line px-3 py-1 text-sm font-medium disabled:opacity-50">
          {busy ? "Hesaplanıyor…" : summary ? "Güncelle" : "Hesapla"}
        </button>
      </div>
      {summary ? (
        <div className="mt-3 flex items-start gap-4">
          <Ring value={summary.score} target={100} color={scoreColor(summary.score)} size={92} stroke={10}>
            <span className="text-2xl font-bold tabular-nums">{summary.score}</span>
          </Ring>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-semibold">{summary.headline}</p>
            <ul className="space-y-1 text-sm">
              {(summary.feedback ?? []).map((f, i) => <li key={i}>• {f}</li>)}
            </ul>
            <p className="text-xs text-muted">
              Kalori {summary.breakdown.calorie}/40 · Makro {summary.breakdown.macro}/35 · Antrenman {summary.breakdown.training}/25 · {updated}
            </p>
          </div>
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted">Gün içinde istediğin zaman hesaplat; beslenme ve antrenmanına göre 0-100 arası puan ve öneri verir.</p>
      )}
      {error && <p className="mt-2 text-sm text-[var(--fat)]">{error}</p>}
    </Card>
  );
}
