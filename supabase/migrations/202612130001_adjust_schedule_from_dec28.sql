-- Restore the legacy Saturday morning pattern on 2026-12-24 and activate
-- the revised regular schedule from 2026-12-28 without modifying reservations.
begin;

lock table public.reservations in share row exclusive mode;
lock table public.appointment_time_blocks in share row exclusive mode;

do $$
begin
  if exists (
    select 1 from public.reservations
    where status = 'confirmed' and appointment_date = date '2026-12-24'
  ) then
    raise exception 'SCHEDULE_CHANGE_CONFLICT: confirmed reservations exist on 2026-12-24.';
  end if;
  if (select count(*) from public.appointment_time_blocks where id in (
    'saturday-0930', 'saturday-1010', 'saturday-1045', 'saturday-1120', 'saturday-1210',
    'weekday-1630', 'weekday-1710', 'thursday-1640', 'thursday-1720'
  )) <> 9 then
    raise exception 'SCHEDULE_SOURCE_MISSING: expected source slots were not found';
  end if;
  if (select count(*) from public.appointment_time_blocks where id like '%-20270101') <> 16 then
    raise exception 'SCHEDULE_SOURCE_MISSING: expected versioned morning slots were not found';
  end if;
end $$;

update public.appointment_time_blocks
set is_open = false, valid_from = date '2026-12-25', valid_until = date '2026-12-23', updated_at = now()
where id in (
  'thursday-0945-20261224', 'thursday-1025-20261224',
  'thursday-1100-20261224', 'thursday-1130-20261224'
);

with saturday(time_code, label, sort_order) as (values
  ('0930', '9:30', 930), ('1010', '10:10', 1010), ('1045', '10:45', 1045),
  ('1120', '11:20', 1120), ('1210', '12:10', 1210)
)
insert into public.appointment_time_blocks (id, time_label, capacity, is_open, sort_order, valid_from, valid_until)
select 'thursday-' || s.time_code || '-20261224', s.label, donor.capacity,
       donor.is_open, s.sort_order, date '2026-12-24', date '2026-12-24'
from saturday s
join public.appointment_time_blocks donor on donor.id = 'saturday-' || s.time_code
on conflict (id) do update set
  time_label = excluded.time_label,
  capacity = excluded.capacity,
  is_open = excluded.is_open,
  sort_order = excluded.sort_order,
  valid_from = excluded.valid_from,
  valid_until = excluded.valid_until,
  updated_at = now();

insert into public.wait_time_rules (time_block_id, reservation_order, wait_minutes)
select target.id, rule.reservation_order, rule.wait_minutes
from public.appointment_time_blocks target
join public.wait_time_rules rule
  on rule.time_block_id = 'saturday-' || split_part(target.id, '-', 2)
where target.id like 'thursday-%-20261224'
on conflict (time_block_id, reservation_order) do update set wait_minutes = excluded.wait_minutes;

-- Keep the established schedule through Dec 27; retain reservation rows as-is.
update public.appointment_time_blocks
set valid_until = date '2026-12-27', updated_at = now()
where id in (
  'weekday-0930', 'weekday-1010', 'weekday-1045', 'weekday-1120',
  'weekday-1630', 'weekday-1710',
  'thursday-1640', 'thursday-1720',
  'saturday-0930', 'saturday-1010', 'saturday-1045', 'saturday-1120', 'saturday-1210'
);

update public.appointment_time_blocks
set valid_from = date '2026-12-28', valid_until = null, updated_at = now()
where id like '%-20270101';

with afternoon(day_group, time_code, label, capacity, donor_code) as (values
  ('weekday', '1630', '16:30', 5, 'weekday-1630'),
  ('weekday', '1710', '17:10', 4, 'weekday-1710'),
  ('thursday', '1630', '16:30', 5, 'weekday-1630'),
  ('thursday', '1710', '17:10', 4, 'thursday-1720')
)
insert into public.appointment_time_blocks (id, time_label, capacity, is_open, sort_order, valid_from, valid_until)
select a.day_group || '-' || a.time_code || '-20261228', a.label, a.capacity,
       donor.is_open, a.time_code::integer, date '2026-12-28', null
from afternoon a
join public.appointment_time_blocks donor on donor.id = a.donor_code
on conflict (id) do update set
  time_label = excluded.time_label,
  capacity = excluded.capacity,
  is_open = excluded.is_open,
  sort_order = excluded.sort_order,
  valid_from = excluded.valid_from,
  valid_until = excluded.valid_until,
  updated_at = now();

with afternoon(day_group, time_code, donor_code) as (values
  ('weekday', '1630', 'weekday-1630'), ('weekday', '1710', 'weekday-1710'),
  ('thursday', '1630', 'weekday-1630'), ('thursday', '1710', 'thursday-1720')
)
insert into public.wait_time_rules (time_block_id, reservation_order, wait_minutes)
select target.id, rule.reservation_order, rule.wait_minutes
from afternoon a
join public.appointment_time_blocks target on target.id = a.day_group || '-' || a.time_code || '-20261228'
join public.wait_time_rules rule on rule.time_block_id = a.donor_code
where rule.reservation_order <= target.capacity
on conflict (time_block_id, reservation_order) do update set wait_minutes = excluded.wait_minutes;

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
  if new.status <> 'confirmed'
     or (new.appointment_date < date '2026-12-28'
         and new.appointment_date not in (date '2026-12-24', date '2026-12-26')) then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'confirmed'
     and old.appointment_date = new.appointment_date
     and old.appointment_time = new.appointment_time then
    return new;
  end if;

  if new.appointment_time !~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'BOOKING_SLOT_UNAVAILABLE';
  end if;
  requested_time := new.appointment_time::time;
  day_group := case extract(dow from new.appointment_date)
    when 4 then 'thursday' when 6 then 'saturday' else 'weekday' end;

  if new.appointment_date >= date '2026-12-28'
     and extract(dow from new.appointment_date) not in (0, 6)
     and requested_time >= time '16:10' and requested_time < time '16:30' then
    raise exception 'BOOKING_SLOT_UNAVAILABLE';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    new.appointment_date::text || '/' || requested_time::text, 0
  ));

  select capacity into slot_capacity
  from public.appointment_time_blocks
  where ((new.appointment_date = date '2026-12-24' and id like 'thursday-%-20261224')
      or (new.appointment_date <> date '2026-12-24' and id like day_group || '-%'))
    and time_label::time = requested_time and is_open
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

commit;
