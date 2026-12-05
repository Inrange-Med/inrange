-- Access (5 Dec 2026): real data only, and the sales lead. Safe on live data: two columns are added, both off for
-- everyone, so nothing anyone sees changes until admin switches one on.

-- "Real data only": this staff member's lists, counts and lookups leave out the test accounts (TEST_MOBILES) and
-- everything that hangs off them, and test staff in team lists (lib/auth.ts liveOnly).
alter table public.users add column if not exists live_only boolean not null default false;

-- A sales lead (manager): signs in to /sales like any salesperson, reaches every lead and gives a lead to another
-- salesperson (routes/sales.ts seller).
alter table public.salespeople add column if not exists manager boolean not null default false;
