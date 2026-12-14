"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Beslenme ekranında Günlük / Haftalık geçişi. */
export function NutritionTabs() {
  const path = usePathname();
  const weekly = path.startsWith("/yemek/haftalik");
  const cls = (on: boolean) => `flex-1 rounded-lg py-2 text-center text-sm font-semibold ${on ? "bg-card shadow-sm" : "text-muted"}`;
  return (
    <div className="flex rounded-xl bg-line p-1">
      <Link href="/yemek" className={cls(!weekly)}>Günlük</Link>
      <Link href="/yemek/haftalik" className={cls(weekly)}>Haftalık özet</Link>
    </div>
  );
}
