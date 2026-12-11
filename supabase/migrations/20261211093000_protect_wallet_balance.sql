-- Wallet balances must only be changed by trusted database functions.
revoke update on public.profiles from authenticated;
grant update(full_name, city, bio, experience_years, vehicle_types)
on public.profiles to authenticated;
