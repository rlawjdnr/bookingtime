import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { AnimatePresence, motion } from "framer-motion";
import { IconGearLine } from "@karrotmarket/react-monochrome-icon";
import "@stackflow/react";
import "./styles.css";
import { NewYearGreeting, isNewYearGreetingVisible, rememberNewYearGreetingDismissal, wasNewYearGreetingDismissed } from "./newYearGreeting";
import { hasSupabaseConfig, supabase } from "./lib/supabaseClient";
import { syncReservationToGoogleSheet } from "./lib/googleSheetsSync";
import { clinicBreak, getVisibleSlotsForDate, hasClinicBreak, initialSlots, isClinicBreakTime, mergeConfiguredSlots, timeInMinutes, withSlotAvailability, type AvailableSlot, type Slot } from "./lib/bookingSchedule";

import backIcon from "./assets/figma/back.svg";
import calendarIcon from "./assets/figma/calendar-line.svg";
import chevronDownIcon from "./assets/figma/chevron-down.svg";
import closeIcon from "./assets/figma/close-line.svg";
import completeIcon from "./assets/figma/complete.svg";
import hospitalIcon from "./assets/figma/hospital-fill.svg";
import monthNextIcon from "./assets/figma/month-next.svg";
import monthPrevIcon from "./assets/figma/month-prev.svg";
import radioEmptyIcon from "./assets/figma/radio-empty.svg";
import radioSelectedIcon from "./assets/figma/radio-selected.svg";
import snackbarAlertIcon from "./assets/figma/snackbar-alert.svg";
import snackbarCheckIcon from "./assets/figma/snackbar-check.svg";
import confirmAlertIcon from "./assets/figma/confirm-alert.svg";
import treatmentIcon from "./assets/figma/treatment-fill.svg";
import timeCalendarIcon from "./assets/figma/time-calendar-fill.svg";
import waitIcon from "./assets/figma/wait-fill.svg";
import adminAddIcon from "./assets/figma/admin-add.svg";
import adminHospitalIcon from "./assets/figma/admin-hospital.svg";
import adminMinusIcon from "./assets/figma/admin-minus.svg";
import adminPlusIcon from "./assets/figma/admin-plus.svg";
import adminChipCloseIcon from "./assets/figma/admin-chip-close.svg";
import adminDropdownIcon from "./assets/figma/admin-dropdown.svg";
import adminLogoutIcon from "./assets/figma/admin-logout.svg";
import adminRadioEmptyIcon from "./assets/figma/admin-radio-empty.svg";
import adminRadioSelectedIcon from "./assets/figma/admin-radio-selected.svg";
import homeClinicLogoIcon from "./assets/figma/home-clinic-logo.svg";
import myBookingsCalendarIcon from "./assets/figma/my-bookings-calendar.svg";
import myBookingsCalendarEmptyIcon from "./assets/figma/my-bookings-calendar-empty.svg";
import myBookingsChevronIcon from "./assets/figma/my-bookings-chevron.svg";
import myBookingsChevronEmptyIcon from "./assets/figma/my-bookings-chevron-empty.svg";
import bookingCardChevronRightIcon from "./assets/figma/booking-card-chevron-right.svg";
import dateTitleCalendarIcon from "./assets/figma/date-title-calendar-fill.svg";
import phoneFillIcon from "./assets/figma/phone-fill.svg";
import treatmentAcupunctureIllustration from "./assets/figma/treatment-acupuncture-illustration.svg";
import treatmentHerbalIllustration from "./assets/figma/treatment-herbal-illustration.svg";
import notificationBellIcon from "./assets/figma/notification-bell-fill.svg";
import notificationBellLineIcon from "./assets/figma/notification-bell-line.svg";
import notificationBellOffIcon from "./assets/figma/notification-bell-off-line.svg";
import chuseokMoonIcon from "./assets/figma/chuseok-moon.svg";

const ADMIN_SESSION_KEY = "bookingtime-admin-authenticated";
const ADMIN_SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const sameDayCancelBlockedMessage = "예약 당일에는 예약을 취소하려면 전화로 문의해주세요";

type Route = "date" | "time" | "details" | "complete" | "myBookings";
type Treatment = string;
type ScreenTransitionMode = "slide" | "instant";
type StackEntry = {
  id: number;
  route: Route;
};

type Booking = {
  id: string;
  patientName: string;
  date: string;
  time: string;
  treatment: Treatment;
  waitMinutes: number;
  status: "confirmed" | "cancelled";
  cancelReason?: string;
  createdAt?: string;
  ownerToken?: string;
  ownerTokenHash?: string;
};

type ReservationRow = {
  id: string;
  patient_name: string;
  appointment_date: string;
  appointment_time: string;
  treatment: Treatment;
  wait_minutes: number;
  status: "confirmed" | "cancelled";
  cancel_reason?: string | null;
  created_at?: string;
  owner_token_hash?: string | null;
};

type TimeBlockRow = {
  id: string;
  time_label: string;
  capacity: number;
  is_open: boolean;
  sort_order?: number;
  valid_from?: string | null;
  valid_until?: string | null;
};

type ClinicSettings = {
  name: string;
  status: string;
  phone: string;
  openDays: number;
};

type ClinicSettingsRow = {
  clinic_name: string;
  phone: string;
  open_days: number;
};

type DaySetting = {
  date: string;
  isClosed: boolean;
  isOpen: boolean;
};

type DaySettingRow = {
  target_date: string;
  is_closed: boolean;
  is_open: boolean;
};

type TreatmentOption = {
  id: string;
  label: Treatment;
  isOpen: boolean;
  sortOrder: number;
};

type TreatmentIllustration = {
  type: "acupuncture" | "herbal";
  src: string;
};

type TreatmentOptionRow = {
  id: string;
  label: string;
  is_open: boolean;
  sort_order: number;
};

type WaitRule = {
  timeBlockId: string;
  reservationOrder: number;
  waitMinutes: number;
};

type WaitRuleRow = {
  time_block_id: string;
  reservation_order: number;
  wait_minutes: number;
};

type AppointmentStore = {
  subscribe(listener: () => void): () => void;
  create(booking: Booking): Promise<Booking>;
  cancel(id: string, reason: string): Promise<Booking | undefined>;
  updateReservation(id: string, updates: Partial<Pick<Booking, "patientName" | "treatment" | "status" | "cancelReason">>): Promise<void>;
  list(): Promise<Booking[]>;
  listSlots(): Promise<Slot[]>;
  listWaitRules(): Promise<WaitRule[]>;
  listClinicSettings(): Promise<ClinicSettings>;
  saveClinicSettings(settings: ClinicSettings): Promise<void>;
  listDaySettings(): Promise<DaySetting[]>;
  saveDaySetting(setting: DaySetting): Promise<void>;
  listTreatments(): Promise<TreatmentOption[]>;
  saveTreatments(options: TreatmentOption[]): Promise<void>;
  saveSlot(slot: Slot, sortOrder: number): Promise<void>;
  saveWaitInterval(slots: Slot[], intervalMinutes: number): Promise<void>;
};

const activeBookingStorageKey = "hospital-reservation.activeBooking";
const storedBookingsStorageKey = "hospital-reservation.bookings";
const storedPatientNameStorageKey = "hospital-reservation.patientName";
const pushDeviceIdStorageKey = "hospital-reservation.pushDeviceId";
const pushReminderEnabledStorageKey = "hospital-reservation.pushReminderEnabled";
const pushReminderReservationIdsStorageKey = "hospital-reservation.pushReminderReservationIds";
const chuseokNudgeSeenStorageKey = "hospital-reservation.chuseokNudgeSeen.2026";
const chuseokNudgeEndDateKey = "2026-09-26";
const clinicNoticeSeenStorageKey = "hospital-reservation.clinicNoticeSeen.2026-10-05.v2";
const clinicNoticeEndDateKey = "2026-10-10";
const clinicNoticeDismissedStorageKey = `${clinicNoticeSeenStorageKey}.dismissed`;
const clinicNoticeExposureCap = 3;
let cachedVapidPublicKey = ((import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? "").trim();
let vapidPublicKeyRequest: Promise<string> | null = null;
const otherTreatmentLabel = "기타";

const fallbackClinic = {
  name: "이목구비 김한의원",
  status: "오늘 진료중",
  phone: "055-335-9799",
  openDays: 7,
};

const defaultSlotId = "weekday-1400";
const fallbackSlots = mergeConfiguredSlots([]);

const fallbackTreatments: TreatmentOption[] = [
  { id: "none", label: otherTreatmentLabel, isOpen: true, sortOrder: 0 },
  { id: "acupuncture", label: "침 치료", isOpen: true, sortOrder: 10 },
  { id: "herbal", label: "한약 처방", isOpen: true, sortOrder: 20 },
];
const cancelReasons = ["시간 변경", "단순 변심"];
const spring = { type: "spring" as const, stiffness: 420, damping: 36, mass: 0.9 };
const screenSpring = { type: "spring" as const, stiffness: 480, damping: 50 };
const tabSpring = { type: "spring" as const, stiffness: 800, damping: 55 };
const snackbarSpring = { type: "spring" as const, stiffness: 800, damping: 55 };
const overlaySpring = { type: "spring" as const, stiffness: 800, damping: 55 };
const holidayNudgeExitSpring = { type: "spring" as const, stiffness: 800, damping: 55 };
const tapSpring = { type: "spring" as const, stiffness: 1000, damping: 55 };
const tapReleaseSpring = { type: "spring" as const, stiffness: 800, damping: 55 };
const confirmSheetItemSpring = { type: "spring" as const, stiffness: 480, damping: 50 };
const confirmSheetFade = { duration: 0.3, ease: [0.25, 0.1, 0.25, 1] as const };
const confirmSheetStaggerDelay = 0.02;
const confirmSheetLineDelay = confirmSheetStaggerDelay * 6;
const confirmSheetItems = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      opacity: confirmSheetFade,
      staggerChildren: confirmSheetStaggerDelay,
    },
  },
  exit: {
    opacity: 0,
    transition: confirmSheetFade,
  },
};
const confirmSheetItem = {
  hidden: { y: 300, opacity: 0 },
  visible: {
    y: 0,
    opacity: 1,
    transition: {
      y: confirmSheetItemSpring,
      opacity: confirmSheetFade,
    },
  },
  exit: {
    opacity: 0,
    transition: confirmSheetFade,
  },
};
const calendarSheetItems = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      opacity: confirmSheetFade,
      staggerChildren: 0.03,
    },
  },
  exit: {
    opacity: 0,
    transition: confirmSheetFade,
  },
};
const calendarSheetItem = {
  hidden: { y: 300, opacity: 0 },
  visible: {
    y: 0,
    opacity: 1,
    transition: {
      y: screenSpring,
      opacity: confirmSheetFade,
    },
  },
  exit: {
    opacity: 0,
    transition: confirmSheetFade,
  },
};
const calendarPickedSpring = { type: "spring" as const, stiffness: 100, damping: 15 };
const timeSlotSlideSpring = { type: "spring" as const, stiffness: 480, damping: 50 };
const calendarWeekdays = ["일", "월", "화", "수", "목", "금", "토"];
const screenVariants = {
  enter: (latestDirection: number) => ({ x: latestDirection > 0 ? "100%" : "-50%" }),
  center: { x: "0%" },
  covered: { x: "-50%" },
  exit: (latestDirection: number) => ({ x: latestDirection > 0 ? "-50%" : "100%" }),
  removed: { x: "-50%", opacity: 0, transition: { duration: 0 } },
};

class SyncReadyAppointmentStore implements AppointmentStore {
  private bookings: Booking[] = [];
  private listeners = new Set<() => void>();
  private isRemoteReady = hasSupabaseConfig && Boolean(supabase);
  private shouldRequireRemote = import.meta.env.PROD;
  private realtimeChannel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    this.ensureRealtime();
    return () => {
      this.listeners.delete(listener);
    };
  }

  async create(booking: Booking) {
    if (!this.isRemoteReady && this.shouldRequireRemote) {
      throw new Error("Supabase 환경변수가 배포에 반영되지 않았어요.");
    }

    if (this.isRemoteReady && supabase) {
      const row = toReservationRow(booking);
      const { error } = await supabase.from("reservations").insert(row);
      if (error) {
        if (!isMissingOwnerTokenColumnError(error)) throw error;
        const { owner_token_hash: _ownerTokenHash, ...fallbackRow } = row;
        const { error: fallbackError } = await supabase.from("reservations").insert(fallbackRow);
        if (fallbackError) throw fallbackError;
      }
    }

    this.bookings = [booking, ...this.bookings.filter((item) => item.id !== booking.id)];
    this.emit();
    this.sync("create", booking);
    return booking;
  }

  async cancel(id: string, reason: string) {
    const booking = this.bookings.find((item) => item.id === id);
    if (!booking) return undefined;
    const cancelled = { ...booking, status: "cancelled" as const, cancelReason: reason };

    if (!this.isRemoteReady && this.shouldRequireRemote) {
      throw new Error("Supabase 환경변수가 배포에 반영되지 않았어요.");
    }

    if (this.isRemoteReady && supabase) {
      const { error } = await supabase
        .from("reservations")
        .update({ status: "cancelled", cancel_reason: reason, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    }

    this.bookings = this.bookings.map((item) => (item.id === id ? cancelled : item));
    this.emit();
    this.sync("cancel", { ...cancelled, cancelReason: reason });
    return cancelled;
  }

  async updateReservation(id: string, updates: Partial<Pick<Booking, "patientName" | "treatment" | "status" | "cancelReason">>) {
    if (!this.isRemoteReady && this.shouldRequireRemote) {
      throw new Error("Supabase 환경변수가 배포에 반영되지 않았어요.");
    }

    const rowUpdates: Partial<ReservationRow> & { updated_at?: string } = {
      updated_at: new Date().toISOString(),
    };
    if (updates.patientName !== undefined) rowUpdates.patient_name = updates.patientName;
    if (updates.treatment !== undefined) rowUpdates.treatment = updates.treatment;
    if (updates.status !== undefined) rowUpdates.status = updates.status;
    if (updates.cancelReason !== undefined) rowUpdates.cancel_reason = updates.cancelReason;

    if (this.isRemoteReady && supabase) {
      const { error } = await supabase.from("reservations").update(rowUpdates).eq("id", id);
      if (error) throw error;
    }

    this.bookings = this.bookings.map((item) => (item.id === id ? { ...item, ...updates } : item));
    this.emit();
  }

  async list() {
    if (this.isRemoteReady && supabase) {
      const rows: ReservationRow[] = [];
      // Supabase caps each response; occupancy must include every reservation.
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.from("reservations").select("*")
          .order("created_at", { ascending: false }).order("id", { ascending: false })
          .range(offset, offset + 999);
        if (error) throw error;
        rows.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      this.bookings = rows.map(fromReservationRow);
    }

    return this.bookings;
  }

  async listSlots() {
    if (this.isRemoteReady && supabase) {
      const { data, error } = await supabase
        .from("appointment_time_blocks")
        .select("*")
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return mergeConfiguredSlots((data ?? []).map(fromTimeBlockRow));
    }

    return initialSlots;
  }

  async listWaitRules() {
    if (this.isRemoteReady && supabase) {
      const { data, error } = await supabase
        .from("wait_time_rules")
        .select("time_block_id,reservation_order,wait_minutes")
        .order("time_block_id", { ascending: true })
        .order("reservation_order", { ascending: true });
      if (error) throw error;
      return (data || []).map(fromWaitRuleRow);
    }

    return [];
  }

  async listClinicSettings() {
    if (this.isRemoteReady && supabase) {
      const { data, error } = await supabase
        .from("clinic_settings")
        .select("clinic_name,phone,open_days")
        .eq("id", "default")
        .maybeSingle();
      if (error) throw error;
      if (data) return fromClinicSettingsRow(data);
    }

    return fallbackClinic;
  }

  async saveClinicSettings(settings: ClinicSettings) {
    if (!this.isRemoteReady && this.shouldRequireRemote) {
      throw new Error("Supabase 환경변수가 배포에 반영되지 않았어요.");
    }

    if (this.isRemoteReady && supabase) {
      const { error } = await supabase.from("clinic_settings").upsert({
        id: "default",
        clinic_name: settings.name,
        phone: settings.phone,
        open_days: settings.openDays,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    }
    this.emit();
  }

  async listDaySettings() {
    if (this.isRemoteReady && supabase) {
      const { data, error } = await supabase
        .from("clinic_day_settings")
        .select("target_date,is_closed,is_open")
        .order("target_date", { ascending: true });
      if (error) {
        if (isMissingOptionalTableError(error)) return [];
        throw error;
      }
      return (data || []).map(fromDaySettingRow);
    }

    return [];
  }

  async saveDaySetting(setting: DaySetting) {
    if (!this.isRemoteReady && this.shouldRequireRemote) {
      throw new Error("Supabase 환경변수가 배포에 반영되지 않았어요.");
    }

    if (this.isRemoteReady && supabase) {
      const { error } = await supabase.from("clinic_day_settings").upsert({
        target_date: setting.date,
        is_closed: setting.isClosed,
        is_open: setting.isOpen,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    }
    this.emit();
  }

  async listTreatments() {
    if (this.isRemoteReady && supabase) {
      const { data, error } = await supabase
        .from("treatment_options")
        .select("id,label,is_open,sort_order")
        .eq("is_open", true)
        .order("sort_order", { ascending: true });
      if (error) {
        if (isMissingOptionalTableError(error)) return fallbackTreatments;
        throw error;
      }
      if (data?.length) return data.map(fromTreatmentOptionRow);
    }

    return fallbackTreatments;
  }

  async saveTreatments(options: TreatmentOption[]) {
    if (!this.isRemoteReady && this.shouldRequireRemote) {
      throw new Error("Supabase 환경변수가 배포에 반영되지 않았어요.");
    }

    if (this.isRemoteReady && supabase) {
      const { error } = await supabase.from("treatment_options").upsert(
        options.map((option, index) => ({
          id: option.id,
          label: normalizeTreatmentLabel(option.label),
          is_open: option.isOpen,
          sort_order: index * 10,
        })),
      );
      if (error) throw error;
    }
    this.emit();
  }

  async saveSlot(slot: Slot, sortOrder: number) {
    if (!this.isRemoteReady && this.shouldRequireRemote) {
      throw new Error("Supabase 환경변수가 배포에 반영되지 않았어요.");
    }

    if (this.isRemoteReady && supabase) {
      const { error } = await supabase.from("appointment_time_blocks").upsert({
        id: slot.id,
        time_label: slot.time,
        capacity: slot.remaining,
        is_open: !slot.closed,
        sort_order: sortOrder,
        valid_from: slot.validFrom ?? null,
        valid_until: slot.validUntil ?? null,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    }
    this.emit();
  }

  async saveWaitInterval(slots: Slot[], intervalMinutes: number) {
    if (!this.isRemoteReady && this.shouldRequireRemote) {
      throw new Error("Supabase 환경변수가 배포에 반영되지 않았어요.");
    }

    const nowIso = new Date().toISOString();
    const timeBlockRows = slots.map((slot, index) => ({
      id: slot.id,
      time_label: slot.time,
      capacity: Math.max(0, slot.remaining),
      is_open: !slot.closed,
      sort_order: getDefaultSlotSortOrder(slot.id, index),
      valid_from: slot.validFrom ?? null,
      valid_until: slot.validUntil ?? null,
      updated_at: nowIso,
    }));
    const rules = makeWaitRulesForInterval(slots, intervalMinutes).map(toWaitRuleRow);

    if (this.isRemoteReady && supabase) {
      const { error: timeBlockError } = await supabase.from("appointment_time_blocks").upsert(timeBlockRows, {
        ignoreDuplicates: true,
        onConflict: "id",
      });
      if (timeBlockError) throw timeBlockError;

      const { error } = await supabase.from("wait_time_rules").upsert(rules, {
        onConflict: "time_block_id,reservation_order",
      });
      if (error) throw error;
    }
    this.emit();
  }

  private ensureRealtime() {
    if (!this.isRemoteReady || !supabase || this.realtimeChannel) return;

    this.realtimeChannel = supabase
      .channel("reservation-admin-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "reservations" }, () => {
        void this.list().then(() => this.emit());
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "appointment_time_blocks" }, () => {
        this.emit();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "wait_time_rules" }, () => {
        this.emit();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "clinic_settings" }, () => {
        this.emit();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "clinic_day_settings" }, () => {
        this.emit();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "treatment_options" }, () => {
        this.emit();
      })
      .subscribe();
  }

  private emit() {
    this.listeners.forEach((listener) => listener());
  }

  private sync(action: "create" | "cancel", payload: unknown) {
    window.dispatchEvent(new CustomEvent("reservation-sync", { detail: { action, payload } }));
    syncReservationToGoogleSheet(action, payload);
  }
}

const appointmentStore = new SyncReadyAppointmentStore();

function getViewportLayoutHeight() {
  return Math.max(window.innerHeight, window.visualViewport?.height ?? 0, document.documentElement.clientHeight);
}

function useMobileViewportHeight() {
  useLayoutEffect(() => {
    const pendingTimers: number[] = [];
    let stableHeight = getViewportLayoutHeight();
    let ignoreViewportShrinkUntil = 0;

    const setAppHeight = () => {
      const viewportHeight = getViewportLayoutHeight();
      const visualHeight = window.visualViewport?.height || window.innerHeight;
      const isShrunkByKeyboard = visualHeight < stableHeight - 120;
      if (isTextInputFocused() || Date.now() < ignoreViewportShrinkUntil || isShrunkByKeyboard) {
        document.documentElement.style.setProperty("--app-height", `${stableHeight}px`);
        return;
      }

      stableHeight = Math.max(stableHeight, viewportHeight);
      document.documentElement.style.setProperty("--app-height", `${stableHeight}px`);
    };

    const resetScroll = () => {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    };

    const refreshAfterKeyboard = () => {
      ignoreViewportShrinkUntil = Date.now() + 700;
      [80, 220, 420].forEach((delay) => {
        pendingTimers.push(window.setTimeout(setAppHeight, delay));
      });
    };

    const resetStableHeight = () => {
      stableHeight = getViewportLayoutHeight();
      setAppHeight();
    };

    setAppHeight();
    resetScroll();

    const animationFrameId = window.requestAnimationFrame(() => {
      setAppHeight();
      resetScroll();
    });
    [100, 350, 700, 1200].forEach((delay) => {
      pendingTimers.push(window.setTimeout(setAppHeight, delay));
    });
    const viewport = window.visualViewport;

    viewport?.addEventListener("resize", setAppHeight);
    viewport?.addEventListener("scroll", setAppHeight);
    window.addEventListener("resize", setAppHeight);
    window.addEventListener("orientationchange", resetStableHeight);
    window.addEventListener("load", setAppHeight);
    window.addEventListener("pageshow", setAppHeight);
    document.addEventListener("visibilitychange", setAppHeight);
    document.addEventListener("focusin", refreshAfterKeyboard);
    document.addEventListener("focusout", refreshAfterKeyboard);

    return () => {
      window.cancelAnimationFrame(animationFrameId);
      pendingTimers.forEach((timer) => window.clearTimeout(timer));
      viewport?.removeEventListener("resize", setAppHeight);
      viewport?.removeEventListener("scroll", setAppHeight);
      window.removeEventListener("resize", setAppHeight);
      window.removeEventListener("orientationchange", resetStableHeight);
      window.removeEventListener("load", setAppHeight);
      window.removeEventListener("pageshow", setAppHeight);
      document.removeEventListener("visibilitychange", setAppHeight);
      document.removeEventListener("focusin", refreshAfterKeyboard);
      document.removeEventListener("focusout", refreshAfterKeyboard);
    };
  }, []);
}

function isTextInputFocused() {
  const activeElement = document.activeElement;
  return (
    activeElement instanceof HTMLInputElement ||
    activeElement instanceof HTMLTextAreaElement ||
    activeElement instanceof HTMLSelectElement ||
    Boolean(activeElement?.getAttribute("contenteditable"))
  );
}

function useCurrentMinute() {
  const [now, setNow] = useState(() => getCurrentMinute());

  useEffect(() => {
    const updateNow = () => setNow(getCurrentMinute());
    const intervalId = window.setInterval(updateNow, 30 * 1000);

    window.addEventListener("focus", updateNow);
    document.addEventListener("visibilitychange", updateNow);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", updateNow);
      document.removeEventListener("visibilitychange", updateNow);
    };
  }, []);

  return now;
}

function App() {
  useMobileViewportHeight();

  const now = useCurrentMinute();
  const storedBookingsOnLoad = useMemo(() => loadStoredBookings(), []);
  const initialStack = useMemo(() => makeInitialStackFromUrl(), []);
  const stackIdRef = useRef(initialStack.length);
  const stackMotionLockRef = useRef<number | null>(null);
  const [stack, setStack] = useState<StackEntry[]>(initialStack);
  const [direction, setDirection] = useState(1);
  const [selectedDate, setSelectedDate] = useState(getToday());
  const [timeDateSlideDirection, setTimeDateSlideDirection] = useState<-1 | 0 | 1>(0);
  const [selectedSlotId, setSelectedSlotId] = useState(defaultSlotId);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [patientName, setPatientName] = useState(loadStoredPatientName);
  const [treatment, setTreatment] = useState<Treatment>(otherTreatmentLabel);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [storedBookings, setStoredBookings] = useState<Booking[]>(storedBookingsOnLoad);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [baseSlots, setBaseSlots] = useState<Slot[]>(fallbackSlots);
  const [waitRules, setWaitRules] = useState<WaitRule[]>([]);
  const [clinicSettings, setClinicSettings] = useState<ClinicSettings>(fallbackClinic);
  const [daySettings, setDaySettings] = useState<DaySetting[]>([]);
  const [treatmentOptions, setTreatmentOptions] = useState<TreatmentOption[]>(fallbackTreatments);
  const [toast, setToast] = useState("");
  const [toastAction, setToastAction] = useState<ToastAction | null>(null);
  const [toastTone, setToastTone] = useState<ToastTone>("default");
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [screenTransitionMode, setScreenTransitionMode] = useState<ScreenTransitionMode>("slide");
  const [isCancelling, setIsCancelling] = useState(false);
  const [isInstalledApp, setIsInstalledApp] = useState(() => isInstalledAppMode());
  const [isPushEnabled, setIsPushEnabled] = useState(false);
  const [isPushBusy, setIsPushBusy] = useState(false);
  const pushTestHandledRef = useRef(false);
  const displayStoredBookings = useMemo(() => withChuseokMockBooking(storedBookings), [storedBookings]);

  const slots = useMemo(() => {
    const daySetting = getDaySetting(daySettings, selectedDate);
    const dayOpen = daySetting?.isOpen ?? isDefaultOpenBookingDate(selectedDate, clinicSettings.openDays);
    const dayClosed = Boolean(daySetting?.isClosed) || !dayOpen;
    return applyBookingsToSlots(baseSlots, selectedDate, bookings, dayClosed, now);
  }, [baseSlots, bookings, clinicSettings.openDays, daySettings, now, selectedDate]);
  const selectedSlot = slots.find((slot) => slot.id === selectedSlotId && !slot.closed) ?? slots.find((slot) => !slot.closed);

  useEffect(() => {
    const selectedSlotIsBookable = slots.some((slot) => slot.id === selectedSlotId && !slot.closed);
    if (selectedSlotIsBookable) return;
    const firstOpenSlot = slots.find((slot) => !slot.closed);
    setSelectedSlotId(firstOpenSlot?.id ?? "");
  }, [selectedSlotId, slots]);

  useEffect(() => {
    let isMounted = true;

    const loadAdminData = () => {
      void Promise.all([
        appointmentStore.list(),
        appointmentStore.listSlots(),
        appointmentStore.listWaitRules(),
        appointmentStore.listClinicSettings(),
        appointmentStore.listDaySettings(),
        appointmentStore.listTreatments(),
      ])
        .then(([items, nextSlots, nextWaitRules, nextClinicSettings, nextDaySettings, nextTreatmentOptions]) => {
          if (!isMounted) return;
          setBookings(items);
          setBaseSlots(nextSlots);
          setWaitRules(nextWaitRules);
          setClinicSettings(nextClinicSettings);
          setDaySettings(nextDaySettings);
          setTreatmentOptions(nextTreatmentOptions);
        })
        .catch(() => {
          if (!isMounted) return;
          setBookings([]);
          setBaseSlots(fallbackSlots);
          setWaitRules([]);
          setClinicSettings(fallbackClinic);
          setDaySettings([]);
          setTreatmentOptions(fallbackTreatments);
        });
    };

    loadAdminData();
    const unsubscribe = appointmentStore.subscribe(loadAdminData);

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (screenTransitionMode === "slide") return;
    const timer = window.setTimeout(() => setScreenTransitionMode("slide"), 0);
    return () => window.clearTimeout(timer);
  }, [screenTransitionMode]);

  useEffect(() => {
    return () => {
      if (stackMotionLockRef.current) window.clearTimeout(stackMotionLockRef.current);
    };
  }, []);

  useEffect(() => {
    const updateInstalledMode = () => setIsInstalledApp(isInstalledAppMode());
    const standaloneMedia = window.matchMedia("(display-mode: standalone)");
    updateInstalledMode();
    standaloneMedia.addEventListener("change", updateInstalledMode);
    return () => standaloneMedia.removeEventListener("change", updateInstalledMode);
  }, []);

  useEffect(() => {
    if (!canUsePushReminders()) return;
    let isMounted = true;
    void getExistingPushSubscription()
      .then((subscription) => {
        if (!isMounted) return;
        setIsPushEnabled(
          Notification.permission === "granted" &&
            Boolean(subscription) &&
            (loadPushReminderEnabled() || hasSavedPushReminderBooking(storedBookings)),
        );
      })
      .catch(() => {
        if (isMounted) setIsPushEnabled(false);
      });
    return () => {
      isMounted = false;
    };
  }, [isInstalledApp, storedBookings]);

  useEffect(() => {
    if (!isInstalledApp || !isPushEnabled || isPushBusy) return;
    const reminderBookings = getPushReminderEligibleBookings(storedBookings);
    if (!reminderBookings.length) return;
    void syncPushReminderSubscriptions(reminderBookings)
      .then((registered) => {
        if (registered < reminderBookings.length) {
          savePushReminderEnabled(false);
          setIsPushEnabled(false);
        } else {
          reminderBookings.forEach((booking) => savePushReminderReservationId(booking.id));
        }
      })
      .catch((error) => {
        console.error("Failed to sync push reminders", error);
        savePushReminderEnabled(false);
        setIsPushEnabled(false);
      });
  }, [isInstalledApp, isPushBusy, isPushEnabled, storedBookings]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("view") !== "myBookings") return;
    url.searchParams.delete("view");
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, "", nextUrl || "/");
  }, []);

  const push = (route: Route) => {
    if (stackMotionLockRef.current) return;
    setDirection(1);
    setStack((prev) => {
      if (prev[prev.length - 1]?.route === route) return prev;
      return [...prev, { id: stackIdRef.current++, route }];
    });
    lockStackMotion();
  };

  const back = () => {
    if (stackMotionLockRef.current) return;
    setDirection(-1);
    setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
    lockStackMotion();
  };

  const resetStack = (route: Route) => {
    if (stackMotionLockRef.current) {
      window.clearTimeout(stackMotionLockRef.current);
      stackMotionLockRef.current = null;
    }
    setStack([{ id: stackIdRef.current++, route }]);
  };

  function lockStackMotion() {
    if (stackMotionLockRef.current) window.clearTimeout(stackMotionLockRef.current);
    stackMotionLockRef.current = window.setTimeout(() => {
      stackMotionLockRef.current = null;
    }, 560);
  }

  const handlePatientNameChange = (name: string) => {
    setPatientName(name);
    saveStoredPatientName(name);
  };

  const appointmentLabel = `${formatShortDate(selectedDate)} ${selectedSlot?.time ?? ""}`;
  const waitMinutes = selectedSlot ? getWaitMinutesForNextReservation(selectedSlot, selectedDate, bookings, waitRules) : 0;
  const canContinueDate = isMobileOpenDate(selectedDate, clinicSettings.openDays, daySettings, baseSlots, now);
  const canBook = patientName.trim().length > 0 && Boolean(selectedSlot);
  const clinicStatus = getClinicStatus(now, baseSlots, daySettings);
  const canShowPushUi = isInstalledApp || isLocalDevelopmentHost();
  const currentRoute = stack[stack.length - 1]?.route ?? "date";
  const previousTimeDate = useMemo(
    () => findAdjacentMobileOpenDate(selectedDate, -1, clinicSettings.openDays, daySettings, baseSlots, now),
    [baseSlots, clinicSettings.openDays, daySettings, now, selectedDate],
  );
  const nextTimeDate = useMemo(
    () => findAdjacentMobileOpenDate(selectedDate, 1, clinicSettings.openDays, daySettings, baseSlots, now),
    [baseSlots, clinicSettings.openDays, daySettings, now, selectedDate],
  );

  useEffect(() => {
    if (currentRoute !== "date") return;
    if (isMobileOpenDate(selectedDate, clinicSettings.openDays, daySettings, baseSlots, now)) return;

    const nextOpenDate = findNextMobileOpenDate(clinicSettings.openDays, daySettings, baseSlots, now);
    if (!nextOpenDate || sameDay(nextOpenDate, selectedDate)) return;
    setTimeDateSlideDirection(0);
    setSelectedDate(nextOpenDate);
  }, [baseSlots, clinicSettings.openDays, currentRoute, daySettings, now, selectedDate]);

  const dismissToast = () => {
    setToast("");
    setToastAction(null);
    setToastTone("default");
  };

  const showToast = (message: string, action: ToastAction | null = null, tone: ToastTone = "default") => {
    setToastAction(action);
    setToastTone(tone);
    setToast(message);
  };

  const showNotificationToast = (message: string) => showToast(message, null, "notification");

  const sendCurrentDeviceTestPush = async () => {
    if (isPushBusy) return;
    if (!canUsePushReminders() || Notification.permission !== "granted") {
      showNotificationToast("알림을 먼저 켜주세요");
      return;
    }

    const reminderBookingIds = loadPushReminderReservationIds();
    const reminderBookings = getPushReminderEligibleBookings(storedBookings).filter((item) => reminderBookingIds.has(item.id));
    if (!reminderBookings.length) {
      showToast("알림 켠 예약이 없어요");
      return;
    }

    setIsPushBusy(true);
    try {
      await sendPushReminderTest(reminderBookings);
      showNotificationToast("테스트 알림을 보냈어요");
    } catch (error) {
      console.error("Failed to send test push", error);
      showToast("테스트 알림 전송에 실패했어요");
    } finally {
      setIsPushBusy(false);
    }
  };

  const showPushEnabledToast = (message: string) => {
    showToast(
      message,
      isLocalDevelopmentHost()
        ? {
            label: "테스트",
            onClick: () => {
              dismissToast();
              void sendCurrentDeviceTestPush();
            },
          }
        : null,
      "notification",
    );
  };

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("pushTest") !== "1" || pushTestHandledRef.current) return;
    pushTestHandledRef.current = true;
    url.searchParams.delete("pushTest");
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, "", nextUrl || "/");

    if (!canUsePushUiMode()) {
      showToast("홈화면에 추가한 앱에서 테스트해주세요");
      return;
    }

    if (!canUsePushReminders() || Notification.permission !== "granted") {
      showNotificationToast("알림을 먼저 켜주세요");
      return;
    }

    const reminderBookingIds = loadPushReminderReservationIds();
    const reminderBookings = getPushReminderEligibleBookings(storedBookings).filter((item) => reminderBookingIds.has(item.id));
    if (!reminderBookings.length) {
      showToast("알림 켠 예약이 없어요");
      return;
    }

    setIsPushBusy(true);
    void sendPushReminderTest(reminderBookings)
      .then(() => {
        showNotificationToast("테스트 알림을 보냈어요");
      })
      .catch((error) => {
        console.error("Failed to send test push", error);
        showToast("테스트 알림 전송에 실패했어요");
      })
      .finally(() => {
        setIsPushBusy(false);
      });
  }, [storedBookings]);

  const findDuplicateStoredBooking = (slot = selectedSlot, name = patientName) => {
    if (!slot) return null;
    const targetName = normalizePatientNameForDuplicate(name);
    if (!targetName) return null;
    const dateKey = toDateKey(selectedDate);
    return storedBookings.find((item) => (
      item.status === "confirmed"
      && item.date === dateKey
      && item.time === slot.time
      && normalizePatientNameForDuplicate(item.patientName) === targetName
      && !isBookingDatePassed(item)
    )) ?? null;
  };

  const showDuplicateBookingToast = (duplicateBooking: Booking) => {
    showToast(`이미 ${duplicateBooking.patientName}님이 예약한 시간이에요`, {
      label: "보기",
      onClick: () => {
        dismissToast();
        push("myBookings");
      },
    });
  };

  const enablePushReminders = async (targetBooking: Booking | null) => {
    if (!targetBooking || isPushBusy) return;
    if (!canUsePushUiMode()) return;
    if (!canUsePushReminders()) {
      showNotificationToast("알림을 받지 않아요");
      return;
    }

    setIsPushBusy(true);
    try {
      const shouldShowPermissionToast = Notification.permission !== "granted";
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        savePushReminderEnabled(false);
        setIsPushEnabled(false);
        showNotificationToast("알림을 받지 않아요");
        return;
      }

      savePushReminderEnabled(true);
      setIsPushEnabled(true);
      showPushEnabledToast(shouldShowPermissionToast ? "알림을 받아요" : "진료 전에 알려드릴게요.");
      await registerPushReminderBookings([targetBooking]);
    } catch (error) {
      console.error("Failed to enable push reminders", error);
      savePushReminderEnabled(false);
      setIsPushEnabled(false);
      await disablePushReminderSubscription().catch((disableError) => {
        console.error("Failed to roll back push subscription", disableError);
      });
      showToast("알림 설정에 실패했어요");
    } finally {
      setIsPushBusy(false);
    }
  };

  const togglePushReminders = async () => {
    if (isPushBusy) return;
    if (!canUsePushUiMode()) return;
    if (!canUsePushReminders()) {
      setIsPushEnabled(false);
      showNotificationToast("알림을 받지 않아요");
      return;
    }

    setIsPushBusy(true);
    try {
      if (isPushEnabled) {
        savePushReminderEnabled(false);
        clearPushReminderReservationIds();
        setIsPushEnabled(false);
        showNotificationToast("알림을 받지 않아요");
        await disablePushReminderSubscription();
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        savePushReminderEnabled(false);
        setIsPushEnabled(false);
        showNotificationToast("알림을 받지 않아요");
        return;
      }

      savePushReminderEnabled(true);
      setIsPushEnabled(true);
      showPushEnabledToast("알림을 받아요");
      await ensurePushSubscription();
      const reminderBookings = getPushReminderEligibleBookings(storedBookings);
      if (reminderBookings.length) await registerPushReminderBookings(reminderBookings);
    } catch (error) {
      console.error("Failed to toggle push reminders", error);
      if (isPushEnabled) {
        savePushReminderEnabled(true);
        setIsPushEnabled(true);
        showToast("알림 해제에 실패했어요");
        return;
      }

      savePushReminderEnabled(false);
      setIsPushEnabled(false);
      await disablePushReminderSubscription().catch((disableError) => {
        console.error("Failed to roll back push subscription", disableError);
      });
      showToast("알림 설정에 실패했어요");
    } finally {
      setIsPushBusy(false);
    }
  };

  const submitBooking = async () => {
    if (!selectedSlot || selectedSlot.closed) {
      setIsConfirmOpen(false);
      showToast("접수가 마감된 시간이에요");
      return;
    }
    if (!canBook) return;
    const duplicateBooking = findDuplicateStoredBooking();
    if (duplicateBooking) {
      setIsConfirmOpen(false);
      showDuplicateBookingToast(duplicateBooking);
      return;
    }
    try {
      const ownerToken = createReservationOwnerToken();
      const ownerTokenHash = await hashReservationOwnerToken(ownerToken);
      const nextBooking: Booking = {
        id: crypto.randomUUID(),
        patientName: patientName.trim(),
        date: toDateKey(selectedDate),
        time: selectedSlot.time,
        treatment,
        waitMinutes,
        status: "confirmed",
        createdAt: new Date().toISOString(),
        ownerToken,
        ownerTokenHash,
      };
      await appointmentStore.create(nextBooking);
      saveStoredPatientName(nextBooking.patientName);
      setStoredBookings(saveStoredBooking(nextBooking));
      if (canShowPushUi && isPushEnabled) {
        void registerPushReminderBookings([nextBooking]).catch((error) => {
          console.error("Failed to sync push reminders", error);
          savePushReminderEnabled(false);
          setIsPushEnabled(false);
          showToast("알림 설정에 실패했어요");
        });
      }
      setBooking(nextBooking);
      push("complete");
    } catch (error) {
      console.error("Failed to create reservation", error);
      showToast(getReservationErrorMessage(error));
    }
  };

  const cancelBooking = async (reason: string) => {
    if (!booking) return;
    if (isSameDayBooking(booking)) {
      setIsCancelOpen(false);
      setIsCancelling(false);
      showToast(sameDayCancelBlockedMessage);
      return;
    }
    setIsCancelling(true);
    try {
      await appointmentStore.cancel(booking.id, reason);
      setStoredBookings(updateStoredBooking(booking.id, { status: "cancelled", cancelReason: reason }));
      const wasCompleting = stack[stack.length - 1]?.route === "complete";
      if (wasCompleting) {
        setScreenTransitionMode("instant");
        setDirection(-1);
        resetStack("date");
      }
      window.setTimeout(() => {
        setIsCancelOpen(false);
        setIsCancelling(false);
        showToast("예약을 취소했어요");
      }, 180);
    } catch (error) {
      console.error("Failed to cancel reservation", error);
      setIsCancelling(false);
      showToast("예약 취소에 실패했어요");
    }
  };

  useEffect(() => {
    if (!treatmentOptions.length || treatmentOptions.some((option) => option.label === treatment)) return;
    setTreatment(treatmentOptions[0].label);
  }, [treatment, treatmentOptions]);

  useEffect(() => {
    if (!booking) return;
    const remoteBooking = bookings.find((item) => item.id === booking.id);
    if (!remoteBooking || remoteBooking.status !== "cancelled") return;
    setStoredBookings(updateStoredBooking(booking.id, { status: "cancelled", cancelReason: remoteBooking.cancelReason }));
    setBooking(null);
    if (stack[stack.length - 1]?.route === "complete") {
      setScreenTransitionMode("instant");
      resetStack("date");
    }
    showToast("예약이 취소됐어요");
  }, [booking, bookings, stack]);

  useEffect(() => {
    setStoredBookings((currentBookings) => {
      let hasChanged = false;
      const nextBookings = currentBookings.map((currentBooking) => {
        const remoteBooking = bookings.find((item) => item.id === currentBooking.id);
        if (!remoteBooking || remoteBooking.status === currentBooking.status) return currentBooking;
        hasChanged = true;
        return { ...currentBooking, status: remoteBooking.status, cancelReason: remoteBooking.cancelReason };
      });

      if (!hasChanged) return currentBookings;
      window.localStorage.setItem(storedBookingsStorageKey, JSON.stringify(nextBookings));
      return nextBookings;
    });
  }, [bookings]);

  return (
    <main className={`app-shell ${isInstalledApp ? "is-installed" : ""}`}>
      <div className="phone-frame">
        <AnimatePresence custom={direction} initial={false}>
          {stack.map(({ id, route }, index) => {
            const isTop = index === stack.length - 1;

            return (
              <ScreenMotion key={id} direction={direction} index={index} isTop={isTop} mode={screenTransitionMode}>
                {route === "date" && (
                  <DateScreen
                    clinicSettings={clinicSettings}
                    clinicStatus={clinicStatus}
                    selectedDate={selectedDate}
                    openDays={clinicSettings.openDays}
                    daySettings={daySettings}
                    slots={baseSlots}
                    now={now}
                    bookings={displayStoredBookings}
                    canContinue={canContinueDate}
                    showNotificationButton={isInstalledApp}
                    notificationEnabled={isPushEnabled}
                    onToggleNotification={() => void togglePushReminders()}
                    onBlockedDate={(message) => showToast(message)}
                    onOpenMyBookings={() => push("myBookings")}
                    onSelectDate={(date) => {
                      dismissToast();
                      setTimeDateSlideDirection(0);
                      setSelectedDate(date);
                    }}
                    onNext={() => {
                      if (!canContinueDate) return;
                      flushSync(() => push("time"));
                    }}
                  />
                )}
                {route === "time" && (
                  <TimeScreen
                    clinicSettings={clinicSettings}
                    selectedDate={selectedDate}
                    dateSlideDirection={timeDateSlideDirection}
	                    selectedSlotId={selectedSlotId}
	                    slots={slots}
	                    onBack={back}
	                    onOpenCalendar={() => setIsCalendarOpen(true)}
	                    canMovePrevDate={Boolean(previousTimeDate)}
	                    canMoveNextDate={Boolean(nextTimeDate)}
	                    onMoveDate={(dateDirection) => {
	                      const nextDate = dateDirection === -1 ? previousTimeDate : nextTimeDate;
	                      if (!nextDate) return;
	                      dismissToast();
                        setTimeDateSlideDirection(dateDirection);
	                      setSelectedDate(nextDate);
	                    }}
	                    onSelectSlot={(slot) => {
	                      if (slot.closed) {
	                        showToast("접수가 마감된 시간이에요");
                        return;
                      }
                      dismissToast();
                      setSelectedSlotId(slot.id);
                    }}
	                    onNext={() => {
	                      if (!selectedSlot) return;
	                      flushSync(() => push("details"));
	                    }}
	                  />
                )}
                {route === "details" && (
                  <DetailsScreen
                    clinicSettings={clinicSettings}
                    treatmentOptions={treatmentOptions}
                    appointmentLabel={appointmentLabel}
                    waitMinutes={waitMinutes}
                    canBook={canBook}
                    name={patientName}
                    treatment={treatment}
                    onBack={back}
                    onNameChange={handlePatientNameChange}
                    onTreatmentChange={setTreatment}
                    onSubmit={() => {
                      const duplicateBooking = findDuplicateStoredBooking();
                      if (duplicateBooking) {
                        showDuplicateBookingToast(duplicateBooking);
                        return;
                      }
                      setIsConfirmOpen(true);
                    }}
                  />
                )}
                {route === "complete" && booking && (
                  <CompleteScreen
                    clinicSettings={clinicSettings}
                    booking={booking}
                    showPushReminderButton={canShowPushUi && !isPushEnabled}
                    isPushBusy={isPushBusy}
                    onEnablePushReminder={() => void enablePushReminders(booking)}
                    onConfirm={() => {
                      setBooking(null);
                      setDirection(-1);
                      setTreatment(treatmentOptions.find((option) => option.isOpen)?.label ?? otherTreatmentLabel);
                      resetStack("date");
                    }}
                  />
                )}
                {route === "myBookings" && (
                  <MyBookingsScreen
	                    clinicSettings={clinicSettings}
	                    bookings={displayStoredBookings}
	                    onBack={back}
                      showNotificationButton={isInstalledApp}
                      notificationEnabled={isPushEnabled}
                      onToggleNotification={() => void togglePushReminders()}
	                    onCancel={(targetBooking) => {
	                      if (isSameDayBooking(targetBooking)) {
	                        showToast(sameDayCancelBlockedMessage);
	                        return;
	                      }
	                      setBooking(targetBooking);
	                      setIsCancelOpen(true);
	                    }}
	                    onDelete={(targetBooking) => {
	                      setStoredBookings(removeStoredBooking(targetBooking.id));
	                    }}
                  />
                )}
              </ScreenMotion>
            );
          })}
        </AnimatePresence>
        <AnimatePresence>
          {isConfirmOpen && (
            <ConfirmBookingSheet
              appointmentLabel={appointmentLabel}
              waitMinutes={waitMinutes}
              patientName={patientName.trim()}
              treatment={treatment}
              onClose={() => setIsConfirmOpen(false)}
              onConfirm={() => {
                setIsConfirmOpen(false);
                void submitBooking();
              }}
            />
          )}
        </AnimatePresence>
        <AnimatePresence>
          {isCancelOpen && (
            <CancelModal
              clinicSettings={clinicSettings}
              isCancelling={isCancelling}
              onClose={() => setIsCancelOpen(false)}
              onSubmit={cancelBooking}
            />
          )}
        </AnimatePresence>
        <AnimatePresence>
          {isCalendarOpen && (
            <CalendarSheet
              openDays={clinicSettings.openDays}
              daySettings={daySettings}
              slots={baseSlots}
              selectedDate={selectedDate}
              now={now}
              onClose={() => setIsCalendarOpen(false)}
              onBlockedDate={(message) => showToast(message)}
              onSelect={(date) => {
                setTimeDateSlideDirection(0);
                setSelectedDate(date);
                setIsCalendarOpen(false);
              }}
            />
          )}
        </AnimatePresence>
        <Toast message={toast} action={toastAction} tone={toastTone} onDismiss={dismissToast} />
      </div>
    </main>
  );
}

function CancelModal({
  clinicSettings,
  isCancelling,
  onClose,
  onSubmit,
}: {
  clinicSettings: ClinicSettings;
  isCancelling: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}) {
  return (
    <motion.section
      className="screen cancel-modal"
      initial={{ y: "100%" }}
      animate={{ y: 0 }}
      exit={{ y: "100%" }}
      transition={screenSpring}
      style={{ zIndex: 40 }}
    >
      <AnimatePresence>
        {isCancelling && (
          <motion.div
            className="loading-cover"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.08 }}
          >
            <span />
          </motion.div>
        )}
      </AnimatePresence>
      <CancelScreen clinicSettings={clinicSettings} onClose={onClose} onSubmit={onSubmit} />
    </motion.section>
  );
}

function ConfirmBookingSheet({
  appointmentLabel,
  waitMinutes,
  patientName,
  treatment,
  onClose,
  onConfirm,
}: {
  appointmentLabel: string;
  waitMinutes: number;
  patientName: string;
  treatment: Treatment;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const summaryRows: [string, string, string][] = [
    ["예약 시간", appointmentLabel, timeCalendarIcon],
    ["대기 시간", `${waitMinutes}분`, waitIcon],
    ["진료 과목", treatment, treatmentIcon],
  ];

  return (
    <motion.div className="sheet-dim confirm-sheet-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={confirmSheetFade} onClick={onClose}>
      <motion.section
        className="confirm-sheet"
        initial="hidden"
        animate="visible"
        exit="exit"
        variants={confirmSheetItems}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="confirm-sheet-content">
          <div className="confirm-heading">
            <h1>
              <motion.span variants={confirmSheetItem}>{patientName}님 마지막으로</motion.span>
              <motion.span variants={confirmSheetItem}>확인해주세요</motion.span>
            </h1>
            <motion.div className="confirm-sheet-note" variants={confirmSheetItem}>
              <img className="svg-icon confirm-sheet-note-icon" src={confirmAlertIcon} alt="" />
              <span>당일 예약 취소는 어려워요</span>
            </motion.div>
          </div>
          <div className="confirm-summary">
            <motion.div
              className="confirm-summary-line"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ ...confirmSheetFade, delay: confirmSheetLineDelay }}
            />
            <div className="confirm-summary-list">
              {summaryRows.map(([label, value, icon]) => (
                <motion.div className="confirm-summary-row" key={label} variants={confirmSheetItem}>
                  <span>
                    <img className="svg-icon summary-icon" src={icon} alt="" />
                    {label}
                  </span>
                  <strong>{value}</strong>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
        <div className="confirm-actions">
          <motion.div variants={confirmSheetItem}>
            <TapButton className="light-button" onClick={onClose}>취소</TapButton>
          </motion.div>
          <motion.div variants={confirmSheetItem}>
            <TapButton className="primary-button" onClick={onConfirm}>진료 예약하기</TapButton>
          </motion.div>
        </div>
      </motion.section>
    </motion.div>
  );
}

function ScreenMotion({
  children,
  direction,
  index,
  isTop,
  mode,
}: {
  children: React.ReactNode;
  direction: number;
  index: number;
  isTop: boolean;
  mode: ScreenTransitionMode;
}) {
  return (
    <motion.section
      className="screen"
      custom={direction}
      variants={screenVariants}
      initial="enter"
      animate={isTop ? "center" : "covered"}
      exit={isTop ? "exit" : "removed"}
      transition={mode === "instant" ? { duration: 0 } : screenSpring}
      style={{ zIndex: index + 1, pointerEvents: isTop ? "auto" : "none" }}
    >
      {children}
      <motion.div
        className="screen-dim"
        animate={{ opacity: isTop ? 0 : 0.12 }}
        transition={mode === "instant" ? { duration: 0 } : screenSpring}
      />
    </motion.section>
  );
}

type TapButtonProps = React.ComponentProps<typeof motion.button>;

type ToastAction = {
  label: string;
  onClick: () => void;
};
type ToastTone = "default" | "notification";

function TapButton(props: TapButtonProps) {
  const { children, disabled, transition, ...rest } = props;

  return (
    <motion.button
      animate={{ scale: 1 }}
      whileTap={disabled ? undefined : { scale: 0.97, transition: tapSpring }}
      transition={transition ?? tapReleaseSpring}
      disabled={disabled}
      {...rest}
    >
      {children}
    </motion.button>
  );
}

function AdminStatusSelect(props: {
  booking: Booking;
  onUpdate: (updates: Partial<Pick<Booking, "status" | "cancelReason">>) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const statusOptions: Array<{ status: Booking["status"]; label: string }> = [
    { status: "confirmed", label: "예약완료" },
    { status: "cancelled", label: "예약취소" },
  ];

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isOpen]);

  const selectStatus = (status: Booking["status"]) => {
    props.onUpdate({
      status,
      cancelReason: status === "cancelled" ? props.booking.cancelReason || "관리자 취소" : "",
    });
    setIsOpen(false);
  };

  return (
    <div className="admin-status-select" ref={rootRef}>
      <TapButton className="admin-status-chip" onClick={() => setIsOpen((value) => !value)} aria-expanded={isOpen}>
        {props.booking.status === "confirmed" ? "예약 완료" : "예약 취소"}
        <img className="svg-icon" src={adminDropdownIcon} alt="" />
      </TapButton>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            className="admin-status-popover"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={overlaySpring}
          >
            {statusOptions.map((option) => (
              <TapButton
                className={props.booking.status === option.status ? "selected" : ""}
                key={option.status}
                onClick={() => selectStatus(option.status)}
              >
                {option.label}
              </TapButton>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function AdminSwitch(props: { checked: boolean; onChange: (checked: boolean) => void; label: string; disableMotion?: boolean }) {
  return (
    <TapButton
      className={["admin-switch", props.checked ? "checked" : "", props.disableMotion ? "no-motion" : ""].filter(Boolean).join(" ")}
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      onClick={() => props.onChange(!props.checked)}
    >
      <span />
    </TapButton>
  );
}

function Header({
  clinicSettings,
  clinicStatus,
  back,
  compact = false,
  complete = false,
  hideTitle = false,
  upcomingBookingCount = 0,
  onOpenMyBookings,
  showNotificationButton = false,
  notificationEnabled = false,
  onToggleNotification,
}: {
  clinicSettings: ClinicSettings;
  clinicStatus?: string;
  back?: () => void;
  compact?: boolean;
  complete?: boolean;
  hideTitle?: boolean;
  upcomingBookingCount?: number;
  onOpenMyBookings?: () => void;
  showNotificationButton?: boolean;
  notificationEnabled?: boolean;
  onToggleNotification?: () => void;
}) {
  const shouldShowNotificationButton = showNotificationButton && Boolean(onToggleNotification);

  if (complete) {
    return (
      <header className="topbar complete-topbar">
        <strong className="complete-header-title">{clinicSettings.name}</strong>
      </header>
    );
  }

  return (
    <header className={compact ? "topbar centered" : "topbar"}>
      {back ? (
        <TapButton className="icon-button" onClick={back} aria-label="뒤로가기">
          <img className="svg-icon back-icon" src={backIcon} alt="" />
        </TapButton>
      ) : onOpenMyBookings ? (
        <MyBookingsHeaderButton upcomingBookingCount={upcomingBookingCount} onClick={onOpenMyBookings} />
      ) : (
        <HomeClinicTitle clinicSettings={clinicSettings} clinicStatus={clinicStatus} />
      )}
      {back && !hideTitle && <strong className="header-title">{clinicSettings.name}</strong>}
      {!back && !onOpenMyBookings && (
        shouldShowNotificationButton ? (
          <NotificationHeaderButton enabled={notificationEnabled} onClick={onToggleNotification} />
        ) : (
          <span className="header-spacer" />
        )
      )}
      {!back && onOpenMyBookings && <span className={upcomingBookingCount === 0 ? "clinic-status" : "header-spacer"}>{upcomingBookingCount === 0 ? clinicStatus ?? clinicSettings.status : ""}</span>}
      {back && (
        shouldShowNotificationButton ? (
          <NotificationHeaderButton enabled={notificationEnabled} onClick={onToggleNotification} />
        ) : (
          <span className="header-spacer" />
        )
      )}
    </header>
  );
}

function HomeClinicTitle({ clinicSettings, clinicStatus }: { clinicSettings: ClinicSettings; clinicStatus?: string }) {
  return (
    <div className="home-clinic-title">
      <span className="home-clinic-icon"><img className="svg-icon hospital-icon" src={homeClinicLogoIcon} alt="" /></span>
      <strong>{formatHomeClinicName(clinicSettings.name)}</strong>
      <span>{clinicStatus ?? clinicSettings.status}</span>
    </div>
  );
}

function NotificationHeaderButton({ enabled, onClick }: { enabled: boolean; onClick?: () => void }) {
  return (
    <TapButton className="notification-header-button" type="button" onClick={onClick} aria-label={enabled ? "알림 끄기" : "알림 켜기"}>
      <img
        className={`svg-icon notification-header-icon ${enabled ? "enabled" : "disabled"}`}
        src={enabled ? notificationBellLineIcon : notificationBellOffIcon}
        alt=""
      />
    </TapButton>
  );
}

function MyBookingsHeaderButton({ upcomingBookingCount, onClick }: { upcomingBookingCount: number; onClick: () => void }) {
  const hasUpcomingBookings = upcomingBookingCount > 0;

  return (
    <TapButton
      className={`my-bookings-link ${hasUpcomingBookings ? "" : "empty"}`}
      onClick={onClick}
    >
      <span className="my-bookings-calendar-icon">
        <img className="svg-icon" src={hasUpcomingBookings ? myBookingsCalendarIcon : myBookingsCalendarEmptyIcon} alt="" />
      </span>
      <span className="my-bookings-label">
        <strong>{hasUpcomingBookings ? `내 예약 ${upcomingBookingCount}건` : "내 예약"}</strong>
        <span className="my-bookings-chevron-icon">
          <img className="svg-icon" src={hasUpcomingBookings ? myBookingsChevronIcon : myBookingsChevronEmptyIcon} alt="" />
        </span>
      </span>
    </TapButton>
  );
}

function DateScreen(props: {
  clinicSettings: ClinicSettings;
  clinicStatus: string;
  selectedDate: Date;
  openDays: number;
  daySettings: DaySetting[];
  slots: Slot[];
  now: Date;
  bookings: Booking[];
  canContinue: boolean;
  showNotificationButton: boolean;
  notificationEnabled: boolean;
  onToggleNotification: () => void;
  onBlockedDate: (message: string) => void;
  onOpenMyBookings: () => void;
  onSelectDate: (date: Date) => void;
  onNext: () => void;
}) {
  const upcomingBookings = props.bookings.filter(isUpcomingBooking).sort(compareBookingsByAppointmentTime);
  const featuredBooking = upcomingBookings[0] ?? null;
  const shouldShowBookingSummary = props.bookings.length > 0;
  const [newYearGreetingDismissed, setNewYearGreetingDismissed] = useState(wasNewYearGreetingDismissed);
  const showNewYearGreeting = !newYearGreetingDismissed && isNewYearGreetingVisible(props.now);
  const isHolidayNudgeTest = useMemo(() => isChuseokNudgeTestMode(), []);
  const isClinicNoticeTest = useMemo(() => new URLSearchParams(window.location.search).get("clinicNoticeTest") === "1", []);
  const noticeKind = useMemo(() => {
    if (isClinicNoticeTest && !isClinicNoticeExpired()) return "clinic";
    if (isHolidayNudgeTest || shouldShowChuseokNudge()) return "chuseok";
    return shouldShowClinicNotice() ? "clinic" : null;
  }, [isClinicNoticeTest, isHolidayNudgeTest]);
  const isNoticeTest = isHolidayNudgeTest || isClinicNoticeTest;
  const shouldMountHolidayNudge = noticeKind !== null;
  const [showHolidayNudge, setShowHolidayNudge] = useState(shouldMountHolidayNudge);
  const [isHolidayNudgeLayoutActive, setIsHolidayNudgeLayoutActive] = useState(shouldMountHolidayNudge);
  const [isHolidayNudgeExpanded, setIsHolidayNudgeExpanded] = useState(false);
  const [showHomeCta, setShowHomeCta] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowHomeCta(true), 80);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!shouldMountHolidayNudge) return;

    setIsHolidayNudgeLayoutActive(true);
    const timer = window.setTimeout(() => {
      setIsHolidayNudgeExpanded(true);
      if (!isNoticeTest) recordNoticeExposure(noticeKind);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [isNoticeTest, noticeKind, shouldMountHolidayNudge]);

  useEffect(() => {
    if (noticeKind === "clinic" && isClinicNoticeExpired(props.now)) {
      setShowHolidayNudge(false);
    }
  }, [noticeKind, props.now]);

  function dismissHolidayNudge(confirmed = false) {
    setShowHolidayNudge(false);
    if (!isNoticeTest && (confirmed || noticeKind === "chuseok")) saveNoticeSeen(noticeKind);
  }

  return (
    <>
      <Header
        clinicSettings={props.clinicSettings}
        clinicStatus={props.clinicStatus}
        showNotificationButton={props.showNotificationButton}
        notificationEnabled={props.notificationEnabled}
        onToggleNotification={props.onToggleNotification}
      />
      <div className={[
        "content date-home-content",
        shouldShowBookingSummary ? "with-booking-summary" : "",
        isHolidayNudgeLayoutActive || showNewYearGreeting ? "with-holiday-nudge" : "",
      ].filter(Boolean).join(" ")}>
        <AnimatePresence initial={false} onExitComplete={() => setIsHolidayNudgeLayoutActive(false)}>
          {showHolidayNudge && (
            noticeKind === "clinic" ? (
              <ClinicNotice
                exitHeight={shouldShowBookingSummary ? 0 : 48}
                isExpanded={isHolidayNudgeExpanded}
                onDismiss={() => dismissHolidayNudge(true)}
              />
            ) : (
              <ChuseokNudge
                exitHeight={shouldShowBookingSummary ? 0 : 48}
                isExpanded={isHolidayNudgeExpanded}
                onDismiss={() => dismissHolidayNudge(true)}
              />
            )
          )}
        </AnimatePresence>
        {showNewYearGreeting && <NewYearGreeting onDismiss={() => {
          rememberNewYearGreetingDismissal();
          setNewYearGreetingDismissed(true);
        }} />}
        {shouldShowBookingSummary && (
          <motion.div layout transition={holidayNudgeExitSpring}>
            <HomeBookingSummary
              booking={featuredBooking}
              upcomingBookingCount={upcomingBookings.length}
              onOpenMyBookings={() => {
                dismissHolidayNudge();
                props.onOpenMyBookings();
              }}
            />
          </motion.div>
        )}
        <motion.section
          layout
          transition={holidayNudgeExitSpring}
          className={`date-step ${shouldShowBookingSummary ? (featuredBooking ? "after-upcoming-summary" : "after-empty-summary") : ""}`}
        >
          <h1 className="screen-title date-step-title">
            <img className="svg-icon date-step-title-icon" src={dateTitleCalendarIcon} alt="" />
            <span>날짜를 선택해 주세요</span>
          </h1>
          <InlineCalendar
            daySettings={props.daySettings}
            now={props.now}
            openDays={props.openDays}
            selectedDate={props.selectedDate}
            slots={props.slots}
            onBlockedDate={props.onBlockedDate}
            onSelect={props.onSelectDate}
          />
        </motion.section>
      </div>
      {showHomeCta && (
        <BottomCTA
          animateEntrance
          disabled={!props.canContinue}
          onClick={() => {
            dismissHolidayNudge();
            props.onNext();
          }}
        >
          예약 가능한 시간 보기
        </BottomCTA>
      )}
    </>
  );
}

function ClinicNotice({ exitHeight, isExpanded, onDismiss }: {
  exitHeight: number;
  isExpanded: boolean;
  onDismiss: () => void;
}) {
  return (
    <motion.section
      className="holiday-nudge clinic-notice"
      aria-labelledby="clinic-notice-title"
      initial={false}
      exit={{ height: exitHeight, opacity: 0 }}
      transition={holidayNudgeExitSpring}
    >
      <motion.div className="clinic-notice-calendar-slot" initial={false}
        animate={{ height: isExpanded ? 144 : 72 }} transition={screenSpring}>
        <motion.div className="clinic-notice-calendar" initial={false}
          animate={{ scale: isExpanded ? 1 : 0.5, opacity: isExpanded ? 1 : 0 }} transition={screenSpring}>
          <div className="clinic-notice-weekdays" aria-hidden="true">
            {["일", "월", "화", "수", "목", "금", "토"].map(day => <span key={day}>{day}</span>)}
          </div>
          <div className="clinic-notice-days">
            {["4", "10/5", "6", "7", "10/8", "9", "10"].map((day, index) => (
              <div key={day} className={index === 1 ? "is-open" : index >= 4 ? "is-closed" : ""}>
                <span>{day}</span>
                {index === 1 && <small>정상 진료</small>}
                {index >= 4 && <small>휴진</small>}
              </div>
            ))}
          </div>
        </motion.div>
      </motion.div>
      <div className="clinic-notice-body">
        <div className="clinic-notice-copy">
          <h2 id="clinic-notice-title">진료일 안내 드려요.</h2>
          <p>이번 주 월요일은 정상 진료하고,<br />목,금,토요일은 개인 사정으로 휴진해요.</p>
        </div>
        <TapButton className="clinic-notice-confirm" type="button" onClick={onDismiss}>확인했어요</TapButton>
      </div>
    </motion.section>
  );
}

function ChuseokNudge({
  exitHeight,
  isExpanded,
  onDismiss,
}: {
  exitHeight: number;
  isExpanded: boolean;
  onDismiss: () => void;
}) {
  return (
    <motion.section
      className="holiday-nudge"
      initial={false}
      exit={{ height: exitHeight, opacity: 0 }}
      transition={holidayNudgeExitSpring}
    >
      <div className="holiday-nudge-inner">
        <TapButton className="holiday-nudge-close" type="button" onClick={onDismiss} aria-label="한가위 휴진 안내 닫기">
          <img className="svg-icon" src={closeIcon} alt="" />
        </TapButton>
        <motion.div className="holiday-moon-slot" initial={false} animate={{ height: isExpanded ? 140 : 70 }} transition={screenSpring}>
          <motion.div
            className="holiday-moon"
            initial={false}
            animate={{ scale: isExpanded ? 1 : 0.5, opacity: isExpanded ? 1 : 0 }}
            transition={screenSpring}
          >
            <img src={chuseokMoonIcon} alt="" />
          </motion.div>
        </motion.div>
        <div className="holiday-nudge-copy">
          <h2>
            <span>행복한</span>
            <span>한가위 되세요!</span>
          </h2>
          <p>목요일~ 일요일까지 휴진해요</p>
        </div>
        <div className="holiday-nudge-confirm-wrap">
          <TapButton className="holiday-nudge-confirm" type="button" onClick={onDismiss}>
            확인했어요
          </TapButton>
        </div>
      </div>
    </motion.section>
  );
}

function HomeBookingSummary({
  booking,
  upcomingBookingCount,
  onOpenMyBookings,
}: {
  booking: Booking | null;
  upcomingBookingCount: number;
  onOpenMyBookings: () => void;
}) {
  const hasUpcomingBooking = Boolean(booking);
  const treatmentIllustrations = booking ? getTreatmentIllustrations(booking.treatment) : [];

  return (
    <section className="home-booking-summary">
      <div className="home-booking-count">
        <span>내 예약</span>
        <strong className={hasUpcomingBooking ? "has-upcoming" : ""}>{upcomingBookingCount}건</strong>
      </div>
      <TapButton className="home-booking-list-button" type="button" onClick={onOpenMyBookings}>
        {booking ? (
          <div className="home-booking-featured-row">
            <div className="home-booking-featured">
              <p><strong>{formatShortDate(parseBookingDate(booking.date))} {booking.time}</strong></p>
              <p>{booking.treatment} · 대기 {booking.waitMinutes}분</p>
            </div>
            {treatmentIllustrations.length > 0 && <TreatmentIllustrationGroup treatments={treatmentIllustrations} />}
          </div>
        ) : (
          <p className="home-booking-empty">예약한 진료가 없어요</p>
        )}
      </TapButton>
      <TapButton className="home-booking-all" type="button" onClick={onOpenMyBookings}>
        <span>전체 보기</span>
        <span className="home-booking-all-icon">
          <img className="svg-icon" src={bookingCardChevronRightIcon} alt="" />
        </span>
      </TapButton>
    </section>
  );
}

function TreatmentIllustrationGroup({ treatments }: { treatments: TreatmentIllustration[] }) {
  return (
    <div className="treatment-illustrations" aria-hidden="true">
      {treatments.map((item) => (
        <span className={`treatment-illustration ${item.type}`} key={item.type}>
          <img className="svg-icon" src={item.src} alt="" />
        </span>
      ))}
    </div>
  );
}

function InlineCalendar(props: {
  openDays: number;
  daySettings: DaySetting[];
  slots: Slot[];
  selectedDate: Date;
  now: Date;
  onBlockedDate: (message: string) => void;
  onSelect: (date: Date) => void;
}) {
  const [viewDate, setViewDate] = useState(new Date(props.selectedDate));
  const days = useMemo(() => makeCalendarDays(viewDate), [viewDate]);

  useEffect(() => {
    setViewDate((currentViewDate) => {
      if (currentViewDate.getFullYear() === props.selectedDate.getFullYear() && currentViewDate.getMonth() === props.selectedDate.getMonth()) {
        return currentViewDate;
      }
      return new Date(props.selectedDate);
    });
  }, [props.selectedDate]);

  return (
    <div className="inline-calendar">
      <div className="month-control">
        <TapButton onClick={() => moveCalendarMonth(-1)} aria-label="이전 달">
          <img className="svg-icon month-arrow" src={monthPrevIcon} alt="" />
        </TapButton>
        <strong>{viewDate.getFullYear()}년 {viewDate.getMonth() + 1}월</strong>
        <TapButton onClick={() => moveCalendarMonth(1)} aria-label="다음 달">
          <img src={monthNextIcon} alt="" className="svg-icon month-arrow" />
        </TapButton>
      </div>
      <div className="calendar-grid weekdays">{calendarWeekdays.map((day) => <span key={day}>{day}</span>)}</div>
      <div className="calendar-grid">
        {days.map((date, index) => {
          const dayStatus = date ? getMobileCalendarDayStatus(date, props.openDays, props.daySettings, props.slots, props.now) : "open";
          const isPicked = date && sameDay(date, props.selectedDate);
          const isFullyBookedDate = Boolean(date && isMobileFullyBookedDate(date, props.openDays, props.daySettings, props.slots, props.now));
          const showClosedLabel = Boolean(isFullyBookedDate && !isPicked);

          return (
            <TapButton
              key={date ? date.toISOString() : `empty-${index}`}
              className={[
                isPicked ? "picked" : "",
                dayStatus === "closed" ? "closed" : "",
                dayStatus === "unopened" ? "unopened" : "",
                isFullyBookedDate ? "unavailable-future" : "",
              ].filter(Boolean).join(" ")}
              disabled={!date}
              onClick={() => {
                if (!date) return;

                if (isPastCalendarDate(date, props.slots, props.now)) {
                  return;
                }

                if (dayStatus === "closed") {
                  props.onBlockedDate("진료하지 않는 날이에요");
                  return;
                }

                if (isFullyBookedDate) {
                  props.onBlockedDate("예약이 마감된 날이에요");
                  return;
                }

                if (dayStatus === "unopened" || !isMobileOpenDate(date, props.openDays, props.daySettings, props.slots, props.now)) {
                  props.onBlockedDate("아직 예약이 열리지 않은 날이에요");
                  return;
                }

                props.onSelect(date);
              }}
            >
              {date && (
                <>
                  {isPicked && <span className="calendar-picked-circle" />}
                  <span className="calendar-day-label">{date.getDate()}</span>
                  {showClosedLabel && <span className="calendar-unavailable-label">마감</span>}
                </>
              )}
            </TapButton>
          );
        })}
      </div>
    </div>
  );

  function moveCalendarMonth(offset: number) {
    setViewDate((currentViewDate) => new Date(currentViewDate.getFullYear(), currentViewDate.getMonth() + offset, 1));
  }
}

function TimeScreen(props: {
  clinicSettings: ClinicSettings;
  selectedDate: Date;
  dateSlideDirection: -1 | 0 | 1;
  selectedSlotId: string;
  slots: Slot[];
  onBack: () => void;
  onOpenCalendar: () => void;
  canMovePrevDate: boolean;
  canMoveNextDate: boolean;
  onMoveDate: (direction: -1 | 1) => void;
  onSelectSlot: (slot: Slot) => void;
  onNext: () => void;
}) {
  const visibleSlots = getVisibleSlotsForDate(props.slots, props.selectedDate);
  const morning = visibleSlots.filter((slot) => Number(slot.time.split(":")[0]) < 13);
  const afternoon = visibleSlots.filter((slot) => Number(slot.time.split(":")[0]) >= 13);
  const selectedSlot = visibleSlots.find((slot) => slot.id === props.selectedSlotId && !slot.closed) ?? visibleSlots.find((slot) => !slot.closed);
  const enterX = getTimeSlotSlideX(props.dateSlideDirection);
  const exitX = getTimeSlotSlideX(-props.dateSlideDirection);

  return (
    <>
      <Header clinicSettings={props.clinicSettings} back={props.onBack} compact />
      <div className="content time-selection-content">
        <h1 className="screen-title time-selection-title">
          <img className="svg-icon time-selection-title-icon" src={dateTitleCalendarIcon} alt="" />
          <span>시간을 선택해 주세요</span>
        </h1>
        <div className="time-date-control time-date-control-text-trigger">
          <TapButton
            className="time-date-side time-date-side-prev"
            disabled={!props.canMovePrevDate}
            onClick={() => props.onMoveDate(-1)}
            aria-label="이전 날짜"
          >
            <img className="svg-icon time-date-arrow-icon" src={monthPrevIcon} alt="" />
          </TapButton>
          <TapButton className="time-date-modal-trigger" onClick={props.onOpenCalendar}>
            <span className="date-select-value">{formatMonthDayWeek(props.selectedDate)}</span>
          </TapButton>
          <TapButton
            className="time-date-side time-date-side-next"
            disabled={!props.canMoveNextDate}
            onClick={() => props.onMoveDate(1)}
            aria-label="다음 날짜"
          >
            <img className="svg-icon time-date-arrow-icon" src={monthNextIcon} alt="" />
          </TapButton>
        </div>
        <div className="time-slot-motion-wrap">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              className="time-slot-motion"
              key={toDateKey(props.selectedDate)}
              initial={props.dateSlideDirection === 0 ? false : { x: enterX, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={
                props.dateSlideDirection === 0
                  ? { x: 0, opacity: 1, transition: { duration: 0 } }
                  : { x: exitX, opacity: 0 }
              }
              transition={{ x: timeSlotSlideSpring, opacity: { duration: 0.12 } }}
            >
              <SlotGroup title="오전" slots={morning} selectedDate={props.selectedDate} selectedId={props.selectedSlotId} onSelect={props.onSelectSlot} />
              <SlotGroup title="오후" slots={afternoon} selectedDate={props.selectedDate} selectedId={props.selectedSlotId} onSelect={props.onSelectSlot} />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
      <BottomCTA disabled={!selectedSlot || selectedSlot.closed} onClick={props.onNext}>
        {selectedSlot && !selectedSlot.closed ? `${selectedSlot.time} 진료 예약하기` : "원하는 시간을 선택해주세요"}
      </BottomCTA>
    </>
  );
}

function SlotGroup(props: { title: string; slots: Slot[]; selectedDate: Date; selectedId: string; onSelect: (slot: Slot) => void }) {
  const breakIndex = props.title === "오후" && hasClinicBreak(props.selectedDate)
    ? props.slots.findIndex((slot) => timeInMinutes(slot.time) >= timeInMinutes(clinicBreak.end))
    : -1;
  return (
    <section className="slot-section">
      <p>{props.title}</p>
      {props.slots.length ? (
        <div className="slot-grid">
          {props.slots.map((slot, index) => {
            const selected = slot.id === props.selectedId && !slot.closed;
            return (
              <React.Fragment key={slot.id}>
                {index === breakIndex && <ClinicBreakNotice />}
                <TapButton
                  className={`slot-card ${selected ? "selected" : ""} ${slot.closed ? "closed" : ""}`}
                  onClick={() => props.onSelect(slot)}
                >
                  <strong>{slot.time}</strong>
                  <span>{slot.closed ? "접수 마감" : `${slot.remaining}명 남음`}</span>
                </TapButton>
              </React.Fragment>
            );
          })}
        </div>
      ) : (
        <div className="slot-empty">{getEmptySlotSectionMessage(props.selectedDate, props.title)}</div>
      )}
    </section>
  );
}

function ClinicBreakNotice() {
  return (
    <div className="clinic-break-notice" role="note">
      <span><strong>{clinicBreak.start} ~ {clinicBreak.end}</strong> 휴게시간</span>
    </div>
  );
}

function getTimeSlotSlideX(direction: number) {
  if (direction > 0) return "calc(100% + 32px)";
  if (direction < 0) return "calc(-100% - 32px)";
  return 0;
}

function DetailsScreen(props: {
  clinicSettings: ClinicSettings;
  treatmentOptions: TreatmentOption[];
  appointmentLabel: string;
  waitMinutes: number;
  canBook: boolean;
  name: string;
  treatment: Treatment;
  onBack: () => void;
  onNameChange: (name: string) => void;
  onTreatmentChange: (treatment: Treatment) => void;
  onSubmit: () => void;
}) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [isNameSubmitted, setIsNameSubmitted] = useState(false);
  const hasName = props.name.trim().length > 0;
  const showTreatmentOptions = isNameSubmitted;
  const shouldAutoFocusName = !hasName;

  useLayoutEffect(() => {
    if (!shouldAutoFocusName) return undefined;

    const focusNameInput = () => {
      const input = nameInputRef.current;
      if (!input) return;
      input.focus({ preventScroll: true });
    };

    focusNameInput();
    const focusTimer = window.setTimeout(focusNameInput, 560);

    return () => window.clearTimeout(focusTimer);
  }, [shouldAutoFocusName]);

  const submitName = () => {
    if (!hasName) return;
    nameInputRef.current?.blur();
    setIsNameSubmitted(true);
  };

  return (
    <>
      <Header clinicSettings={props.clinicSettings} back={props.onBack} compact />
      <div className="content details-content">
        <DetailsAppointmentSummary appointmentLabel={props.appointmentLabel} waitMinutes={props.waitMinutes} />
        <AnimatePresence initial={false}>
          {showTreatmentOptions && (
            <motion.section
              className="field-block"
              key="treatment-options"
              layout
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ layout: screenSpring, opacity: { duration: 0.3, delay: 0.1, ease: "easeOut" } }}
            >
              <span>어떤 진료를 원하시나요?</span>
              <div className="option-list">
                {props.treatmentOptions.map(({ label: item }) => (
                  <TapButton
                    className={`option-row ${props.treatment === item ? "selected" : ""}`}
                    key={item}
                    onClick={() => props.onTreatmentChange(item)}
                  >
                    <strong>{item}</strong>
                    <img className="svg-icon radio-icon" src={props.treatment === item ? radioSelectedIcon : radioEmptyIcon} alt="" />
                  </TapButton>
                ))}
              </div>
            </motion.section>
          )}
        </AnimatePresence>
        <motion.form
          className="field-block"
          layout
          transition={screenSpring}
          onSubmit={(event) => {
            event.preventDefault();
            submitName();
          }}
        >
          <span>이름을 입력해 주세요</span>
          <input
	            ref={nameInputRef}
	            value={props.name}
	            onChange={(event) => props.onNameChange(event.target.value)}
	            onBlur={submitName}
	            onKeyDown={(event) => {
	              if (event.key !== "Enter") return;
	              event.preventDefault();
	              submitName();
	            }}
	            enterKeyHint="done"
	            placeholder="이름 입력"
	          />
        </motion.form>
      </div>
      <BottomCTA disabled={!hasName || (showTreatmentOptions && !props.canBook)} onClick={showTreatmentOptions ? props.onSubmit : submitName}>
        {!hasName ? "이름을 입력해주세요" : showTreatmentOptions ? (props.canBook ? "진료 예약하기" : "접수가 마감된 시간이에요") : "다음"}
      </BottomCTA>
    </>
  );
}

function DetailsAppointmentSummary({ appointmentLabel, waitMinutes }: { appointmentLabel: string; waitMinutes: number }) {
  return (
    <section className="details-appointment-summary">
      <strong>{appointmentLabel}</strong>
      <div className="details-wait-row">
        <span>예상 대기 시간</span>
        <b>{waitMinutes}분</b>
      </div>
    </section>
  );
}

function CompleteScreen({
  clinicSettings,
  booking,
  showPushReminderButton,
  isPushBusy,
  onEnablePushReminder,
  onConfirm,
}: {
  clinicSettings: ClinicSettings;
  booking: Booking;
  showPushReminderButton: boolean;
  isPushBusy: boolean;
  onEnablePushReminder: () => void;
  onConfirm: () => void;
}) {
  return (
    <>
      <Header clinicSettings={clinicSettings} complete />
      <section className="complete-message">
        <img className="svg-icon complete-icon" src={completeIcon} alt="" />
        <h1>
          {`${booking.patientName}님`}
          <br />
          {formatShortDate(parseBookingDate(booking.date))} {booking.time}에
          <br />
          예약을 완료했어요
        </h1>
        {showPushReminderButton && (
          <TapButton className="push-reminder-button" disabled={isPushBusy} onClick={onEnablePushReminder}>
            <img className="svg-icon push-reminder-icon" src={notificationBellIcon} alt="" />
            진료일 하루 전에 알림 받기
          </TapButton>
        )}
      </section>
      <div className="complete-summary">
        <SummaryCard
          rows={[
            ["예약 시간", `${formatShortDate(parseBookingDate(booking.date))} ${booking.time}`, timeCalendarIcon],
            ["대기 시간", `${booking.waitMinutes}분`, waitIcon],
            ["진료 과목", booking.treatment, treatmentIcon],
          ]}
          flat
          hideIcons
        />
      </div>
      <BottomCTA onClick={onConfirm}>확인</BottomCTA>
    </>
  );
}

function MyBookingsScreen({
  clinicSettings,
  bookings,
  onBack,
  showNotificationButton,
  notificationEnabled,
  onToggleNotification,
  onCancel,
  onDelete,
}: {
  clinicSettings: ClinicSettings;
  bookings: Booking[];
  onBack: () => void;
  showNotificationButton: boolean;
  notificationEnabled: boolean;
  onToggleNotification: () => void;
  onCancel: (booking: Booking) => void;
  onDelete: (booking: Booking) => void;
}) {
  const [tab, setTab] = useState<"upcoming" | "history">("upcoming");
  const upcoming = bookings.filter(isScheduledStoredBooking).sort(compareBookingsByAppointmentTime);
  const history = bookings.filter(isPastStoredBooking).sort(compareBookingsByAppointmentTime).reverse();
  const visibleBookings = tab === "upcoming" ? upcoming : history;

  return (
    <>
      <Header
        clinicSettings={clinicSettings}
        back={onBack}
        compact
        hideTitle
        showNotificationButton={showNotificationButton}
        notificationEnabled={notificationEnabled}
        onToggleNotification={onToggleNotification}
      />
      <div className="my-bookings-sticky">
        <h1>내 예약</h1>
        <div className="my-bookings-tabs" role="tablist">
          <motion.div
            className="my-bookings-tab-indicator"
            animate={{ x: tab === "upcoming" ? "0%" : "100%" }}
            transition={tabSpring}
          />
          <TapButton className={tab === "upcoming" ? "active" : ""} onClick={() => setTab("upcoming")}>
            진료 예정
          </TapButton>
          <TapButton className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}>
            진료 완료
          </TapButton>
        </div>
      </div>
      <div className="my-bookings-content">
        <div className="my-bookings-list">
          {visibleBookings.length ? (
            visibleBookings.map((item) => (
              <MyBookingCard
                booking={item}
                key={item.id}
                isUpcoming={tab === "upcoming" && item.status === "confirmed"}
                onCancel={() => onCancel(item)}
                onDelete={() => onDelete(item)}
              />
            ))
          ) : (
            <p className="my-bookings-empty">
              {tab === "upcoming" ? "예정된 예약이 없어요" : "최근 30일 동안의 예약 기록이 없어요"}
            </p>
          )}
        </div>
      </div>
      <div className="bottom-cta my-bookings-cta">
        <a className="light-button phone-button" href={toPhoneHref(clinicSettings.phone)}>
          <span className="phone-button-icon">
            <img className="svg-icon" src={phoneFillIcon} alt="" />
          </span>
          전화 문의
        </a>
      </div>
    </>
  );
}

function MyBookingCard({
  booking,
  isUpcoming,
  onCancel,
  onDelete,
}: {
  booking: Booking;
  isUpcoming: boolean;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const dimmed = booking.status === "cancelled";
  const isCompleted = booking.status === "confirmed" && !isUpcoming;
  const showWaitMinutes = !isBookingDatePassed(booking);
  const dateTag = getRelativeDateLabel(parseBookingDate(booking.date));
  const statusLabel = dimmed ? "예약 취소" : isCompleted ? "진료 완료" : "예약 완료";
  const treatmentIllustrations = getTreatmentIllustrations(booking.treatment);
  return (
    <article className={`my-booking-card ${dimmed ? "dimmed" : ""}`}>
      <div className="my-booking-main">
        <div className="my-booking-info">
          <p className="my-booking-date">
            {(dimmed || isCompleted) && <span className={`my-booking-status-badge ${dimmed ? "cancelled" : "completed"}`}>{statusLabel}</span>}
            {!dimmed && !isCompleted && dateTag && <span className="my-booking-relative-date">{dateTag} ·</span>}
            <strong>{formatShortDate(parseBookingDate(booking.date))} {booking.time}</strong>
          </p>
          <div className="my-booking-meta">
            <p>{booking.patientName} · {booking.treatment}</p>
            {showWaitMinutes && <p>예상 대기 <strong className="my-booking-wait-minutes">{booking.waitMinutes}분</strong></p>}
          </div>
        </div>
        {!dimmed && treatmentIllustrations.length > 0 && <TreatmentIllustrationGroup treatments={treatmentIllustrations} />}
      </div>
      {isUpcoming ? (
        <TapButton className="my-booking-cancel" onClick={onCancel}>예약 취소하기</TapButton>
      ) : (
        <TapButton className="my-booking-delete" onClick={onDelete}>목록에서 삭제</TapButton>
      )}
    </article>
  );
}

function CancelHeader({ clinicSettings, onClose }: { clinicSettings: ClinicSettings; onClose: () => void }) {
  return (
    <header className="topbar centered">
      <TapButton className="icon-button close-button" onClick={onClose} aria-label="닫기">
        <img className="svg-icon close-icon" src={closeIcon} alt="" />
      </TapButton>
      <strong className="header-title">{clinicSettings.name}</strong>
      <span className="header-spacer" />
    </header>
  );
}

function CancelScreen({
  clinicSettings,
  onClose,
  onSubmit,
}: {
  clinicSettings: ClinicSettings;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState("단순 변심");
  const [custom, setCustom] = useState("");
  const isCustomReason = reason === "직접 입력";
  const finalReason = isCustomReason ? custom.trim() || "직접 입력" : reason;

  return (
    <>
      <CancelHeader clinicSettings={clinicSettings} onClose={onClose} />
      <div className="content cancel-content">
        <h1>
          어떤 이유로
          <br />
          예약 취소를 원하시나요?
        </h1>
        <div className="option-list">
          {cancelReasons.map((item) => (
            <TapButton className={`option-row ${reason === item ? "selected" : ""}`} key={item} onClick={() => { setReason(item); setCustom(""); }}>
              <strong>{item}</strong>
              <img className="svg-icon radio-icon" src={reason === item ? radioSelectedIcon : radioEmptyIcon} alt="" />
            </TapButton>
          ))}
          <textarea
            className={isCustomReason ? "selected" : ""}
            value={custom}
            onChange={(event) => {
              setReason("직접 입력");
              setCustom(event.target.value);
            }}
            onFocus={() => setReason("직접 입력")}
            placeholder="직접 입력"
          />
        </div>
      </div>
      <BottomCTA variant="danger" onClick={() => onSubmit(finalReason)}>예약 취소하기</BottomCTA>
    </>
  );
}

function CalendarSheet(props: {
  openDays: number;
  daySettings: DaySetting[];
  slots: Slot[];
  selectedDate: Date;
  now: Date;
  onClose: () => void;
  onBlockedDate: (message: string) => void;
  onSelect: (date: Date) => void;
}) {
  const isDateOpen = (date: Date) => isMobileOpenDate(date, props.openDays, props.daySettings, props.slots, props.now);
  const [viewDate, setViewDate] = useState(new Date(props.selectedDate));
  const [focusedDate, setFocusedDate] = useState(new Date(props.selectedDate));
  const initialFocusedDateKeyRef = useRef(toDateKey(props.selectedDate));
  const days = useMemo(() => makeCalendarDays(viewDate), [viewDate]);

  return (
    <motion.div className="sheet-dim gradient-sheet-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={confirmSheetFade} onClick={props.onClose}>
      <motion.section
        className="calendar-sheet"
        initial="hidden"
        animate="visible"
        exit="exit"
        variants={calendarSheetItems}
        onClick={(event) => event.stopPropagation()}
      >
        <motion.h1 variants={calendarSheetItem}>언제 진료를 원하시나요?</motion.h1>
        <motion.div className="month-control" variants={calendarSheetItem}>
          <TapButton onClick={() => moveCalendarMonth(-1)} aria-label="이전 달">
            <img className="svg-icon month-arrow" src={monthPrevIcon} alt="" />
          </TapButton>
          <strong>{viewDate.getFullYear()}년 {viewDate.getMonth() + 1}월</strong>
          <TapButton onClick={() => moveCalendarMonth(1)} aria-label="다음 달">
            <img src={monthNextIcon} alt="" className="svg-icon month-arrow" />
          </TapButton>
        </motion.div>
        <motion.div variants={calendarSheetItem}>
          <div className="calendar-grid weekdays">{calendarWeekdays.map((day) => <span key={day}>{day}</span>)}</div>
          <div className="calendar-grid">
            {days.map((date, index) => {
              const dayStatus = date ? getMobileCalendarDayStatus(date, props.openDays, props.daySettings, props.slots, props.now) : "open";
              const isPicked = date && sameDay(date, focusedDate);
              const isInitialPickedDate = date && toDateKey(date) === initialFocusedDateKeyRef.current;
              const isFullyBookedDate = Boolean(date && isMobileFullyBookedDate(date, props.openDays, props.daySettings, props.slots, props.now));
              const showClosedLabel = Boolean(isFullyBookedDate && !isPicked);

              return (
                <TapButton
                  key={date ? date.toISOString() : `empty-${index}`}
                  className={[
                    isPicked ? "picked" : "",
                    dayStatus === "closed" ? "closed" : "",
                    dayStatus === "unopened" ? "unopened" : "",
                    isFullyBookedDate ? "unavailable-future" : "",
                  ].filter(Boolean).join(" ")}
                  disabled={!date}
                  onClick={() => {
                    if (!date) return;

                    if (isPastCalendarDate(date, props.slots, props.now)) {
                      return;
                    }

                    if (dayStatus === "closed") {
                      props.onBlockedDate("진료하지 않는 날이에요");
                      return;
                    }

                    if (isFullyBookedDate) {
                      props.onBlockedDate("예약이 마감된 날이에요");
                      return;
                    }

                    if (dayStatus === "unopened" || !isDateOpen(date)) {
                      props.onBlockedDate("아직 예약이 열리지 않은 날이에요");
                      return;
                    }

                    setFocusedDate(date);
                  }}
                >
                  {date && (
                    <>
                      {isPicked && (
                        <motion.span
                          className="calendar-picked-circle"
                          initial={isInitialPickedDate ? { scale: 0 } : { scale: 1 }}
                          animate={{ scale: 1 }}
                          transition={calendarPickedSpring}
                        />
                      )}
                      <span className="calendar-day-label">{date.getDate()}</span>
                      {showClosedLabel && <span className="calendar-unavailable-label">마감</span>}
                    </>
                  )}
                </TapButton>
              );
            })}
          </div>
        </motion.div>
        <motion.div variants={calendarSheetItem}>
          <BottomCTA inSheet disabled={!isDateOpen(focusedDate)} onClick={() => props.onSelect(focusedDate)}>선택하기</BottomCTA>
        </motion.div>
      </motion.section>
    </motion.div>
  );

  function moveCalendarMonth(offset: number) {
    const nextMonth = new Date(viewDate.getFullYear(), viewDate.getMonth() + offset, 1);
    const lastDay = new Date(nextMonth.getFullYear(), nextMonth.getMonth() + 1, 0).getDate();
    const preferredDate = new Date(
      nextMonth.getFullYear(),
      nextMonth.getMonth(),
      Math.min(focusedDate.getDate(), lastDay),
    );
    const nextFocusedDate = isDateOpen(preferredDate)
      ? preferredDate
      : makeCalendarDays(nextMonth).filter((date): date is Date => Boolean(date)).find(isDateOpen) ?? focusedDate;

    setViewDate(nextMonth);
    setFocusedDate(nextFocusedDate);
  }
}

function SummaryCard({ rows, flat = false, hideIcons = false }: { rows: [string, string, string][]; flat?: boolean; hideIcons?: boolean }) {
  return (
    <section className={`${flat ? "summary flat" : "summary"} ${hideIcons ? "no-icons" : ""}`}>
      {rows.map(([label, value, icon]) => (
        <div className="summary-row" key={label}>
          <span>{!hideIcons && <img className="svg-icon summary-icon" src={icon} alt="" />}{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </section>
  );
}

function Toast({
  message,
  action,
  tone = "default",
  onDismiss,
}: {
  message: string;
  action?: ToastAction | null;
  tone?: ToastTone;
  onDismiss: () => void;
}) {
  const icon = message.includes("마감") || message.includes("진료하지") || message.includes("예약이 열리지") || message.includes("예약 당일") ? snackbarAlertIcon : snackbarCheckIcon;

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(onDismiss, 3000);
    return () => window.clearTimeout(timer);
  }, [message, onDismiss]);

  return (
    <AnimatePresence>
      {message && (
        <motion.div
          className={`toast ${tone === "notification" ? "notification-toast" : ""}`}
          initial={{ y: "calc(100% + 112px)", opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "calc(100% + 112px)", opacity: 0 }}
          transition={{ y: snackbarSpring, opacity: { duration: 0.08 } }}
        >
          <span className="toast-content">
            <img className="svg-icon snackbar-icon" src={icon} alt="" />
            <span className="toast-message">{message}</span>
          </span>
          <TapButton onClick={action?.onClick ?? onDismiss}>{action?.label ?? "확인"}</TapButton>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function BottomCTA(props: { children: React.ReactNode; animateEntrance?: boolean; disabled?: boolean; variant?: "default" | "danger"; inSheet?: boolean; onClick: () => void }) {
  const Container = props.animateEntrance ? motion.div : "div";

  return (
    <Container
      className={props.inSheet ? "bottom-cta in-sheet" : "bottom-cta"}
      {...(props.animateEntrance ? {
        initial: { y: 150, opacity: 0 },
        animate: { y: 0, opacity: 1 },
        transition: screenSpring,
      } : {})}
    >
      <TapButton
        className={props.variant === "danger" ? "danger-button" : "primary-button"}
        disabled={props.disabled}
        onClick={props.onClick}
      >
        {props.children}
      </TapButton>
    </Container>
  );
}

function useIsMobileAdminViewport() {
  const [isMobile, setIsMobile] = useState(() => isMobileAdminViewport());

  useEffect(() => {
    const updateViewport = () => setIsMobile(isMobileAdminViewport());
    updateViewport();
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  return isMobile;
}

function AdminApp() {
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(
    () => isStoredAdminSessionValid(),
  );
  const now = useCurrentMinute();
  const [activeTab, setActiveTab] = useState<"reservations" | "settings">(
    () => window.location.pathname.startsWith("/admin/settings") ? "settings" : "reservations",
  );
  const isMobileAdmin = useIsMobileAdminViewport();
  const [selectedDate, setSelectedDate] = useState(getToday());
  const [viewDate, setViewDate] = useState(getToday());
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [baseSlots, setBaseSlots] = useState<Slot[]>(fallbackSlots);
  const [waitRules, setWaitRules] = useState<WaitRule[]>([]);
  const [clinicSettings, setClinicSettings] = useState<ClinicSettings>(fallbackClinic);
  const [daySettings, setDaySettings] = useState<DaySetting[]>([]);
  const [treatmentOptions, setTreatmentOptions] = useState<TreatmentOption[]>(fallbackTreatments);
  const [editingSlot, setEditingSlot] = useState<Slot | null>(null);
  const [toast, setToast] = useState("");
  const [isDateSwitching, setIsDateSwitching] = useState(false);
  const [isAdminCalendarOpen, setIsAdminCalendarOpen] = useState(false);

  useLayoutEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    document.querySelector(".admin-shell")?.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [activeTab]);

  const loadAdminData = () => {
    void Promise.all([
      appointmentStore.list(),
      appointmentStore.listSlots(),
      appointmentStore.listWaitRules(),
      appointmentStore.listClinicSettings(),
      appointmentStore.listDaySettings(),
      appointmentStore.listTreatments(),
    ])
      .then(([items, nextSlots, nextWaitRules, nextClinicSettings, nextDaySettings, nextTreatmentOptions]) => {
        setBookings(items);
        setBaseSlots(nextSlots);
        setWaitRules(nextWaitRules);
        setClinicSettings(nextClinicSettings);
        setDaySettings(nextDaySettings);
        setTreatmentOptions(nextTreatmentOptions);
      })
      .catch((error) => {
        console.error("Failed to load admin data", error);
        setToast(getReservationErrorMessage(error));
      });
  };

  useEffect(() => {
    if (!isAdminAuthenticated) return;
    loadAdminData();
    return appointmentStore.subscribe(loadAdminData);
  }, [isAdminAuthenticated]);

  const treatmentLabels = treatmentOptions.map((option) => option.label);
  const selectedDaySetting = getDaySetting(daySettings, selectedDate);
  const selectedDayOpen = selectedDaySetting?.isOpen ?? isDefaultOpenBookingDate(selectedDate, clinicSettings.openDays);
  const selectedDayClosed = Boolean(selectedDaySetting?.isClosed) || !selectedDayOpen;
  const displaySlots = applyBookingsToSlots(baseSlots, selectedDate, bookings, selectedDayClosed, now);
  const isSettingsOpen = activeTab === "settings";

  const reservationContent = (
    <>
      <AdminReservationList
        bookings={bookings}
        selectedDate={selectedDate}
        slots={displaySlots}
        treatmentLabels={treatmentLabels}
        onOpenCalendar={() => setIsAdminCalendarOpen(true)}
        onMoveDate={(offset) => {
          const nextDate = new Date(selectedDate);
          nextDate.setDate(nextDate.getDate() + offset);
          setIsDateSwitching(true);
          setSelectedDate(nextDate);
          setViewDate(new Date(nextDate.getFullYear(), nextDate.getMonth(), 1));
          window.requestAnimationFrame(() => setIsDateSwitching(false));
        }}
        onAdd={setEditingSlot}
        onUpdateReservation={(id, updates) =>
          appointmentStore.updateReservation(id, updates).catch((error) => {
            console.error("Failed to update reservation", error);
            setToast(getReservationErrorMessage(error));
          })
        }
      />
      <AdminCalendarPanel
        selectedDate={selectedDate}
        viewDate={viewDate}
        openDays={clinicSettings.openDays}
        daySettings={daySettings}
        daySetting={selectedDaySetting}
        disableSwitchMotion={isDateSwitching}
        onSelectDate={(date) => {
          setIsDateSwitching(true);
          setSelectedDate(date);
          setViewDate(new Date(date.getFullYear(), date.getMonth(), 1));
          window.requestAnimationFrame(() => setIsDateSwitching(false));
        }}
        onMoveMonth={(offset) => setViewDate((date) => new Date(date.getFullYear(), date.getMonth() + offset, 1))}
        onSaveDaySetting={(setting) =>
          appointmentStore.saveDaySetting(setting).then(() => setToast("오늘 운영 설정을 저장했어요")).catch((error) => setToast(getReservationErrorMessage(error)))
        }
      />
      <AnimatePresence>
        {isAdminCalendarOpen && (
          <AdminMobileCalendarSheet
            selectedDate={selectedDate}
            viewDate={viewDate}
            openDays={clinicSettings.openDays}
            daySettings={daySettings}
            daySetting={selectedDaySetting}
            disableSwitchMotion={isDateSwitching}
            onClose={() => setIsAdminCalendarOpen(false)}
            onSelectDate={(date) => {
              setIsDateSwitching(true);
              setSelectedDate(date);
              setViewDate(new Date(date.getFullYear(), date.getMonth(), 1));
              window.requestAnimationFrame(() => setIsDateSwitching(false));
            }}
            onMoveMonth={(offset) => setViewDate((date) => new Date(date.getFullYear(), date.getMonth() + offset, 1))}
            onSaveDaySetting={(setting) =>
              appointmentStore.saveDaySetting(setting).then(() => setToast("오늘 운영 설정을 저장했어요")).catch((error) => setToast(getReservationErrorMessage(error)))
            }
          />
        )}
      </AnimatePresence>
    </>
  );

  const settingsContent = (
    <AdminSettingsPanel
      clinicSettings={clinicSettings}
      slots={baseSlots}
      treatmentOptions={treatmentOptions}
      waitRules={waitRules}
      onSaveClinic={(settings) =>
        appointmentStore.saveClinicSettings(settings).then(() => setToast("설정을 저장했어요")).catch((error) => setToast(getReservationErrorMessage(error)))
      }
      onSaveWaitInterval={(minutes) => {
        const nextRules = makeWaitRulesForInterval(baseSlots, minutes);
        setWaitRules(nextRules);
        return appointmentStore.saveWaitInterval(baseSlots, minutes)
          .then(() => {
            setWaitRules(nextRules);
            setToast("대기 시간 규칙을 저장했어요");
          })
          .catch((error) => {
            setToast(getReservationErrorMessage(error));
            throw error;
          });
      }}
      onSaveTreatments={(options) =>
        appointmentStore.saveTreatments(options).then(() => setToast("진료 과목을 저장했어요")).catch((error) => setToast(getReservationErrorMessage(error)))
      }
    />
  );

  if (!isAdminAuthenticated) {
    return (
      <AdminLoginScreen
        onLogin={() => {
          saveAdminSession();
          setIsAdminAuthenticated(true);
        }}
      />
    );
  }

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-sidebar-main">
          <div className="admin-logo">
            <span className="icon-18"><img className="svg-icon admin-hospital-icon" src={adminHospitalIcon} alt="" /></span>
            <strong>{clinicSettings.name}</strong>
            <div className="admin-mobile-actions">
              <TapButton
                className="admin-icon-button"
                aria-label="로그아웃"
                onClick={() => {
                  clearAdminSession();
                  setIsAdminAuthenticated(false);
                }}
              >
                <AdminMobileLogoutIcon />
              </TapButton>
              <TapButton className="admin-icon-button" aria-label="설정" onClick={() => switchAdminTab("settings")}>
                <IconGearLine />
              </TapButton>
            </div>
          </div>
          <nav className="admin-nav">
            <TapButton className={activeTab === "reservations" ? "active" : ""} onClick={() => switchAdminTab("reservations")}>
              예약 현황
            </TapButton>
            <TapButton className={activeTab === "settings" ? "active" : ""} onClick={() => switchAdminTab("settings")}>
              설정
            </TapButton>
          </nav>
        </div>
        <TapButton
          className="admin-logout-button"
          onClick={() => {
            clearAdminSession();
            setIsAdminAuthenticated(false);
          }}
        >
          <img className="svg-icon" src={adminLogoutIcon} alt="" />
          로그아웃
        </TapButton>
      </aside>
      {isMobileAdmin ? reservationContent : isSettingsOpen ? settingsContent : reservationContent}
      <AnimatePresence>
        {isMobileAdmin && isSettingsOpen && (
          <AdminMobileSettingsSheet onClose={() => switchAdminTab("reservations")}>
            {settingsContent}
          </AdminMobileSettingsSheet>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {editingSlot && (
          <AdminAddReservationModal
            selectedDate={selectedDate}
            slot={editingSlot}
            bookings={bookings}
            treatmentLabels={treatmentLabels}
            waitRules={waitRules}
            onClose={() => setEditingSlot(null)}
            onCreate={(booking) =>
              appointmentStore.create(booking)
                .then(() => {
                  setEditingSlot(null);
                  setToast("예약을 추가했어요");
                })
                .catch((error) => {
                  console.error("Failed to create admin reservation", error);
                  setToast(getReservationErrorMessage(error));
                })
            }
          />
        )}
      </AnimatePresence>
      <Toast message={toast} onDismiss={() => setToast("")} />
    </main>
  );

  function switchAdminTab(tab: "reservations" | "settings") {
    setActiveTab(tab);
    window.history.replaceState(null, "", tab === "settings" ? "/admin/settings" : "/admin");
  }
}

function AdminMobileSettingsSheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <motion.section
      className="admin-mobile-settings-sheet"
      initial={{ y: "100%" }}
      animate={{ y: 0 }}
      exit={{ y: "100%" }}
      transition={screenSpring}
    >
      <header className="topbar centered admin-mobile-settings-header">
        <TapButton className="icon-button close-button" onClick={onClose} aria-label="닫기">
          <img className="svg-icon close-icon" src={closeIcon} alt="" />
        </TapButton>
        <strong className="header-title">설정</strong>
        <span className="header-spacer" />
      </header>
      <div className="admin-mobile-settings-body">{children}</div>
    </motion.section>
  );
}

function AdminReservationList({
  bookings,
  selectedDate,
  slots,
  treatmentLabels,
  onOpenCalendar,
  onMoveDate,
  onAdd,
  onUpdateReservation,
}: {
  bookings: Booking[];
  selectedDate: Date;
  slots: AvailableSlot[];
  treatmentLabels: Treatment[];
  onOpenCalendar?: () => void;
  onMoveDate?: (offset: -1 | 1) => void;
  onAdd: (slot: Slot) => void;
  onUpdateReservation: (id: string, updates: Partial<Pick<Booking, "patientName" | "treatment" | "status" | "cancelReason">>) => void;
}) {
  const dateKey = toDateKey(selectedDate);
  const visibleSlots = getVisibleSlotsForDate(slots, selectedDate);
  const morning = visibleSlots.filter((slot) => Number(slot.time.split(":")[0]) < 13);
  const afternoon = visibleSlots.filter((slot) => Number(slot.time.split(":")[0]) >= 13);

  return (
    <section className="admin-reservations">
      <h1>예약 현황</h1>
      {onOpenCalendar && (
        <div className="time-date-control admin-mobile-date-select">
          <TapButton
            className="time-date-arrow"
            onClick={() => onMoveDate?.(-1)}
            aria-label="이전 날짜"
          >
            <img className="svg-icon time-date-arrow-icon" src={monthPrevIcon} alt="" />
          </TapButton>
          <TapButton className="time-date-center" onClick={onOpenCalendar}>
            <img className="svg-icon calendar-icon" src={calendarIcon} alt="" />
            <span className="date-select-value">{formatMonthDayWeek(selectedDate)}</span>
          </TapButton>
          <TapButton
            className="time-date-arrow"
            onClick={() => onMoveDate?.(1)}
            aria-label="다음 날짜"
          >
            <img className="svg-icon time-date-arrow-icon" src={monthNextIcon} alt="" />
          </TapButton>
        </div>
      )}
      <AdminSlotSection
        title="오전"
        dateKey={dateKey}
        bookings={bookings}
        slots={morning}
        treatmentLabels={treatmentLabels}
        onAdd={onAdd}
        onUpdateReservation={onUpdateReservation}
      />
      <AdminSlotSection
        title="오후"
        dateKey={dateKey}
        bookings={bookings}
        slots={afternoon}
        treatmentLabels={treatmentLabels}
        onAdd={onAdd}
        onUpdateReservation={onUpdateReservation}
      />
    </section>
  );
}

function AdminSlotSection(props: {
  title: string;
  dateKey: string;
  bookings: Booking[];
  slots: AvailableSlot[];
  treatmentLabels: Treatment[];
  onAdd: (slot: Slot) => void;
  onUpdateReservation: (id: string, updates: Partial<Pick<Booking, "patientName" | "treatment" | "status" | "cancelReason">>) => void;
}) {
  if (!props.slots.length) return null;
  const breakIndex = props.title === "오후" && hasClinicBreak(parseBookingDate(props.dateKey))
    ? props.slots.findIndex((slot) => timeInMinutes(slot.time) >= timeInMinutes(clinicBreak.end))
    : -1;

  return (
    <div className="admin-slot-section">
      <p>{props.title}</p>
      {props.slots.map((slot, index) => {
        const slotBookings = props.bookings
          .filter((booking) => booking.date === props.dateKey && booking.time === slot.time)
          .sort((a, b) => compareBookingsByCreatedAt(a, b));
        const confirmedCount = slotBookings.filter((booking) => booking.status === "confirmed").length;

        return (
          <React.Fragment key={slot.id}>
            {index === breakIndex && <ClinicBreakNotice />}
            <article className="admin-time-card">
              <header>
                <span>
                  <strong>{slot.time}</strong>
                  <em
                    className={confirmedCount === 0 ? "empty" : undefined}
                    title="전체 정원 / 예약 가능 인원"
                    aria-label={`전체 정원 ${slot.capacity}명, 예약 가능 ${slot.remaining}명`}
                  >{slot.capacity}/{slot.remaining}</em>
                </span>
                <TapButton className="admin-add-button" onClick={() => props.onAdd(slot)}>
                  <img className="svg-icon" src={adminAddIcon} alt="" />
                  추가
                </TapButton>
              </header>
              {slotBookings.map((booking) => (
                <div className={`admin-reservation-row ${booking.status === "cancelled" ? "cancelled" : ""}`} key={booking.id}>
                  <AdminStatusSelect booking={booking} onUpdate={(updates) => props.onUpdateReservation(booking.id, updates)} />
                  <span className="admin-patient-name">{booking.patientName}</span>
                  <span className="admin-treatment-value">{booking.treatment}</span>
                  {booking.status === "cancelled" && <span className="admin-cancel-reason">{booking.cancelReason || "관리자 취소"}</span>}
                </div>
              ))}
            </article>
          </React.Fragment>
        );
      })}
    </div>
  );
}

function AdminCalendarPanel(props: {
  selectedDate: Date;
  viewDate: Date;
  openDays: number;
  daySettings: DaySetting[];
  daySetting?: DaySetting;
  disableSwitchMotion?: boolean;
  onSelectDate: (date: Date) => void;
  onMoveMonth: (offset: number) => void;
  onSaveDaySetting: (setting: DaySetting) => void;
}) {
  const days = useMemo(() => makeCalendarDays(props.viewDate), [props.viewDate]);
  const dateKey = toDateKey(props.selectedDate);
  const defaultOpen = isDefaultOpenBookingDate(props.selectedDate, props.openDays);
  const defaultClinicDay = isDefaultClinicDay(props.selectedDate);
  const isClinicDay = props.daySetting ? !props.daySetting.isClosed : defaultClinicDay;
  const isOpen = props.daySetting?.isOpen ?? (isClinicDay && defaultOpen);

  return (
    <aside className="admin-side-panel">
      <div className="admin-calendar">
        <div className="admin-month-control">
          <TapButton onClick={() => props.onMoveMonth(-1)} aria-label="이전 달">
            <img className="svg-icon month-arrow" src={monthPrevIcon} alt="" />
          </TapButton>
          <strong>{props.viewDate.getFullYear()}년 {props.viewDate.getMonth() + 1}월</strong>
          <TapButton onClick={() => props.onMoveMonth(1)} aria-label="다음 달">
            <img className="svg-icon month-arrow" src={monthNextIcon} alt="" />
          </TapButton>
        </div>
        <div className="admin-calendar-grid weekdays">{calendarWeekdays.map((day) => <span key={day}>{day}</span>)}</div>
        <div className="admin-calendar-grid">
          {days.map((date, index) => {
            const isPicked = date ? sameDay(date, props.selectedDate) : false;
            const dayStatus = date ? getAdminCalendarDayStatus(date, props.openDays, props.daySettings) : "open";
            return (
              <TapButton
                key={date ? date.toISOString() : `admin-empty-${index}`}
                className={[isPicked ? "picked" : "", dayStatus === "closed" ? "closed" : "", dayStatus === "unopened" ? "unopened" : ""].filter(Boolean).join(" ")}
                disabled={!date}
                onClick={() => date && props.onSelectDate(date)}
              >
                {date?.getDate()}
              </TapButton>
            );
          })}
        </div>
      </div>
      <div className="admin-divider" />
      <div className="admin-toggle-row">
        <span>진료일</span>
        <AdminSwitch
          label="진료일"
          checked={isClinicDay}
          disableMotion={props.disableSwitchMotion}
          onChange={(checked) =>
            props.onSaveDaySetting({
              date: dateKey,
              isClosed: !checked,
              isOpen: checked ? (props.daySetting?.isOpen ?? defaultOpen) : false,
            })
          }
        />
      </div>
      <div className="admin-toggle-row">
        <span>예약 오픈</span>
        <AdminSwitch
          label="예약 오픈"
          checked={isClinicDay && isOpen}
          disableMotion={props.disableSwitchMotion}
          onChange={(checked) => props.onSaveDaySetting({ date: dateKey, isClosed: checked ? false : !isClinicDay, isOpen: checked })}
        />
      </div>
    </aside>
  );
}

function AdminMobileCalendarSheet(props: {
  selectedDate: Date;
  viewDate: Date;
  openDays: number;
  daySettings: DaySetting[];
  daySetting?: DaySetting;
  disableSwitchMotion?: boolean;
  onClose: () => void;
  onSelectDate: (date: Date) => void;
  onMoveMonth: (offset: number) => void;
  onSaveDaySetting: (setting: DaySetting) => void;
}) {
  return (
    <motion.div
      className="admin-mobile-calendar-dim"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={confirmSheetFade}
      onClick={props.onClose}
    >
      <motion.div
        className="admin-mobile-calendar-sheet"
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={spring}
        onClick={(event) => event.stopPropagation()}
      >
        <AdminCalendarPanel {...props} />
      </motion.div>
    </motion.div>
  );
}

function AdminSettingsPanel(props: {
  clinicSettings: ClinicSettings;
  slots: Slot[];
  treatmentOptions: TreatmentOption[];
  waitRules: WaitRule[];
  onSaveClinic: (settings: ClinicSettings) => void;
  onSaveWaitInterval: (minutes: number) => void | Promise<void>;
  onSaveTreatments: (options: TreatmentOption[]) => void;
}) {
  const [clinicDraft, setClinicDraft] = useState(props.clinicSettings);
  const [waitInterval, setWaitInterval] = useState(getWaitInterval(props.waitRules));
  const [isClinicEditOpen, setIsClinicEditOpen] = useState(false);
  const [isTreatmentAddOpen, setIsTreatmentAddOpen] = useState(false);
  const waitIntervalRef = useRef(waitInterval);
  const waitSaveQueueRef = useRef(Promise.resolve());
  const pendingWaitSavesRef = useRef(0);
  const hasLocalWaitIntervalRef = useRef(false);

  useEffect(() => setClinicDraft(props.clinicSettings), [props.clinicSettings]);
  useEffect(() => {
    if (pendingWaitSavesRef.current > 0) return;
    const nextInterval = getWaitInterval(props.waitRules);
    if (hasLocalWaitIntervalRef.current && nextInterval !== waitIntervalRef.current) return;
    if (nextInterval === waitIntervalRef.current) hasLocalWaitIntervalRef.current = false;
    waitIntervalRef.current = nextInterval;
    setWaitInterval(nextInterval);
  }, [props.waitRules]);

  const visibleTreatments = props.treatmentOptions.filter((option) => option.isOpen);

  const updateWaitInterval = (step: number) => {
    const next = Math.max(0, waitIntervalRef.current + step);
    if (next === waitIntervalRef.current) return;

    waitIntervalRef.current = next;
    hasLocalWaitIntervalRef.current = true;
    setWaitInterval(next);
    pendingWaitSavesRef.current += 1;
    waitSaveQueueRef.current = waitSaveQueueRef.current
      .catch(() => undefined)
      .then(() => Promise.resolve(props.onSaveWaitInterval(next)))
      .catch(() => undefined)
      .finally(() => {
        pendingWaitSavesRef.current = Math.max(0, pendingWaitSavesRef.current - 1);
      });
  };

  return (
    <section className="admin-settings">
      <h1>설정</h1>
      <div className="admin-settings-stack">
        <article className="admin-setting-card">
          <h2>병원 정보</h2>
          <AdminSettingValueRow label="병원 이름" value={props.clinicSettings.name} action={<AdminEditChip onClick={() => setIsClinicEditOpen(true)} />} />
          <AdminSettingValueRow label="전화번호" value={props.clinicSettings.phone} action={<AdminEditChip onClick={() => setIsClinicEditOpen(true)} />} />
        </article>
        <article className="admin-setting-card">
          <h2>예약 가능일</h2>
          <AdminSettingValueRow
            label="오늘로부터"
            action={
              <AdminStepper
                value={`${props.clinicSettings.openDays}일 후까지`}
                onDecrease={() => props.onSaveClinic({ ...props.clinicSettings, openDays: Math.max(1, props.clinicSettings.openDays - 1) })}
                onIncrease={() => props.onSaveClinic({ ...props.clinicSettings, openDays: props.clinicSettings.openDays + 1 })}
              />
            }
          />
        </article>
        <article className="admin-setting-card">
          <h2>예약 시간</h2>
          <AdminSettingValueRow
            label="순번 별 예상 대기 시간"
            action={
              <AdminStepper
                value={`${waitInterval}분`}
                onDecrease={() => updateWaitInterval(-1)}
                onIncrease={() => updateWaitInterval(1)}
              />
            }
          />
        </article>
        <article className="admin-setting-card">
          <header>
            <h2>진료 과목</h2>
            <TapButton className="admin-add-text-button" onClick={() => setIsTreatmentAddOpen(true)}>
              <img className="svg-icon" src={adminPlusIcon} alt="" />
              추가
            </TapButton>
          </header>
          <div className="admin-chip-list">
            {visibleTreatments.map((option) => (
              <TapButton
                className="admin-chip"
                key={option.id}
                onClick={() => props.onSaveTreatments(props.treatmentOptions.map((item) => item.id === option.id ? { ...item, isOpen: false } : item))}
              >
                {option.label}
                <img className="svg-icon" src={adminChipCloseIcon} alt="" />
              </TapButton>
            ))}
          </div>
        </article>
      </div>
      <AnimatePresence>
        {isClinicEditOpen && (
          <AdminClinicEditModal
            initialSettings={clinicDraft}
            onClose={() => setIsClinicEditOpen(false)}
            onSave={(settings) => {
              setClinicDraft(settings);
              props.onSaveClinic(settings);
              setIsClinicEditOpen(false);
            }}
          />
        )}
        {isTreatmentAddOpen && (
          <AdminTreatmentAddModal
            onClose={() => setIsTreatmentAddOpen(false)}
            onSave={(label) => {
              props.onSaveTreatments([
                ...visibleTreatments,
                { id: makeTreatmentId(label), label, isOpen: true, sortOrder: visibleTreatments.length * 10 },
              ]);
              setIsTreatmentAddOpen(false);
            }}
          />
        )}
      </AnimatePresence>
    </section>
  );
}

function AdminSettingValueRow({ label, value, action }: { label: string; value?: string; action?: React.ReactNode }) {
  return (
    <div className="admin-setting-row">
      <span>{label}</span>
      <div>
        {value && <strong>{value}</strong>}
        {action}
      </div>
    </div>
  );
}

function AdminMobileLogoutIcon() {
  return (
    <svg className="svg-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path fillRule="evenodd" clipRule="evenodd" d="M19.2002 4C19.642 4 20.0002 4.35817 20.0002 4.8V19.2C20.0002 19.6418 19.642 20 19.2002 20H13.0002C12.4479 20 12.0002 20.4477 12.0002 21C12.0002 21.5523 12.4479 22 13.0002 22H19.2002C20.7466 22 22.0002 20.7464 22.0002 19.2V4.8C22.0002 3.2536 20.7466 2 19.2002 2H13.0002C12.4479 2 12.0002 2.44772 12.0002 3C12.0002 3.55228 12.4479 4 13.0002 4H19.2002Z" fill="#1A1C20" />
      <path fillRule="evenodd" clipRule="evenodd" d="M9.34406 5.95766C8.95393 5.56675 8.32076 5.56612 7.92985 5.95625L2.2936 11.5812C2.10563 11.7688 2 12.0235 2 12.2891C2 12.5546 2.10563 12.8093 2.2936 12.9969L7.92985 18.6219C8.32076 19.012 8.95393 19.0114 9.34406 18.6205C9.7342 18.2295 9.73356 17.5964 9.34265 17.2062L5.41763 13.2891H14.6213C15.1735 13.2891 15.6213 12.8413 15.6213 12.2891C15.6213 11.7368 15.1735 11.2891 14.6213 11.2891H5.41763L9.34265 7.37188C9.73356 6.98174 9.7342 6.34858 9.34406 5.95766Z" fill="#1A1C20" />
    </svg>
  );
}

function AdminEditChip({ onClick }: { onClick: () => void }) {
  return (
    <TapButton className="admin-edit-chip" onClick={onClick}>
      편집
    </TapButton>
  );
}

function AdminStepper({ value, onDecrease, onIncrease }: { value: string; onDecrease: () => void; onIncrease: () => void }) {
  return (
    <div className="admin-stepper">
      <TapButton onClick={onDecrease} aria-label="줄이기">
        <img className="svg-icon" src={adminMinusIcon} alt="" />
      </TapButton>
      <strong>{value}</strong>
      <TapButton onClick={onIncrease} aria-label="늘리기">
        <img className="svg-icon" src={adminPlusIcon} alt="" />
      </TapButton>
    </div>
  );
}

function AdminLoginScreen({ onLogin }: { onLogin: () => void }) {
  const [password, setPassword] = useState("");
  const [hasError, setHasError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submitPassword() {
    setIsSubmitting(true);
    const isValid = await verifyAdminPassword(password);
    setIsSubmitting(false);

    if (isValid) {
      onLogin();
      return;
    }

    setHasError(true);
  }

  return (
    <main className="admin-login-shell">
      <motion.section
        className="admin-login-card"
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={overlaySpring}
      >
        <div className="admin-login-logo">
          <span className="icon-18"><img className="svg-icon admin-hospital-icon" src={adminHospitalIcon} alt="" /></span>
          <strong>이목구비 김한의원</strong>
        </div>
        <h1>
          관리자 로그인
          <br />
          비밀번호를 입력해주세요
        </h1>
        <div className="admin-login-field">
          <input
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setHasError(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") void submitPassword();
            }}
            type="password"
            placeholder="비밀번호 입력"
            autoFocus
          />
          {hasError && <p>비밀번호가 틀렸어요</p>}
        </div>
        <TapButton className="admin-login-submit" disabled={isSubmitting} onClick={() => void submitPassword()}>
          {isSubmitting ? "확인 중" : "로그인"}
        </TapButton>
      </motion.section>
    </main>
  );
}

function AdminClinicEditModal({
  initialSettings,
  onClose,
  onSave,
}: {
  initialSettings: ClinicSettings;
  onClose: () => void;
  onSave: (settings: ClinicSettings) => void;
}) {
  const [draft, setDraft] = useState(initialSettings);

  return (
    <motion.div className="admin-modal-dim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={overlaySpring} onClick={onClose}>
      <motion.section className="admin-modal admin-edit-modal" initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} transition={overlaySpring} onClick={(event) => event.stopPropagation()}>
        <h1>병원 정보</h1>
        <label>
          <span>병원 이름</span>
          <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </label>
        <label>
          <span>전화번호</span>
          <input value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} />
        </label>
        <TapButton className="admin-primary-button" onClick={() => onSave(draft)}>저장하기</TapButton>
      </motion.section>
    </motion.div>
  );
}

function AdminTreatmentAddModal({ onClose, onSave }: { onClose: () => void; onSave: (label: string) => void }) {
  const [label, setLabel] = useState("");

  return (
    <motion.div className="admin-modal-dim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={overlaySpring} onClick={onClose}>
      <motion.section className="admin-modal admin-edit-modal" initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} transition={overlaySpring} onClick={(event) => event.stopPropagation()}>
        <h1>진료 과목 추가</h1>
        <label>
          <span>진료 과목</span>
          <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="예: 추나요법" autoFocus />
        </label>
        <TapButton className="admin-primary-button" disabled={!label.trim()} onClick={() => onSave(label.trim())}>추가하기</TapButton>
      </motion.section>
    </motion.div>
  );
}

function AdminSlotsEditModal({
  slots,
  onClose,
  onSave,
}: {
  slots: Slot[];
  onClose: () => void;
  onSave: (slots: Slot[]) => void;
}) {
  const [draftSlots, setDraftSlots] = useState(slots);

  return (
    <motion.div className="admin-modal-dim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={overlaySpring} onClick={onClose}>
      <motion.section className="admin-modal admin-edit-modal" initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} transition={overlaySpring} onClick={(event) => event.stopPropagation()}>
        <h1>예약 시간</h1>
        <div className="admin-slot-edit-list">
          {draftSlots.map((slot, index) => (
            <label key={slot.id}>
              <span>{Number(slot.time.split(":")[0]) < 13 ? "오전" : "오후"}</span>
              <input
                type="time"
                value={toTimeInputValue(slot.time)}
                onChange={(event) =>
                  setDraftSlots((items) =>
                    items.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, time: formatTimeInputValue(event.target.value) } : item,
                    ),
                  )
                }
              />
              <input
                type="checkbox"
                checked={!slot.closed}
                onChange={(event) =>
                  setDraftSlots((items) =>
                    items.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, closed: !event.target.checked } : item,
                    ),
                  )
                }
              />
            </label>
          ))}
        </div>
        <TapButton className="admin-primary-button" onClick={() => onSave(draftSlots)}>저장하기</TapButton>
      </motion.section>
    </motion.div>
  );
}

function AdminAddReservationModal(props: {
  selectedDate: Date;
  slot: Slot;
  bookings: Booking[];
  treatmentLabels: Treatment[];
  waitRules: WaitRule[];
  onClose: () => void;
  onCreate: (booking: Booking) => void;
}) {
  const [patientName, setPatientName] = useState("");
  const [treatment, setTreatment] = useState<Treatment>(props.treatmentLabels[0] ?? otherTreatmentLabel);
  const canCreate = patientName.trim().length > 0;
  const waitMinutes = getWaitMinutesForNextReservation(props.slot, props.selectedDate, props.bookings, props.waitRules);

  return (
    <motion.div className="admin-modal-dim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={overlaySpring} onClick={props.onClose}>
      <motion.section
        className="admin-modal admin-add-modal"
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        transition={overlaySpring}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="admin-add-modal-fields">
          <h1>진료 추가하기</h1>
          <div className="admin-add-modal-form">
            <label>
              <span>이름</span>
              <input value={patientName} onChange={(event) => setPatientName(event.target.value)} placeholder="이름 입력" autoFocus />
            </label>
            <section>
              <span>진료 과목</span>
              <div className="admin-treatment-segment">
                {props.treatmentLabels.map((label) => {
                  const selected = treatment === label;
                  return (
                    <TapButton className={selected ? "selected" : ""} key={label} onClick={() => setTreatment(label)}>
                      {label}
                      <img className="svg-icon" src={selected ? adminRadioSelectedIcon : adminRadioEmptyIcon} alt="" />
                    </TapButton>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
        <TapButton
          className="admin-primary-button"
          disabled={!canCreate}
          onClick={() =>
            props.onCreate({
              id: crypto.randomUUID(),
              patientName: patientName.trim(),
              date: toDateKey(props.selectedDate),
              time: props.slot.time,
              treatment,
              waitMinutes,
              status: "confirmed",
              createdAt: new Date().toISOString(),
            })
          }
        >
          추가하기
        </TapButton>
      </motion.section>
    </motion.div>
  );
}

function applyBookingsToSlots(slots: Slot[], selectedDate: Date, bookings: Booking[], forceClosed = false, now = new Date()) {
  const dateKey = toDateKey(selectedDate);
  const visibleSlots = getVisibleSlotsForDate(slots, selectedDate);

  return visibleSlots.map((slot) => {
    const confirmedCount = bookings.filter(
      (item) => item.status === "confirmed" && item.date === dateKey && item.time === slot.time,
    ).length;
    const availableSlot = withSlotAvailability(slot, confirmedCount);

    return {
      ...availableSlot,
      closed: forceClosed || slot.closed || availableSlot.remaining <= 0 || isPastSlotTime(selectedDate, slot.time, now),
    };
  });
}

function isPastSlotTime(date: Date, time: string, now = new Date()) {
  return getAppointmentDateTime({ date: toDateKey(date), time }).getTime() <= now.getTime();
}

function getClinicStatus(now: Date, slots: Slot[], daySettings: DaySetting[]) {
  const today = startOfDay(now);
  const todaySetting = getDaySetting(daySettings, today);

  if (today.getDay() === 0 || todaySetting?.isClosed) return "휴무일";

  const todaySlots = getVisibleSlotsForDate(slots, today)
    .filter((slot) => !slot.closed)
    .sort((a, b) => getAppointmentDateTime({ date: toDateKey(today), time: a.time }).getTime() - getAppointmentDateTime({ date: toDateKey(today), time: b.time }).getTime());

  const firstSlot = todaySlots[0];
  const lastSlot = todaySlots[todaySlots.length - 1];

  if (!firstSlot || !lastSlot) return "휴무일";

  const firstClinicTime = getAppointmentDateTime({ date: toDateKey(today), time: firstSlot.time });
  const lastClinicTime = getAppointmentDateTime({ date: toDateKey(today), time: lastSlot.time });
  const clinicEndsAt = new Date(lastClinicTime);
  clinicEndsAt.setMinutes(clinicEndsAt.getMinutes() + 45);

  if (now.getTime() < firstClinicTime.getTime()) return "진료 전";
  if (isClinicBreakTime(today, `${now.getHours()}:${now.getMinutes()}`)) return "휴게시간";
  if (now.getTime() <= clinicEndsAt.getTime()) return "진료중";
  return "진료 종료";
}

function getDefaultSlotSortOrder(slotId: string, fallbackIndex: number) {
  const initialIndex = initialSlots.findIndex((slot) => slot.id === slotId);
  if (initialIndex >= 0) return (initialIndex + 1) * 10;
  return (fallbackIndex + 1) * 10;
}

function makeWaitRulesForInterval(slots: Slot[], intervalMinutes: number): WaitRule[] {
  return slots.flatMap((slot) =>
    Array.from({ length: Math.max(1, slot.remaining) }, (_, index) => ({
      timeBlockId: slot.id,
      reservationOrder: index + 1,
      waitMinutes: (index + 1) * intervalMinutes,
    })),
  );
}

function toReservationRow(booking: Booking) {
  return {
    id: booking.id,
    patient_name: booking.patientName,
    appointment_date: booking.date,
    appointment_time: booking.time,
    treatment: normalizeTreatmentLabel(booking.treatment),
    wait_minutes: booking.waitMinutes,
    status: booking.status,
    cancel_reason: booking.cancelReason,
    owner_token_hash: booking.ownerTokenHash,
  };
}

function fromReservationRow(row: ReservationRow): Booking {
  return {
    id: row.id,
    patientName: row.patient_name,
    date: row.appointment_date,
    time: row.appointment_time,
    treatment: normalizeTreatmentLabel(row.treatment),
    waitMinutes: row.wait_minutes,
    status: row.status,
    cancelReason: row.cancel_reason ?? "",
    createdAt: row.created_at,
  };
}

function compareBookingsByCreatedAt(a: Booking, b: Booking) {
  const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
  const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
  return aTime - bTime || a.id.localeCompare(b.id);
}

function fromTimeBlockRow(row: TimeBlockRow): Slot {
  return {
    id: row.id,
    time: row.time_label,
    remaining: row.capacity,
    closed: !row.is_open || row.capacity <= 0,
    dayGroup: getDayGroupFromSlotId(row.id),
    validFrom: row.valid_from,
    validUntil: row.valid_until,
  };
}

function getDayGroupFromSlotId(id: string): Slot["dayGroup"] {
  if (id.startsWith("thursday-")) return "thursday";
  if (id.startsWith("saturday-")) return "saturday";
  if (id.startsWith("weekday-")) return "weekday";
  return undefined;
}

function fromWaitRuleRow(row: WaitRuleRow): WaitRule {
  return {
    timeBlockId: row.time_block_id,
    reservationOrder: row.reservation_order,
    waitMinutes: row.wait_minutes,
  };
}

function toWaitRuleRow(rule: WaitRule) {
  return {
    time_block_id: rule.timeBlockId,
    reservation_order: rule.reservationOrder,
    wait_minutes: rule.waitMinutes,
  };
}

function fromClinicSettingsRow(row: ClinicSettingsRow): ClinicSettings {
  return {
    name: row.clinic_name,
    status: "오늘 진료중",
    phone: row.phone,
    openDays: row.open_days,
  };
}

function fromDaySettingRow(row: DaySettingRow): DaySetting {
  return {
    date: row.target_date,
    isClosed: row.is_closed,
    isOpen: row.is_open,
  };
}

function fromTreatmentOptionRow(row: TreatmentOptionRow): TreatmentOption {
  return {
    id: row.id,
    label: normalizeTreatmentLabel(row.label),
    isOpen: row.is_open,
    sortOrder: row.sort_order,
  };
}

function normalizeTreatmentLabel(label: string) {
  return label === "없음" ? otherTreatmentLabel : label;
}

function getWaitMinutesForNextReservation(slot: Slot, selectedDate: Date, bookings: Booking[], waitRules: WaitRule[]) {
  const dateKey = toDateKey(selectedDate);
  const reservationOrder =
    bookings.filter((item) => item.status === "confirmed" && item.date === dateKey && item.time === slot.time).length + 1;
  const slotRule = waitRules.find((rule) => rule.timeBlockId === slot.id && rule.reservationOrder === reservationOrder);

  if (slotRule) return slotRule.waitMinutes;
  return reservationOrder * getFallbackWaitInterval(slot.id, waitRules);
}

function getReservationErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String((error as { message?: string })?.message || error || "");

  if (message.includes("BOOKING_SLOT_FULL")) return "선택한 시간이 마감됐어요. 다른 시간을 선택해주세요";
  if (message.includes("BOOKING_SLOT_UNAVAILABLE")) return "예약할 수 없는 시간이에요. 다른 시간을 선택해주세요";
  if (message.includes("환경변수")) return message;
  if (message.includes("schema cache") || message.includes("Could not find the table")) return "Supabase SQL을 먼저 실행해주세요";
  if (message.includes("row-level security") || message.includes("RLS")) return "Supabase RLS 설정을 확인해주세요";
  if (message.includes("reservations")) return "예약 테이블을 확인해주세요";
  if (message.includes("Failed to fetch")) return "Supabase 연결을 확인해주세요";

  return "예약 저장에 실패했어요";
}

function makeInitialStackFromUrl(): StackEntry[] {
  const url = new URL(window.location.href);
  if (url.searchParams.get("view") === "myBookings") {
    return [
      { id: 0, route: "date" },
      { id: 1, route: "myBookings" },
    ];
  }

  return [{ id: 0, route: "date" }];
}

function isMissingOptionalTableError(error: unknown) {
  const message = error instanceof Error ? error.message : String((error as { message?: string })?.message || error || "");
  return message.includes("schema cache") || message.includes("Could not find the table");
}

function isMissingOwnerTokenColumnError(error: unknown) {
  const message = error instanceof Error ? error.message : String((error as { message?: string })?.message || error || "");
  return message.includes("owner_token_hash") && (message.includes("schema cache") || message.includes("Could not find"));
}

function makeCalendarDays(date: Date) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const days: (Date | null)[] = Array.from({ length: first.getDay() }, () => null);
  for (let day = 1; day <= last.getDate(); day += 1) {
    days.push(new Date(date.getFullYear(), date.getMonth(), day));
  }
  while (days.length % 7 !== 0) days.push(null);
  return days;
}

function loadActiveBooking() {
  try {
    const raw = window.localStorage.getItem(activeBookingStorageKey);
    if (!raw) return null;

    const booking = JSON.parse(raw) as Booking;
    if (!isValidStoredBooking(booking) || !isVisibleStoredBooking(booking)) {
      clearActiveBooking();
      return null;
    }

    return { ...booking, treatment: normalizeTreatmentLabel(booking.treatment) };
  } catch {
    clearActiveBooking();
    return null;
  }
}

function loadStoredBookings() {
  const bookings: Booking[] = [];

  try {
    const rawBookings = window.localStorage.getItem(storedBookingsStorageKey);
    if (rawBookings) {
      const parsed = JSON.parse(rawBookings);
      if (Array.isArray(parsed)) {
        bookings.push(...parsed.filter(isValidStoredBooking).map(normalizeStoredBooking));
      }
    }

    const legacyBooking = loadActiveBooking();
    if (legacyBooking) bookings.push(legacyBooking);
  } catch {
    window.localStorage.removeItem(storedBookingsStorageKey);
  }

  const deduped = dedupeBookings(bookings).filter(isVisibleStoredBooking);
  window.localStorage.setItem(storedBookingsStorageKey, JSON.stringify(deduped));
  clearActiveBooking();
  return deduped;
}

function saveStoredBooking(booking: Booking) {
  const nextBookings = dedupeBookings([normalizeStoredBooking(booking), ...loadStoredBookings()]).filter(isVisibleStoredBooking);
  window.localStorage.setItem(storedBookingsStorageKey, JSON.stringify(nextBookings));
  return nextBookings;
}

function updateStoredBooking(id: string, updates: Partial<Booking>) {
  const nextBookings = loadStoredBookings()
    .map((booking) => (booking.id === id ? normalizeStoredBooking({ ...booking, ...updates }) : booking))
    .filter(isVisibleStoredBooking);
  window.localStorage.setItem(storedBookingsStorageKey, JSON.stringify(nextBookings));
  return nextBookings;
}

function removeStoredBooking(id: string) {
  const nextBookings = loadStoredBookings().filter((booking) => booking.id !== id);
  window.localStorage.setItem(storedBookingsStorageKey, JSON.stringify(nextBookings));
  return nextBookings;
}

function normalizeStoredBooking(booking: Booking) {
  return { ...booking, treatment: normalizeTreatmentLabel(booking.treatment) };
}

function dedupeBookings(bookings: Booking[]) {
  const seen = new Set<string>();
  return bookings.filter((booking) => {
    if (seen.has(booking.id)) return false;
    seen.add(booking.id);
    return true;
  });
}

function saveActiveBooking(booking: Booking) {
  window.localStorage.setItem(activeBookingStorageKey, JSON.stringify(booking));
}

function clearActiveBooking() {
  window.localStorage.removeItem(activeBookingStorageKey);
}

function loadStoredPatientName() {
  return window.localStorage.getItem(storedPatientNameStorageKey) ?? "";
}

function saveStoredPatientName(name: string) {
  const normalizedName = name.trim();
  if (normalizedName) {
    window.localStorage.setItem(storedPatientNameStorageKey, normalizedName);
    return;
  }

  window.localStorage.removeItem(storedPatientNameStorageKey);
}

function isClinicNoticeExpired(now = new Date()) {
  const koreanDate = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
  return koreanDate > clinicNoticeEndDateKey;
}

function getClinicNoticeExposureCount() {
  const stored = window.localStorage.getItem(clinicNoticeSeenStorageKey);
  // The earlier boolean flag represents one exposure, not an explicit dismissal.
  if (stored === "true") return 1;
  const count = Number(stored);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

function shouldShowClinicNotice() {
  if (isClinicNoticeExpired()) return false;
  try {
    return window.localStorage.getItem(clinicNoticeDismissedStorageKey) !== "true"
      && getClinicNoticeExposureCount() < clinicNoticeExposureCap;
  } catch {
    return true;
  }
}

function recordNoticeExposure(kind: "clinic" | "chuseok" | null) {
  if (kind === "chuseok") return saveChuseokNudgeSeen();
  if (kind !== "clinic") return;
  try {
    window.localStorage.setItem(clinicNoticeSeenStorageKey,
      String(Math.min(clinicNoticeExposureCap, getClinicNoticeExposureCount() + 1)));
  } catch {
    // The banner remains usable when browser storage is unavailable.
  }
}

function saveNoticeSeen(kind: "clinic" | "chuseok" | null) {
  if (kind === "chuseok") return saveChuseokNudgeSeen();
  if (kind !== "clinic") return;
  try {
    window.localStorage.setItem(clinicNoticeDismissedStorageKey, "true");
  } catch {
    // Dismissal still works for the current session when storage is unavailable.
  }
}

function shouldShowChuseokNudge() {
  try {
    if (toDateKey(getToday()) > chuseokNudgeEndDateKey) return false;
    return window.localStorage.getItem(chuseokNudgeSeenStorageKey) !== "true";
  } catch {
    return false;
  }
}

function isChuseokNudgeTestMode() {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get("chuseokTest") === "1";
  } catch {
    return false;
  }
}

function isChuseokMockBookingTestMode() {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get("mockBooking") === "1";
  } catch {
    return false;
  }
}

function withChuseokMockBooking(bookings: Booking[]) {
  if (!isChuseokMockBookingTestMode()) return bookings;

  const mockDate = getToday();
  mockDate.setDate(mockDate.getDate() + 2);
  const mockBooking: Booking = {
    id: "test-chuseok-booking-1",
    patientName: "김정욱",
    date: toDateKey(mockDate),
    time: "16:30",
    treatment: "침구치료",
    waitMinutes: 2,
    status: "confirmed",
    createdAt: new Date().toISOString(),
    ownerToken: "test-owner-token",
    ownerTokenHash: "test-owner-token-hash",
  };

  return dedupeBookings([mockBooking, ...bookings]).filter(isVisibleStoredBooking);
}

function saveChuseokNudgeSeen() {
  try {
    window.localStorage.setItem(chuseokNudgeSeenStorageKey, "true");
  } catch {
    // Ignore storage failures; the notice can still be dismissed for the current session.
  }
}

function isInstalledAppMode() {
  const standaloneNavigator = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia("(display-mode: standalone)").matches || standaloneNavigator.standalone === true;
}

function isLocalDevelopmentHost() {
  return ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
}

function canUsePushUiMode() {
  return isInstalledAppMode() || isLocalDevelopmentHost();
}

function canUsePushReminders() {
  return Boolean(
    "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      window.isSecureContext,
  );
}

async function getVapidPublicKey() {
  if (cachedVapidPublicKey) return cachedVapidPublicKey;

  if (!vapidPublicKeyRequest) {
    vapidPublicKeyRequest = fetch("/api/push-public-key")
      .then(async (response) => {
        if (!response.ok) return "";
        const result = (await response.json()) as { publicKey?: unknown };
        const publicKey = typeof result.publicKey === "string" ? result.publicKey.trim() : "";
        cachedVapidPublicKey = publicKey;
        return publicKey;
      })
      .catch(() => "")
      .finally(() => {
        vapidPublicKeyRequest = null;
      });
  }

  return vapidPublicKeyRequest;
}

async function getExistingPushSubscription() {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return registration?.pushManager.getSubscription() ?? null;
}

async function ensurePushSubscription() {
  const publicKey = await getVapidPublicKey();
  if (!publicKey) throw new Error("Missing VAPID public key");

  const registration = await navigator.serviceWorker.register("/service-worker.js");
  const readyRegistration = await navigator.serviceWorker.ready;
  return (
    (await readyRegistration.pushManager.getSubscription()) ??
    (await readyRegistration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    }))
  );
}

function getPushReminderEligibleBookings(bookings: Booking[]) {
  return dedupeBookings(bookings).filter(
    (booking) => booking.status === "confirmed" && !isBookingDatePassed(booking) && Boolean(booking.ownerToken),
  );
}

function hasSavedPushReminderBooking(bookings: Booking[]) {
  const reminderBookingIds = loadPushReminderReservationIds();
  return getPushReminderEligibleBookings(bookings).some((booking) => reminderBookingIds.has(booking.id));
}

async function registerPushReminderBookings(bookings: Booking[]) {
  const eligibleBookings = getPushReminderEligibleBookings(bookings);
  if (!eligibleBookings.length) throw new Error("No eligible push reminder bookings");

  const registered = await syncPushReminderSubscriptions(eligibleBookings);
  if (registered < eligibleBookings.length) {
    throw new Error(`Push subscription partially registered: ${registered}/${eligibleBookings.length}`);
  }

  eligibleBookings.forEach((booking) => savePushReminderReservationId(booking.id));
  return registered;
}

async function syncPushReminderSubscriptions(bookings: Booking[]) {
  if (!canUsePushReminders() || Notification.permission !== "granted") return 0;

  const reservations = getPushReminderEligibleBookings(bookings)
    .map((booking) => ({
      id: booking.id,
      ownerToken: booking.ownerToken as string,
    }));

  if (!reservations.length) return 0;

  const subscription = await ensurePushSubscription();

  const response = await fetch("/api/push-subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      deviceId: getOrCreatePushDeviceId(),
      subscription: subscription.toJSON(),
      reservations,
    }),
  });

  if (!response.ok) throw new Error("Push subscription failed");
  const result = (await response.json()) as { registered?: number };
  return result.registered ?? 0;
}

async function sendPushReminderTest(bookings: Booking[]) {
  if (!canUsePushReminders() || Notification.permission !== "granted") {
    throw new Error("Push reminders unavailable");
  }

  const reservations = getPushReminderEligibleBookings(bookings)
    .map((booking) => ({
      id: booking.id,
      ownerToken: booking.ownerToken as string,
    }));

  if (!reservations.length) throw new Error("No eligible push reminder bookings");

  const subscription = await ensurePushSubscription();
  const response = await fetch("/api/push-test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      subscription: subscription.toJSON(),
      reservations,
    }),
  });

  if (!response.ok) throw new Error("Push test failed");
  const result = (await response.json()) as { sent?: number };
  if ((result.sent ?? 0) < 1) throw new Error("Push test not sent");
}

async function disablePushReminderSubscription() {
  const subscription = await getExistingPushSubscription();
  if (!subscription) return;

  await fetch("/api/push-unsubscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      deviceId: getOrCreatePushDeviceId(),
      subscription: subscription.toJSON(),
      endpoint: subscription.endpoint,
    }),
  }).catch((error) => {
    console.error("Failed to deactivate push subscription remotely", error);
  });

  await subscription.unsubscribe();
}

function getOrCreatePushDeviceId() {
  const savedDeviceId = window.localStorage.getItem(pushDeviceIdStorageKey);
  if (savedDeviceId) return savedDeviceId;

  const nextDeviceId = crypto.randomUUID();
  window.localStorage.setItem(pushDeviceIdStorageKey, nextDeviceId);
  return nextDeviceId;
}

function loadPushReminderEnabled() {
  return window.localStorage.getItem(pushReminderEnabledStorageKey) === "true";
}

function savePushReminderEnabled(enabled: boolean) {
  if (enabled) {
    window.localStorage.setItem(pushReminderEnabledStorageKey, "true");
    return;
  }

  window.localStorage.removeItem(pushReminderEnabledStorageKey);
}

function loadPushReminderReservationIds() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(pushReminderReservationIdsStorageKey) || "[]");
    if (!Array.isArray(parsed)) return new Set<string>();
    return new Set(parsed.filter((id): id is string => typeof id === "string"));
  } catch {
    window.localStorage.removeItem(pushReminderReservationIdsStorageKey);
    return new Set<string>();
  }
}

function savePushReminderReservationId(id: string) {
  const ids = loadPushReminderReservationIds();
  ids.add(id);
  window.localStorage.setItem(pushReminderReservationIdsStorageKey, JSON.stringify([...ids]));
}

function clearPushReminderReservationIds() {
  window.localStorage.removeItem(pushReminderReservationIdsStorageKey);
}

function delay(durationMs: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, durationMs);
  });
}

function createReservationOwnerToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

async function hashReservationOwnerToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return bytesToBase64Url(new Uint8Array(digest));
}

function urlBase64ToUint8Array(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = `${value}${padding}`.replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let index = 0; index < rawData.length; index += 1) {
    outputArray[index] = rawData.charCodeAt(index);
  }

  return outputArray;
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function normalizePatientNameForDuplicate(name: string) {
  return name.trim().toLocaleLowerCase();
}

function isStoredAdminSessionValid() {
  const rawSession = window.localStorage.getItem(ADMIN_SESSION_KEY);

  if (!rawSession) {
    const legacySession = window.sessionStorage.getItem(ADMIN_SESSION_KEY) === "true";
    if (legacySession) {
      saveAdminSession();
      return true;
    }

    return false;
  }

  try {
    const session = JSON.parse(rawSession) as { expiresAt?: number };
    if (!session.expiresAt || session.expiresAt <= Date.now()) {
      clearAdminSession();
      return false;
    }

    return true;
  } catch {
    clearAdminSession();
    return false;
  }
}

function saveAdminSession() {
  window.localStorage.setItem(
    ADMIN_SESSION_KEY,
    JSON.stringify({ expiresAt: Date.now() + ADMIN_SESSION_DURATION_MS }),
  );
  window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
}

function clearAdminSession() {
  window.localStorage.removeItem(ADMIN_SESSION_KEY);
  window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
}

function isMobileAdminViewport() {
  return window.matchMedia("(max-width: 760px)").matches;
}

function isValidStoredBooking(booking: Partial<Booking>) {
  return Boolean(
    booking.id &&
      booking.patientName &&
      booking.date &&
      booking.time &&
      booking.treatment &&
      (booking.status === "confirmed" || booking.status === "cancelled"),
  );
}

function isUpcomingBooking(booking: Booking) {
  return booking.status === "confirmed" && !isBookingDatePassed(booking);
}

function isScheduledStoredBooking(booking: Booking) {
  return !isBookingDatePassed(booking);
}

function isPastStoredBooking(booking: Booking) {
  return isBookingDatePassed(booking);
}

function isVisibleStoredBooking(booking: Booking) {
  const appointmentTime = startOfDay(getAppointmentDateTime(booking)).getTime();
  const historyStartsAt = Date.now() - 30 * 24 * 60 * 60 * 1000;
  return isUpcomingBooking(booking) || appointmentTime >= historyStartsAt;
}

function isBookingDatePassed(booking: Booking) {
  return getAppointmentDateTime(booking).getTime() <= getCurrentMinute().getTime();
}

function getTreatmentIllustrations(treatment: Treatment): TreatmentIllustration[] {
  const illustrations: TreatmentIllustration[] = [];
  if (treatment.includes("침")) illustrations.push({ type: "acupuncture", src: treatmentAcupunctureIllustration });
  if (treatment.includes("한약")) illustrations.push({ type: "herbal", src: treatmentHerbalIllustration });
  return illustrations;
}

function isSameDayBooking(booking: Pick<Booking, "date">) {
  return sameDay(parseBookingDate(booking.date), getCurrentMinute());
}

function compareBookingsByAppointmentTime(a: Booking, b: Booking) {
  return getAppointmentDateTime(a).getTime() - getAppointmentDateTime(b).getTime();
}

function getAppointmentDateTime(booking: Pick<Booking, "date" | "time">) {
  const date = parseBookingDate(booking.date);
  const [hours, minutes] = booking.time.split(":").map(Number);
  date.setHours(hours, minutes || 0, 0, 0);
  return date;
}

function parseBookingDate(dateValue: string) {
  const [year, month, day] = dateValue.split("-").map(Number);
  if (year && month && day) return new Date(year, month - 1, day);

  const fallback = new Date(dateValue);
  return new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate());
}

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getSlotIdByTime(time: string, date = getToday()) {
  return getVisibleSlotsForDate(initialSlots, date).find((slot) => slot.time === time)?.id ?? defaultSlotId;
}

function formatMonthDayWeek(date: Date) {
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  return `${date.getMonth() + 1}월 ${date.getDate()}일 (${weekdays[date.getDay()]})`;
}

function formatHomeClinicName(name: string) {
  return name.replace(/^이목구비\s+/, "");
}

function formatShortDate(date: Date) {
  return formatMonthDayWeek(date);
}

function getEmptySlotSectionMessage(date: Date, title: string) {
  const weekdays = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];
  return `${weekdays[date.getDay()]}은 ${title} 진료가 없어요`;
}

function getRelativeDateLabel(date: Date) {
  const base = getToday();
  const tomorrow = new Date(base);
  tomorrow.setDate(base.getDate() + 1);

  if (sameDay(date, base)) return "오늘";
  if (sameDay(date, tomorrow)) return "내일";
  return "";
}

function isSelectableBookingDate(date: Date, openDays: number) {
  const today = getToday();
  const lastOpenDate = new Date(today);
  lastOpenDate.setDate(today.getDate() + Math.max(1, openDays) - 1);
  const time = startOfDay(date).getTime();
  return time >= today.getTime() && time <= lastOpenDate.getTime();
}

function isDefaultOpenBookingDate(date: Date, openDays: number) {
  return isSelectableBookingDate(date, openDays) && isDefaultClinicDay(date);
}

function isDefaultClinicDay(date: Date) {
  return date.getDay() !== 0;
}

function toPhoneHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

function getWaitInterval(waitRules: WaitRule[]) {
  const intervals = initialSlots
    .map((slot) => getWaitIntervalForSlot(slot.id, waitRules))
    .filter((interval) => interval > 0);

  return getMostCommonWaitInterval(intervals) || getFirstWaitInterval(waitRules) || 15;
}

function getFallbackWaitInterval(slotId: string, waitRules: WaitRule[]) {
  return getWaitIntervalForSlot(slotId, waitRules) || getFirstWaitInterval(waitRules) || 15;
}

function getWaitIntervalForSlot(slotId: string, waitRules: WaitRule[]) {
  const rulesForSlot = waitRules
    .filter((rule) => rule.timeBlockId === slotId)
    .sort((a, b) => a.reservationOrder - b.reservationOrder);
  const firstRule = rulesForSlot.find((rule) => rule.reservationOrder === 1);
  const secondRule = rulesForSlot.find((rule) => rule.reservationOrder === 2);
  const intervalFromDifference = firstRule && secondRule ? secondRule.waitMinutes - firstRule.waitMinutes : 0;

  if (intervalFromDifference > 0) return intervalFromDifference;
  if (firstRule && firstRule.waitMinutes > 0) return firstRule.waitMinutes;
  if (secondRule && secondRule.waitMinutes > 0) return secondRule.waitMinutes;
  return 0;
}

function getFirstWaitInterval(waitRules: WaitRule[]) {
  const rulesBySlot = new Map<string, WaitRule[]>();

  waitRules.forEach((rule) => {
    const nextRules = rulesBySlot.get(rule.timeBlockId) ?? [];
    nextRules.push(rule);
    rulesBySlot.set(rule.timeBlockId, nextRules);
  });

  for (const [slotId] of rulesBySlot) {
    const interval = getWaitIntervalForSlot(slotId, waitRules);
    if (interval > 0) return interval;
  }

  return 0;
}

function getMostCommonWaitInterval(intervals: number[]) {
  const counts = new Map<number, number>();

  intervals.forEach((interval) => {
    counts.set(interval, (counts.get(interval) ?? 0) + 1);
  });

  let selectedInterval = 0;
  let selectedCount = 0;

  counts.forEach((count, interval) => {
    if (count > selectedCount) {
      selectedInterval = interval;
      selectedCount = count;
      return;
    }

    if (count === selectedCount && interval < selectedInterval) {
      selectedInterval = interval;
    }
  });

  return selectedInterval;
}

async function verifyAdminPassword(password: string) {
  const normalizedPassword = password.trim();
  if (import.meta.env.DEV) {
    const devPassword = import.meta.env.VITE_DEV_ADMIN_PASSWORD;
    return typeof devPassword === "string" && devPassword.length > 0 && normalizedPassword === devPassword;
  }

  try {
    const response = await fetch("/api/admin-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: normalizedPassword }),
    });

    if (!response.ok) return false;
    const result = await response.json();
    return result.ok === true;
  } catch (error) {
    console.error("Failed to verify admin password", error);
    return false;
  }
}

function makeTreatmentId(label: string) {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || crypto.randomUUID();
}

function getDaySetting(daySettings: DaySetting[], date: Date) {
  const dateKey = toDateKey(date);
  return daySettings.find((setting) => setting.date === dateKey);
}

function isAdminOpenDate(date: Date, openDays: number, daySettings: DaySetting[]) {
  const daySetting = getDaySetting(daySettings, date);
  if (daySetting?.isClosed) return false;
  return daySetting?.isOpen ?? isDefaultOpenBookingDate(date, openDays);
}

function isMobileOpenDate(date: Date, openDays: number, daySettings: DaySetting[], slots: Slot[], now: Date) {
  return isAdminOpenDate(date, openDays, daySettings) && hasFutureBookableSlot(date, slots, now);
}

function getAdminCalendarDayStatus(date: Date, openDays: number, daySettings: DaySetting[]) {
  const daySetting = getDaySetting(daySettings, date);
  const defaultClinicDay = isDefaultClinicDay(date);
  const isClinicDay = daySetting ? !daySetting.isClosed : defaultClinicDay;

  if (!isClinicDay) return "closed";
  if (daySetting?.isOpen) return "open";
  if (daySetting?.isOpen === false) return "unopened";
  if (!isSelectableBookingDate(date, openDays)) return "unopened";
  return "open";
}

function getMobileCalendarDayStatus(date: Date, openDays: number, daySettings: DaySetting[], slots: Slot[], now: Date) {
  const dayStatus = getAdminCalendarDayStatus(date, openDays, daySettings);
  if (dayStatus !== "open") return dayStatus;
  return hasFutureBookableSlot(date, slots, now) ? "open" : "unopened";
}

function isMobileFullyBookedDate(date: Date, openDays: number, daySettings: DaySetting[], slots: Slot[], now: Date) {
  if (isBeforeToday(date, now)) return false;
  if (getAdminCalendarDayStatus(date, openDays, daySettings) !== "open") return false;
  return !hasFutureBookableSlot(date, slots, now);
}

function hasFutureBookableSlot(date: Date, slots: Slot[], now: Date) {
  return getVisibleSlotsForDate(slots, date).some((slot) => !slot.closed && !isPastSlotTime(date, slot.time, now));
}

function isPastCalendarDate(date: Date, slots: Slot[], now: Date) {
  const dateStart = startOfDay(date).getTime();
  const todayStart = startOfDay(now).getTime();

  if (dateStart < todayStart) return true;
  if (dateStart > todayStart) return false;

  const openSlots = getVisibleSlotsForDate(slots, date).filter((slot) => !slot.closed);
  return openSlots.length > 0 && openSlots.every((slot) => isPastSlotTime(date, slot.time, now));
}

function isBeforeToday(date: Date, now: Date) {
  return startOfDay(date).getTime() < startOfDay(now).getTime();
}

function findNextMobileOpenDate(openDays: number, daySettings: DaySetting[], slots: Slot[], now: Date) {
  const today = getToday();
  const totalDays = Math.max(1, openDays);

  for (let offset = 0; offset < totalDays; offset += 1) {
    const date = new Date(today);
    date.setDate(today.getDate() + offset);
    if (isMobileOpenDate(date, openDays, daySettings, slots, now)) return date;
  }

  return null;
}

function findAdjacentMobileOpenDate(
  selectedDate: Date,
  direction: -1 | 1,
  openDays: number,
  daySettings: DaySetting[],
  slots: Slot[],
  now: Date,
) {
  const baseDate = startOfDay(selectedDate);
  const today = getToday();
  const lastDefaultOpenDate = new Date(today);
  lastDefaultOpenDate.setDate(today.getDate() + Math.max(1, openDays) - 1);
  const searchLimit = Math.max(31, openDays + 31);

  for (let offset = 1; offset <= searchLimit; offset += 1) {
    const date = new Date(baseDate);
    date.setDate(baseDate.getDate() + direction * offset);

    if (direction < 0 && startOfDay(date).getTime() < today.getTime()) return null;
    if (direction > 0 && startOfDay(date).getTime() > lastDefaultOpenDate.getTime() && !getDaySetting(daySettings, date)?.isOpen) continue;
    if (isMobileOpenDate(date, openDays, daySettings, slots, now)) return date;
  }

  return null;
}

function toTimeInputValue(time: string) {
  const [hours, minutes = "00"] = time.split(":");
  return `${hours.padStart(2, "0")}:${minutes.padStart(2, "0")}`;
}

function formatTimeInputValue(time: string) {
  const [hours, minutes = "00"] = time.split(":");
  return `${Number(hours)}:${minutes.padStart(2, "0")}`;
}

function getToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function getCurrentMinute() {
  const now = new Date();
  now.setSeconds(0, 0);
  return now;
}

function isPastDate(date: Date) {
  return startOfDay(date).getTime() < getToday().getTime();
}

function isSaturday(date: Date) {
  return date.getDay() === 6;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

const isAdminRoute = window.location.pathname.startsWith("/admin");
document.documentElement.classList.toggle("admin-page", isAdminRoute);
document.body.classList.toggle("admin-page", isAdminRoute);

createRoot(document.getElementById("root")!).render(isAdminRoute ? <AdminApp /> : <App />);
