"use client";
import { useState } from "react";
import { api } from "@/lib/supabase";
import { refreshWorkouts, useSelectedDate } from "@/lib/data";

export function WorkoutEntry() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { date } = useSelectedDate();

  async function submit() {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/workout", { text: text.trim(), date });
      setText("");
      await refreshWorkouts();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          placeholder="Ne yaptın? örn. 30 dk ağırlık, ardından 15 dk 8 eğim 4.5 hız yürüyüş"
          className="flex-1 resize-none rounded-2xl border border-line bg-bg px-4 py-2.5 outline-none focus:border-accent"
        />
        <button
          onClick={submit}
          disabled={busy || !text.trim()}
          className="h-11 shrink-0 rounded-full bg-accent px-4 font-semibold text-white disabled:opacity-40"
        >
          {busy ? "…" : "Ekle"}
        </button>
      </div>
      {busy && <p className="text-sm text-muted">Gemini yakılan kaloriyi hesaplıyor…</p>}
      {error && <p className="text-sm text-[var(--fat)]">{error}</p>}
    </div>
  );
}
