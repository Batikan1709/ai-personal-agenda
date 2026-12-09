"use client";
import { Card, PageTitle } from "@/components/ui";
import { FoodEntry } from "@/components/FoodEntry";
import { FoodList } from "@/components/FoodList";
import { sumLogs, useTodayLogs } from "@/lib/data";

export default function FoodPage() {
  const { logs, reload } = useTodayLogs();
  const t = sumLogs(logs);
  return (
    <>
      <PageTitle sub="Beslenme">Yemek günlüğü</PageTitle>
      <Card>
        <p className="mb-3 text-sm text-muted">
          Yazarak (&ldquo;2 yumurta, 1 dilim tam buğday ekmeği&rdquo;) veya fotoğraf çekerek ekle. İkisini birlikte de kullanabilirsin.
        </p>
        <FoodEntry onSaved={reload} />
      </Card>
      <Card>
        <div className="mb-1 flex items-baseline justify-between">
          <h2 className="font-semibold">Bugün</h2>
          <span className="text-sm text-muted tabular-nums">
            {Math.round(t.kcal)} kcal · P {Math.round(t.protein_g)} · K {Math.round(t.carb_g)} · Y {Math.round(t.fat_g)}
          </span>
        </div>
        <FoodList logs={logs} onChange={reload} />
      </Card>
    </>
  );
}
