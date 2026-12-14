"use client";
import { supabase } from "@/lib/supabase";
import { refreshWorkouts, useSelectedDate, type Workout } from "@/lib/data";

const INTENSITY: Record<string, string> = { hafif: "Hafif", orta: "Orta", yuksek: "Yüksek" };

export function WorkoutList({ workouts }: { workouts: Workout[] }) {
  const { isToday } = useSelectedDate();
  if (workouts.length === 0) {
    return <p className="py-6 text-center text-muted">{isToday ? "Bugün antrenman kaydı yok." : "Bu gün için antrenman kaydı yok."}</p>;
  }
  async function remove(id: string) {
    await supabase().from("workouts").delete().eq("id", id);
    await refreshWorkouts();
  }
  return (
    <ul className="divide-y divide-line">
      {workouts.map((w) => {
        const minutes = w.segments.reduce((a, s) => a + Number(s.duration_min), 0);
        return (
          <li key={w.id} className="py-3">
            <details>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase text-muted">
                    {minutes} dk · {w.intensity ? INTENSITY[w.intensity] : "?"} yoğunluk ({w.intensity_score}/10)
                  </p>
                  <p className="truncate font-medium">{w.raw_text}</p>
                </div>
                <p className="shrink-0 font-semibold tabular-nums">{Math.round(w.kcal_burned)} kcal</p>
              </summary>
              <div className="mt-3 space-y-2 rounded-xl bg-bg p-3 text-sm">
                {w.segments.map((s, i) => (
                  <div key={i} className="flex justify-between gap-2">
                    <span>{s.description} <span className="text-muted">({s.duration_min} dk, MET {s.met})</span></span>
                    <span className="tabular-nums text-muted">{Math.round(s.kcal)} kcal</span>
                  </div>
                ))}
                {w.notes && <p className="text-xs text-muted">{w.notes}</p>}
                <button onClick={() => remove(w.id)} className="text-sm font-medium text-[var(--fat)]">
                  Bu kaydı sil
                </button>
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
