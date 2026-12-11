-- Tawreeda vehicle-owner / driver matching model.
alter table public.profiles
  add column if not exists city text,
  add column if not exists bio text,
  add column if not exists experience_years integer not null default 0 check (experience_years >= 0),
  add column if not exists wallet_balance integer not null default 10000 check (wallet_balance >= 0);

-- Existing delivery-request data is retained for audit/history, but the new app flow uses vehicle_offers.
create table if not exists public.vehicle_offers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  vehicle_type text not null,
  make_model text not null,
  model_year integer,
  city text not null,
  work_type text not null check (work_type in ('daily', 'monthly', 'flexible')),
  target_amount integer check (target_amount is null or target_amount >= 0),
  fuel_terms text,
  maintenance_terms text,
  conditions text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists vehicle_offers_active_city_idx on public.vehicle_offers(is_active, city, created_at desc);
create index if not exists vehicle_offers_owner_idx on public.vehicle_offers(owner_id, created_at desc);

create table if not exists public.driver_applications (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.vehicle_offers(id) on delete cascade,
  driver_id uuid not null references public.profiles(id) on delete cascade,
  message text,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (offer_id, driver_id)
);
create index if not exists driver_applications_driver_idx on public.driver_applications(driver_id, created_at desc);
create index if not exists driver_applications_offer_idx on public.driver_applications(offer_id, created_at desc);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.vehicle_offers(id),
  application_id uuid not null unique references public.driver_applications(id),
  owner_id uuid not null references public.profiles(id),
  driver_id uuid not null references public.profiles(id),
  owner_fee integer not null default 1000 check (owner_fee = 1000),
  driver_fee integer not null default 1000 check (driver_fee = 1000),
  status text not null default 'active' check (status in ('active','completed','cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists matches_owner_idx on public.matches(owner_id, created_at desc);
create index if not exists matches_driver_idx on public.matches(driver_id, created_at desc);

alter table public.vehicle_offers enable row level security;
alter table public.driver_applications enable row level security;
alter table public.matches enable row level security;

grant select, insert, update on public.vehicle_offers to authenticated;
grant select, insert, update on public.driver_applications to authenticated;
grant select on public.matches to authenticated;

drop policy if exists "vehicle_offers_public_read" on public.vehicle_offers;
create policy "vehicle_offers_public_read" on public.vehicle_offers
for select to authenticated using (is_active or owner_id = (select auth.uid()));
drop policy if exists "vehicle_offers_owner_insert" on public.vehicle_offers;
create policy "vehicle_offers_owner_insert" on public.vehicle_offers
for insert to authenticated with check (
  owner_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'owner'
  )
);
drop policy if exists "vehicle_offers_owner_update" on public.vehicle_offers;
create policy "vehicle_offers_owner_update" on public.vehicle_offers
for update to authenticated using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

drop policy if exists "applications_participant_read" on public.driver_applications;
create policy "applications_participant_read" on public.driver_applications
for select to authenticated using (
  driver_id = (select auth.uid()) or exists (
    select 1 from public.vehicle_offers o
    where o.id = offer_id and o.owner_id = (select auth.uid())
  )
);
drop policy if exists "drivers_apply" on public.driver_applications;
create policy "drivers_apply" on public.driver_applications
for insert to authenticated with check (
  driver_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'driver'
  ) and exists (
    select 1 from public.vehicle_offers o where o.id = offer_id and o.is_active
  )
);
drop policy if exists "driver_withdraw_application" on public.driver_applications;
create policy "driver_withdraw_application" on public.driver_applications
for update to authenticated using (driver_id = (select auth.uid()))
with check (driver_id = (select auth.uid()) and status in ('pending','withdrawn'));

drop policy if exists "matches_participants_read" on public.matches;
create policy "matches_participants_read" on public.matches
for select to authenticated using (owner_id = (select auth.uid()) or driver_id = (select auth.uid()));

-- Owner acceptance creates a match atomically and charges 1000 wallet credits from each party.
-- Contact details remain private until this mutual acceptance operation succeeds.
create or replace function public.accept_driver_application(p_application_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.driver_applications;
  v_offer public.vehicle_offers;
  v_match public.matches;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً'; end if;

  select * into v_app from public.driver_applications
  where id = p_application_id for update;
  if not found then raise exception 'الطلب غير موجود'; end if;

  select * into v_offer from public.vehicle_offers
  where id = v_app.offer_id for update;
  if not found or v_offer.owner_id <> auth.uid() then
    raise exception 'هذه العملية متاحة لمالك السيارة فقط';
  end if;
  if v_app.status <> 'pending' or not v_offer.is_active then
    raise exception 'هذا الطلب لم يعد متاحاً';
  end if;
  if exists (select 1 from public.matches m where m.offer_id = v_offer.id and m.status = 'active') then
    raise exception 'تم ربط سائق بهذه السيارة بالفعل';
  end if;

  update public.profiles set wallet_balance = wallet_balance - 1000
  where id = v_offer.owner_id and wallet_balance >= 1000;
  if not found then raise exception 'رصيد المالك غير كافٍ لإتمام الربط'; end if;

  update public.profiles set wallet_balance = wallet_balance - 1000
  where id = v_app.driver_id and wallet_balance >= 1000;
  if not found then
    update public.profiles set wallet_balance = wallet_balance + 1000 where id = v_offer.owner_id;
    raise exception 'رصيد السائق غير كافٍ لإتمام الربط';
  end if;

  update public.driver_applications set status = 'accepted', updated_at = now()
  where id = p_application_id;
  update public.vehicle_offers set is_active = false, updated_at = now()
  where id = v_offer.id;

  insert into public.matches(offer_id, application_id, owner_id, driver_id)
  values (v_offer.id, v_app.id, v_offer.owner_id, v_app.driver_id)
  returning * into v_match;

  update public.driver_applications set status = 'rejected', updated_at = now()
  where offer_id = v_offer.id and id <> p_application_id and status = 'pending';

  return v_match;
end;
$$;
revoke all on function public.accept_driver_application(uuid) from public;
grant execute on function public.accept_driver_application(uuid) to authenticated;

-- Only the matched owner and driver can read each other's contact details.
create or replace function public.get_match_contact(p_match_id uuid)
returns table(full_name text, phone text, role text)
language plpgsql
security definer
set search_path = ''
as $$
declare v_partner uuid;
begin
  select case when m.owner_id = auth.uid() then m.driver_id else m.owner_id end
  into v_partner
  from public.matches m
  where m.id = p_match_id and m.status = 'active'
    and (m.owner_id = auth.uid() or m.driver_id = auth.uid());
  if v_partner is null then raise exception 'بيانات التواصل غير متاحة'; end if;
  return query select p.full_name, p.phone, p.role from public.profiles p where p.id = v_partner;
end;
$$;
revoke all on function public.get_match_contact(uuid) from public;
grant execute on function public.get_match_contact(uuid) to authenticated;
