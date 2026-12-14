"use client";
import { supabase } from "@/lib/supabase";
import { MEAL_LABEL, useSelectedDate, type FoodLog } from "@/lib/data";

export function FoodList({ logs, onChange }: { logs: FoodLog[]; onChange: () => void }) {
  const { isToday } = useSelectedDate();
  if (logs.length === 0) {
    return <p className="py-6 text-center text-muted">{isToday ? "Bugün henüz bir şey kaydetmedin." : "Bu gün için kayıt yok."}</p>;
  }
  async function remove(id: string) {
    await supabase().from("food_logs").delete().eq("id", id);
    onChange();
  }
  return (
    <ul className="divide-y divide-line">
      {logs.map((l) => (
        <li key={l.id} className="py-3">
          <details>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase text-muted">
                  {MEAL_LABEL[l.meal_type]} ·{" "}
                  {new Date(l.eaten_at).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" })}
                  {l.source === "foto" && " · 📷"}
                </p>
                <p className="truncate font-medium">{l.items.map((i) => i.name).join(", ")}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-semibold tabular-nums">{Math.round(l.kcal)} kcal</p>
                <p className="text-xs text-muted tabular-nums">
                  P {Math.round(l.protein_g)} · K {Math.round(l.carb_g)} · Y {Math.round(l.fat_g)}
                </p>
              </div>
            </summary>
            <div className="mt-3 space-y-2 rounded-xl bg-bg p-3 text-sm">
              {l.items.map((i, k) => (
                <div key={k} className="flex justify-between gap-2">
                  <span>{i.name} <span className="text-muted">({Math.round(i.amount_g)} g)</span></span>
                  <span className="tabular-nums text-muted">{Math.round(i.kcal)} kcal</span>
                </div>
              ))}
              {!!l.assumptions?.length && (
                <p className="text-xs text-muted">Varsayım: {l.assumptions.join("; ")}</p>
              )}
              <button onClick={() => remove(l.id)} className="text-sm font-medium text-[var(--fat)]">
                Bu kaydı sil
              </button>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
