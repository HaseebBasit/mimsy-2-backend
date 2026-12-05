const LiveBooking = require("../models/LiveBooking");

const GMT8_OFFSET_MS = 8 * 60 * 60 * 1000;
const MIN_LEAD_TIME_MS = 60 * 60 * 1000; // book at least 1 hour ahead
const MAX_AHEAD_MS = 180 * 24 * 60 * 60 * 1000; // ~6 months
const ACTIVE_BOOKING_STATUSES = ["pending_verification", "confirmed", "upcoming"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** "02:00 PM" (or the first such time in a range label) → minutes after midnight. */
function parseTimeLabel(label) {
  const match = String(label || "").match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) return null;
  const hour = Number(match[1]);
  const mins = Number(match[2]);
  if (hour < 1 || hour > 12 || mins > 59) return null;
  return ((hour % 12) + (match[3].toUpperCase() === "PM" ? 12 : 0)) * 60 + mins;
}

/** "Monday, Dec 21, 2026" / "Dec 21, 2026" → { year, monthIndex, day }. */
function parseDateLabel(label) {
  const match = String(label || "").match(/\b([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (!match) return null;
  const monthIndex = MONTHS.indexOf(match[1].toLowerCase());
  const day = Number(match[2]);
  const year = Number(match[3]);
  if (monthIndex < 0) return null;
  const check = new Date(Date.UTC(year, monthIndex, day));
  if (check.getUTCMonth() !== monthIndex || check.getUTCDate() !== day) return null;
  return { year, monthIndex, day };
}

/**
 * Checks a requested live session against the studio schedule and existing
 * bookings. The date is the instructor's (GMT+8) calendar date and the time is
 * the GMT+8 slot start, matching how availability is published.
 *
 * Returns { ok: true, slotStartAt } or { ok: false, status, message }.
 */
async function validateRequestedSlot({ settings, dateStr, timeSlotGMT8, now = Date.now() }) {
  if (settings?.vacationMode || settings?.acceptingBookings === false) {
    return { ok: false, status: 409, message: "Live sessions are paused right now. Please check back soon." };
  }

  const date = parseDateLabel(dateStr);
  const startMins = parseTimeLabel(timeSlotGMT8);
  if (!date || startMins === null) {
    return { ok: false, status: 400, message: "Please choose a valid date and time slot." };
  }

  const slotStartAt = new Date(
    Date.UTC(date.year, date.monthIndex, date.day, 0, startMins) - GMT8_OFFSET_MS
  );
  if (slotStartAt.getTime() < now + MIN_LEAD_TIME_MS) {
    return { ok: false, status: 400, message: "That time slot has already passed. Please pick a later slot." };
  }
  if (slotStartAt.getTime() > now + MAX_AHEAD_MS) {
    return { ok: false, status: 400, message: "Please pick a slot within the next six months." };
  }

  const weekday = WEEKDAYS[new Date(Date.UTC(date.year, date.monthIndex, date.day)).getUTCDay()];
  const dayConfig = (settings?.weeklyAvailability || []).find(
    (d) => String(d.day || "").slice(0, 3).toLowerCase() === weekday
  );
  const offered =
    dayConfig?.enabled &&
    (dayConfig.slotsGMT8 || []).some((slot) => parseTimeLabel(slot) === startMins);
  if (!offered) {
    return { ok: false, status: 400, message: "That time slot isn't offered. Please pick one from the calendar." };
  }

  const clash = await LiveBooking.exists({
    slotStartAt,
    status: { $in: ACTIVE_BOOKING_STATUSES },
  });
  if (clash) {
    return { ok: false, status: 409, message: "Sorry, that slot was just booked. Please choose another time." };
  }

  return { ok: true, slotStartAt };
}

module.exports = {
  parseTimeLabel,
  parseDateLabel,
  validateRequestedSlot,
  ACTIVE_BOOKING_STATUSES,
};
