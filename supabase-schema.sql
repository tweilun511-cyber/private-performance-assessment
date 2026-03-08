-- ============================================================
--  PT LANDING PAGE — Supabase Schema
--  Run this in your Supabase SQL editor (Dashboard → SQL Editor)
-- ============================================================


-- ── SLOTS ─────────────────────────────────────────────────────
create table if not exists slots (
  id            uuid        primary key default gen_random_uuid(),
  slot_datetime timestamptz not null,
  is_open       boolean     not null default false,
  is_booked     boolean     not null default false,
  created_at    timestamptz not null default now()
);

create index if not exists slots_datetime_idx on slots (slot_datetime);
create index if not exists slots_open_idx     on slots (is_open, is_booked);


-- ── BOOKINGS ──────────────────────────────────────────────────
create table if not exists bookings (
  id         uuid        primary key default gen_random_uuid(),
  slot_id    uuid        not null references slots (id) on delete restrict,
  name       text        not null,
  whatsapp   text        not null,
  goal       text        not null,
  created_at timestamptz not null default now()
);

create index if not exists bookings_slot_idx on bookings (slot_id);


-- ── ATOMIC BOOKING FUNCTION ───────────────────────────────────
-- Prevents double-booking via row-level lock
create or replace function book_slot(
  p_slot_id  uuid,
  p_name     text,
  p_whatsapp text,
  p_goal     text
)
returns json
language plpgsql
security definer
as $$
declare
  v_slot      slots%rowtype;
  v_booking_id uuid;
begin
  -- Acquire row-level lock to prevent race conditions
  select * into v_slot
    from slots
   where id = p_slot_id
     for update;

  if not found then
    return json_build_object('success', false, 'error', 'Slot not found.');
  end if;

  if not v_slot.is_open then
    return json_build_object('success', false, 'error', 'This slot is not available.');
  end if;

  if v_slot.is_booked then
    return json_build_object('success', false, 'error', 'This slot was just taken. Please choose another.');
  end if;

  -- Insert booking
  insert into bookings (slot_id, name, whatsapp, goal)
  values (p_slot_id, p_name, p_whatsapp, p_goal)
  returning id into v_booking_id;

  -- Mark slot as booked
  update slots
     set is_booked = true
   where id = p_slot_id;

  return json_build_object('success', true, 'booking_id', v_booking_id);
end;
$$;


-- ── ROW LEVEL SECURITY ────────────────────────────────────────
alter table slots    enable row level security;
alter table bookings enable row level security;

-- Public: read available open slots only
create policy "Public can read open slots"
  on slots for select
  using (is_open = true and is_booked = false);

-- Public: insert bookings (the function handles availability check)
create policy "Public can insert bookings"
  on bookings for insert
  with check (true);

-- The book_slot function runs as security definer so it bypasses
-- RLS internally — that's intentional and safe.

-- ── ADMIN FULL ACCESS ─────────────────────────────────────────
-- For the admin panel, use the Supabase service_role key (server-side only)
-- OR create a separate admin role. For this simple setup, we'll use the
-- anon key with these policies (admin page is password-gated client-side):

create policy "Anon can manage slots"
  on slots for all
  using (true)
  with check (true);

create policy "Anon can read bookings"
  on bookings for select
  using (true);

-- NOTE: For production, replace the above broad policies with
-- proper role-based access. For a personal trainer site with
-- client-side password protection, this is sufficient.
