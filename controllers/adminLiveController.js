const { cleanPlaceholder } = require("../utils/placeholders");
const InstructorSettings = require("../models/InstructorSettings");
const LiveBooking = require("../models/LiveBooking");
const {
  notifyLiveSessionConfirmed,
  notifyMeetingLink,
} = require("../utils/studentEmails");

const ALL_WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

async function getOrCreateSettings() {
  let settings = await InstructorSettings.findOne({ key: "default" });
  if (!settings) {
    settings = await InstructorSettings.create({ key: "default" });
  }
  return settings;
}

function extractStartTime(slotRange) {
  return String(slotRange || "").split("-")[0].trim();
}

function buildSyncedWeeklyAvailability(settings) {
  const activeSet = new Set(settings.activeDays || []);
  const combinedStarts = [
    ...(settings.morningSlotsGMT8 || []),
    ...(settings.afternoonSlotsGMT8 || []),
    ...(settings.eveningSlotsGMT8 || []),
  ]
    .map(extractStartTime)
    .filter(Boolean);

  return ALL_WEEKDAYS.map((day) => ({
    day,
    enabled: activeSet.has(day),
    slotsGMT8: activeSet.has(day) ? combinedStarts : [],
  }));
}

function formatSettingsResponse(s) {
  return {
    instructorTimezone: s.instructorTimezone || "Asia/Shanghai",
    acceptingBookings: s.acceptingBookings !== false,
    vacationMode: Boolean(s.vacationMode),
    activeDays: Array.isArray(s.activeDays)
      ? s.activeDays
      : ["Mon", "Tue", "Thu", "Fri", "Sat"],
    morningOptionsGMT8:
      s.morningOptionsGMT8?.length > 0
        ? s.morningOptionsGMT8
        : [
            "09:00 AM - 09:45 AM",
            "10:00 AM - 10:45 AM",
            "11:00 AM - 11:45 AM",
          ],
    morningSlotsGMT8: Array.isArray(s.morningSlotsGMT8)
      ? s.morningSlotsGMT8
      : ["09:00 AM - 09:45 AM", "10:00 AM - 10:45 AM"],
    afternoonOptionsGMT8:
      s.afternoonOptionsGMT8?.length > 0
        ? s.afternoonOptionsGMT8
        : [
            "02:00 PM - 02:45 PM",
            "02:45 PM - 03:30 PM",
            "04:00 PM - 04:45 PM",
          ],
    afternoonSlotsGMT8: Array.isArray(s.afternoonSlotsGMT8)
      ? s.afternoonSlotsGMT8
      : ["02:00 PM - 02:45 PM", "04:00 PM - 04:45 PM"],
    eveningOptionsGMT8:
      s.eveningOptionsGMT8?.length > 0
        ? s.eveningOptionsGMT8
        : ["06:30 PM - 07:15 PM", "07:30 PM - 08:15 PM"],
    eveningSlotsGMT8: Array.isArray(s.eveningSlotsGMT8)
      ? s.eveningSlotsGMT8
      : ["06:30 PM - 07:15 PM"],
    defaultPlatform: s.defaultPlatform === "Zoom" ? "Zoom" : "Google Meet",
    defaultGoogleMeetUrl: cleanPlaceholder(s.defaultGoogleMeetUrl),
    defaultZoomUrl: cleanPlaceholder(s.defaultZoomUrl),
    defaultZoomPasscode: cleanPlaceholder(s.defaultZoomPasscode),
    bufferMinutes: Number(s.bufferMinutes) || 15,
    hourlyFeeUSD: Number(s.hourlyFeeUSD ?? s.sessionPriceUSD) || 45,
    hourlyFeePKR: Number(s.hourlyFeePKR ?? s.sessionPricePKR) || 12500,
  };
}

function formatQueueItem(b) {
  return {
    id: String(b._id),
    studentName: b.studentName || b.userId?.name || "Student",
    studentEmail: b.userId?.email || "",
    topic: b.topic || "1-on-1 Stitch Troubleshooting",
    dateStr: b.dateStr || b.dateLabel || "Dec 17, 2026",
    timeSlotGMT8: b.timeSlotGMT8,
    timeSlotStudentLocal: b.timeSlotStudentLocal || b.timeSlotLocal,
    platform: b.platform === "Zoom" ? "Zoom" : "Google Meet",
    status: b.status === "upcoming" ? "confirmed" : b.status,
    meetingLink: cleanPlaceholder(b.meetingLink),
    meetingPasscode: cleanPlaceholder(b.meetingPasscode || b.passcode),
  };
}

async function getAdminLiveSlots(_req, res) {
  try {
    const [settings, bookings] = await Promise.all([
      getOrCreateSettings(),
      LiveBooking.find({
        status: { $in: ["confirmed", "upcoming", "pending_verification"] },
      })
        .populate("userId", "name email")
        .sort({ createdAt: 1 }),
    ]);

    return res.json({
      settings: formatSettingsResponse(settings),
      upcomingQueue: bookings.map(formatQueueItem),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load live class slots & settings.",
    });
  }
}

async function updateAdminLiveSettings(req, res) {
  try {
    const settings = await getOrCreateSettings();
    const body = req.body || {};

    if (typeof body.acceptingBookings === "boolean") {
      settings.acceptingBookings = body.acceptingBookings;
    }
    if (typeof body.vacationMode === "boolean") {
      settings.vacationMode = body.vacationMode;
    }
    if (Array.isArray(body.activeDays)) {
      settings.activeDays = body.activeDays;
    }
    if (Array.isArray(body.morningOptionsGMT8)) {
      settings.morningOptionsGMT8 = body.morningOptionsGMT8;
    }
    if (Array.isArray(body.morningSlotsGMT8)) {
      settings.morningSlotsGMT8 = body.morningSlotsGMT8;
    }
    if (Array.isArray(body.afternoonOptionsGMT8)) {
      settings.afternoonOptionsGMT8 = body.afternoonOptionsGMT8;
    }
    if (Array.isArray(body.afternoonSlotsGMT8)) {
      settings.afternoonSlotsGMT8 = body.afternoonSlotsGMT8;
    }
    if (Array.isArray(body.eveningOptionsGMT8)) {
      settings.eveningOptionsGMT8 = body.eveningOptionsGMT8;
    }
    if (Array.isArray(body.eveningSlotsGMT8)) {
      settings.eveningSlotsGMT8 = body.eveningSlotsGMT8;
    }
    if (body.defaultPlatform === "Google Meet" || body.defaultPlatform === "Zoom") {
      settings.defaultPlatform = body.defaultPlatform;
    }
    if (typeof body.defaultGoogleMeetUrl === "string" && body.defaultGoogleMeetUrl.trim()) {
      settings.defaultGoogleMeetUrl = body.defaultGoogleMeetUrl.trim();
    }
    if (typeof body.defaultZoomUrl === "string" && body.defaultZoomUrl.trim()) {
      settings.defaultZoomUrl = body.defaultZoomUrl.trim();
    }
    if (typeof body.defaultZoomPasscode === "string" && body.defaultZoomPasscode.trim()) {
      settings.defaultZoomPasscode = body.defaultZoomPasscode.trim();
    }
    if (typeof body.bufferMinutes === "number" && body.bufferMinutes >= 0) {
      settings.bufferMinutes = body.bufferMinutes;
    }
    if (typeof body.hourlyFeeUSD === "number" && body.hourlyFeeUSD >= 0) {
      settings.hourlyFeeUSD = body.hourlyFeeUSD;
      settings.sessionPriceUSD = body.hourlyFeeUSD;
    }
    if (typeof body.hourlyFeePKR === "number" && body.hourlyFeePKR >= 0) {
      settings.hourlyFeePKR = body.hourlyFeePKR;
      settings.sessionPricePKR = body.hourlyFeePKR;
    }

    settings.weeklyAvailability = buildSyncedWeeklyAvailability(settings);
    await settings.save();

    return res.json({
      settings: formatSettingsResponse(settings),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not save instructor live settings.",
    });
  }
}

async function addCustomLiveSlot(req, res) {
  try {
    const { period, slotLabel } = req.body;
    if (!slotLabel || !String(slotLabel).trim()) {
      return res.status(400).json({ message: "slotLabel is required." });
    }

    const cleanLabel = String(slotLabel).trim();
    const targetPeriod = ["morning", "afternoon", "evening"].includes(period)
      ? period
      : "afternoon";

    const settings = await getOrCreateSettings();

    const optionsField =
      targetPeriod === "morning"
        ? "morningOptionsGMT8"
        : targetPeriod === "evening"
          ? "eveningOptionsGMT8"
          : "afternoonOptionsGMT8";
    const enabledField =
      targetPeriod === "morning"
        ? "morningSlotsGMT8"
        : targetPeriod === "evening"
          ? "eveningSlotsGMT8"
          : "afternoonSlotsGMT8";

    if (!settings[optionsField].includes(cleanLabel)) {
      settings[optionsField].push(cleanLabel);
    }
    if (!settings[enabledField].includes(cleanLabel)) {
      settings[enabledField].push(cleanLabel);
    }

    settings.weeklyAvailability = buildSyncedWeeklyAvailability(settings);
    await settings.save();

    return res.status(201).json({
      settings: formatSettingsResponse(settings),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not add custom timeslot.",
    });
  }
}

async function updateBookingMeetingLink(req, res) {
  try {
    const { meetingLink, meetingPasscode, status } = req.body;
    const booking = await LiveBooking.findById(req.params.id).populate(
      "userId",
      "name email"
    );

    if (!booking) {
      return res.status(404).json({ message: "Live booking not found." });
    }

    const previousLink = cleanPlaceholder(booking.meetingLink);
    const previousPasscode = cleanPlaceholder(
      booking.meetingPasscode || booking.passcode
    );
    const wasConfirmed = ["confirmed", "upcoming"].includes(booking.status);

    if (typeof meetingLink === "string" && meetingLink.trim()) {
      const cleanUrl = meetingLink.trim();
      booking.meetingLink = cleanUrl;
      const parts = cleanUrl.split("/").filter(Boolean);
      booking.meetingId = parts[parts.length - 1] || booking.meetingId;
    }
    if (typeof meetingPasscode === "string" && meetingPasscode.trim()) {
      booking.meetingPasscode = meetingPasscode.trim();
      booking.passcode = meetingPasscode.trim();
    }
    if (["confirmed", "completed", "rejected"].includes(status)) {
      booking.status = status;
    }

    await booking.save();

    const isConfirmed = ["confirmed", "upcoming"].includes(booking.status);
    const link = cleanPlaceholder(booking.meetingLink);
    const passcode = cleanPlaceholder(
      booking.meetingPasscode || booking.passcode
    );
    if (isConfirmed && !wasConfirmed) {
      // newly confirmed here: one email with the full details and any link
      notifyLiveSessionConfirmed({ booking, student: booking.userId });
    } else if (
      isConfirmed &&
      link &&
      (link !== previousLink || passcode !== previousPasscode)
    ) {
      notifyMeetingLink({
        booking,
        student: booking.userId,
        isUpdate: Boolean(previousLink),
      });
    }

    return res.json({
      booking: formatQueueItem(booking),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not update live booking link.",
    });
  }
}

module.exports = {
  getAdminLiveSlots,
  updateAdminLiveSettings,
  addCustomLiveSlot,
  updateBookingMeetingLink,
};
