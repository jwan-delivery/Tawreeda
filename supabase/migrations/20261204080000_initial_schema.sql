-- Tawreeda: account profiles, delivery requests, secure matching and status updates.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  phone text not null unique,
  role text not null check (role in ('owner', 'driver')),
  vehicle_types text[] not null default '{}',
  referral_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  referred_by_code text,
  created_at timestamptz not null default now(),
  constraint driver_must_choose_vehicle check (role <> 'driver' or cardinality(vehicle_types) > 0),
  constraint driver_must_have_referral check (role <> 'driver' or referred_by_code is not null)
);

create table if not exists public.deliveries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  driver_id uuid references public.profiles(id) on delete set null,
  title text not null check (length(trim(title)) between 2 and 120),
  origin text not null check (length(trim(origin)) between 2 and 120),
  destination text not null check (length(trim(destination)) between 2 and 120),
  vehicle_type text not null,
  pickup_date date,
  price numeric(14, 2) check (price is null or price >= 0),
  notes text check (notes is null or length(notes) <= 1000),
  status text not null default 'open' check (status in ('open', 'assigned', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists deliveries_open_created_idx
  on public.deliveries(status, created_at desc);
create index if not exists deliveries_owner_idx on public.deliveries(owner_id, created_at desc);
create index if not exists deliveries_driver_idx on public.deliveries(driver_id, created_at desc);

create or replace function public.handle_new_tawreeda_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_referrer text;
  v_vehicles text[];
begin
  v_role := coalesce(new.raw_user_meta_data->>'role', 'owner');
  if v_role not in ('owner', 'driver') then
    raise exception 'نوع الحساب غير صالح';
  end if;

  v_referrer := nullif(upper(trim(new.raw_user_meta_data->>'referred_by_code')), '');
  v_vehicles := coalesce(
    array(
      select jsonb_array_elements_text(
        coalesce(new.raw_user_meta_data->'vehicle_types', '[]'::jsonb)
      )
    ),
    array[]::text[]
  );

  if v_role = 'driver' and cardinality(v_vehicles) = 0 then
    raise exception 'يجب تحديد نوع عربية واحد على الأقل';
  end if;

  if v_role = 'driver' and v_referrer is null then
    raise exception 'رقم الإحالة مطلوب للسائق';
  end if;

  if v_referrer is not null and not exists (
    select 1 from public.profiles p where p.referral_code = v_referrer
  ) then
    raise exception 'رقم الإحالة غير صحيح';
  end if;

  insert into public.profiles (
    id, full_name, phone, role, vehicle_types, referred_by_code
  )
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), 'مستخدم توريدة'),
    coalesce(new.phone, ''),
    v_role,
    v_vehicles,
    v_referrer
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_tawreeda on auth.users;
create trigger on_auth_user_created_tawreeda
  after insert on auth.users
  for each row execute procedure public.handle_new_tawreeda_user();

create or replace function public.prevent_profile_privilege_changes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id <> old.id
     or new.role <> old.role
     or new.phone <> old.phone
     or new.referral_code <> old.referral_code
     or new.referred_by_code is distinct from old.referred_by_code then
    raise exception 'لا يمكن تغيير بيانات الصلاحيات أو رقم الإحالة بعد إنشاء الحساب';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_tawreeda_profile on public.profiles;
create trigger protect_tawreeda_profile
  before update on public.profiles
  for each row execute procedure public.prevent_profile_privilege_changes();

create or replace function public.touch_delivery_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists touch_tawreeda_delivery on public.deliveries;
create trigger touch_tawreeda_delivery
  before update on public.deliveries
  for each row execute procedure public.touch_delivery_updated_at();

alter table public.profiles enable row level security;
alter table public.deliveries enable row level security;

grant select, update on public.profiles to authenticated;
grant select, insert on public.deliveries to authenticated;

drop policy if exists "profiles_select_self" on public.profiles;
create policy "profiles_select_self"
  on public.profiles for select to authenticated
  using (id = auth.uid());

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "deliveries_select_open_or_involved" on public.deliveries;
create policy "deliveries_select_open_or_involved"
  on public.deliveries for select to authenticated
  using (status = 'open' or owner_id = auth.uid() or driver_id = auth.uid());

drop policy if exists "owners_insert_deliveries" on public.deliveries;
create policy "owners_insert_deliveries"
  on public.deliveries for insert to authenticated
  with check (
    owner_id = auth.uid()
    and driver_id is null
    and status = 'open'
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'owner'
    )
  );

-- Claiming is an atomic operation: two drivers cannot claim the same request.
create or replace function public.claim_delivery(p_delivery_id uuid)
returns public.deliveries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_driver public.profiles;
  v_delivery public.deliveries;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  select * into v_driver
  from public.profiles
  where id = auth.uid() and role = 'driver';

  if not found then
    raise exception 'هذه العملية متاحة للسائقين فقط';
  end if;

  select * into v_delivery
  from public.deliveries
  where id = p_delivery_id and status = 'open'
  for update;

  if not found then
    raise exception 'هذه التوريدة لم تعد متاحة';
  end if;

  if not (v_delivery.vehicle_type = any(v_driver.vehicle_types)) then
    raise exception 'نوع العربية المطلوبة غير موجود ضمن عرباتك المسجلة';
  end if;

  update public.deliveries
  set driver_id = auth.uid(), status = 'assigned'
  where id = p_delivery_id
  returning * into v_delivery;

  return v_delivery;
end;
$$;

create or replace function public.complete_delivery(p_delivery_id uuid)
returns public.deliveries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_delivery public.deliveries;
begin
  update public.deliveries
  set status = 'completed'
  where id = p_delivery_id
    and status = 'assigned'
    and (owner_id = auth.uid() or driver_id = auth.uid())
  returning * into v_delivery;

  if not found then
    raise exception 'لا يمكن إكمال هذه التوريدة';
  end if;

  return v_delivery;
end;
$$;

create or replace function public.cancel_delivery(p_delivery_id uuid)
returns public.deliveries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_delivery public.deliveries;
begin
  update public.deliveries
  set status = 'cancelled'
  where id = p_delivery_id
    and owner_id = auth.uid()
    and status = 'open'
  returning * into v_delivery;

  if not found then
    raise exception 'لا يمكن إلغاء هذه التوريدة';
  end if;

  return v_delivery;
end;
$$;

revoke all on function public.claim_delivery(uuid) from public;
revoke all on function public.complete_delivery(uuid) from public;
revoke all on function public.cancel_delivery(uuid) from public;
grant execute on function public.claim_delivery(uuid) to authenticated;
grant execute on function public.complete_delivery(uuid) to authenticated;
grant execute on function public.cancel_delivery(uuid) to authenticated;


-- Only the owner and the assigned driver can retrieve one another's contact details.
create or replace function public.get_delivery_contact(p_delivery_id uuid)
returns table(full_name text, phone text, role text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id uuid;
  v_driver_id uuid;
  v_partner_id uuid;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  select d.owner_id, d.driver_id
    into v_owner_id, v_driver_id
  from public.deliveries d
  where d.id = p_delivery_id
    and d.status in ('assigned', 'completed')
    and (d.owner_id = auth.uid() or d.driver_id = auth.uid());

  if not found then
    raise exception 'بيانات التواصل غير متاحة لهذا الحساب أو لهذه التوريدة';
  end if;

  if auth.uid() = v_owner_id then
    v_partner_id := v_driver_id;
  else
    v_partner_id := v_owner_id;
  end if;

  if v_partner_id is null then
    raise exception 'لم يتم إسناد سائق لهذه التوريدة';
  end if;

  return query
    select p.full_name, p.phone, p.role
    from public.profiles p
    where p.id = v_partner_id;
end;
$$;

revoke all on function public.get_delivery_contact(uuid) from public;
grant execute on function public.get_delivery_contact(uuid) to authenticated;
