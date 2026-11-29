-- Apply to the database before deploying the matching application code.
-- Audit (2026-11-29): 280 future confirmed bookings, latest date 2026-12-31.
-- No reservations are updated or deleted by this migration.
begin;

-- Prevent a booking from arriving between the safety check and activation.
lock table public.reservations in share row exclusive mode;

do $$
begin
  if exists (
    select 1 from public.reservations
    where status = 'confirmed' and appointment_date >= date '2027-01-01'
  ) then
    raise exception 'SCHEDULE_CHANGE_CONFLICT: confirmed reservations exist on or after 2027-01-01. Choose a later cutover before applying.';
  end if;
  if (select count(*) from public.appointment_time_blocks where id in (
    'weekday-0930', 'weekday-1010', 'weekday-1045', 'weekday-1120',
    'saturday-0930', 'saturday-1010', 'saturday-1045', 'saturday-1120'
  )) <> 8 then
    raise exception 'SCHEDULE_SOURCE_MISSING: expected existing morning slots were not found';
  end if;
end $$;

alter table public.appointment_time_blocks
  add column if not exists valid_from date,
  add column if not exists valid_until date;

update public.appointment_time_blocks
set valid_until = date '2026-12-31', updated_at = now()
where id in (
  'weekday-0930', 'weekday-1010', 'weekday-1045', 'weekday-1120', 'weekday-1630',
  'saturday-0930', 'saturday-1010', 'saturday-1045', 'saturday-1120'
);

with morning(time_code, time_label, capacity, donor_code) as (values
  ('0930', '9:30', 3, '0930'), ('0945', '9:45', 2, '0930'),
  ('1010', '10:10', 3, '1010'), ('1025', '10:25', 2, '1010'),
  ('1045', '10:45', 3, '1045'), ('1100', '11:00', 2, '1045'),
  ('1120', '11:20', 3, '1120'), ('1130', '11:30', 2, '1120')
), groups(day_group) as (values ('weekday'), ('saturday'))
insert into public.appointment_time_blocks (id, time_label, capacity, is_open, sort_order, valid_from, valid_until)
select g.day_group || '-' || m.time_code || '-20270101', m.time_label, m.capacity,
       donor.is_open, m.time_code::integer, date '2027-01-01', null
from morning m cross join groups g
join public.appointment_time_blocks donor on donor.id = g.day_group || '-' || m.donor_code
on conflict (id) do nothing;

-- Retain the configured wait estimates, including non-default intervals.
with donors(time_code, donor_code) as (values
  ('0930', '0930'), ('0945', '0930'), ('1010', '1010'), ('1025', '1010'),
  ('1045', '1045'), ('1100', '1045'), ('1120', '1120'), ('1130', '1120')
), groups(day_group) as (values ('weekday'), ('saturday'))
insert into public.wait_time_rules (time_block_id, reservation_order, wait_minutes)
select target.id, rule.reservation_order, rule.wait_minutes
from donors d cross join groups g
join public.appointment_time_blocks target on target.id = g.day_group || '-' || d.time_code || '-20270101'
join public.wait_time_rules rule on rule.time_block_id = g.day_group || '-' || d.donor_code
where rule.reservation_order <= target.capacity
on conflict (time_block_id, reservation_order) do nothing;

-- Old clients must also respect the new times and reduced capacities.
create or replace function public.enforce_versioned_booking_schedule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  day_group text;
  requested_time time;
  slot_capacity integer;
  reservation_count integer;
begin
  if new.status <> 'confirmed' or new.appointment_date < date '2027-01-01' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.status = 'confirmed' and old.appointment_date = new.appointment_date
       and old.appointment_time = new.appointment_time then
      return new;
    end if;
  end if;

  if new.appointment_time !~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'BOOKING_SLOT_UNAVAILABLE';
  end if;
  requested_time := new.appointment_time::time;
  day_group := case extract(dow from new.appointment_date)
    when 4 then 'thursday' when 6 then 'saturday' else 'weekday' end;

  if extract(dow from new.appointment_date) not in (0, 6)
     and requested_time >= time '16:10' and requested_time < time '16:40' then
    raise exception 'BOOKING_SLOT_UNAVAILABLE';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    new.appointment_date::text || '/' || requested_time::text, 0
  ));

  select capacity into slot_capacity
  from public.appointment_time_blocks
  where id like day_group || '-%' and time_label::time = requested_time and is_open
    and (valid_from is null or valid_from <= new.appointment_date)
    and (valid_until is null or valid_until >= new.appointment_date)
  order by valid_from desc nulls last
  limit 1;

  if slot_capacity is null or slot_capacity <= 0 then
    raise exception 'BOOKING_SLOT_UNAVAILABLE';
  end if;

  select count(*) into reservation_count from public.reservations
  where status = 'confirmed' and appointment_date = new.appointment_date
    and appointment_time::time = requested_time and id <> new.id;

  if reservation_count >= slot_capacity then
    raise exception 'BOOKING_SLOT_FULL';
  end if;
  return new;
end $$;

revoke all on function public.enforce_versioned_booking_schedule() from public;
drop trigger if exists enforce_versioned_booking_schedule on public.reservations;
create trigger enforce_versioned_booking_schedule
before insert or update of appointment_date, appointment_time, status on public.reservations
for each row execute function public.enforce_versioned_booking_schedule();

commit;
