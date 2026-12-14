# AI Personal Agenda

**Spor, beslenme ve okul takibini tek yerde toplayan, iPhone'a uygulama gibi kurulan ve Google Gemini ile çalışan kişisel ajanda.**

*A Gemini-powered personal PWA for nutrition, training and school-email tracking, built for iPhone.*

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3FCF8E?logo=supabase&logoColor=white)
![Gemini](https://img.shields.io/badge/Google-Gemini_API-4285F4?logo=google&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-iOS_16.4+-5A0FC8?logo=pwa&logoColor=white)

---

## Proje özeti

Bir üniversite öğrencisinin günlük hayatındaki üç dağınık işi tek ekranda birleştirir:

- **Ne yedim?** Yemeğin fotoğrafını çek veya yaz. Kalori, makro ve mikro besinleri yapay zeka hesaplasın.
- **Bugün ne kadar iyiydim?** Antrenmana ve beslenmeye göre her gün 0-100 arası bir performans skoru.
- **Okulda neyi kaçırmamalıyım?** Okul maillerindeki ödev, sınav ve ders iptallerini ayıklayıp ajandaya ekler ve telefona anlık bildirim gönderir.

Uygulama bir **PWA**'dır: Safari'den "Ana Ekrana Ekle" ile iPhone'a kurulur, App Store gerekmez. Arayüz Türkçedir, birimler gram ve kcal'dir.

## Öne çıkan özellikler

| | Özellik | Açıklama |
|---|---|---|
| 📸 | **Multimodal yemek takibi** | Fotoğraf, metin veya ikisi birlikte. Gemini yiyecekleri tanır, gramajı tahmin eder, kalori, protein, karbonhidrat, yağ, lif ve mikro besinleri hesaplar. Emin olmadığı noktaları varsayım olarak gösterir. |
| 🥗 | **Kilere göre dinamik diyet planı** | Evdeki malzemeler (yazarak veya dolap fotoğrafıyla) kaydedilir. Gemini günün kalan öğünlerini, o güne kadar yenenleri ve antrenmanı hesaba katarak bu malzemelerle **tarifli** planlar: tarif adı, süre, gramajlı malzemeler ve kısa yapılış adımları tek çağrıda gelir ve kaydedilir. |
| 🔁 | **Eksik malzeme ikamesi** | Plandaki bir malzeme evde yoksa tek dokunuşla kilerdeki başka malzemelerle değiştirilir. Öğünün kalorisi ve makroları korunur. |
| 🍳 | **Başka tarif öner** | Beğenilmeyen tek bir öğün, aynı kalori/makro hedefiyle farklı bir tarifle değiştirilir; önceki tarifler tekrar önerilmez. |
| 🏋️ | **Dinamik günlük performans skoru** | Antrenman serbest metinle girilir ("30 dk ağırlık + 15 dk eğimli yürüyüş"). MET tabanlı kalori hesabı yapılır ve günün hedefi yakılan kaloriye göre büyür. Skor 0-100 arasıdır: kalori uyumu 40, makro uyumu 35, antrenman 25 puan. Yapay zeka kısa geri bildirim verir. |
| 📬 | **Akıllı e-posta filtreleme** | Okul mailleri kişisel Gmail'e yönlendirilir. Küçük bir Google Apps Script her dakika yeni mailleri uygulamaya iletir. Gemini Türkçe ve İngilizce mailleri okur; ödev, sınav ve iptalleri ayıklar, göreceli tarihleri ("next Monday") gerçek tarihe çevirir. |
| 🔔 | **Anlık bildirim ve hatırlatma** | Kritik mail geldiğinde anında, sonra 1 gün ve 3 saat kala iPhone'a Web Push bildirimi gelir. |
| 👥 | **Davetle paylaşım** | Uygulamanın sahibi arkadaşlarının e-postalarını ekler. Herkesin verisi birbirinden ayrıdır ve her kullanıcı yapay zekayı kendi ücretsiz Gemini anahtarıyla kullanır. |

## Ekran görüntüleri

| Bugün | Beslenme | Diyet planı | Ajanda |
|---|---|---|---|
| ![Bugün ekranı](docs/screenshots/bugun.png) | ![Beslenme ekranı](docs/screenshots/beslenme.png) | ![Diyet ekranı](docs/screenshots/diyet.png) | ![Ajanda ekranı](docs/screenshots/ajanda.png) |

> Görselleri `docs/screenshots/` klasörüne bu isimlerle eklemek yeterli.

## Kullanılan teknolojiler ve mimari

| Katman | Araç | Görevi |
|---|---|---|
| Arayüz | **Next.js 16 (App Router), React 19, Tailwind CSS 4** | iPhone'a uygun, ana ekrana kurulabilen PWA |
| Sunucu | **Next.js Route Handlers (Vercel)** | Yapay zeka çağrıları ve anahtarlar sadece sunucuda |
| Veritabanı ve giriş | **Supabase (Postgres, Auth, Row Level Security)** | Her kullanıcı sadece kendi satırlarını görür |
| Yapay zeka | **Google Gemini API** (`@google/genai`) | Yapılandırılmış JSON çıktıyla görsel ve metin analizi |
| Bildirim | **Web Push (VAPID)** + Service Worker | iOS 16.4+ ana ekran uygulamasına anlık bildirim |
| Mail köprüsü | **Google Apps Script** | Kişisel Gmail'den yeni okul maillerini her dakika iletir |

### Yapay zeka akışı

```
Fotoğraf / metin ──► /api/food ──► Gemini (JSON şeması) ──► kalori + makro + mikro ──► Supabase
Antrenman metni ──► /api/workout ──► Gemini (MET tablosu) ──► yakılan kalori ──► günün hedefi büyür
Kiler + hedef ──► /api/plan ──► Gemini ──► kalan öğünler; "Evde yok" ──► /api/plan/substitute ──► makroyu koruyan ikame; "Başka tarif" ──► /api/plan/alternate ──► aynı hedefte yeni tarif
Okul maili ──► Gmail ──► Apps Script (1 dk) ──► /api/ingest ──► Gemini ──► ajanda + bildirim kuyruğu ──► Web Push
```

Her yapay zeka çağrısı **JSON şeması** ile yapılır. Model serbest metin değil, doğrudan veritabanına yazılabilecek yapılandırılmış veri döndürür. Hesaplanabilen her şey (günlük hedef, skor, hatırlatma zamanları) yapay zekaya bırakılmaz, kodda deterministik olarak hesaplanır.

### Güvenlik notları

- Gemini anahtarı sadece sunucu tarafında, çevre değişkeninde durur.
- Tüm tablolarda Row Level Security vardır.
- Mail köprüsü kullanıcıya özel rastgele bir anahtarla çalışır. Gizli veritabanı anahtarı gerektirmez, `SECURITY DEFINER` fonksiyonları kullanılır.
- Uygulamaya yalnızca sahibin izin listesine eklediği e-postalar girebilir; bu kural hem sunucuda hem de veritabanı güvenlik politikalarında uygulanır.

## Kurulum

Gerekenler: Node.js 20+, ücretsiz bir [Supabase](https://supabase.com) projesi, [Google AI Studio](https://aistudio.google.com) API anahtarı ve yayınlamak için bir [Vercel](https://vercel.com) hesabı.

1. **Projeyi indir**
   ```bash
   git clone https://github.com/<kullanici-adin>/ai-personal-agenda.git
   cd ai-personal-agenda
   npm install
   ```
2. **Veritabanını kur.** Supabase > SQL Editor'da şu dosyaları sırayla çalıştır:
   `supabase/schema.sql` → `supabase/phase3.sql` → `supabase/phase5_members.sql` → `supabase/phase6_hardening.sql` → `supabase/phase7_ai_keys.sql` → `supabase/phase8_security.sql`
   (`phase5_members.sql` ilk kayıt olan kullanıcıyı uygulamanın sahibi yapar. Bu yüzden ilk iki dosyadan sonra uygulamaya kayıt ol, kalanları sonra çalıştır.)
3. **Ayarları gir.** `.env.example` dosyasını `.env.local` adıyla kopyala ve kendi değerlerini yaz.
4. **Çalıştır**
   ```bash
   npm run dev
   ```
   Ardından http://localhost:3000 adresini aç.
5. **Yayınla (isteğe bağlı).** Repoyu Vercel'e bağla ve `.env.example`'daki değişkenleri Vercel ayarlarına gir.
6. **iPhone'a kur.** Safari'de adresi aç, Paylaş > Ana Ekrana Ekle. Bildirimleri Profil sayfasından aç.
7. **Okul maili (isteğe bağlı).** Okul mailini kişisel Gmail'ine yönlendir. Uygulamada Profil > Okul maili bölümünden kodu kopyala ve [script.google.com](https://script.google.com)'da yeni projeye yapıştırıp `kurulum` fonksiyonunu çalıştır.

## Geliştirme notu

Bu proje, kendi günlük ihtiyacımı çözmek için **yapay zeka destekli geliştirme (AI-assisted development)** yaklaşımıyla hayata geçirildi. Ürün fikri, özellik listesi, kullanıcı deneyimi kararları, test ve geri bildirim süreci bana ait. Kodun yazılması, mimari öneriler ve kurulumda bir yapay zeka kodlama asistanıyla (Claude) birlikte çalıştım. Her özelliği kendi iPhone'umda gerçek kullanımla test edip geri bildirimle iyileştirdim.

Bu yaklaşım, kodlama geçmişi olmayan biri olarak bir problemi tanımlamayı, doğru soruları sormayı ve yapay zeka araçlarını yönlendirerek çalışan bir ürün çıkarmayı öğrenmemi sağladı.

## Lisans

[MIT](LICENSE)
