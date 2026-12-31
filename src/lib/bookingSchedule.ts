export type Slot = {
  id: string;
  time: string;
  remaining: number;
  closed?: boolean;
  dayGroup?: "weekday" | "thursday" | "saturday";
  validFrom?: string | null;
  validUntil?: string | null;
};

// Keep the configured capacity separate from the remaining seats after reservations.
export type AvailableSlot = Slot & { capacity: number };

export function withSlotAvailability(slot: Slot, confirmedCount: number): AvailableSlot {
  return {
    ...slot,
    capacity: slot.remaining,
    remaining: Math.max(0, slot.remaining - confirmedCount),
  };
}

// The last confirmed reservation was 2026-12-31 when this change was prepared.
export const scheduleStartDate = "2026-12-28";
export const previousScheduleEndDate = "2026-12-27";
export const earlySaturdayScheduleDate = "2026-12-26";
export const oneDaySaturdayMorningScheduleDate = "2026-12-24";
export const thursdayScheduleStartDate = "2027-01-07";
export const clinicBreak = { start: "16:10", end: "16:30" };

const legacySlots: Slot[] = [
  { id: "weekday-0930", time: "9:30", remaining: 5, dayGroup: "weekday" },
  { id: "weekday-1010", time: "10:10", remaining: 5, dayGroup: "weekday" },
  { id: "weekday-1045", time: "10:45", remaining: 5, dayGroup: "weekday" },
  { id: "weekday-1120", time: "11:20", remaining: 5, dayGroup: "weekday" },
  { id: "weekday-1400", time: "14:00", remaining: 5, dayGroup: "weekday" },
  { id: "weekday-1450", time: "14:50", remaining: 5, dayGroup: "weekday" },
  { id: "weekday-1530", time: "15:30", remaining: 5, dayGroup: "weekday" },
  { id: "weekday-1630", time: "16:30", remaining: 5, dayGroup: "weekday" },
  { id: "weekday-1710", time: "17:10", remaining: 5, dayGroup: "weekday" },
  { id: "thursday-1400", time: "14:00", remaining: 5, dayGroup: "thursday" },
  { id: "thursday-1440", time: "14:40", remaining: 5, dayGroup: "thursday" },
  { id: "thursday-1520", time: "15:20", remaining: 5, dayGroup: "thursday" },
  { id: "thursday-1600", time: "16:00", remaining: 5, dayGroup: "thursday" },
  { id: "thursday-1640", time: "16:40", remaining: 4, dayGroup: "thursday" },
  { id: "thursday-1720", time: "17:20", remaining: 4, dayGroup: "thursday" },
  { id: "saturday-0930", time: "9:30", remaining: 5, dayGroup: "saturday" },
  { id: "saturday-1010", time: "10:10", remaining: 5, dayGroup: "saturday" },
  { id: "saturday-1045", time: "10:45", remaining: 5, dayGroup: "saturday" },
  { id: "saturday-1120", time: "11:20", remaining: 5, dayGroup: "saturday" },
  { id: "saturday-1210", time: "12:10", remaining: 5, dayGroup: "saturday" },
];

export const morningSchedule = [
  { time: "9:30", capacity: 3, previousTime: "9:30" },
  { time: "9:45", capacity: 2, previousTime: "9:30" },
  { time: "10:10", capacity: 3, previousTime: "10:10" },
  { time: "10:25", capacity: 2, previousTime: "10:10" },
  { time: "10:45", capacity: 3, previousTime: "10:45" },
  { time: "11:00", capacity: 2, previousTime: "10:45" },
  { time: "11:20", capacity: 3, previousTime: "11:20" },
  { time: "11:30", capacity: 2, previousTime: "11:20" },
];

export const afternoonSchedule = [
  { time: "16:30", capacity: 5 },
  { time: "17:10", capacity: 4 },
];

export const thursdayAfternoonSchedule = [
  { time: "16:40", capacity: 3 },
  { time: "17:20", capacity: 3 },
];

export const initialSlots: Slot[] = [
  ...legacySlots.map((slot) => ({
    ...slot,
    validUntil: timeInMinutes(slot.time) < 12 * 60 || [
      "weekday-1630", "weekday-1710", "thursday-1640", "thursday-1720", "saturday-1210",
    ].includes(slot.id)
      ? previousScheduleEndDate
      : null,
  })),
  ...(["16:30", "17:10"] as const).map((time) => ({
    id: `thursday-${time.replace(":", "")}-20261228`,
    time,
    remaining: afternoonSchedule.find((slot) => slot.time === time)!.capacity,
    dayGroup: "thursday" as const,
    validFrom: scheduleStartDate,
    validUntil: "2027-01-06",
  })),
  ...morningSchedule.map(({ time, capacity }) => ({
    id: `saturday-${time.replace(":", "").padStart(4, "0")}-20261226`,
    time,
    remaining: capacity,
    dayGroup: "saturday" as const,
    validFrom: earlySaturdayScheduleDate,
    validUntil: earlySaturdayScheduleDate,
  })),
  {
    id: "saturday-1210-20261226",
    time: "12:10",
    remaining: 5,
    dayGroup: "saturday",
    validFrom: earlySaturdayScheduleDate,
    validUntil: earlySaturdayScheduleDate,
  },
  ...legacySlots.filter((slot) => slot.dayGroup === "saturday").map(({ time, remaining }) => ({
    id: `thursday-${time.replace(":", "").padStart(4, "0")}-20261224`,
    time,
    remaining,
    dayGroup: "thursday" as const,
    validFrom: oneDaySaturdayMorningScheduleDate,
    validUntil: oneDaySaturdayMorningScheduleDate,
  })),
  ...(["weekday", "saturday"] as const).flatMap((dayGroup) =>
    morningSchedule.map(({ time, capacity }) => ({
      id: `${dayGroup}-${time.replace(":", "").padStart(4, "0")}-20270101`,
      time,
      remaining: capacity,
      dayGroup,
      validFrom: scheduleStartDate,
    })),
  ),
  {
    id: "saturday-1210-20270101",
    time: "12:10",
    remaining: 5,
    dayGroup: "saturday",
    validFrom: scheduleStartDate,
  },
  ...(["weekday"] as const).flatMap((dayGroup) =>
    afternoonSchedule.map(({ time, capacity }) => ({
      id: `${dayGroup}-${time.replace(":", "")}-20261228`,
      time,
      remaining: capacity,
      dayGroup,
      validFrom: scheduleStartDate,
    })),
  ),
  ...thursdayAfternoonSchedule.map(({ time, capacity }) => ({
    id: `thursday-${time.replace(":", "")}-20270107`,
    time,
    remaining: capacity,
    dayGroup: "thursday" as const,
    validFrom: thursdayScheduleStartDate,
  })),
];

export function timeInMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function getSlotDayGroup(date: Date): NonNullable<Slot["dayGroup"]> {
  if (date.getDay() === 4) return "thursday";
  if (date.getDay() === 6) return "saturday";
  return "weekday";
}

export function hasClinicBreak(date: Date) {
  const key = dateKey(date);
  return key >= scheduleStartDate && date.getDay() !== 0 && date.getDay() !== 6
    && !(date.getDay() === 4 && key >= thursdayScheduleStartDate);
}

export function isClinicBreakTime(date: Date, time: string) {
  return hasClinicBreak(date) && timeInMinutes(time) >= timeInMinutes(clinicBreak.start)
    && timeInMinutes(time) < timeInMinutes(clinicBreak.end);
}

export function getVisibleSlotsForDate<T extends Slot>(slots: T[], date: Date) {
  const key = dateKey(date);
  const group = getSlotDayGroup(date);
  return slots.filter((slot) =>
    (slot.dayGroup ?? "weekday") === group
    && (key !== oneDaySaturdayMorningScheduleDate || slot.validFrom === key)
    && !(key === earlySaturdayScheduleDate && group === "saturday" && !slot.validFrom && timeInMinutes(slot.time) < 13 * 60)
    && (!slot.validFrom || slot.validFrom <= key)
    && (!slot.validUntil || slot.validUntil >= key)
    && !isClinicBreakTime(date, slot.time),
  ).sort((a, b) => timeInMinutes(a.time) - timeInMinutes(b.time));
}

export function mergeConfiguredSlots(remoteSlots: Slot[]) {
  const remoteById = new Map(remoteSlots.map((slot) => [slot.id, slot]));
  // Ignore obsolete, unprefixed database rows. New slots stay closed until migrated.
  return initialSlots.map((slot) => {
    const remote = remoteById.get(slot.id);
    if (!remote) return slot.validFrom ? { ...slot, closed: true } : slot;
    return {
      ...slot,
      remaining: remote.remaining,
      closed: remote.closed,
      validFrom: remote.validFrom ?? slot.validFrom,
      validUntil: remote.validUntil ?? slot.validUntil,
    };
  });
}
