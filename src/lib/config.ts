// Supabase'in herkese açık (tarayıcıda kullanılması güvenli) bağlantı bilgileri.
// Gizli değildir: verileri satır düzeyi güvenlik (RLS) kuralları korur. Değerler .env.local / Vercel ayarlarından gelir.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
