-- Start the revised Thursday afternoon schedule on the first conflict-free
-- date, Jan 7, after confirming prior reservations were cancelled.
begin;

lock table public.reservations in share row exclusive mode;
lock table public.appointment_time_blocks in share row exclusive mode;

do $$
begin
  if exists (
    select 1
    from public.reservations
    where status = 'confirmed'
      and appointment_date >= date '2027-01-07'
      and extract(dow from appointment_date) = 4
      and appointment_time::time in (
        time '16:10', time '16:20', time '16:30', time '16:40', time '17:10', time '17:20'
      )
  ) then
    raise exception 'SCHEDULE_CHANGE_CONFLICT: confirmed Thursday reservations exist on or after 2027-01-07.';
  end if;
  if (select count(*) from public.appointment_time_blocks where id in (
    'thursday-1630-20261228', 'thursday-1710-20261228', 'thursday-1640', 'thursday-1720'
  )) <> 4 then
    raise exception 'SCHEDULE_SOURCE_MISSING: expected Thursday slots were not found';
  end if;
end $$;

update public.appointment_time_blocks
set valid_until = date '2027-01-06', updated_at = now()
where id in ('thursday-1630-20261228', 'thursday-1710-20261228');

with thursday(time_code, label, capacity, donor_code, wait_donor) as (values
  ('1640', '16:40', 3, 'thursday-1710-20261228', 'thursday-1640'),
  ('1720', '17:20', 3, 'thursday-1710-20261228', 'thursday-1720')
)
insert into public.appointment_time_blocks (id, time_label, capacity, is_open, sort_order, valid_from, valid_until)
select 'thursday-' || thursday.time_code || '-20270107', thursday.label, thursday.capacity,
       donor.is_open, thursday.time_code::integer, date '2027-01-07', null
from thursday
join public.appointment_time_blocks donor on donor.id = thursday.donor_code
on conflict (id) do update set
  time_label = excluded.time_label,
  capacity = excluded.capacity,
  is_open = excluded.is_open,
  sort_order = excluded.sort_order,
  valid_from = excluded.valid_from,
  valid_until = excluded.valid_until,
  updated_at = now();

with thursday(time_code, wait_donor) as (values
  ('1640', 'thursday-1640'), ('1720', 'thursday-1720')
)
insert into public.wait_time_rules (time_block_id, reservation_order, wait_minutes)
select target.id, rule.reservation_order, rule.wait_minutes
from thursday
join public.appointment_time_blocks target on target.id = 'thursday-' || thursday.time_code || '-20270107'
join public.wait_time_rules rule on rule.time_block_id = thursday.wait_donor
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
     and requested_time >= time '16:10' and requested_time < time '16:30'
     and (extract(dow from new.appointment_date) <> 4
          or new.appointment_date < date '2027-01-07') then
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
