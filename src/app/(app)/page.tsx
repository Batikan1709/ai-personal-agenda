"use client";
import Link from "next/link";
import { Bar, Card, PageTitle, Ring } from "@/components/ui";
import { FoodEntry } from "@/components/FoodEntry";
import { FoodList } from "@/components/FoodList";
import { ScoreCard } from "@/components/ScoreCard";
import { EventList } from "@/components/EventList";
import { DatePicker } from "@/components/DatePicker";
import { sumLogs, useEvents, useProfile, useSelectedDate, useSummary, useTodayLogs, useTodayWorkouts } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { dynamicTargets } from "@/lib/score";

export default function TodayPage() {
  const { profile, loading: pLoading } = useProfile();
  const { logs, reload } = useTodayLogs();
  const { workouts } = useTodayWorkouts();
  const { summary } = useSummary();
  const { events } = useEvents();
  const { date, isToday } = useSelectedDate();
  const eaten = sumLogs(logs);
  const burned = workouts.reduce((a, w) => a + Number(w.kcal_burned), 0);
  const dateLabel = formatDate(date, { weekday: "long", day: "numeric", month: "long" });

  const hasTargets = !!profile?.kcal_target;
  const dyn = profile && hasTargets ? dynamicTargets(profile, burned) : null;
  const kcalTarget = dyn?.kcal ?? 0;
  const left = Math.round(kcalTarget - eaten.kcal);

  return (
    <>
      <PageTitle sub={dateLabel}>{isToday ? "Bugün" : "Geçmiş gün"}</PageTitle>
      <DatePicker />

      {!pLoading && !hasTargets && (
        <Card className="border border-accent/40">
          <p className="font-semibold">Önce hedeflerini belirleyelim</p>
          <p className="mt-1 text-sm text-muted">Boy, kilo, yaş ve hedefini gir; günlük kalori ve makrolarını ben hesaplayayım.</p>
          <Link href="/profil" className="mt-3 inline-block rounded-full bg-accent px-4 py-2 font-semibold text-white">
            Profili doldur
          </Link>
        </Card>
      )}

      <Card>
        <div className="flex items-center gap-5">
          <Ring value={eaten.kcal} target={kcalTarget} color="var(--kcal)">
            <span className="text-2xl font-bold tabular-nums">{hasTargets ? Math.abs(left) : Math.round(eaten.kcal)}</span>
            <span className="text-xs text-muted">{hasTargets ? (left >= 0 ? "kcal kaldı" : "kcal fazla") : "kcal alındı"}</span>
          </Ring>
          <div className="flex-1 space-y-3">
            <Bar label="Protein" value={eaten.protein_g} target={dyn?.protein_g ?? 0} color="var(--protein)" />
            <Bar label="Karbonhidrat" value={eaten.carb_g} target={dyn?.carb_g ?? 0} color="var(--carb)" />
            <Bar label="Yağ" value={eaten.fat_g} target={dyn?.fat_g ?? 0} color="var(--fat)" />
          </div>
        </div>
        {dyn && dyn.extra_kcal > 0 && (
          <p className="mt-3 text-xs text-muted">
            Antrenmanda {Math.round(burned)} kcal yaktın; {isToday ? "bugünkü" : "o günkü"} hedefine {dyn.extra_kcal} kcal eklendi.
          </p>
        )}
        <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
          <Micro label="Lif" value={eaten.fiber_g} target={profile?.fiber_g} unit="g" />
          <Micro label="Şeker" value={eaten.sugar_g} target={profile?.sugar_g} unit="g" />
          <Micro label="Sodyum" value={eaten.sodium_mg} target={profile?.sodium_mg} unit="mg" />
        </div>
      </Card>

      {hasTargets && <ScoreCard summary={summary} />}

      <Link href="/yemek/haftalik" className="flex items-center justify-between rounded-2xl bg-card p-4">
        <span>
          <span className="block font-semibold">Haftalık kalori özeti</span>
          <span className="text-sm text-muted">Haftalık açık/fazla ve kalan günler için hedef</span>
        </span>
        <span className="text-2xl text-accent">›</span>
      </Link>

      <Card>
        <h2 className="mb-3 font-semibold">Hızlı kayıt</h2>
        <FoodEntry onSaved={reload} />
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold">{isToday ? "Bugün yediklerin" : "O gün yediklerin"}</h2>
        <FoodList logs={logs} onChange={reload} />
      </Card>

      <Card>
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Antrenman</h2>
          <Link href="/antrenman" className="text-sm font-medium text-accent">Ekle</Link>
        </div>
        {workouts.length === 0 ? (
          <p className="mt-1 text-sm text-muted">{isToday ? "Bugün" : "Bu gün için"} antrenman kaydı yok.</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm">
            {workouts.map((w) => (
              <li key={w.id} className="flex justify-between gap-2">
                <span className="truncate">{w.raw_text}</span>
                <span className="shrink-0 tabular-nums text-muted">{Math.round(w.kcal_burned)} kcal</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {isToday && <Card>
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Yaklaşan sınav ve ödevler</h2>
          <Link href="/ajanda" className="text-sm font-medium text-accent">Tümü</Link>
        </div>
        <EventList events={events.slice(0, 4)} compact />
      </Card>}
    </>
  );
}

function Micro({ label, value, target, unit }: { label: string; value: number; target?: number | null; unit: string }) {
  return (
    <div className="rounded-xl bg-bg py-2">
      <p className="text-muted">{label}</p>
      <p className="font-semibold tabular-nums">
        {Math.round(value)}
        {target ? <span className="font-normal text-muted"> / {target}</span> : null} {unit}
      </p>
    </div>
  );
}
