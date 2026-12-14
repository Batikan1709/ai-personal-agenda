"use client";
import { useId, useState } from "react";
import { api } from "@/lib/supabase";
import { MEAL_LABEL, refreshLogs, refreshPantry, refreshPlans, usePlans, type MealPlan } from "@/lib/data";

/** Eski (tarifsiz) kayıtlarda adım listesi yok: "recipe" cümlesini tek adım say. */
function stepsOf(m: MealPlan["macros"] | null | undefined): string[] {
  if (Array.isArray(m?.steps) && m.steps.length) return m.steps.map(String);
  return m?.recipe ? [String(m.recipe)] : [];
}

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
    run(`sub:${planId}:${index}`, async () => {
      const r = await api<{ note: string }>("/api/plan/substitute", { planId, index });
      setNote(r.note);
      await Promise.all([refreshPlans(), refreshPantry()]);
    });
  const alternate = (planId: string) =>
    run(`alt:${planId}`, async () => {
      const r = await api<{ note: string }>("/api/plan/alternate", { planId });
      setNote(r.note);
      await refreshPlans();
    });
  const eat = (planId: string) =>
    run(`eat:${planId}`, async () => {
      await api("/api/plan/eat", { planId });
      await Promise.all([refreshPlans(), refreshLogs()]);
    });

  const total = plans.filter((p) => p.status !== "yendi").reduce((a, p) => a + (Number(p.macros?.kcal) || 0), 0);
  const status =
    busy === "plan" ? "Gemini tarifli planı hazırlıyor, 10-20 saniye sürebilir…"
    : busy?.startsWith("sub:") ? "Makroları koruyarak malzeme değiştiriliyor…"
    : busy?.startsWith("alt:") ? "Aynı hedefe uyan başka bir tarif aranıyor…"
    : null;

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Bugünkü hedefinden yediklerin ve antrenmanın hesaba katılır; kalan öğünler kilerdeki malzemelerle tarifli planlanır.
      </p>
      <div className="flex items-end gap-2">
        <input
          value={wishes} onChange={(e) => setWishes(e.target.value)} placeholder="İsteğin var mı? (isteğe bağlı)" maxLength={2000}
          className="h-11 min-w-0 flex-1 rounded-2xl border border-line bg-bg px-4 text-base outline-none focus:border-accent"
        />
        <button onClick={generate} disabled={busy !== null} className="h-11 shrink-0 rounded-full bg-accent px-4 font-semibold text-white disabled:opacity-40">
          {busy === "plan" ? "…" : plans.length ? "Yenile" : "Planla"}
        </button>
      </div>
      {status && <p className="text-sm text-muted" aria-live="polite">{status}</p>}
      {error && <p className="text-sm text-[var(--fat)]">{error}</p>}
      {note && <p className="rounded-xl bg-bg p-3 text-sm">{note}</p>}

      {!loading && plans.length > 0 && (
        <>
          <ul className="space-y-3">
            {plans.map((p) => <Meal key={p.id} plan={p} busy={busy} onSub={substitute} onAlt={alternate} onEat={eat} />)}
          </ul>
          {total > 0 && <p className="text-right text-sm text-muted tabular-nums">Kalan plan: {Math.round(total)} kcal</p>}
        </>
      )}
    </div>
  );
}

function Meal({ plan, busy, onSub, onAlt, onEat }: {
  plan: MealPlan; busy: string | null;
  onSub: (id: string, i: number) => void; onAlt: (id: string) => void; onEat: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const panelId = useId();
  const m = plan.macros ?? { kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0 };
  const ingredients = Array.isArray(plan.ingredients) ? plan.ingredients : [];
  const steps = stepsOf(m);
  const prep = Number(m.prep_minutes) || 0;
  const eaten = plan.status === "yendi";
  const locked = busy !== null;
  const altBusy = busy === `alt:${plan.id}`;

  return (
    <li className={`overflow-hidden rounded-2xl border border-line ${eaten ? "opacity-60" : ""} ${altBusy ? "animate-pulse" : ""}`}>
      {/* Kapalı görünüm: öğün, tarif adı, süre, kalori ve makrolar. Dokununca açılır. */}
      <button
        type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={panelId}
        className="block w-full p-3 text-left active:bg-bg"
      >
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-xs font-medium uppercase text-muted">
            {MEAL_LABEL[plan.meal_type] ?? plan.meal_type}{plan.status === "degisti" ? " · değiştirildi" : ""}{eaten ? " · yendi ✓" : ""}
          </p>
          <p className="text-sm font-semibold tabular-nums">{Math.round(Number(m.kcal) || 0)} kcal</p>
        </div>
        <p className="mt-0.5 font-semibold leading-snug">{plan.title || "Öğün"}</p>
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted tabular-nums">
          <span>
            {prep > 0 && <>⏱ {prep} dk · </>}
            P {Math.round(Number(m.protein_g) || 0)} · K {Math.round(Number(m.carb_g) || 0)} · Y {Math.round(Number(m.fat_g) || 0)} g
          </span>
          <span className="shrink-0 font-medium text-accent">
            {open ? "Kapat" : "Tarifi gör"}
            <span aria-hidden className={`ml-1 inline-block transition-transform duration-200 ${open ? "rotate-180" : ""}`}>▾</span>
          </span>
        </div>
      </button>

      {/* Açık görünüm: grid-rows geçişiyle yükseklik akıcı şekilde açılır. */}
      <div
        id={panelId}
        className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="min-h-0 overflow-hidden" inert={!open}>
          <div className="space-y-3 border-t border-line px-3 pb-3 pt-3">
            <section>
              <div className="mb-1 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase text-muted">Malzemeler</h3>
                {editing && !eaten && <span className="text-xs text-muted">Evde olmayana dokun</span>}
              </div>
              <ul className="space-y-1 text-sm">
                {ingredients.map((ing, i) => (
                  <li key={i} className="flex min-h-8 items-center justify-between gap-2">
                    <span className="min-w-0">
                      {ing.name} <span className="text-muted tabular-nums">{Math.round(Number(ing.amount_g) || 0)} g</span>
                      {!ing.in_pantry && <span className="ml-1 rounded bg-[var(--kcal)]/15 px-1 text-[10px] font-semibold text-[var(--kcal)]">alınacak</span>}
                    </span>
                    {editing && !eaten && (
                      <button
                        onClick={() => onSub(plan.id, i)} disabled={locked}
                        className="h-8 shrink-0 rounded-full border border-line px-3 text-xs font-medium text-accent disabled:opacity-40"
                      >
                        {busy === `sub:${plan.id}:${i}` ? "…" : "Evde yok"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            {steps.length > 0 && (
              <section>
                <h3 className="mb-1 text-xs font-semibold uppercase text-muted">Yapılışı</h3>
                <ol className="space-y-1.5 text-sm">
                  {steps.map((s, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[11px] font-semibold text-accent tabular-nums">
                        {i + 1}
                      </span>
                      <span className="min-w-0 leading-snug">{s}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {!eaten && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setEditing((e) => !e)} disabled={locked || !ingredients.length}
                    className={`h-11 rounded-full border text-sm font-semibold disabled:opacity-40 ${editing ? "border-accent text-accent" : "border-line"}`}
                  >
                    {editing ? "Bitti" : "Malzeme değiştir"}
                  </button>
                  <button
                    onClick={() => onAlt(plan.id)} disabled={locked}
                    className="h-11 rounded-full border border-line text-sm font-semibold disabled:opacity-40"
                  >
                    {altBusy ? "…" : "Başka tarif öner"}
                  </button>
                </div>
                <button
                  onClick={() => onEat(plan.id)} disabled={locked}
                  className="h-11 w-full rounded-full bg-accent text-sm font-semibold text-white disabled:opacity-40"
                >
                  {busy === `eat:${plan.id}` ? "…" : "Yedim, günlüğe ekle"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}
