-- Faz 3: okul maili alımı, bildirim anahtarları ve hatırlatmalar.
-- Supabase > SQL Editor içinde bir kez çalıştırılır. Tekrar çalıştırmak güvenlidir.

alter table public.profile
  add column if not exists ingest_token text unique,
  add column if not exists school_email text;

-- Bildirim (Web Push) imza anahtarları, kullanıcı başına bir çift
create table if not exists public.push_keys (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  public_key text not null,
  private_key text not null,
  created_at timestamptz default now()
);
alter table public.push_keys enable row level security;
drop policy if exists own_rows on public.push_keys;
create policy own_rows on public.push_keys for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.push_keys to authenticated;

create index if not exists notifications_due on public.notifications(user_id, sent, send_at);
create index if not exists agenda_user_start on public.agenda_events(user_id, starts_at);

-- Ajandaya eklenen her olay için hatırlatmaları kuyruğa yazar: hemen, 1 gün önce, 3 saat önce (geçmişte kalanlar hariç)
create or replace function public.queue_event_reminders(p_event uuid, p_now_too boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.agenda_events;
begin
  select * into e from public.agenda_events where id = p_event;
  if e.id is null then return; end if;
  if p_now_too then
    insert into public.notifications(user_id, title, body, url, send_at, event_id)
    values (e.user_id, 'Yeni: ' || e.title,
            to_char(e.starts_at at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI'), '/ajanda', now(), e.id);
  end if;
  if e.starts_at - interval '1 day' > now() then
    insert into public.notifications(user_id, title, body, url, send_at, event_id)
    values (e.user_id, 'Yarın: ' || e.title,
            to_char(e.starts_at at time zone 'Europe/Istanbul', 'DD.MM HH24:MI'), '/ajanda', e.starts_at - interval '1 day', e.id);
  end if;
  if e.starts_at - interval '3 hours' > now() then
    insert into public.notifications(user_id, title, body, url, send_at, event_id)
    values (e.user_id, '3 saat kaldı: ' || e.title,
            to_char(e.starts_at at time zone 'Europe/Istanbul', 'HH24:MI'), '/ajanda', e.starts_at - interval '3 hours', e.id);
  end if;
end $$;
revoke all on function public.queue_event_reminders(uuid, boolean) from public, anon, authenticated;

-- Uygulamadan elle eklenen olaylar da hatırlatma alsın
create or replace function public.add_event_reminders(p_event uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.agenda_events where id = p_event and user_id = auth.uid()) then
    raise exception 'olay bulunamadı';
  end if;
  delete from public.notifications where event_id = p_event and not sent;
  perform public.queue_event_reminders(p_event, false);
end $$;
grant execute on function public.add_event_reminders(uuid) to authenticated;

-- Gmail otomasyonu için: anahtar (token) ile kullanıcıyı bulur
create or replace function public.ingest_user(p_token text)
returns uuid language sql security definer set search_path = '' stable as $$
  select user_id from public.profile where ingest_token = p_token and length(p_token) >= 32
$$;
revoke all on function public.ingest_user(text) from public, anon, authenticated;

-- Daha önce işlenmiş mail kimliklerini döndürür
create or replace function public.ingest_known_ids(p_token text, p_ids text[])
returns text[] language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.ingest_user(p_token);
begin
  if uid is null then raise exception 'gecersiz anahtar'; end if;
  return array(select gmail_id from public.emails where user_id = uid and gmail_id = any(p_ids));
end $$;

-- Ayıklanmış bir maili ve tarihlerini kaydeder, hatırlatmaları kurar
create or replace function public.ingest_save(p_token text, p_email jsonb, p_events jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.ingest_user(p_token);
  eid uuid;
  evid uuid;
  ev jsonb;
begin
  if uid is null then raise exception 'gecersiz anahtar'; end if;
  insert into public.emails(user_id, gmail_id, sender, subject, received_at, is_critical, category, course, summary)
  values (uid, p_email->>'gmail_id', p_email->>'sender', p_email->>'subject',
          (p_email->>'received_at')::timestamptz, (p_email->>'is_critical')::boolean,
          p_email->>'category', p_email->>'course', p_email->>'summary')
  on conflict (gmail_id) do nothing
  returning id into eid;
  if eid is null then return; end if;
  for ev in select * from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) loop
    insert into public.agenda_events(user_id, title, type, course, starts_at, all_day, source_email)
    values (uid, ev->>'title', coalesce(ev->>'type', 'diger'), p_email->>'course',
            (ev->>'start')::timestamptz, coalesce((ev->>'all_day')::boolean, false), eid)
    returning id into evid;
    perform public.queue_event_reminders(evid, true);
  end loop;
  -- Tarihi olmayan kritik duyurular için de anında bildirim
  if (p_email->>'is_critical')::boolean and jsonb_array_length(coalesce(p_events, '[]'::jsonb)) = 0 then
    insert into public.notifications(user_id, title, body, url, send_at)
    values (uid, coalesce(p_email->>'course', 'Okul') || ': ' || left(p_email->>'subject', 60),
            left(p_email->>'summary', 160), '/ajanda', now());
  end if;
end $$;

-- Zamanı gelen bildirimleri, abonelikleri ve imza anahtarlarını verir; bildirimleri "gönderildi" işaretler
create or replace function public.ingest_due(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.ingest_user(p_token); result jsonb;
begin
  if uid is null then raise exception 'gecersiz anahtar'; end if;
  with due as (
    update public.notifications set sent = true
    where user_id = uid and not sent and send_at <= now()
    returning title, body, url
  )
  select jsonb_build_object(
    'notifications', coalesce((select jsonb_agg(to_jsonb(d)) from due d), '[]'::jsonb),
    'subscriptions', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'keys', s.keys))
                               from public.push_subscriptions s where s.user_id = uid), '[]'::jsonb),
    'vapid', (select jsonb_build_object('public_key', k.public_key, 'private_key', k.private_key)
              from public.push_keys k where k.user_id = uid)
  ) into result;
  return result;
end $$;

-- Süresi dolmuş bir aboneliği siler
create or replace function public.ingest_drop_subscription(p_token text, p_endpoint text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.ingest_user(p_token);
begin
  if uid is null then raise exception 'gecersiz anahtar'; end if;
  delete from public.push_subscriptions where user_id = uid and endpoint = p_endpoint;
end $$;

grant execute on function public.ingest_known_ids(text, text[]) to anon, authenticated;
grant execute on function public.ingest_save(text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.ingest_due(text) to anon, authenticated;
grant execute on function public.ingest_drop_subscription(text, text) to anon, authenticated;
