alter table public.profiles drop constraint if exists driver_must_have_referral;

create or replace function public.handle_new_tawreeda_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_role text;
  v_vehicles text[];
begin
  v_role := coalesce(new.raw_user_meta_data->>'role', 'owner');
  if v_role not in ('owner','driver') then raise exception 'نوع الحساب غير صالح'; end if;
  v_vehicles := coalesce(array(
    select jsonb_array_elements_text(coalesce(new.raw_user_meta_data->'vehicle_types','[]'::jsonb))
  ), array[]::text[]);
  if v_role = 'driver' and cardinality(v_vehicles) = 0 then
    raise exception 'حدد نوع سيارة واحداً على الأقل';
  end if;
  insert into public.profiles(id,full_name,phone,role,vehicle_types,referred_by_code,city,bio,experience_years)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''),'مستخدم توريدة'),
    coalesce(new.phone,''),
    v_role,
    v_vehicles,
    null,
    nullif(trim(new.raw_user_meta_data->>'city'),''),
    nullif(trim(new.raw_user_meta_data->>'bio'),''),
    greatest(0,coalesce(nullif(new.raw_user_meta_data->>'experience_years','')::integer,0))
  );
  return new;
end;
$$;

create or replace function public.list_driver_candidates()
returns table(id uuid, full_name text, city text, bio text, experience_years integer, vehicle_types text[])
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists(select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner') then
    raise exception 'هذه القائمة متاحة لملاك السيارات فقط';
  end if;
  return query select p.id,p.full_name,p.city,p.bio,p.experience_years,p.vehicle_types
  from public.profiles p where p.role = 'driver' order by p.experience_years desc limit 100;
end;
$$;
revoke all on function public.list_driver_candidates() from public;
grant execute on function public.list_driver_candidates() to authenticated;

create or replace function public.get_offer_applicants(p_offer_id uuid)
returns table(application_id uuid, driver_id uuid, full_name text, city text, bio text, experience_years integer, vehicle_types text[], message text, application_status text)
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists(select 1 from public.vehicle_offers o where o.id=p_offer_id and o.owner_id=auth.uid()) then
    raise exception 'غير مصرح بعرض المتقدمين لهذا العرض';
  end if;
  return query
  select a.id,p.id,p.full_name,p.city,p.bio,p.experience_years,p.vehicle_types,a.message,a.status
  from public.driver_applications a join public.profiles p on p.id=a.driver_id
  where a.offer_id=p_offer_id order by a.created_at desc;
end;
$$;
revoke all on function public.get_offer_applicants(uuid) from public;
grant execute on function public.get_offer_applicants(uuid) to authenticated;
