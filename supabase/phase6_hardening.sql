-- Güvenlik sıkılaştırma: veri tablolarına sadece izin listesindeki (app_members) kullanıcılar erişebilir.
-- Listede olmayan biri hesap açsa bile veritabanına tek satır yazamaz/okuyamaz.
do $$
declare t text;
begin
  foreach t in array array['profile','food_logs','workouts','daily_summary','pantry_items',
                           'meal_plans','emails','agenda_events','push_subscriptions','notifications','push_keys']
  loop
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all to authenticated
      using (user_id = auth.uid() and public.is_member())
      with check (user_id = auth.uid() and public.is_member())', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
revoke all on public.app_members from anon;
-- Giriş yapmamış (anon) istemci bu fonksiyonu çağıramasın.
revoke execute on function public.add_event_reminders(uuid) from public, anon;
grant execute on function public.add_event_reminders(uuid) to authenticated;
