-- Ajanda veritabanı şeması
-- Supabase > SQL Editor içine yapıştırılıp "Run" ile bir kez çalıştırılır.
-- Her tabloda "satır düzeyi güvenlik" (RLS) açıktır: herkes sadece kendi verisini görür.

create extension if not exists "pgcrypto";

-- 1) Profil ve hedefler
create table if not exists public.profile (
  user_id uuid primary key references auth.users(id) on delete cascade,
  height_cm numeric,
  weight_kg numeric,
  age int,
  sex text check (sex in ('erkek','kadin')),
  goal text check (goal in ('yag_yakimi','kas_kazanimi','koruma')) default 'koruma',
  activity_level text check (activity_level in ('dusuk','orta','yuksek')) default 'orta',
  kcal_target int,
  protein_g int,
  carb_g int,
  fat_g int,
  fiber_g int default 30,
  sugar_g int default 50,
  sodium_mg int default 2300,
  updated_at timestamptz default now()
);

-- 2) Yemek günlüğü
create table if not exists public.food_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  eaten_at timestamptz not null default now(),
  log_date date not null default (now() at time zone 'Europe/Istanbul')::date,
  meal_type text check (meal_type in ('kahvalti','ogle','aksam','ara')) default 'ara',
  source text check (source in ('metin','foto')) default 'metin',
  raw_text text,
  items jsonb not null default '[]',
  kcal numeric not null default 0,
  protein_g numeric not null default 0,
  carb_g numeric not null default 0,
  fat_g numeric not null default 0,
  fiber_g numeric not null default 0,
  micros jsonb not null default '{}',
  confidence numeric,
  assumptions jsonb default '[]',
  thumb_path text,
  created_at timestamptz default now()
);
create index if not exists food_logs_user_date on public.food_logs(user_id, log_date);

-- 3) Antrenmanlar (Faz 2)
create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  log_date date not null default (now() at time zone 'Europe/Istanbul')::date,
  raw_text text,
  segments jsonb not null default '[]',
  kcal_burned numeric not null default 0,
  intensity text,
  intensity_score int,
  notes text,
  created_at timestamptz default now()
);
create index if not exists workouts_user_date on public.workouts(user_id, log_date);

-- 4) Günlük özet ve skor (Faz 2)
create table if not exists public.daily_summary (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  log_date date not null,
  dyn_kcal_target int,
  dyn_macros jsonb,
  eaten jsonb,
  burned_kcal numeric,
  score int check (score between 0 and 100),
  breakdown jsonb,
  headline text,
  feedback jsonb,
  updated_at timestamptz default now(),
  primary key (user_id, log_date)
);

-- 5) Buzdolabı / kiler envanteri (Faz 4)
create table if not exists public.pantry_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,
  category text,
  quantity numeric,
  unit text default 'g',
  status text check (status in ('var','az','bitti')) default 'var',
  per100 jsonb,
  updated_at timestamptz default now()
);

-- 6) Diyet planı (Faz 4)
create table if not exists public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  plan_date date not null,
  meal_type text,
  title text,
  ingredients jsonb not null default '[]',
  macros jsonb,
  status text check (status in ('planlandi','yendi','degisti')) default 'planlandi',
  created_at timestamptz default now()
);

-- 7) Okul mailleri (Faz 3)
create table if not exists public.emails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  gmail_id text unique,
  sender text,
  subject text,
  received_at timestamptz,
  is_critical boolean,
  category text,
  course text,
  summary text,
  created_at timestamptz default now()
);

-- 8) Ajanda (Faz 3)
create table if not exists public.agenda_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null,
  type text check (type in ('odev','sinav','iptal','duyuru','antrenman','diger')) default 'diger',
  course text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean default false,
  source_email uuid references public.emails(id) on delete set null,
  done boolean default false,
  created_at timestamptz default now()
);

-- 9) Bildirim abonelikleri (Faz 3)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  endpoint text unique not null,
  keys jsonb not null,
  device_name text,
  created_at timestamptz default now()
);

-- 10) Bildirim kuyruğu (Faz 3)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text,
  url text,
  send_at timestamptz not null,
  sent boolean default false,
  event_id uuid references public.agenda_events(id) on delete cascade
);

-- Güvenlik: her tabloda RLS + "sadece kendi satırların" kuralı
do $$
declare t text;
begin
  foreach t in array array['profile','food_logs','workouts','daily_summary','pantry_items',
                           'meal_plans','emails','agenda_events','push_subscriptions','notifications']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Küçük yemek fotoğrafları için gizli depolama alanı (Faz 2)
insert into storage.buckets (id, name, public) values ('thumbs','thumbs', false)
on conflict (id) do nothing;
drop policy if exists thumbs_own on storage.objects;
create policy thumbs_own on storage.objects for all
  using (bucket_id = 'thumbs' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'thumbs' and (storage.foldername(name))[1] = auth.uid()::text);
