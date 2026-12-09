"use client";
import { Card, PageTitle } from "@/components/ui";
import { DietPlan } from "@/components/DietPlan";
import { Pantry } from "@/components/Pantry";

export default function DietPage() {
  return (
    <>
      <PageTitle sub="Diyet">Bugünün planı</PageTitle>
      <Card>
        <DietPlan />
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">Kiler</h2>
        <Pantry />
      </Card>
    </>
  );
}
