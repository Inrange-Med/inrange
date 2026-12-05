-- Off the dashboards (5 Dec 2026): team members signed up as patients with their own numbers to try the product and
-- show up as real leads and patients on every staff screen. An admin takes such a person off the dashboards: nobody
-- on the team sees them (lib/auth.ts liveOnly, livePatient, hidden), they stay a patient and can still sign in.
-- Safe on live data: two empty columns are added, so nothing anyone sees changes until an admin marks someone.
alter table public.users
  add column if not exists hidden_at timestamptz,
  add column if not exists hidden_by integer references public.users(id);
