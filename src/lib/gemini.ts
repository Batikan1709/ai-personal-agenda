import { AsyncLocalStorage } from "node:async_hooks";
import { GoogleGenAI } from "@google/genai";

/** Model adları tek yerde: değiştirmek için sadece burayı veya Vercel ayarlarını güncelle. */
export const MODELS = {
  main: process.env.GEMINI_MODEL_MAIN ?? "gemini-3.5-flash",
  lite: process.env.GEMINI_MODEL_LITE ?? "gemini-3.1-flash-lite",
};

/**
 * İsteğe özel Gemini anahtarı: her kullanıcı kendi anahtarıyla çalışır (sahip sunucudaki anahtarı kullanır).
 * Anahtar, istek başında setRequestAiKey() ile bu isteğin bağlamına yazılır.
 */
const aiKey = new AsyncLocalStorage<string>();
const clients = new Map<string, GoogleGenAI>();
export class NoAiKeyError extends Error {
  constructor() {
    super("Yapay zeka için Profil > Gemini anahtarım bölümüne kendi ücretsiz anahtarını gir");
  }
}
export function setRequestAiKey(key: string) {
  aiKey.enterWith(key);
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
    model: MODELS.lite, contents: "ok yaz", config: { maxOutputTokens: 5 },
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

  const parts: { text?: string; inlineData?: { data: string; mimeType: string } }[] = [];
  if (input.imageBase64) {
    parts.push({ inlineData: { data: input.imageBase64, mimeType: input.mimeType ?? "image/jpeg" } });
  }
  parts.push({ text: input.text?.trim() || "Fotoğraftaki yemeği analiz et." });

  const res = await gemini().models.generateContent({
    model: MODELS.main,
    contents: [{ role: "user", parts }],
    config: {
      systemInstruction: system,
      responseMimeType: "application/json",
      responseJsonSchema: FOOD_SCHEMA,
      temperature: 0.2,
    },
  });
  const text = res.text;
  if (!text) throw new Error("Gemini boş cevap döndürdü");
  return JSON.parse(text) as FoodAnalysis;
}

export async function generateJson<T>(
  model: string, system: string, prompt: string, schema: object,
  image?: { data: string; mimeType: string },
): Promise<T> {
  const parts: { text?: string; inlineData?: { data: string; mimeType: string } }[] = [];
  if (image) parts.push({ inlineData: image });
  parts.push({ text: prompt });
  const res = await gemini().models.generateContent({
    model,
    contents: [{ role: "user", parts }],
    config: {
      systemInstruction: system,
      responseMimeType: "application/json",
      responseJsonSchema: schema,
      temperature: 0.2,
    },
  });
  if (!res.text) throw new Error("Gemini boş cevap döndürdü");
  return JSON.parse(res.text) as T;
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
(eğimli koşu bandında eğim ve hızı hesaba kat) ve kcal = MET × kilo(kg) × süre(saat) ile hesapla.
"total_kcal_burned" bölümlerin toplamıdır (dinlenme metabolizması dahil brüt değer).
"notes" kullanıcının hedefine göre tek cümlelik kısa bir yorum olsun.
${COMMON_RULES}`;
  const prompt = `Profil: kilo ${p.weight_kg ?? "bilinmiyor"} kg, boy ${p.height_cm ?? "?"} cm, yaş ${p.age ?? "?"}, cinsiyet ${p.sex ?? "?"}, hedef ${p.goal}.
Antrenman: ${text}`;
  return generateJson<WorkoutAnalysis>(MODELS.main, system, prompt, WORKOUT_SCHEMA);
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
  return generateJson(MODELS.main, system, JSON.stringify(context), FEEDBACK_SCHEMA);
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
