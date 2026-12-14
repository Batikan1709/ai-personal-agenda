"use client";
import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "./supabase";
import type { Profile } from "./targets";
import { todayIstanbul } from "./dates";
import type { PlanMacros } from "./diet";
export { todayIstanbul } from "./dates";

export type FoodLog = {
  id: string;
  eaten_at: string;
  meal_type: "kahvalti" | "ogle" | "aksam" | "ara";
  source: "metin" | "foto";
  raw_text: string | null;
  items: { name: string; amount_g: number; kcal: number; protein_g: number; carb_g: number; fat_g: number }[];
  kcal: number;
  protein_g: number;
  carb_g: number;
  fat_g: number;
  fiber_g: number;
  micros: Record<string, number>;
  confidence: number | null;
  assumptions: string[] | null;
};

export type Workout = {
  id: string;
  created_at: string;
  raw_text: string;
  segments: { type: string; description: string; duration_min: number; met: number; kcal: number }[];
  kcal_burned: number;
  intensity: "hafif" | "orta" | "yuksek" | null;
  intensity_score: number | null;
  notes: string | null;
};

export type DailySummary = {
  log_date: string;
  dyn_kcal_target: number;
  dyn_macros: { protein_g: number; carb_g: number; fat_g: number };
  burned_kcal: number;
  score: number;
  breakdown: { calorie: number; macro: number; training: number };
  headline: string | null;
  feedback: string[] | null;
  updated_at: string;
};

export type AgendaEvent = {
  id: string;
  title: string;
  type: "odev" | "sinav" | "iptal" | "duyuru" | "antrenman" | "diger";
  course: string | null;
  starts_at: string;
  all_day: boolean;
  source_email: string | null;
  done: boolean;
};

export const EVENT_LABEL: Record<AgendaEvent["type"], string> = {
  odev: "Ödev", sinav: "Sınav", iptal: "İptal", duyuru: "Duyuru", antrenman: "Antrenman", diger: "Diğer",
};

export type PantryItem = {
  id: string; name: string; category: string | null; quantity: number | null; unit: string;
  status: "var" | "az" | "bitti"; per100: { kcal: number; protein_g: number; carb_g: number; fat_g: number } | null;
};
export type PlanIngredient = {
  name: string; amount_g: number; kcal: number; protein_g: number; carb_g: number; fat_g: number; in_pantry: boolean;
};
export type MealPlan = {
  id: string; plan_date: string; meal_type: "kahvalti" | "ogle" | "aksam" | "ara"; title: string;
  ingredients: PlanIngredient[];
  /** Tarif alanları (prep_minutes, steps) eski kayıtlarda yok; "recipe" sadece eski kayıtlarda. */
  macros: PlanMacros;
  status: "planlandi" | "yendi" | "degisti";
};

export const MEAL_LABEL: Record<FoodLog["meal_type"], string> = {
  kahvalti: "Kahvaltı",
  ogle: "Öğle",
  aksam: "Akşam",
  ara: "Ara öğün",
};


/**
 * Paylaşılan veri deposu: Profil ve bugünün kayıtları tek yerde tutulur.
 * Bir ekranda yapılan değişiklik (profil kaydı, yemek ekleme) diğer ekranlara anında yansır;
 * ekrana dönüldüğünde ve uygulama öne geldiğinde veriler tazelenir.
 */
type Store = {
  profile: Profile | null; profileLoaded: boolean;
  logs: FoodLog[]; logsLoaded: boolean;
  workouts: Workout[]; workoutsLoaded: boolean;
  summary: DailySummary | null;
  events: AgendaEvent[]; eventsLoaded: boolean;
  pantry: PantryItem[]; pantryLoaded: boolean;
  plans: MealPlan[]; plansLoaded: boolean;
  /** Seçili gün (Bugün/Beslenme/Antrenman ekranları); null = bugün. */
  selectedDate: string | null;
};
const EMPTY_STORE: Store = {
  profile: null, profileLoaded: false, logs: [], logsLoaded: false, workouts: [], workoutsLoaded: false, summary: null,
  events: [], eventsLoaded: false, pantry: [], pantryLoaded: false, plans: [], plansLoaded: false, selectedDate: null,
};
let store: Store = EMPTY_STORE;
const listeners = new Set<() => void>();
function setStore(patch: Partial<Store>) {
  store = { ...store, ...patch };
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
const SERVER_STORE: Store = EMPTY_STORE;

export async function refreshProfile() {
  const { data } = await supabase().from("profile").select("*").maybeSingle();
  setStore({ profile: (data as Profile | null) ?? null, profileLoaded: true });
}
/** Ekranlarda gösterilen gün: seçili gün, yoksa bugün. */
export function currentDate(): string {
  return store.selectedDate ?? todayIstanbul();
}
/** Gün seçer (bugün seçilirse null'a döner) ve o günün kayıtlarını yükler. */
export function selectDate(date: string | null) {
  const d = date && date !== todayIstanbul() ? date : null;
  if (d === store.selectedDate) return;
  setStore({ selectedDate: d, logs: [], logsLoaded: false, workouts: [], workoutsLoaded: false, summary: null });
  refreshLogs();
  refreshWorkouts();
  refreshSummary();
}
export function useSelectedDate() {
  const s = useStore();
  const today = todayIstanbul();
  const date = s.selectedDate ?? today;
  return { date, today, isToday: date === today };
}

export async function refreshLogs() {
  const date = currentDate();
  const { data } = await supabase()
    .from("food_logs")
    .select("*")
    .eq("log_date", date)
    .order("eaten_at", { ascending: true });
  if (date !== currentDate()) return; // bu arada başka gün seçildi
  setStore({ logs: (data as FoodLog[]) ?? [], logsLoaded: true });
}
export async function refreshWorkouts() {
  const date = currentDate();
  const { data } = await supabase()
    .from("workouts")
    .select("*")
    .eq("log_date", date)
    .order("created_at", { ascending: true });
  if (date !== currentDate()) return;
  setStore({ workouts: (data as Workout[]) ?? [], workoutsLoaded: true });
}
export async function refreshSummary() {
  const date = currentDate();
  const { data } = await supabase().from("daily_summary").select("*").eq("log_date", date).maybeSingle();
  if (date !== currentDate()) return;
  setStore({ summary: (data as DailySummary | null) ?? null });
}

export type DayTotals = { date: string; kcal: number; protein_g: number; carb_g: number; fat_g: number; burned: number; entries: number };
/** Bir tarih aralığındaki günlük toplamlar (Gemini kullanmadan, sadece kayıtlardan). Kullanıcı RLS sayesinde sadece kendi kayıtlarını görür. */
export async function fetchRangeTotals(from: string, to: string): Promise<Map<string, DayTotals>> {
  const [foods, workouts] = await Promise.all([
    supabase().from("food_logs").select("log_date,kcal,protein_g,carb_g,fat_g").gte("log_date", from).lte("log_date", to),
    supabase().from("workouts").select("log_date,kcal_burned").gte("log_date", from).lte("log_date", to),
  ]);
  if (foods.error || workouts.error) throw new Error("Kayıtlar yüklenemedi, tekrar dene.");
  const days = new Map<string, DayTotals>();
  const day = (d: string) => {
    let x = days.get(d);
    if (!x) days.set(d, (x = { date: d, kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0, burned: 0, entries: 0 }));
    return x;
  };
  for (const f of foods.data ?? []) {
    const x = day(f.log_date);
    x.kcal += Number(f.kcal); x.protein_g += Number(f.protein_g); x.carb_g += Number(f.carb_g); x.fat_g += Number(f.fat_g);
    x.entries++;
  }
  for (const w of workouts.data ?? []) day(w.log_date).burned += Number(w.kcal_burned);
  return days;
}
/** Dünden itibaren, tamamlanmamış ajanda olayları (en yakın önce). */
export async function refreshEvents() {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data } = await supabase()
    .from("agenda_events")
    .select("*")
    .eq("done", false)
    .gte("starts_at", since)
    .order("starts_at", { ascending: true })
    .limit(100);
  setStore({ events: (data as AgendaEvent[]) ?? [], eventsLoaded: true });
}
export async function refreshPantry() {
  const { data } = await supabase().from("pantry_items").select("*").order("name", { ascending: true });
  setStore({ pantry: (data as PantryItem[]) ?? [], pantryLoaded: true });
}
const MEAL_ORDER = { kahvalti: 0, ogle: 1, ara: 2, aksam: 3 } as const;
export async function refreshPlans() {
  const { data } = await supabase().from("meal_plans").select("*").eq("plan_date", todayIstanbul());
  const plans = ((data as MealPlan[]) ?? []).sort((a, b) => MEAL_ORDER[a.meal_type] - MEAL_ORDER[b.meal_type]);
  setStore({ plans, plansLoaded: true });
}
export function usePantry() {
  const s = useStore();
  useAutoRefresh(refreshPantry);
  return { pantry: s.pantry, loading: !s.pantryLoaded, reload: refreshPantry };
}
export function usePlans() {
  const s = useStore();
  useAutoRefresh(refreshPlans);
  return { plans: s.plans, loading: !s.plansLoaded, reload: refreshPlans };
}
export function setSummaryLocal(summary: DailySummary) {
  setStore({ summary });
}
export function setProfileLocal(profile: Profile) {
  setStore({ profile, profileLoaded: true });
}

function useStore() {
  return useSyncExternalStore(subscribe, () => store, () => SERVER_STORE);
}

/** Ekran her göründüğünde ve uygulama öne geldiğinde verileri tazeler. */
function useAutoRefresh(fn: () => void) {
  const path = usePathname();
  useEffect(() => {
    fn();
    const onShow = () => {
      if (document.visibilityState === "visible") fn();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, [fn, path]);
}

export function useProfile() {
  const s = useStore();
  useAutoRefresh(refreshProfile);
  return { profile: s.profile, loading: !s.profileLoaded, reload: refreshProfile };
}

export function useTodayLogs() {
  const s = useStore();
  useAutoRefresh(refreshLogs);
  return { logs: s.logs, loading: !s.logsLoaded, reload: refreshLogs };
}

export function useTodayWorkouts() {
  const s = useStore();
  useAutoRefresh(refreshWorkouts);
  return { workouts: s.workouts, loading: !s.workoutsLoaded, reload: refreshWorkouts };
}

export function useSummary() {
  const s = useStore();
  useAutoRefresh(refreshSummary);
  return { summary: s.summary, reload: refreshSummary };
}

export function useEvents() {
  const s = useStore();
  useAutoRefresh(refreshEvents);
  return { events: s.events, loading: !s.eventsLoaded, reload: refreshEvents };
}

export function sumLogs(logs: FoodLog[]) {
  return logs.reduce(
    (a, l) => ({
      kcal: a.kcal + Number(l.kcal),
      protein_g: a.protein_g + Number(l.protein_g),
      carb_g: a.carb_g + Number(l.carb_g),
      fat_g: a.fat_g + Number(l.fat_g),
      fiber_g: a.fiber_g + Number(l.fiber_g),
      sodium_mg: a.sodium_mg + Number(l.micros?.sodium_mg ?? 0),
      sugar_g: a.sugar_g + Number(l.micros?.sugar_g ?? 0),
    }),
    { kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0, fiber_g: 0, sodium_mg: 0, sugar_g: 0 },
  );
}

/** Fotoğrafı telefonda küçültür (en uzun kenar 1024 px, JPEG) ve base64 döndürür. */
export async function compressImage(file: File, maxSide = 1024, quality = 0.72): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  return dataUrl.split(",")[1];
}
