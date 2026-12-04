-- The client's call of 3 Dec 2026: the doctor onboarding form's details, the counsellor card's details, and
-- 20-minute consultation slots. Safe on live data: columns are only added, and the one delete is open future slots.

-- Doctors: what the client's onboarding form collects that was not kept yet. The clinic address is practice_address
-- and the years of experience are experience. Email, home address and signature are for the team, never shown to
-- patients; photo_url (already there) is drawn on the cards sent to patients.
alter table public.doctors
  add column if not exists email text,
  add column if not exists clinic_name text,
  add column if not exists clinic_pincode text,
  add column if not exists home_address text,
  add column if not exists signature_url text,      -- a path in the private staff-signatures bucket, never a link
  add column if not exists socials text,            -- social media links, as admin typed them
  add column if not exists patients_treated text;   -- "1,000+", as the doctor gave it

-- Salespeople: the "meet your counsellor" card their patients are sent.
alter table public.salespeople
  add column if not exists photo_url text,          -- an absolute https link, or a site path starting with "/"
  add column if not exists title text,              -- "Leads patient counselling at inrange"
  add column if not exists experience text,         -- "7+"
  add column if not exists patients_served text,    -- "1,000+"
  add column if not exists about text,              -- how they work, a short paragraph
  add column if not exists helps_with text[] not null default '{}';

-- Staff photos are drawn on card images sent to patients, so their bucket is public-read (a photo's link is its
-- address); signatures stay private and reach only admin, through the API.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('staff-photos', 'staff-photos', true, 5242880, array['image/jpeg','image/png']),
  ('staff-signatures', 'staff-signatures', false, 2097152, array['image/jpeg','image/png'])
on conflict (id) do nothing;

-- Consultation slots are 20 minutes (they were 30). The open 30-minute slots still to come go, so the next look at
-- their day builds 20-minute ones (routes/care.ts prepareSlots, which never builds over a time already taken).
-- Booked slots stay, and so does a held one whose checkout is still open, and a time a cancelled consultation still
-- points to (appointments.slot_id has no cascade).
delete from public.doctor_slots s
where s.end_time - s.start_time = interval '30 minutes'
  and (s.status = 'Available' or (s.status = 'Held' and s.held_until < now()))
  and (s.slot_date + s.start_time) > (now() at time zone 'Asia/Kolkata')
  and not exists (select 1 from public.appointments a where a.slot_id = s.id);
