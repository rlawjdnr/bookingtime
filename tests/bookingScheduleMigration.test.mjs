import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { getVisibleSlotsForDate, initialSlots } from "../src/lib/bookingSchedule.ts";

const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/202611290001_version_booking_schedule.sql", import.meta.url), "utf8");
const earlyMigration = readFileSync(new URL("../supabase/migrations/202612030001_enable_early_saturday_schedule.sql", import.meta.url), "utf8");
const oneDayMigration = readFileSync(new URL("../supabase/migrations/202612120001_one_day_saturday_morning_schedule.sql", import.meta.url), "utf8");
const revisedScheduleMigration = readFileSync(new URL("../supabase/migrations/202612130001_adjust_schedule_from_dec28.sql", import.meta.url), "utf8");
const saturday1210Migration = readFileSync(new URL("../supabase/migrations/202612170001_add_saturday_1210_slot.sql", import.meta.url), "utf8");
const thursdayScheduleMigration = readFileSync(new URL("../supabase/migrations/202612310001_thursday_schedule_from_jan07.sql", import.meta.url), "utf8");

async function setup() {
  const db = new PGlite();
  // Only the table definitions and seed data; production RLS and realtime are unrelated.
  await db.exec(schema.slice(0, schema.indexOf("alter table public.clinic_settings enable row level security;")));
  for (const slot of initialSlots.filter((s) => !s.validFrom)) {
    await db.query(`insert into wait_time_rules (time_block_id, reservation_order, wait_minutes)
      select $1, n, n * 2 from generate_series(1, $2::integer) n`, [slot.id, slot.remaining]);
  }
  return db;
}

async function reserve(db, day, time, status = "confirmed") {
  const id = randomUUID();
  await db.query(`insert into reservations (id, patient_name, appointment_date, appointment_time, treatment, status)
    values ($1, 'Schedule test', $2, $3, 'Test', $4)`, [id, day, time, status]);
  return id;
}

test("migration preserves every existing reservation and legacy slot capacity", async () => {
  const db = await setup();
  try {
    for (let n = 0; n < 5; n++) await reserve(db, "2026-12-30", "9:30");
    await reserve(db, "2026-12-30", "16:30");
    await reserve(db, "2026-12-31", "16:40");
    const before = await db.query("select * from reservations order by id");
    await db.exec(migration);
    await db.exec(earlyMigration);
    await db.exec(oneDayMigration);
    await db.exec(revisedScheduleMigration);
    await db.exec(saturday1210Migration);
    await db.exec(thursdayScheduleMigration);
    assert.deepEqual((await db.query("select * from reservations order by id")).rows, before.rows);
    assert.equal((await db.query("select capacity from appointment_time_blocks where id = 'weekday-0930'")).rows[0].capacity, 5);
    assert.deepEqual((await db.query("select wait_minutes from wait_time_rules where time_block_id = 'weekday-0945-20270101' order by reservation_order")).rows.map((r) => r.wait_minutes), [2, 4]);
    assert.deepEqual((await db.query("select wait_minutes from wait_time_rules where time_block_id = 'saturday-0945-20261226' order by reservation_order")).rows.map((r) => r.wait_minutes), [2, 4]);
    assert.equal((await db.query("select capacity from appointment_time_blocks where id = 'saturday-1210-20261226'")).rows[0].capacity, 5);
    assert.equal((await db.query("select capacity from appointment_time_blocks where id = 'saturday-1210-20270101'")).rows[0].capacity, 5);

    const remote = (await db.query("select *, valid_from::text as valid_from, valid_until::text as valid_until from appointment_time_blocks")).rows.map((r) => ({
      id: r.id, time: r.time_label, remaining: r.capacity, closed: !r.is_open,
      validFrom: r.valid_from, validUntil: r.valid_until,
      dayGroup: r.id.split("-")[0],
    }));
    for (const key of ["2026-12-24", "2026-12-26", "2026-12-28", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-06", "2027-01-07", "2027-01-14"]) {
      const day = new Date(`${key}T12:00:00`);
      const summarize = (s) => [s.id, s.time, s.remaining];
      const expected = getVisibleSlotsForDate(initialSlots, day).map(summarize);
      if (key === "2026-12-24") {
        assert.equal(expected.length, 5);
        assert.ok(expected.every(([id]) => id.endsWith("-20261224")));
      }
      assert.deepEqual(getVisibleSlotsForDate(remote, day).map(summarize), expected);
    }
  } finally { await db.close(); }
});

test("early schedule activation aborts if a confirmed booking is added to the selected date", async () => {
  const db = await setup();
  try {
    await db.exec(migration);
    const id = await reserve(db, "2026-12-26", "9:30");
    await assert.rejects(db.exec(earlyMigration), /SCHEDULE_CHANGE_CONFLICT/);
    await db.exec("rollback");
    assert.equal((await db.query("select id from reservations")).rows[0].id, id);
    assert.equal((await db.query("select count(*)::integer as n from appointment_time_blocks where id like '%-20261226'")).rows[0].n, 0);
  } finally { await db.close(); }
});

test("December 24 uses only the one-day Saturday morning pattern and preserves other dates", async () => {
  const db = await setup();
  try {
    await db.exec(migration);
    await db.exec(earlyMigration);
    await db.exec(oneDayMigration);
    await db.exec(revisedScheduleMigration);
    await db.exec(saturday1210Migration);
    await db.exec(thursdayScheduleMigration);
    const slots = (await db.query(`select id, capacity from appointment_time_blocks where id like '%-20261224' and valid_from = date '2026-12-24' and valid_until = date '2026-12-24' order by sort_order`)).rows;
    assert.equal(slots.length, 5);
    assert.deepEqual(slots.map((slot) => Number(slot.capacity)), [5, 5, 5, 5, 5]);
    for (let n = 0; n < 5; n++) await reserve(db, "2026-12-24", "9:30");
    await assert.rejects(reserve(db, "2026-12-24", "9:30"), /BOOKING_SLOT_FULL/);
    await assert.rejects(reserve(db, "2026-12-24", "14:00"), /BOOKING_SLOT_UNAVAILABLE/);
    for (let n = 0; n < 5; n++) await reserve(db, "2026-12-24", "12:10");
    await assert.rejects(reserve(db, "2026-12-24", "12:10"), /BOOKING_SLOT_FULL/);
    await reserve(db, "2026-12-25", "9:30");
  } finally { await db.close(); }
});

test("one-day schedule migration aborts atomically if December 24 has a confirmed booking", async () => {
  const db = await setup();
  try {
    await db.exec(migration);
    await db.exec(earlyMigration);
    const id = await reserve(db, "2026-12-24", "14:00");
    await assert.rejects(db.exec(oneDayMigration), /SCHEDULE_CHANGE_CONFLICT/);
    await db.exec("rollback");
    assert.equal((await db.query("select id from reservations")).rows[0].id, id);
    assert.equal((await db.query("select count(*)::integer as n from appointment_time_blocks where id like '%-20261224'")).rows[0].n, 0);
  } finally { await db.close(); }
});

test("migration aborts atomically if a new future booking appeared after the audit", async () => {
  const db = await setup();
  try {
    const id = await reserve(db, "2027-01-04", "9:30");
    await assert.rejects(db.exec(migration), /SCHEDULE_CHANGE_CONFLICT/);
    await db.exec("rollback");
    assert.equal((await db.query("select id from reservations")).rows[0].id, id);
    assert.equal((await db.query("select count(*)::integer as n from appointment_time_blocks where id like '%-20270101'")).rows[0].n, 0);
  } finally { await db.close(); }
});

test("server enforces reduced capacity, released seats, reactivation and old-client requests", async () => {
  const db = await setup();
  try {
    await db.exec(migration);
    await db.exec(earlyMigration);
    await db.exec(oneDayMigration);
    await db.exec(revisedScheduleMigration);
    await db.exec(saturday1210Migration);
    await db.exec(thursdayScheduleMigration);
    for (let n = 0; n < 3; n++) await reserve(db, "2026-12-26", "9:30");
    await assert.rejects(reserve(db, "2026-12-26", "9:30"), /BOOKING_SLOT_FULL/);
    await reserve(db, "2026-12-26", "9:45");
    await reserve(db, "2026-12-26", "9:45");
    await assert.rejects(reserve(db, "2026-12-26", "9:45"), /BOOKING_SLOT_FULL/);
    for (let n = 0; n < 5; n++) await reserve(db, "2026-12-26", "12:10");
    await assert.rejects(reserve(db, "2026-12-26", "12:10"), /BOOKING_SLOT_FULL/);

    const first = await reserve(db, "2027-01-04", "9:30");
    await reserve(db, "2027-01-04", "09:30");
    await reserve(db, "2027-01-04", "9:30");
    await assert.rejects(reserve(db, "2027-01-04", "9:30"), /BOOKING_SLOT_FULL/);
    await db.query("update reservations set status = 'cancelled' where id = $1", [first]);
    await reserve(db, "2027-01-04", "9:30");
    await assert.rejects(db.query("update reservations set status = 'confirmed' where id = $1", [first]), /BOOKING_SLOT_FULL/);

    const other = await reserve(db, "2027-01-04", "9:45");
    await reserve(db, "2027-01-04", "9:45");
    await assert.rejects(reserve(db, "2027-01-04", "9:45"), /BOOKING_SLOT_FULL/);
    await assert.rejects(db.query("update reservations set appointment_time = '9:30' where id = $1", [other]), /BOOKING_SLOT_FULL/);
    // Editing an existing booking without changing its slot must remain possible.
    await db.query("update reservations set status = 'confirmed', patient_name = 'Edited test' where id = $1", [other]);
    await reserve(db, "2027-01-04", "16:30");
    for (let n = 0; n < 4; n++) await reserve(db, "2027-01-04", "17:10");
    await assert.rejects(reserve(db, "2027-01-04", "17:10"), /BOOKING_SLOT_FULL/);
    await assert.rejects(reserve(db, "2027-01-04", "10:15"), /BOOKING_SLOT_UNAVAILABLE/);
    await assert.rejects(reserve(db, "2027-01-07", "9:30"), /BOOKING_SLOT_UNAVAILABLE/);
    await reserve(db, "2027-01-06", "16:30");
    await reserve(db, "2027-01-06", "17:10");
    await assert.rejects(reserve(db, "2027-01-04", "25:00"), /BOOKING_SLOT_UNAVAILABLE/);
    for (let n = 0; n < 5; n++) await reserve(db, "2027-01-02", "12:10");
    await assert.rejects(reserve(db, "2027-01-02", "12:10"), /BOOKING_SLOT_FULL/);
    await reserve(db, "2026-12-30", "16:30");
    await assert.rejects(reserve(db, "2027-01-07", "16:10"), /BOOKING_SLOT_UNAVAILABLE/);
    await assert.rejects(reserve(db, "2027-01-07", "16:20"), /BOOKING_SLOT_UNAVAILABLE/);
    for (let n = 0; n < 3; n++) await reserve(db, "2027-01-07", "16:40");
    await assert.rejects(reserve(db, "2027-01-07", "16:40"), /BOOKING_SLOT_FULL/);
    for (let n = 0; n < 3; n++) await reserve(db, "2027-01-07", "17:20");
    await assert.rejects(reserve(db, "2027-01-07", "17:20"), /BOOKING_SLOT_FULL/);
    await assert.rejects(reserve(db, "2027-01-07", "16:30"), /BOOKING_SLOT_UNAVAILABLE/);
    await assert.rejects(reserve(db, "2027-01-07", "17:10"), /BOOKING_SLOT_UNAVAILABLE/);
    await assert.rejects(reserve(db, "2027-01-06", "16:20"), /BOOKING_SLOT_UNAVAILABLE/);
  } finally { await db.close(); }
});

test("Thursday schedule migration preserves existing bookings and starts after them", async () => {
  const db = await setup();
  try {
    await db.exec(migration);
    await db.exec(earlyMigration);
    await db.exec(oneDayMigration);
    await db.exec(revisedScheduleMigration);
    await db.exec(saturday1210Migration);
    for (let n = 0; n < 4; n++) await reserve(db, "2027-01-07", "17:10", "cancelled");
    for (let n = 0; n < 3; n++) await reserve(db, "2027-01-14", "17:10", "cancelled");
    await db.exec(thursdayScheduleMigration);
    assert.equal((await db.query("select count(*)::integer as n from reservations where status = 'cancelled' and appointment_date in (date '2027-01-07', date '2027-01-14') and appointment_time = '17:10'")).rows[0].n, 7);
    assert.deepEqual((await db.query("select time_label, capacity from appointment_time_blocks where id like 'thursday-%-20270107' order by sort_order")).rows.map((r) => [r.time_label, Number(r.capacity)]), [["16:40", 3], ["17:20", 3]]);
    assert.equal((await db.query("select valid_until::text from appointment_time_blocks where id = 'thursday-1710-20261228'")).rows[0].valid_until, "2027-01-06");
  } finally { await db.close(); }
});
