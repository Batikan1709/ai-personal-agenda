"use client";
import { selectDate, useSelectedDate } from "@/lib/data";
import { addDays, daysBetween, formatDate, shortDay } from "@/lib/dates";

/** Tek elle kullanılabilen gün seçici: ‹ › okları, son 7 günün şeridi ve "Bugüne dön". */
export function DatePicker() {
  const { date, today, isToday } = useSelectedDate();
  // Seçili gün son 7 gün içindeyse şerit bugünde biter; daha eskiyse seçili gün ortada kalır.
  const back = daysBetween(date, today);
  const end = back <= 6 ? today : addDays(date, 3);
  const days = Array.from({ length: 7 }, (_, i) => addDays(end, i - 6));

  return (
    <div className="rounded-2xl bg-card p-2">
      <div className="flex items-center gap-1">
        <button
          onClick={() => selectDate(addDays(date, -1))}
          disabled={back >= 366}
          className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-2xl text-accent disabled:opacity-30"
          aria-label="Önceki gün"
        >
          ‹
        </button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {days.map((d) => {
            const active = d === date;
            return (
              <button
                key={d}
                onClick={() => selectDate(d)}
                className={`flex h-14 flex-col items-center justify-center rounded-xl text-xs ${
                  active ? "bg-accent font-semibold text-white" : d === today ? "text-accent" : "text-text"
                }`}
              >
                <span className={active ? "" : "text-muted"}>{d === today ? "Bugün" : shortDay(d)}</span>
                <span className="text-base font-semibold tabular-nums">{Number(d.slice(8))}</span>
              </button>
            );
          })}
        </div>
        <button
          onClick={() => selectDate(addDays(date, 1))}
          disabled={isToday}
          className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-2xl text-accent disabled:opacity-30"
          aria-label="Sonraki gün"
        >
          ›
        </button>
      </div>
      {!isToday && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-accent/10 px-3 py-2 text-sm">
          <span>
            <b>{formatDate(date, { day: "numeric", month: "long", weekday: "long" })}</b> gösteriliyor. Yeni kayıtlar bu güne eklenir.
          </span>
          <button onClick={() => selectDate(null)} className="shrink-0 rounded-full bg-accent px-3 py-1.5 font-semibold text-white">
            Bugüne dön
          </button>
        </div>
      )}
    </div>
  );
}
