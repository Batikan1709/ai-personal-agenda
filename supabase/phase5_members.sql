-- Paylaşım: uygulamayı kullanabilecek e-postalar. Sahip (is_owner) arkadaş ekler/çıkarır.
create table if not exists public.app_members (
  email text primary key check (email = lower(email)),
  is_owner boolean not null default false,
  added_at timestamptz default now()
);
alter table public.app_members enable row level security;

-- İlk kullanıcı (uygulamanın sahibi) otomatik olarak sahip olur.
insert into public.app_members (email, is_owner)
select lower(email), true from auth.users order by created_at asc limit 1
on conflict (email) do update set is_owner = true;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from app_members where email = lower(auth.jwt() ->> 'email'));
$$;
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from app_members where email = lower(auth.jwt() ->> 'email') and is_owner);
$$;
revoke all on function public.is_member(), public.is_owner() from public, anon;
grant execute on function public.is_member(), public.is_owner() to authenticated;

drop policy if exists owner_all on public.app_members;
create policy owner_all on public.app_members for all to authenticated
  using (public.is_owner()) with check (public.is_owner() and not is_owner);
grant select, insert, delete on public.app_members to authenticated;
