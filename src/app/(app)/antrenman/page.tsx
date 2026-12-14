"use client";
import { Card, PageTitle } from "@/components/ui";
import { DatePicker } from "@/components/DatePicker";
import { WorkoutEntry } from "@/components/WorkoutEntry";
import { WorkoutList } from "@/components/WorkoutList";
import { useSelectedDate, useTodayWorkouts } from "@/lib/data";
import { formatDate } from "@/lib/dates";

export default function WorkoutPage() {
  const { workouts } = useTodayWorkouts();
  const { date, isToday } = useSelectedDate();
  const burned = workouts.reduce((a, w) => a + Number(w.kcal_burned), 0);
  return (
    <>
      <PageTitle sub="Spor">Antrenman</PageTitle>
      <DatePicker />
      <Card>
        <p className="mb-3 text-sm text-muted">
          Yaptığını kısaca yaz. Süre, eğim, hız ve ağırlık gibi ayrıntılar hesabı iyileştirir.
        </p>
        <WorkoutEntry />
      </Card>
      <Card>
        <div className="mb-1 flex items-baseline justify-between">
          <h2 className="font-semibold">{isToday ? "Bugün" : formatDate(date, { day: "numeric", month: "long" })}</h2>
          <span className="text-sm text-muted tabular-nums">{Math.round(burned)} kcal yakıldı</span>
        </div>
        <WorkoutList workouts={workouts} />
      </Card>
    </>
  );
}
