"use client";
import { useState } from "react";
import { api } from "@/lib/supabase";
import { MEAL_LABEL, refreshLogs, refreshPantry, refreshPlans, usePlans, type MealPlan } from "@/lib/data";

export function DietPlan() {
  const { plans, loading } = usePlans();
  const [wishes, setWishes] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const generate = () =>
    run("plan", async () => {
      const r = await api<{ note: string }>("/api/plan", { wishes });
      setNote(r.note);
      await refreshPlans();
    });
  const substitute = (planId: string, index: number) =>
    run(`${planId}:${index}`, async () => {
      const r = await api<{ note: string }>("/api/plan/substitute", { planId, index });
      setNote(r.note);
      await Promise.all([refreshPlans(), refreshPantry()]);
    });
  const eat = (planId: string) =>
    run(`eat:${planId}`, async () => {
      await api("/api/plan/eat", { planId });
      await Promise.all([refreshPlans(), refreshLogs()]);
    });

  const total = plans.filter((p) => p.status !== "yendi").reduce((a, p) => a + Number(p.macros.kcal), 0);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Bugünkü hedefinden yediklerin ve antrenmanın hesaba katılır; kalan öğünler kilerdeki malzemelerle planlanır.
      </p>
      <div className="flex items-end gap-2">
        <input
          value={wishes} onChange={(e) => setWishes(e.target.value)} placeholder="İsteğin var mı? (isteğe bağlı)"
          className="h-11 min-w-0 flex-1 rounded-2xl border border-line bg-bg px-4 outline-none focus:border-accent"
        />
        <button onClick={generate} disabled={busy !== null} className="h-11 shrink-0 rounded-full bg-accent px-4 font-semibold text-white disabled:opacity-40">
          {busy === "plan" ? "…" : plans.length ? "Yenile" : "Planla"}
        </button>
      </div>
      {busy === "plan" && <p className="text-sm text-muted">Gemini planı hazırlıyor, 10-20 saniye sürebilir…</p>}
      {busy?.includes(":") && !busy.startsWith("eat:") && <p className="text-sm text-muted">Makroları koruyarak değiştiriliyor…</p>}
      {error && <p className="text-sm text-[var(--fat)]">{error}</p>}
      {note && <p className="rounded-xl bg-bg p-3 text-sm">{note}</p>}

      {!loading && plans.length > 0 && (
        <>
          <ul className="space-y-3">
            {plans.map((p) => <Meal key={p.id} plan={p} busy={busy} onSub={substitute} onEat={eat} />)}
          </ul>
          {total > 0 && <p className="text-right text-sm text-muted tabular-nums">Kalan plan: {Math.round(total)} kcal</p>}
        </>
      )}
    </div>
  );
}

function Meal({ plan, busy, onSub, onEat }: {
  plan: MealPlan; busy: string | null; onSub: (id: string, i: number) => void; onEat: (id: string) => void;
}) {
  const m = plan.macros;
  const eaten = plan.status === "yendi";
  return (
    <li className={`rounded-xl border border-line p-3 ${eaten ? "opacity-60" : ""}`}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-medium uppercase text-muted">
          {MEAL_LABEL[plan.meal_type]}{plan.status === "degisti" ? " · değiştirildi" : ""}{eaten ? " · yendi ✓" : ""}
        </p>
        <p className="text-sm font-semibold tabular-nums">{Math.round(m.kcal)} kcal</p>
      </div>
      <p className="font-semibold">{plan.title}</p>
      <p className="text-xs text-muted tabular-nums">P {Math.round(m.protein_g)} · K {Math.round(m.carb_g)} · Y {Math.round(m.fat_g)} g</p>
      <ul className="mt-2 space-y-1 text-sm">
        {plan.ingredients.map((ing, i) => (
          <li key={i} className="flex items-center justify-between gap-2">
            <span className="min-w-0">
              {ing.name} <span className="text-muted">{Math.round(ing.amount_g)} g</span>
              {!ing.in_pantry && <span className="ml-1 rounded bg-[var(--kcal)]/15 px-1 text-[10px] font-semibold text-[var(--kcal)]">alınacak</span>}
            </span>
            {!eaten && (
              <button onClick={() => onSub(plan.id, i)} disabled={busy !== null} className="shrink-0 text-xs font-medium text-accent disabled:opacity-40">
                {busy === `${plan.id}:${i}` ? "…" : "Evde yok"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {m.recipe && <p className="mt-2 text-xs text-muted">{m.recipe}</p>}
      {!eaten && (
        <button onClick={() => onEat(plan.id)} disabled={busy !== null} className="mt-3 w-full rounded-full bg-line py-2 text-sm font-semibold disabled:opacity-40">
          {busy === `eat:${plan.id}` ? "…" : "Yedim, günlüğe ekle"}
        </button>
      )}
    </li>
  );
}
