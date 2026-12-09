-- Her kullanıcının kendi Gemini API anahtarı. Sahip (owner) sunucudaki GEMINI_API_KEY'i kullanır;
-- diğer kullanıcılar kendi anahtarlarını girmeden yapay zeka özelliklerini kullanamaz.
create table if not exists public.user_ai_keys (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  api_key text not null check (length(api_key) between 20 and 200),
  updated_at timestamptz default now()
);
alter table public.user_ai_keys enable row level security;
drop policy if exists own_rows on public.user_ai_keys;
create policy own_rows on public.user_ai_keys for all to authenticated
  using (user_id = auth.uid() and public.is_member())
  with check (user_id = auth.uid() and public.is_member());
revoke all on public.user_ai_keys from anon;
grant select, insert, update, delete on public.user_ai_keys to authenticated;

-- Gmail otomasyonu (token ile) için: kullanıcının anahtarı ve sahip olup olmadığı
create or replace function public.ingest_ai_key(p_token text)
returns jsonb language plpgsql security definer set search_path = '' stable as $$
declare uid uuid := public.ingest_user(p_token);
begin
  if uid is null then raise exception 'gecersiz anahtar'; end if;
  return jsonb_build_object(
    'key', (select api_key from public.user_ai_keys where user_id = uid),
    'owner', exists (
      select 1 from public.app_members m join auth.users u on lower(u.email) = m.email
      where u.id = uid and m.is_owner
    )
  );
end $$;
revoke all on function public.ingest_ai_key(text) from public;
grant execute on function public.ingest_ai_key(text) to anon, authenticated;
