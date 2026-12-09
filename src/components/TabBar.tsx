"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Bugün", icon: "M3 12l9-8 9 8M5 10v10h14V10" },
  { href: "/yemek", label: "Beslenme", icon: "M7 3v8a2 2 0 0 0 4 0V3M9 11v10M17 3c-2 0-3 2-3 5s1 4 3 4v9" },
  { href: "/diyet", label: "Diyet", icon: "M4 7h16M6 7l1 13h10l1-13M9 7V4h6v3M10 11v5M14 11v5" },
  { href: "/antrenman", label: "Antrenman", icon: "M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12" },
  { href: "/ajanda", label: "Ajanda", icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" },
  { href: "/profil", label: "Profil", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6" },
];

export function TabBar() {
  const path = usePathname();
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card/90 backdrop-blur">
      <ul className="mx-auto flex max-w-md justify-around pt-2">
        {TABS.map((t) => {
          const active = t.href === "/" ? path === "/" : path.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                className={`flex w-14 flex-col items-center gap-1 text-[10px] ${active ? "text-accent" : "text-muted"}`}
              >
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d={t.icon} />
                </svg>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
