"use client";
import { useRef, useState } from "react";
import { api, supabase } from "@/lib/supabase";
import { compressImage, refreshPantry, usePantry, type PantryItem } from "@/lib/data";

const STATUS: Record<PantryItem["status"], { label: string; cls: string }> = {
  var: { label: "Var", cls: "bg-[var(--protein)]/15 text-[var(--protein)]" },
  az: { label: "Az", cls: "bg-[var(--kcal)]/15 text-[var(--kcal)]" },
  bitti: { label: "Bitti", cls: "bg-line text-muted" },
};
const NEXT: Record<PantryItem["status"], PantryItem["status"]> = { var: "az", az: "bitti", bitti: "var" };

export function Pantry() {
  const { pantry, loading } = usePantry();
  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function pickImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImage(await compressImage(file));
    e.target.value = "";
  }

  async function add() {
    if (!text.trim() && !image) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/pantry", { text: text.trim() || undefined, imageBase64: image ?? undefined, mimeType: "image/jpeg" });
      setText("");
      setImage(null);
      await refreshPantry();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function cycle(item: PantryItem) {
    await supabase().from("pantry_items").update({ status: NEXT[item.status], updated_at: new Date().toISOString() }).eq("id", item.id);
    await refreshPantry();
  }
  async function remove(id: string) {
    await supabase().from("pantry_items").delete().eq("id", id);
    await refreshPantry();
  }

  const active = pantry.filter((p) => p.status !== "bitti");
  const finished = pantry.filter((p) => p.status === "bitti");

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Evdeki malzemeleri yaz (&ldquo;6 yumurta, 500 g tavuk göğsü, yulaf, 1 L süt&rdquo;) veya dolabın fotoğrafını çek.
        Durumu değiştirmek için etikete dokun.
      </p>
      {image && (
        <div className="relative w-24">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:image/jpeg;base64,${image}`} alt="Dolap" className="h-24 w-24 rounded-xl object-cover" />
          <button onClick={() => setImage(null)} className="absolute -right-2 -top-2 h-7 w-7 rounded-full bg-text text-sm text-card" aria-label="Fotoğrafı kaldır">✕</button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <button onClick={() => fileRef.current?.click()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-line" aria-label="Fotoğraf ekle">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={pickImage} />
        <textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder="Evde ne var?"
          className="min-h-11 flex-1 resize-none rounded-2xl border border-line bg-bg px-4 py-2.5 outline-none focus:border-accent"
        />
        <button onClick={add} disabled={busy || (!text.trim() && !image)} className="h-11 shrink-0 rounded-full bg-accent px-4 font-semibold text-white disabled:opacity-40">
          {busy ? "…" : "Ekle"}
        </button>
      </div>
      {busy && <p className="text-sm text-muted">Gemini malzemeleri ayıklıyor…</p>}
      {error && <p className="text-sm text-[var(--fat)]">{error}</p>}

      {loading ? null : active.length === 0 ? (
        <p className="text-sm text-muted">Kiler boş. Malzeme ekleyince plan önce bunları kullanır.</p>
      ) : (
        <ul className="divide-y divide-line">
          {active.map((p) => <Row key={p.id} item={p} onCycle={cycle} onRemove={remove} />)}
        </ul>
      )}
      {finished.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted">Bitenler ({finished.length})</summary>
          <ul className="divide-y divide-line">
            {finished.map((p) => <Row key={p.id} item={p} onCycle={cycle} onRemove={remove} />)}
          </ul>
        </details>
      )}
    </div>
  );
}

function Row({ item, onCycle, onRemove }: { item: PantryItem; onCycle: (p: PantryItem) => void; onRemove: (id: string) => void }) {
  const s = STATUS[item.status];
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate font-medium">{item.name}</p>
        <p className="text-xs text-muted">
          {item.quantity != null ? `${item.quantity} ${item.unit}` : "miktar yok"}
          {item.per100 ? ` · 100 g: ${Math.round(item.per100.kcal)} kcal, P ${Math.round(item.per100.protein_g)}` : ""}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button onClick={() => onCycle(item)} className={`rounded-full px-3 py-1 text-xs font-semibold ${s.cls}`}>{s.label}</button>
        <button onClick={() => onRemove(item.id)} className="px-1 text-muted" aria-label={`${item.name} sil`}>✕</button>
      </div>
    </li>
  );
}
