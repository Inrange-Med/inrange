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
