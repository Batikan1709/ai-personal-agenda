"use client";
import { Card, PageTitle } from "@/components/ui";
import { WorkoutEntry } from "@/components/WorkoutEntry";
import { WorkoutList } from "@/components/WorkoutList";
import { useTodayWorkouts } from "@/lib/data";

export default function WorkoutPage() {
  const { workouts } = useTodayWorkouts();
  const burned = workouts.reduce((a, w) => a + Number(w.kcal_burned), 0);
  return (
    <>
      <PageTitle sub="Spor">Antrenman</PageTitle>
      <Card>
        <p className="mb-3 text-sm text-muted">
          Yaptığını kısaca yaz. Süre, eğim, hız ve ağırlık gibi ayrıntılar hesabı iyileştirir.
        </p>
        <WorkoutEntry />
      </Card>
      <Card>
        <div className="mb-1 flex items-baseline justify-between">
          <h2 className="font-semibold">Bugün</h2>
          <span className="text-sm text-muted tabular-nums">{Math.round(burned)} kcal yakıldı</span>
        </div>
        <WorkoutList workouts={workouts} />
      </Card>
    </>
  );
}
