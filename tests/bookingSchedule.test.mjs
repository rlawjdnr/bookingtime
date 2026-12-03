import assert from "node:assert/strict";
import test from "node:test";
import { getVisibleSlotsForDate, hasClinicBreak, initialSlots, isClinicBreakTime, mergeConfiguredSlots, morningSchedule } from "../src/lib/bookingSchedule.ts";

const date = (key) => new Date(`${key}T12:00:00`);
const slotsOn = (key, slots = initialSlots) => getVisibleSlotsForDate(slots, date(key));
const morningOn = (key) => slotsOn(key).filter((s) => Number(s.time.split(":")[0]) < 12);

test("all dates before cutover preserve the original morning capacity and 16:30", () => {
  for (const key of ["2026-11-30", "2026-12-30"]) {
    assert.deepEqual(morningOn(key).map((s) => [s.time, s.remaining]), [["9:30", 5], ["10:10", 5], ["10:45", 5], ["11:20", 5]]);
    assert.ok(slotsOn(key).some((s) => s.time === "16:30"));
    assert.equal(hasClinicBreak(date(key)), false);
  }
});

test("new weekday and Saturday mornings have the eight requested times and capacities", () => {
  for (const key of ["2027-01-01", "2027-01-02", "2027-01-04"]) {
    assert.deepEqual(morningOn(key).map((s) => [s.time, s.remaining]), morningSchedule.map((s) => [s.time, s.capacity]));
    assert.equal(new Set(slotsOn(key).map((s) => s.time)).size, slotsOn(key).length);
  }
});

test("the first unbooked Saturday uses the new schedule without changing later booked dates", () => {
  assert.deepEqual(morningOn("2026-12-26").map((s) => [s.time, s.remaining]), morningSchedule.map((s) => [s.time, s.capacity]));
  assert.equal(slotsOn("2026-12-26").filter((s) => s.time === "9:30").length, 1);
  assert.ok(slotsOn("2026-12-26").some((s) => s.time === "12:10"));
  assert.deepEqual(morningOn("2026-12-28").map((s) => [s.time, s.remaining]), [["9:30", 5], ["10:10", 5], ["10:45", 5], ["11:20", 5]]);
  assert.ok(slotsOn("2026-12-30").some((s) => s.time === "16:30"));
});

test("Thursday mornings stay closed and Saturday 12:10 stays unchanged", () => {
  assert.equal(morningOn("2026-12-31").length, 0);
  assert.equal(morningOn("2027-01-07").length, 0);
  assert.deepEqual(slotsOn("2026-12-31").map((s) => [s.time, s.remaining]), slotsOn("2027-01-07").map((s) => [s.time, s.remaining]));
  for (const key of ["2026-12-26", "2027-01-02"]) {
    assert.equal(slotsOn(key).find((s) => s.time === "12:10").remaining, 5);
    assert.equal(hasClinicBreak(date(key)), false);
  }
});

test("30-minute break excludes 16:30, but 16:40 remains available on Thursday", () => {
  const friday = date("2027-01-01");
  assert.equal(isClinicBreakTime(friday, "16:09"), false);
  assert.equal(isClinicBreakTime(friday, "16:10"), true);
  assert.equal(isClinicBreakTime(friday, "16:30"), true);
  assert.equal(isClinicBreakTime(friday, "16:39"), true);
  assert.equal(isClinicBreakTime(friday, "16:40"), false);
  assert.equal(slotsOn("2027-01-01").some((s) => s.time === "16:30"), false);
  assert.ok(slotsOn("2027-01-07").some((s) => s.time === "16:40"));
});

test("closed server slots are not resurrected; unmigrated new slots fail closed", () => {
  const legacy = initialSlots.filter((s) => !s.validFrom);
  const pending = mergeConfiguredSlots(legacy);
  assert.ok(slotsOn("2027-01-01", pending).filter((s) => s.validFrom).every((s) => s.closed));
  const remote = initialSlots.map((s) => s.id === "weekday-0930-20270101" ? { ...s, closed: true } : s);
  assert.equal(slotsOn("2027-01-01", mergeConfiguredSlots(remote)).find((s) => s.time === "9:30").closed, true);
});

test("legacy unprefixed database rows never create duplicate or obsolete slots", () => {
  const merged = mergeConfiguredSlots([...initialSlots, { id: "0930", time: "9:30", remaining: 99 }]);
  assert.deepEqual(slotsOn("2027-01-01", merged), slotsOn("2027-01-01", mergeConfiguredSlots(initialSlots)));
});

test("date filtering is idempotent and does not mutate source slots", () => {
  const original = structuredClone(initialSlots);
  const filtered = slotsOn("2027-01-01");
  assert.deepEqual(slotsOn("2027-01-01", filtered), filtered);
  assert.deepEqual(initialSlots, original);
});
