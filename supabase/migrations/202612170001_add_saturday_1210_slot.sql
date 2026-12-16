-- Add the noon Saturday appointment slot from the December 26 schedule onward.
begin;

lock table public.appointment_time_blocks in share row exclusive mode;

do $$
begin
  if not exists (
    select 1 from public.appointment_time_blocks
    where id = 'saturday-1210' and capacity = 5
  ) then
    raise exception 'SCHEDULE_SOURCE_MISSING: Saturday 12:10 source slot was not found';
  end if;
end $$;

insert into public.appointment_time_blocks
  (id, time_label, capacity, is_open, sort_order, valid_from, valid_until)
select 'saturday-1210-20261226', '12:10', 5, donor.is_open, 1210,
       date '2026-12-26', date '2026-12-26'
from public.appointment_time_blocks donor
where donor.id = 'saturday-1210'
on conflict (id) do update set
  time_label = excluded.time_label,
  capacity = excluded.capacity,
  is_open = excluded.is_open,
  sort_order = excluded.sort_order,
  valid_from = excluded.valid_from,
  valid_until = excluded.valid_until,
  updated_at = now();

insert into public.appointment_time_blocks
  (id, time_label, capacity, is_open, sort_order, valid_from, valid_until)
select 'saturday-1210-20270101', '12:10', 5, donor.is_open, 1210,
       date '2026-12-28', null
from public.appointment_time_blocks donor
where donor.id = 'saturday-1210'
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
join public.wait_time_rules rule on rule.time_block_id = 'saturday-1210'
where target.id in ('saturday-1210-20261226', 'saturday-1210-20270101')
  and rule.reservation_order <= target.capacity
on conflict (time_block_id, reservation_order) do update
set wait_minutes = excluded.wait_minutes;

commit;
