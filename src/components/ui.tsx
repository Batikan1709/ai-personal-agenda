export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl bg-card p-4 ${className}`}>{children}</section>;
}

export function PageTitle({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return (
    <header className="safe-top px-1 pb-3">
      {sub && <p className="text-sm font-medium uppercase tracking-wide text-muted">{sub}</p>}
      <h1 className="text-3xl font-bold">{children}</h1>
    </header>
  );
}

export function Ring({
  value, target, color, size = 140, stroke = 14, children,
}: {
  value: number; target: number; color: string; size?: number; stroke?: number; children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = target > 0 ? Math.min(value / target, 1) : 0;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none"
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset .6s ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

export function Bar({ label, value, target, color, unit = "g" }: {
  label: string; value: number; target: number; color: string; unit?: string;
}) {
  const pct = target > 0 ? Math.min((value / target) * 100, 100) : 0;
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted tabular-nums">
          {Math.round(value)} / {target} {unit}
        </span>
      </div>
      <div className="h-2 rounded-full bg-line">
        <div className="h-2 rounded-full" style={{ width: `${pct}%`, background: color, transition: "width .6s ease" }} />
      </div>
    </div>
  );
}
