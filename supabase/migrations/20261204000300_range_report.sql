-- The range report (3 Dec 2026 call): a patient's blood test explained, with the programme their counsellor
-- recommends. Each one made is kept exactly as it was (data), with what it was made from (input: the details
-- and values the salesperson confirmed, the plan and the medicine), so there is a record of what a patient was told.
create table if not exists public.range_reports (
  id uuid primary key default gen_random_uuid(),
  patient_id integer not null references public.users(id) on delete cascade,
  made_by integer references public.users(id) on delete set null,
  input jsonb not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz                         -- shared with the patient: from then they can open it
);
create index if not exists range_reports_patient on public.range_reports (patient_id, created_at desc);
alter table public.range_reports enable row level security;
