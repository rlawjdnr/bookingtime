import assert from "node:assert/strict";
import test from "node:test";
import { afternoonSchedule, getVisibleSlotsForDate, hasClinicBreak, initialSlots, isClinicBreakTime, mergeConfiguredSlots, morningSchedule, thursdayAfternoonSchedule, withSlotAvailability } from "../src/lib/bookingSchedule.ts";

const date = (key) => new Date(`${key}T12:00:00`);
const slotsOn = (key, slots = initialSlots) => getVisibleSlotsForDate(slots, date(key));
const morningOn = (key) => slotsOn(key).filter((s) => Number(s.time.split(":")[0]) < 12);

test("all dates before cutover preserve the original morning capacity and 16:30", () => {
  for (const key of ["2026-11-30", "2026-12-27"]) {
    assert.deepEqual(morningOn(key).map((s) => [s.time, s.remaining]), [["9:30", 5], ["10:10", 5], ["10:45", 5], ["11:20", 5]]);
    assert.ok(slotsOn(key).some((s) => s.time === "16:30"));
    assert.equal(hasClinicBreak(date(key)), false);
  }
});

test("new weekday and Saturday schedules start December 28", () => {
  for (const key of ["2026-12-28", "2026-12-29", "2027-01-02"]) {
    assert.deepEqual(morningOn(key).map((s) => [s.time, s.remaining]), morningSchedule.map((s) => [s.time, s.capacity]));
    assert.equal(new Set(slotsOn(key).map((s) => s.time)).size, slotsOn(key).length);
    if (key !== "2027-01-02") {
      assert.deepEqual(slotsOn(key).filter((s) => s.time.startsWith("16:") || s.time === "17:10").map((s) => [s.time, s.remaining]), afternoonSchedule.map((s) => [s.time, s.capacity]));
    }
  }
});

test("the first unbooked Saturday uses the new schedule without changing later booked dates", () => {
  assert.deepEqual(slotsOn("2026-12-26").filter((s) => Number(s.time.split(":")[0]) < 13).map((s) => [s.time, s.remaining]), [
    ...morningSchedule.map((s) => [s.time, s.capacity]), ["12:10", 5],
  ]);
  assert.equal(slotsOn("2026-12-26").filter((s) => s.time === "9:30").length, 1);
  assert.ok(slotsOn("2026-12-26").some((s) => s.time === "12:10"));
  assert.deepEqual(morningOn("2026-12-27").map((s) => [s.time, s.remaining]), [["9:30", 5], ["10:10", 5], ["10:45", 5], ["11:20", 5]]);
  assert.ok(slotsOn("2026-12-27").some((s) => s.time === "16:30"));
});

test("Thursday mornings stay closed and Saturday 12:10 remains available", () => {
  assert.equal(morningOn("2026-12-31").length, 0);
  assert.equal(morningOn("2027-01-07").length, 0);
  assert.notDeepEqual(slotsOn("2026-12-31").map((s) => [s.time, s.remaining]), slotsOn("2027-01-07").map((s) => [s.time, s.remaining]));
  assert.equal(slotsOn("2026-12-26").find((s) => s.time === "12:10").remaining, 5);
  assert.equal(slotsOn("2027-01-02").find((s) => s.time === "12:10").remaining, 5);
  assert.equal(slotsOn("2027-01-04").some((s) => s.time === "12:10"), false);
  assert.equal(hasClinicBreak(date("2026-12-26")), false);
});

test("weekday break remains while Thursday removes it from January 7", () => {
  const friday = date("2026-12-28");
  assert.equal(isClinicBreakTime(friday, "16:09"), false);
  assert.equal(isClinicBreakTime(friday, "16:10"), true);
  assert.equal(isClinicBreakTime(friday, "16:29"), true);
  assert.equal(isClinicBreakTime(friday, "16:30"), false);
  assert.equal(isClinicBreakTime(friday, "16:40"), false);
  assert.equal(slotsOn("2026-12-28").some((s) => s.time === "16:30"), true);
  assert.equal(hasClinicBreak(date("2027-01-06")), true);
  assert.equal(hasClinicBreak(date("2027-01-07")), false);
  assert.equal(isClinicBreakTime(date("2027-01-07"), "16:20"), false);
  assert.equal(slotsOn("2027-01-06").some((s) => s.time === "16:30"), true);
  assert.equal(slotsOn("2027-01-06").some((s) => s.time === "17:10"), true);
  assert.deepEqual(slotsOn("2027-01-07").filter((s) => Number(s.time.split(":")[0]) >= 13).map((s) => [s.time, s.remaining]), [
    ["14:00", 5], ["14:40", 5], ["15:20", 5], ["16:00", 5],
    ...thursdayAfternoonSchedule.map((slot) => [slot.time, slot.capacity]),
  ]);
  assert.equal(slotsOn("2027-01-07").some((s) => s.time === "16:30" || s.time === "17:10"), false);
});

test("closed server slots are not resurrected; unmigrated new slots fail closed", () => {
  const legacy = initialSlots.filter((s) => !s.validFrom);
  const pending = mergeConfiguredSlots(legacy);
  assert.ok(slotsOn("2026-12-28", pending).filter((s) => s.validFrom).every((s) => s.closed));
  const remote = initialSlots.map((s) => s.id === "weekday-0930-20270101" ? { ...s, closed: true } : s);
  assert.equal(slotsOn("2026-12-28", mergeConfiguredSlots(remote)).find((s) => s.time === "9:30").closed, true);
});

test("legacy unprefixed database rows never create duplicate or obsolete slots", () => {
  const merged = mergeConfiguredSlots([...initialSlots, { id: "0930", time: "9:30", remaining: 99 }]);
  assert.deepEqual(slotsOn("2026-12-28", merged), slotsOn("2026-12-28", mergeConfiguredSlots(initialSlots)));
});

test("date filtering is idempotent and does not mutate source slots", () => {
  const original = structuredClone(initialSlots);
  const filtered = slotsOn("2026-12-28");
  assert.deepEqual(slotsOn("2026-12-28", filtered), filtered);
  assert.deepEqual(initialSlots, original);
});


test("admin slot availability preserves total capacity and displays remaining seats", () => {
  for (const [capacity, confirmedCount, expected] of [
    [5, 5, "5/0"], [3, 2, "3/1"], [2, 1, "2/1"],
    [5, 3, "5/2"], [5, 2, "5/3"], [5, 0, "5/5"], [2, 3, "2/0"],
  ]) {
    const slot = { id: "weekday-1400", time: "14:00", remaining: capacity };
    const availableSlot = withSlotAvailability(slot, confirmedCount);
    assert.equal(`${availableSlot.capacity}/${availableSlot.remaining}`, expected);
    assert.equal(slot.remaining, capacity, "configured capacity is not mutated");
  }
});

test("date filtering retains capacity separately from remaining seats", () => {
  const slots = slotsOn("2026-12-28").map((slot) => withSlotAvailability(slot, 1));
  const result = slotsOn("2026-12-28", slots);
  assert.deepEqual(result, slots);
  const first = result.find((slot) => slot.time === "9:30");
  assert.equal(first.capacity, 3);
  assert.equal(first.remaining, 2);
});
