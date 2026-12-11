-- Tighten execute grants on privileged functions and pin the legacy trigger helper search path.
revoke all on function public.handle_new_tawreeda_user() from public, anon, authenticated;
revoke all on function public.accept_driver_application(uuid) from public, anon;
revoke all on function public.get_match_contact(uuid) from public, anon;
revoke all on function public.get_offer_applicants(uuid) from public, anon;
revoke all on function public.list_driver_candidates() from public, anon;
revoke all on function public.claim_delivery(uuid) from public, anon;
revoke all on function public.complete_delivery(uuid) from public, anon;
revoke all on function public.cancel_delivery(uuid) from public, anon;
revoke all on function public.get_delivery_contact(uuid) from public, anon;

create or replace function public.touch_delivery_updated_at()
returns trigger language plpgsql set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
