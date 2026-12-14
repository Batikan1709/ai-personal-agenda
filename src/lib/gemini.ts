import { AsyncLocalStorage } from "node:async_hooks";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

/**
 * Model adları tek yerde: değiştirmek için sadece burayı veya Vercel ayarlarını güncelle.
 * - main: görsel/metin analizinde doğruluk gereken işler (yemek, kiler, mail)
 * - fast: en düşük gecikmeli model (plan, ikame, antrenman, skor yorumu)
 * Not: gemini-2.5-flash 1 Aralık 2026'da emekliye ayrıldı; 3.5 ailesi kullanılıyor.
 * 3.5 modellerinde thinkingBudget desteklenmiyor, düşünme seviyesi thinkingLevel ile ayarlanıyor.
 */
export const MODELS = {
  main: process.env.GEMINI_MODEL_MAIN ?? "gemini-3.5-flash",
  fast: process.env.GEMINI_MODEL_FAST ?? process.env.GEMINI_MODEL_LITE ?? "gemini-3.5-flash-lite",
};

/**
 * Ücretsiz katmanda her modelin AYRI günlük kotası var (ör. günde 20 istek).
 * Bir modelin kotası dolarsa veya model aşırı yoğunsa sıradaki modele geçilir.
 */
const FALLBACKS = (process.env.GEMINI_FALLBACK_MODELS ?? "gemini-3.5-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite")
  .split(",").map((m) => m.trim()).filter(Boolean);
function modelChain(first: string) {
  return [first, ...FALLBACKS.filter((m) => m !== first)];
}

/** Bir Gemini çağrısı en fazla bu kadar bekler; böylece Vercel'in 60 sn sınırına takılmaz. */
const CALL_TIMEOUT_MS = 20_000;

function errStatus(e: unknown) {
  return (e as { status?: number }).status;
}
function errText(e: unknown) {
  return String((e as Error)?.message ?? "");
}
/** Günlük kota doldu mu? (Beklemek işe yaramaz, başka modele geçmek gerekir.) */
function isDailyQuota(e: unknown) {
  return errStatus(e) === 429 && /PerDay|per day/i.test(errText(e));
}

/** Kullanıcıya gösterilecek anlaşılır Türkçe hata mesajı. */
export function aiErrorMessage(e: unknown): string {
  if (e instanceof NoAiKeyError) return e.message;
  const status = errStatus(e);
  const msg = errText(e);
  if (isDailyQuota(e)) {
    return "Ücretsiz Gemini anahtarının bugünkü kullanım hakkı doldu. Yarın sıfırlanır; acil ise Google AI Studio'dan yeni bir anahtar alabilirsin.";
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return "Yapay zekanın dakikalık kullanım sınırı doldu. Bir dakika sonra tekrar dene.";
  }
  if (status === 400 && /API key|API_KEY/i.test(msg)) return "Gemini anahtarı geçersiz. Profil'den kontrol et.";
  if (status === 401 || status === 403) return "Gemini anahtarı geçersiz veya yetkisiz. Profil'den kontrol et.";
  if (status === 503 || status === 500 || status === 504) return "Yapay zeka şu an çok yoğun. Birkaç saniye sonra tekrar dene.";
  if (/zaman aşımı|timeout|aborted/i.test(msg)) return "Yapay zeka zamanında cevap veremedi. Tekrar dene.";
  return "Yapay zeka şu an cevap veremedi, tekrar dene.";
}

const RETRY_STATUS = new Set([429, 500, 503, 504]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function isTransient(e: unknown) {
  const status = errStatus(e);
  if (status === undefined) return /fetch failed|ECONNRESET|ETIMEDOUT|network|socket|abort|timeout/i.test(errText(e));
  return RETRY_STATUS.has(status);
}

/**
 * Geçici hatalarda (429, 5xx, ağ hatası, zaman aşımı) 1.5 sn bekleyip en fazla 2 kez daha dener.
 * Günlük kota dolmuşsa veya model hâlâ yoğunsa sıradaki yedek modele geçer.
 */
async function withRetry<T>(firstModel: string, fn: (model: string) => Promise<T>): Promise<T> {
  let lastError: unknown;
  let retries = 0;
  const started = Date.now();
  for (const model of modelChain(firstModel)) {
    for (;;) {
      try {
        return await fn(model);
      } catch (e) {
        if (e instanceof NoAiKeyError) throw e;
        lastError = e;
        console.error(`Gemini hatası (${model}):`, errStatus(e), errText(e).slice(0, 300));
        // Model yok veya bu ayarı desteklemiyor: diğer modele geç.
        const unsupported = errStatus(e) === 404 || (errStatus(e) === 400 && /model|thinking/i.test(errText(e)) && !/API key|API_KEY/i.test(errText(e)));
        if (!isTransient(e) && !unsupported) throw e;
        // Günlük kota / desteklenmeyen model: beklemeden diğer modele geç.
        // Toplam süre 40 sn'yi geçtiyse vazgeç (Vercel 60 sn'de keser).
        if (Date.now() - started > 40_000) throw e;
        if (isDailyQuota(e) || unsupported || retries >= 2) break;
        retries++;
        await sleep(1500);
      }
    }
  }
  throw lastError;
}

/** Cevap metnini JSON'a çevirir; olası ```json bloklarını temizler. */
function parseJson<T>(text: string | undefined): T {
  if (!text) throw new Error("Gemini boş cevap döndürdü");
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(t) as T;
}

/**
 * İsteğe özel Gemini anahtarı: her kullanıcı kendi anahtarıyla çalışır (sahip sunucudaki anahtarı kullanır).
 * Anahtar her istekte runWithAiKey(key, async () => ...) ile sadece o işin bağlamına verilir;
 * eşzamanlı isteklerde birbirine karışmaz.
 */
const aiKey = new AsyncLocalStorage<string>();
const clients = new Map<string, GoogleGenAI>();
export class NoAiKeyError extends Error {
  constructor() {
    super("Yapay zeka için Profil > Gemini anahtarım bölümüne kendi ücretsiz anahtarını gir");
  }
}
export function runWithAiKey<T>(key: string, fn: () => Promise<T>) {
  return aiKey.run(key, fn);
}
function gemini() {
  const key = aiKey.getStore();
  if (!key) throw new NoAiKeyError();
  let c = clients.get(key);
  if (!c) {
    if (clients.size > 50) clients.clear();
    c = new GoogleGenAI({ apiKey: key });
    clients.set(key, c);
  }
  return c;
}
/** Anahtarın çalıştığını en ucuz modelle kısa bir istekle doğrular. */
export async function testAiKey(key: string) {
  const res = await new GoogleGenAI({ apiKey: key }).models.generateContent({
    model: MODELS.fast, contents: "ok yaz",
    config: { maxOutputTokens: 5, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
  });
  return Boolean(res.text !== undefined);
}

export const COMMON_RULES = `
Kurallar:
- Türkçe yaz. Birimler: gram, ml, kcal, mg.
- Emin olmadığın değerde makul bir tahmin yap, "confidence" değerini düşür ve varsayımını "assumptions" listesine yaz.
- Türk mutfağı porsiyonlarını esas al (1 kase yoğurt ≈ 200 g, 1 dilim ekmek ≈ 25 g, 1 yemek kaşığı zeytinyağı ≈ 10 g, 1 orta yumurta ≈ 50 g).
- Sadece istenen JSON'u döndür.`;

const num = { type: "number" };
const macroProps = { kcal: num, protein_g: num, carb_g: num, fat_g: num, fiber_g: num };

const FOOD_SCHEMA = {
  type: "object",
  properties: {
    meal_type: { type: "string", enum: ["kahvalti", "ogle", "aksam", "ara"] },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string" }, amount_g: num, ...macroProps },
        required: ["name", "amount_g", "kcal", "protein_g", "carb_g", "fat_g", "fiber_g"],
      },
    },
    totals: {
      type: "object",
      properties: macroProps,
      required: ["kcal", "protein_g", "carb_g", "fat_g", "fiber_g"],
    },
    micros: {
      type: "object",
      properties: {
        sodium_mg: num, sugar_g: num, calcium_mg: num, iron_mg: num, potassium_mg: num,
      },
      required: ["sodium_mg", "sugar_g", "calcium_mg", "iron_mg", "potassium_mg"],
    },
    confidence: num,
    assumptions: { type: "array", items: { type: "string" } },
  },
  required: ["meal_type", "items", "totals", "micros", "confidence", "assumptions"],
};

export type FoodAnalysis = {
  meal_type: "kahvalti" | "ogle" | "aksam" | "ara";
  items: { name: string; amount_g: number; kcal: number; protein_g: number; carb_g: number; fat_g: number; fiber_g: number }[];
  totals: { kcal: number; protein_g: number; carb_g: number; fat_g: number; fiber_g: number };
  micros: Record<string, number>;
  confidence: number;
  assumptions: string[];
};

export async function analyzeFood(input: {
  text?: string;
  imageBase64?: string;
  mimeType?: string;
  localTime: string;
}): Promise<FoodAnalysis> {
  const system = `Sen deneyimli bir diyetisyensin. Kullanıcının yediklerini metinden veya fotoğraftan tanı.
Her yiyeceği ayrı kalem olarak listele, gramajını tahmin et ve besin değerlerini hesapla.
"totals" kalemlerin toplamı olmalı. Öğün türünü saate ve içeriğe göre seç (şu an: ${input.localTime}).
${COMMON_RULES}`;

  const image = input.imageBase64 ? { data: input.imageBase64, mimeType: input.mimeType ?? "image/jpeg" } : undefined;
  const r = await generateJson<FoodAnalysis>(
    MODELS.main, system, input.text?.trim() || "Fotoğraftaki yemeği analiz et.", FOOD_SCHEMA, image,
    // Fotoğrafta tanıma için az düşünme, sadece metinde en az düşünme
    image ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
  );
  // Toplamları modele bırakmadan kalemlerden hesapla
  r.totals = sumItems(r.items, ["kcal", "protein_g", "carb_g", "fat_g", "fiber_g"]) as FoodAnalysis["totals"];
  return r;
}

/** Kalemlerin besin değerlerini toplar (1 ondalık). */
export function sumItems<K extends string>(items: Partial<Record<K, number>>[], keys: K[]): Record<K, number> {
  const out = Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
  for (const it of items) for (const k of keys) out[k] += Number(it[k] ?? 0) || 0;
  for (const k of keys) out[k] = Math.round(out[k] * 10) / 10;
  return out;
}

/**
 * Tüm Gemini çağrıları buradan geçer: JSON şemalı çıktı, düşük düşünme seviyesi (hız),
 * geçici hatalarda otomatik yeniden deneme ve markdown temizliği.
 */
export async function generateJson<T>(
  model: string, system: string, prompt: string, schema: object,
  image?: { data: string; mimeType: string },
  thinkingLevel: ThinkingLevel = ThinkingLevel.MINIMAL,
  /** Yaratıcılık: analizlerde düşük (0.2), tarif çeşitliliği gereken yerlerde daha yüksek. */
  temperature = 0.2,
): Promise<T> {
  const parts: { text?: string; inlineData?: { data: string; mimeType: string } }[] = [];
  if (image) parts.push({ inlineData: image });
  parts.push({ text: prompt });
  return withRetry(model, async (m) => {
    const res = await gemini().models.generateContent({
      model: m,
      contents: [{ role: "user", parts }],
      config: {
        abortSignal: AbortSignal.timeout(CALL_TIMEOUT_MS),
        systemInstruction: system,
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        temperature,
        thinkingConfig: { thinkingLevel },
      },
    });
    return parseJson<T>(res.text);
  });
}

// ---------- Antrenman ----------

const WORKOUT_SCHEMA = {
  type: "object",
  properties: {
    segments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["agirlik", "kardiyo", "hiit", "spor", "esneme", "diger"] },
          description: { type: "string" },
          duration_min: num,
          met: num,
          kcal: num,
        },
        required: ["type", "description", "duration_min", "met", "kcal"],
      },
    },
    total_kcal_burned: num,
    intensity: { type: "string", enum: ["hafif", "orta", "yuksek"] },
    intensity_score: { type: "integer", minimum: 1, maximum: 10 },
    notes: { type: "string" },
  },
  required: ["segments", "total_kcal_burned", "intensity", "intensity_score", "notes"],
};

export type WorkoutAnalysis = {
  segments: { type: string; description: string; duration_min: number; met: number; kcal: number }[];
  total_kcal_burned: number;
  intensity: "hafif" | "orta" | "yuksek";
  intensity_score: number;
  notes: string;
};

export async function analyzeWorkout(text: string, p: {
  weight_kg: number | null; height_cm: number | null; age: number | null; sex: string | null; goal: string;
}): Promise<WorkoutAnalysis> {
  const system = `Sen bir spor fizyoloğusun. Kullanıcının yazdığı antrenmanı bölümlere ayır.
Her bölüm için Compendium of Physical Activities'e göre uygun MET değerini seç
(eğimli koşu bandında eğim ve hızı hesaba kat). kcal alanlarını tahmini doldurman yeterli; kesin hesap kodda yapılır.
"notes" kullanıcının hedefine göre tek cümlelik kısa bir yorum olsun.
${COMMON_RULES}`;
  const prompt = `Profil: kilo ${p.weight_kg ?? "bilinmiyor"} kg, boy ${p.height_cm ?? "?"} cm, yaş ${p.age ?? "?"}, cinsiyet ${p.sex ?? "?"}, hedef ${p.goal}.
Antrenman: ${text}`;
  const r = await generateJson<WorkoutAnalysis>(MODELS.fast, system, prompt, WORKOUT_SCHEMA);
  // Kaloriyi modele bırakmadan kodda hesapla: kcal = MET × kilo × saat
  const kg = p.weight_kg ?? 70;
  for (const seg of r.segments) {
    seg.kcal = Math.round(Number(seg.met) * kg * (Number(seg.duration_min) / 60));
  }
  r.total_kcal_burned = r.segments.reduce((a, x) => a + x.kcal, 0);
  return r;
}

// ---------- Günlük skor geri bildirimi ----------

const FEEDBACK_SCHEMA = {
  type: "object",
  properties: {
    headline: { type: "string" },
    feedback: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 3 },
  },
  required: ["headline", "feedback"],
};

export async function scoreFeedback(context: object): Promise<{ headline: string; feedback: string[] }> {
  const system = `Sen kısa ve net konuşan bir beslenme ve antrenman koçusun.
Sana günün sayıları ve hesaplanmış skor verilecek. Skoru DEĞİŞTİRME.
"headline" en fazla 8 kelimelik özet olsun. "feedback" 1-3 madde: somut, uygulanabilir, gramajlı öneriler
(örn. "Akşam 200 g lor peyniriyle 25 g protein ekle"). Günün henüz bitmediğini saat bilgisinden anla ve buna göre öner.
Türkçe yaz. Sadece JSON döndür.`;
  return generateJson(MODELS.fast, system, JSON.stringify(context), FEEDBACK_SCHEMA);
}

// ---------- Okul maili ----------

const MAIL_SCHEMA = {
  type: "object",
  properties: {
    is_critical: { type: "boolean" },
    category: { type: "string", enum: ["odev", "sinav", "iptal", "duyuru", "onemsiz"] },
    course: { type: ["string", "null"] },
    summary: { type: "string" },
    events: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          type: { type: "string", enum: ["odev", "sinav", "iptal", "duyuru"] },
          start: { type: "string", description: "ISO 8601, +03:00 saat dilimiyle" },
          all_day: { type: "boolean" },
        },
        required: ["title", "type", "start", "all_day"],
      },
    },
    confidence: num,
  },
  required: ["is_critical", "category", "summary", "events", "confidence"],
};

export type MailAnalysis = {
  is_critical: boolean;
  category: "odev" | "sinav" | "iptal" | "duyuru" | "onemsiz";
  course?: string | null;
  summary: string;
  events: { title: string; type: string; start: string; all_day: boolean }[];
  confidence: number;
};

export async function analyzeMail(m: { from: string; subject: string; date: string; body: string }): Promise<MailAnalysis> {
  const received = new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul", weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(new Date(m.date));
  const system = `Bir üniversite öğrencisinin okul e-postalarını ayıklıyorsun. Mailler Türkçe veya İngilizce olabilir; her iki dili de aynı
dikkatle oku, ama "summary" ve "events.title" her zaman Türkçe olsun.
Kritik sayılanlar (şüphedeysen kritik say):
- Her türlü ödev, proje, rapor, lab, quiz, homework, assignment, problem set, submission, deadline, due date bildirimi.
  Moodle/Canvas/LMS/Turnitin gibi sistemlerden gelen otomatik "yeni ödev eklendi", "assignment due", "submission reminder",
  "grade/feedback released" bildirimleri de kritiktir.
- Sınav, vize, final, midterm, quiz, exam tarihleri ve tarih/saat/yer değişiklikleri, sınav yerleri, make-up (bütünleme/mazeret) duyuruları.
- Ders iptali (class cancelled), saat/yer/online'a geçiş değişikliği, ek ders (makeup class).
- Hocadan veya asistandan gelen ve öğrencinin bir şey yapmasını gerektiren her duyuru (kayıt, form doldurma, belge teslimi vb.).
Kritik DEĞİL: kulüp, etkinlik, seminer/webinar daveti, bülten (newsletter), anket (survey), reklam, kampanya,
şifre/güvenlik kodu ve hesap bildirimleri, okul dışı servislerin mailleri, genel kampüs duyuruları.
"category": ödevler odev, sınavlar sinav, iptal/değişiklik iptal, diğer kritik duyurular duyuru, kritik değilse onemsiz.
"course" ders kodu veya adı (örn. MAT201, CHEM101), yoksa null. "summary" en fazla 2 cümle, Türkçe.
"events": mailde geçen her teslim/sınav/iptal tarihi için bir kayıt. "Gelecek salı", "yarın", "next Monday", "tomorrow" gibi göreceli
tarihleri mailin alındığı güne göre gerçek tarihe çevir. İngilizce tarih biçimlerini (Dec 11, 11/12, 12/11) bağlama göre doğru yorumla;
ABD biçimi ay/gün olabilir, emin değilsen en yakın gelecek tarihi seç. Saat yazmıyorsa teslimler için 23:59, diğerleri için
all_day=true ve 09:00 kullan. Tarihler Türkiye saati (+03:00) ile ISO 8601 olsun. Kritikse ama tarih yoksa events boş kalabilir.
Kritik değilse events boş liste olsun.
Sadece JSON döndür.`;
  const prompt = `Mailin alındığı zaman: ${received}
Gönderen: ${m.from}
Konu: ${m.subject}

${m.body.slice(0, 4000)}`;
  return generateJson<MailAnalysis>(MODELS.main, system, prompt, MAIL_SCHEMA);
}
