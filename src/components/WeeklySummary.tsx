"use client";
import { useEffect, useState } from "react";
import { fetchRangeTotals, todayIstanbul, useProfile, type DayTotals } from "@/lib/data";
import { addDays, formatDate, mondayOf, shortDay } from "@/lib/dates";
import { buildWeek } from "@/lib/weekly";
import { Card } from "./ui";

const TRAINING_KEY = "haftalik_antrenman_dahil";
const fmt = (n: number) => Math.round(n).toLocaleString("tr-TR");

/** Pazartesi–Pazar haftalık kalori açığı/fazlası (Gemini kullanmadan, kayıtlardan hesaplanır). */
export function WeeklySummary() {
  const { profile, loading: pLoading } = useProfile();
  const today = todayIstanbul();
  const thisMonday = mondayOf(today);
  const [monday, setMonday] = useState(thisMonday);
  const [includeTraining, setIncludeTraining] = useState(
    () => typeof window === "undefined" || localStorage.getItem(TRAINING_KEY) !== "0",
  );
  const [data, setData] = useState<{ monday: string; totals: Map<string, DayTotals> } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchRangeTotals(monday, addDays(monday, 6))
      .then((totals) => alive && (setData({ monday, totals }), setError(null)))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [monday]);

  function toggleTraining() {
    const v = !includeTraining;
    setIncludeTraining(v);
    localStorage.setItem(TRAINING_KEY, v ? "1" : "0");
  }

  const sunday = addDays(monday, 6);
  const rangeLabel = `${formatDate(monday, { day: "numeric", month: "short" })} – ${formatDate(sunday, { day: "numeric", month: "short", year: "numeric" })}`;
  const isThisWeek = monday === thisMonday;

  const nav = (
    <div className="flex items-center justify-between rounded-2xl bg-card p-2">
      <button onClick={() => setMonday(addDays(monday, -7))} className="flex h-11 w-11 items-center justify-center rounded-xl text-2xl text-accent" aria-label="Önceki hafta">‹</button>
      <div className="text-center">
        <p className="font-semibold">{rangeLabel}</p>
        {isThisWeek ? <p className="text-xs text-muted">Bu hafta</p> : (
          <button onClick={() => setMonday(thisMonday)} className="text-xs font-semibold text-accent">Bu haftaya dön</button>
        )}
      </div>
      <button onClick={() => setMonday(addDays(monday, 7))} disabled={isThisWeek} className="flex h-11 w-11 items-center justify-center rounded-xl text-2xl text-accent disabled:opacity-30" aria-label="Sonraki hafta">›</button>
    </div>
  );

  if (!pLoading && !profile?.kcal_target) {
    return <>{nav}<Card><p className="text-sm text-muted">Haftalık hesap için önce Profil&apos;de günlük kalori hedefini belirle.</p></Card></>;
  }
  if (error) return <>{nav}<Card><p className="text-sm text-[var(--fat)]">{error}</p></Card></>;
  if (!profile || !data || data.monday !== monday) return <>{nav}<Card><p className="py-6 text-center text-muted">Yükleniyor…</p></Card></>;

  const w = buildWeek(monday, today, profile.kcal_target ?? 0, includeTraining, data.totals);
  const maxVal = Math.max(1, ...w.days.map((d) => Math.max(d.eaten, d.target)));
  const deficit = w.net <= 0;
  const CHART_H = 120;

  return (
    <>
      {nav}

      <Card>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Haftalık hedef" value={`${fmt(w.weeklyTarget)} kcal`} sub={includeTraining && w.burnedTotal > 0 ? `${fmt(w.burnedTotal)} kcal antrenman dahil` : `${fmt(profile.kcal_target ?? 0)} × 7`} />
          <Stat label="Haftalık alınan" value={`${fmt(w.eatenTotal)} kcal`} sub={w.todayProgress ? "bugün dahil" : "7 günün toplamı"} />
        </div>
        <div className={`mt-3 rounded-xl p-3 ${w.loggedDays === 0 ? "bg-bg" : deficit ? "bg-[var(--protein)]/15" : "bg-[var(--kcal)]/15"}`}>
          <p className="text-xs font-medium uppercase text-muted">Net haftalık {w.loggedDays === 0 ? "fark" : deficit ? "açık" : "fazla"}</p>
          <p className="text-2xl font-bold tabular-nums">
            {w.loggedDays === 0 ? "—" : `${w.net > 0 ? "+" : w.net < 0 ? "−" : ""}${fmt(Math.abs(w.net))} kcal`}
          </p>
          <p className="text-xs text-muted">
            {w.loggedDays === 0
              ? "Bu hafta henüz tamamlanmış kayıtlı gün yok."
              : `Alınan − hedef, kaydı olan ${w.loggedDays} tamamlanmış günden.`}
            {w.todayProgress && ` Bugün sürüyor: ${fmt(w.todayProgress.eaten)} / ${fmt(w.todayProgress.target)} kcal.`}
          </p>
        </div>
        <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 text-sm">
          <span>Antrenman kalorilerini hedefe ekle</span>
          <button
            role="switch"
            aria-checked={includeTraining}
            onClick={toggleTraining}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${includeTraining ? "bg-[var(--protein)]" : "bg-line"}`}
          >
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${includeTraining ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </label>
      </Card>

      {w.remaining && (
        <Card>
          <h2 className="font-semibold">Kalan günler için hedef</h2>
          <p className="mt-1 text-3xl font-bold tabular-nums">{fmt(w.remaining.dailyKcal)} <span className="text-base font-medium text-muted">kcal / gün</span></p>
          <p className="mt-1 text-sm text-muted">
            Bugün dahil kalan {w.remaining.days} günde ortalama bu kadar alırsan haftalık hedefini tutturursun.
            {includeTraining && " Yapacağın antrenmanlar bu sayıyı artırır."}
          </p>
          {w.remaining.dailyKcal < 1200 && (
            <p className="mt-2 text-sm text-[var(--fat)]">Bu çok düşük. Sağlıklı kalmak için farkı tek haftada kapatmaya çalışma; birkaç haftaya yay.</p>
          )}
        </Card>
      )}

      <Card>
        <h2 className="mb-3 font-semibold">Günlük dağılım</h2>
        <div className="grid grid-cols-7 gap-1.5">
          {w.days.map((d) => {
            const over = d.eaten > d.target;
            const h = d.state === "kayit" ? Math.max(4, (d.eaten / maxVal) * CHART_H) : 4;
            const targetY = (d.target / maxVal) * CHART_H;
            const color = d.state !== "kayit" ? "var(--line)" : over ? "var(--kcal)" : "var(--protein)";
            return (
              <div key={d.date} className="flex flex-col items-center gap-1">
                <div className="relative w-full" style={{ height: CHART_H }}>
                  <div className="absolute inset-x-1 bottom-0 rounded-t-md" style={{ height: h, background: color }} />
                  {d.target > 0 && (
                    <div className="absolute inset-x-0 border-t-2 border-dashed border-muted/60" style={{ bottom: targetY }} />
                  )}
                </div>
                <span className={`text-xs ${d.date === today ? "font-semibold text-accent" : "text-muted"}`}>{shortDay(d.date)}</span>
                <span className="text-[10px] tabular-nums text-muted">{d.state === "kayit" ? fmt(d.eaten) : d.state === "bos" ? "—" : ""}</span>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          <Legend color="var(--protein)">Hedef altı</Legend>
          <Legend color="var(--kcal)">Hedef üstü</Legend>
          <span className="flex items-center gap-1"><span className="inline-block w-4 border-t-2 border-dashed border-muted/60" /> Hedef</span>
          <span>— kayıt yok</span>
        </div>
      </Card>

      <Card>
        <h2 className="font-semibold">Günlük ortalamalar</h2>
        {w.loggedDays === 0 ? (
          <p className="mt-1 text-sm text-muted">Ortalama, en az bir gün tamamlanınca görünür (bugün henüz bitmedi).</p>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-4 gap-2 text-center">
              <Avg label="Kalori" value={w.avg.kcal} unit="kcal" color="var(--kcal)" />
              <Avg label="Protein" value={w.avg.protein_g} unit="g" color="var(--protein)" target={profile.protein_g} />
              <Avg label="Karb." value={w.avg.carb_g} unit="g" color="var(--carb)" target={profile.carb_g} />
              <Avg label="Yağ" value={w.avg.fat_g} unit="g" color="var(--fat)" target={profile.fat_g} />
            </div>
            <p className="mt-2 text-xs text-muted">Kaydı olan {w.loggedDays} tamamlanmış günün ortalaması.</p>
          </>
        )}
      </Card>
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl bg-bg p-3">
      <p className="text-xs font-medium uppercase text-muted">{label}</p>
      <p className="text-lg font-bold tabular-nums">{value}</p>
      <p className="text-xs text-muted">{sub}</p>
    </div>
  );
}

function Avg({ label, value, unit, color, target }: { label: string; value: number; unit: string; color: string; target?: number | null }) {
  return (
    <div className="rounded-xl bg-bg py-2">
      <p className="text-xs text-muted">{label}</p>
      <p className="font-semibold tabular-nums" style={{ color }}>{fmt(value)}</p>
      <p className="text-[10px] text-muted">{target ? `/ ${target} ${unit}` : unit}</p>
    </div>
  );
}

function Legend({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1">
      <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
      {children}
    </span>
  );
}
