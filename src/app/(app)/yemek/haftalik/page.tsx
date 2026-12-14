"use client";
import { PageTitle } from "@/components/ui";
import { NutritionTabs } from "@/components/NutritionTabs";
import { WeeklySummary } from "@/components/WeeklySummary";

export default function WeeklyPage() {
  return (
    <>
      <PageTitle sub="Beslenme">Haftalık özet</PageTitle>
      <NutritionTabs />
      <WeeklySummary />
    </>
  );
}
