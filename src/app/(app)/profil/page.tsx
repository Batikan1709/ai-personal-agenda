"use client";
import { useEffect, useState } from "react";
import { Card, PageTitle } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { PushSettings } from "@/components/PushSettings";
import { MailSetup } from "@/components/MailSetup";
import { Members } from "@/components/Members";
import { AiKeySettings } from "@/components/AiKeySettings";
import { refreshProfile, useProfile } from "@/lib/data";
import { suggestTargets, type Profile } from "@/lib/targets";

const EMPTY: Profile = {
  height_cm: null, weight_kg: null, age: null, sex: null, goal: "koruma", activity_level: "orta",
  kcal_target: null, protein_g: null, carb_g: null, fat_g: null, fiber_g: 30, sugar_g: 50, sodium_mg: 2300,
};

export default function ProfilePage() {
  const { profile, loading } = useProfile();
  if (loading) return <PageTitle>Profil</PageTitle>;
  return <ProfileForm initial={{ ...EMPTY, ...(profile ?? {}) }} />;
}

function ProfileForm({ initial }: { initial: Profile }) {
  const [p, setP] = useState<Profile>(initial);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [email, setEmail] = useState<string>("");

  useEffect(() => {
    supabase().auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
  }, []);

  const suggestion = suggestTargets(p);
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => {
    setSaved(false);
    setP((old) => ({ ...old, [k]: v }));
  };
  const numOrNull = (v: string) => (v === "" ? null : Number(v));

  async function save() {
    const { data } = await supabase().auth.getUser();
    if (!data.user) return;
    // Mail bağlantısı alanları kendi bölümünde kaydedilir; burada üzerine yazılmasın.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { school_email, ingest_token, ...fields } = p;
    const { error } = await supabase()
      .from("profile")
      .upsert({ ...fields, user_id: data.user.id, updated_at: new Date().toISOString() });
    if (error) {
      setSaveError("Kaydedilemedi: " + error.message);
      return;
    }
    setSaveError(null);
    await refreshProfile();
    setSaved(true);
  }

  return (
    <>
      <PageTitle sub={email}>Profil</PageTitle>

      <Card className="space-y-3">
        <h2 className="font-semibold">Fiziksel bilgiler</h2>
        <div className="grid grid-cols-3 gap-2">
          <NumField label="Boy (cm)" value={p.height_cm} onChange={(v) => set("height_cm", numOrNull(v))} />
          <NumField label="Kilo (kg)" value={p.weight_kg} onChange={(v) => set("weight_kg", numOrNull(v))} />
          <NumField label="Yaş" value={p.age} onChange={(v) => set("age", numOrNull(v))} />
        </div>
        <Segment
          label="Cinsiyet" value={p.sex}
          options={[["erkek", "Erkek"], ["kadin", "Kadın"]]}
          onChange={(v) => set("sex", v as Profile["sex"])}
        />
        <Segment
          label="Hedef" value={p.goal}
          options={[["yag_yakimi", "Yağ yakımı"], ["koruma", "Koruma"], ["kas_kazanimi", "Kas kazanımı"]]}
          onChange={(v) => set("goal", v as Profile["goal"])}
        />
        <Segment
          label="Günlük hareket (antrenman hariç)" value={p.activity_level}
          options={[["dusuk", "Az"], ["orta", "Orta"], ["yuksek", "Çok"]]}
          onChange={(v) => set("activity_level", v as Profile["activity_level"])}
        />
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Günlük hedefler</h2>
          {suggestion && (
            <button
              onClick={() => { setSaved(false); setP((o) => ({ ...o, ...suggestion })); }}
              className="rounded-full bg-line px-3 py-1 text-sm font-medium"
            >
              Önerilenleri kullan
            </button>
          )}
        </div>
        {suggestion && (
          <p className="text-sm text-muted">
            Öneri: {suggestion.kcal_target} kcal · Protein {suggestion.protein_g} g · Karb {suggestion.carb_g} g · Yağ {suggestion.fat_g} g
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <NumField label="Kalori (kcal)" value={p.kcal_target} onChange={(v) => set("kcal_target", numOrNull(v))} />
          <NumField label="Protein (g)" value={p.protein_g} onChange={(v) => set("protein_g", numOrNull(v))} />
          <NumField label="Karbonhidrat (g)" value={p.carb_g} onChange={(v) => set("carb_g", numOrNull(v))} />
          <NumField label="Yağ (g)" value={p.fat_g} onChange={(v) => set("fat_g", numOrNull(v))} />
          <NumField label="Lif (g)" value={p.fiber_g} onChange={(v) => set("fiber_g", numOrNull(v))} />
          <NumField label="Şeker üst sınır (g)" value={p.sugar_g} onChange={(v) => set("sugar_g", numOrNull(v))} />
          <NumField label="Sodyum üst sınır (mg)" value={p.sodium_mg} onChange={(v) => set("sodium_mg", numOrNull(v))} />
        </div>
      </Card>

      <button onClick={save} className="w-full rounded-2xl bg-accent py-3.5 font-semibold text-white">
        {saved ? "Kaydedildi ✓" : "Kaydet"}
      </button>
      {saveError && <p className="text-sm text-[var(--fat)]">{saveError}</p>}

      <AiKeySettings />
      <PushSettings />
      <MailSetup />
      <Members />

      <button
        onClick={() => supabase().auth.signOut()}
        className="w-full rounded-2xl bg-card py-3.5 font-medium text-[var(--fat)]"
      >
        Çıkış yap
      </button>
    </>
  );
}

function NumField({ label, value, onChange }: { label: string; value: number | null; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="text-xs text-muted">{label}</span>
      <input
        type="number" inputMode="decimal" value={value ?? ""} onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 tabular-nums outline-none focus:border-accent"
      />
    </label>
  );
}

function Segment({ label, value, options, onChange }: {
  label: string; value: string | null; options: [string, string][]; onChange: (v: string) => void;
}) {
  return (
    <div>
      <span className="text-xs text-muted">{label}</span>
      <div className="mt-1 flex rounded-xl bg-bg p-1">
        {options.map(([v, l]) => (
          <button
            key={v} onClick={() => onChange(v)}
            className={`flex-1 rounded-lg py-2 text-sm font-medium ${value === v ? "bg-card shadow-sm" : "text-muted"}`}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
