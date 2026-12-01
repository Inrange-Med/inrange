-- Pre-sales (1 Dec 2026 call): the team's lead sheet, kept in the sales panel.
-- A call's status is the sheet's: follow up (with a day), no response, on hold, lost (with a reason). "Won" is never
-- typed in: a lead is won when a payment comes in after the last status. No status at all: not called yet.
alter table public.lead_updates drop constraint if exists lead_updates_call_status_check;
alter table public.lead_updates add column if not exists reason text;
update public.lead_updates set reason = 'NOT_INTERESTED' where call_status = 'NOT_INTERESTED';
update public.lead_updates set call_status = case call_status
  when 'NO_ANSWER' then 'NO_RESPONSE' when 'NOT_INTERESTED' then 'LOST'
  when 'SPOKE' then 'FOLLOW_UP' when 'INTERESTED' then 'FOLLOW_UP' when 'CALL_BACK' then 'FOLLOW_UP' else call_status end
  where call_status is not null;
alter table public.lead_updates add constraint lead_updates_call_status_check
  check (call_status in ('FOLLOW_UP', 'NO_RESPONSE', 'HOLD', 'LOST'));
alter table public.lead_updates drop constraint if exists lead_updates_reason_check;
alter table public.lead_updates add constraint lead_updates_reason_check
  check (reason is null or (call_status = 'LOST' and reason in ('NOT_INTERESTED', 'MONEY', 'LATER', 'OTHER')));

-- Who a new sign-up goes to by itself: the salespeople admin switched on, the one with the fewest open leads first.
alter table public.salespeople add column if not exists new_leads boolean not null default false;

-- The Nano plan (the first consultation and the blood tests; care_packages) can be paid on a link a salesperson
-- sends: paid, the patient holds the credit and books the collection at no charge, as when they pay in the app.
alter table public.payment_links drop constraint if exists payment_links_purpose_check;
alter table public.payment_links add constraint payment_links_purpose_check check (purpose in ('PLAN', 'LAB_BOOKING', 'CARE_PACKAGE'));
alter table public.payment_links drop constraint if exists payment_links_what;
alter table public.payment_links add constraint payment_links_what
  check ((purpose = 'PLAN' and plan_id is not null) or (purpose = 'LAB_BOOKING' and lab_booking_id is not null) or purpose = 'CARE_PACKAGE');

-- What someone gave on the free check before the code (name, email, the answers), kept the moment they give their
-- number and consent, so the sales team can call a lead who never entered the code. Never written to the profile:
-- the number is not proven yet. Once they sign in and onboard, the profile is what counts.
create table if not exists public.lead_captures (
  user_id integer primary key references public.users(id) on delete cascade,
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.lead_captures enable row level security;
