"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config";

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(
      SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY,
      { auth: { persistSession: true, autoRefreshToken: true } },
    );
  }
  return client;
}

/** Sunucudaki API'ye oturum anahtarıyla istek atar. */
export async function api<T>(path: string, body: unknown): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const token = data.session?.access_token;
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("İnternet bağlantısı yok gibi görünüyor. Tekrar dene.");
  }
  // Sunucu zaman aşımı gibi durumlarda cevap JSON olmayabilir: anlaşılır bir mesaj göster.
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) {
    if (res.status === 504) throw new Error("İşlem çok uzun sürdü. Biraz sonra tekrar dene.");
    throw new Error(json?.error ?? "Bir hata oluştu, tekrar dene.");
  }
  return json as T;
}
