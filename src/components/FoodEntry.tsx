"use client";
import { useRef, useState } from "react";
import { api } from "@/lib/supabase";
import { compressImage, useSelectedDate, type FoodLog } from "@/lib/data";

export function FoodEntry({ onSaved }: { onSaved: (log: FoodLog) => void }) {
  const [text, setText] = useState("");
  const [image, setImage] = useState<{ base64: string; preview: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { date, isToday } = useSelectedDate();

  async function pickImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const base64 = await compressImage(file);
    setImage({ base64, preview: `data:image/jpeg;base64,${base64}` });
    e.target.value = "";
  }

  async function submit() {
    if (!text.trim() && !image) return;
    setBusy(true);
    setError(null);
    try {
      const { log } = await api<{ log: FoodLog }>("/api/food", {
        text: text.trim() || undefined,
        imageBase64: image?.base64,
        mimeType: "image/jpeg",
        date,
      });
      setText("");
      setImage(null);
      onSaved(log);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {image && (
        <div className="relative w-28">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.preview} alt="Seçilen yemek" className="h-28 w-28 rounded-xl object-cover" />
          <button
            onClick={() => setImage(null)}
            className="absolute -right-2 -top-2 h-7 w-7 rounded-full bg-text text-sm text-card"
            aria-label="Fotoğrafı kaldır"
          >
            ✕
          </button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <button
          onClick={() => fileRef.current?.click()}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-line"
          aria-label="Fotoğraf ekle"
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={pickImage} />
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={1}
          placeholder={isToday ? "Ne yedin?" : "O gün ne yedin?"}
          className="min-h-11 flex-1 resize-none rounded-2xl border border-line bg-bg px-4 py-2.5 outline-none focus:border-accent"
        />
        <button
          onClick={submit}
          disabled={busy || (!text.trim() && !image)}
          className="h-11 shrink-0 rounded-full bg-accent px-4 font-semibold text-white disabled:opacity-40"
        >
          {busy ? "…" : "Ekle"}
        </button>
      </div>
      {busy && <p className="text-sm text-muted">Gemini hesaplıyor, birkaç saniye sürebilir…</p>}
      {error && <p className="text-sm text-[var(--fat)]">{error}</p>}
    </div>
  );
}
