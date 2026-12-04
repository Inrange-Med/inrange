-- Account deletion (App Store 5.1.1(v), Google Play account deletion, DPDP Act 2023 s.12).
-- A deleted account keeps the medical records and invoices the law requires (prescriptions, consultation
-- notes, lab results, payments), under a name and number that no longer identify the person. Everything
-- else is erased. The mobile becomes a tombstone ("deleted-<id>"), so the same number can sign up afresh
-- as a new account and is never linked back.
alter table public.users add column if not exists deleted_at timestamptz;
alter table public.users drop constraint if exists users_mobile_check;
alter table public.users add constraint users_mobile_check
  check (mobile ~ '^[6-9][0-9]{9}$' or mobile ~ '^deleted-[0-9]+$');
