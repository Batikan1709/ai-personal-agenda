-- Bağımsız denetim düzeltmeleri. Tekrar çalıştırılabilir (idempotent).

-- 1) Mail köprüsü anahtarı: kullanıcı izin listesinden çıkarılmışsa eski anahtar da çalışmasın.
create or replace function public.ingest_user(p_token text)
returns uuid language sql security definer set search_path = '' stable as $$
  select p.user_id
  from public.profile p
  join auth.users u on u.id = p.user_id
  join public.app_members m on m.email = lower(u.email)
  where p.ingest_token = p_token and length(p_token) >= 32
$$;
revoke all on function public.ingest_user(text) from public, anon, authenticated;

-- 2) Elle eklenen olaylara hatırlatma: sadece izin listesindeki üyeler.
create or replace function public.add_event_reminders(p_event uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.agenda_events where id = p_event and user_id = auth.uid()
  ) or not public.is_member() then
    raise exception 'olay bulunamadı';
  end if;
  delete from public.notifications where event_id = p_event and not sent;
  perform public.queue_event_reminders(p_event, false);
end $$;
revoke execute on function public.add_event_reminders(uuid) from public, anon;
grant execute on function public.add_event_reminders(uuid) to authenticated;

-- 3) Yemek fotoğrafı deposu: sadece giriş yapmış üyeler, sadece kendi klasörü.
drop policy if exists thumbs_own on storage.objects;
create policy thumbs_own on storage.objects for all to authenticated
  using (bucket_id = 'thumbs' and (storage.foldername(name))[1] = auth.uid()::text and public.is_member())
  with check (bucket_id = 'thumbs' and (storage.foldername(name))[1] = auth.uid()::text and public.is_member());
