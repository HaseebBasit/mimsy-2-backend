const InstructorSettings = require("../models/InstructorSettings");
const LiveBooking = require("../models/LiveBooking");
const {
  isStripePaymentMethod,
  normalizePaymentMethod,
} = require("../utils/paymentMethod");

async function getOrCreateInstructorSettings() {
  let settings = await InstructorSettings.findOne({ key: "default" });
  if (!settings) {
    settings = await InstructorSettings.create({ key: "default" });
  }
  return settings;
}

/**
 * Converts a 12-hour China (GMT+8) slot label such as "02:30 PM"
 * into PKT (GMT+5), which is 3 hours earlier.
 */
function convertGMT8ToPKT(slotGMT8) {
  const match = String(slotGMT8 || "")
    .trim()
    .match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return `${slotGMT8} (PKT)`;

  let hour24 = Number(match[1]) % 12;
  const mins = match[2];
  const meridian = match[3].toUpperCase();
  if (meridian === "PM") hour24 += 12;

  const pktHour24 = (hour24 - 3 + 24) % 24;
  const pktMeridian = pktHour24 >= 12 ? "PM" : "AM";
  const pktHour12 = pktHour24 % 12 === 0 ? 12 : pktHour24 % 12;
  const paddedHour = String(pktHour12).padStart(2, "0");

  return `${paddedHour}:${mins} ${pktMeridian}`;
}

function addMinutesToTimeLabel(timeStr, durationMins = 45) {
  const match = String(timeStr || "")
    .trim()
    .match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return timeStr;

  let hour24 = Number(match[1]) % 12;
  const mins = Number(match[2]);
  if (match[3].toUpperCase() === "PM") hour24 += 12;

  const totalMins = (hour24 * 60 + mins + durationMins) % (24 * 60);
  const endHour24 = Math.floor(totalMins / 60);
  const endMins = String(totalMins % 60).padStart(2, "0");
  const endMeridian = endHour24 >= 12 ? "PM" : "AM";
  const endHour12 = endHour24 % 12 === 0 ? 12 : endHour24 % 12;

  return `${String(endHour12).padStart(2, "0")}:${endMins} ${endMeridian}`;
}

function buildMeetingIdFromUrl(url, platform) {
  if (!url) {
    return platform === "Zoom" ? "894-512-3490" : "mimsy-crochet-live";
  }
  const parts = url.split("/").filter(Boolean);
  return parts[parts.length - 1] || "mimsy-crochet-live";
}

function sanitizeLiveBooking(doc) {
  const isConfirmed =
    doc.status === "confirmed" || doc.status === "upcoming";
  const effectiveStatus = doc.status === "upcoming" ? "confirmed" : doc.status;

  return {
    id: String(doc._id),
    userId: String(doc.userId),
    studentName: doc.studentName || "Student",
    topic: doc.topic || "1-on-1 Crochet Mentorship",
    mentorName: doc.mentorName || "Mimsy",
    patternSlug: doc.patternSlug || "",
    dateStr: doc.dateStr || doc.dateLabel || "",
    timeSlotGMT8: doc.timeSlotGMT8,
    timeSlotStudentLocal: doc.timeSlotStudentLocal || doc.timeSlotLocal || "",
    platform: doc.platform || "Google Meet",
    paymentMethod: doc.paymentMethod || "JazzCash",
    transactionId: doc.transactionId || "",
    status: effectiveStatus,
    // Strictly hide meeting link and passcode unless booking is confirmed
    meetingLink: isConfirmed ? doc.meetingLink || "" : "",
    meetingId: isConfirmed ? doc.meetingId || "" : "",
    meetingPasscode: isConfirmed
      ? doc.meetingPasscode || doc.passcode || ""
      : "",
    instructorNotes: doc.instructorNotes || "",
    postClassChecklist: Array.isArray(doc.postClassChecklist)
      ? doc.postClassChecklist
      : [],
    createdAt: doc.createdAt,
  };
}

async function getAvailability(_req, res) {
  try {
    const settings = await getOrCreateInstructorSettings();
    const duration = settings.sessionDurationMins || 45;

    const weeklyAvailability = (settings.weeklyAvailability || []).map(
      (dayEntry) => ({
        day: dayEntry.day,
        enabled: dayEntry.enabled,
        slots: (dayEntry.slotsGMT8 || []).map((gmt8Start) => {
          const gmt8End = addMinutesToTimeLabel(gmt8Start, duration);
          const pktStart = convertGMT8ToPKT(gmt8Start);
          const pktEnd = addMinutesToTimeLabel(pktStart, duration);
          return {
            gmt8Start,
            gmt8Range: `${gmt8Start} – ${gmt8End} (GMT+8)`,
            pktStart,
            pktRange: `${pktStart} – ${pktEnd} (PKT)`,
          };
        }),
      })
    );

    return res.json({
      instructorTimezone: settings.instructorTimezone,
      acceptingBookings: settings.acceptingBookings !== false,
      vacationMode: Boolean(settings.vacationMode),
      sessionPriceUSD:
        Number(settings.hourlyFeeUSD ?? settings.sessionPriceUSD) || 45,
      sessionPricePKR:
        Number(settings.hourlyFeePKR ?? settings.sessionPricePKR) || 12500,
      sessionDurationMins: duration,
      weeklyAvailability:
        settings.vacationMode || settings.acceptingBookings === false
          ? weeklyAvailability.map((d) => ({ ...d, enabled: false, slots: [] }))
          : weeklyAvailability,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load live mentorship availability.",
      error: error.message,
    });
  }
}

async function getMySessions(req, res) {
  try {
    const bookings = await LiveBooking.find({ userId: req.user._id }).sort({
      createdAt: -1,
    });

    const sanitized = bookings.map(sanitizeLiveBooking);
    const upcomingConfirmedSession =
      sanitized.find((b) => b.status === "confirmed") || null;
    const pendingVerificationSessions = sanitized.filter(
      (b) => b.status === "pending_verification"
    );
    const completedHistorySessions = sanitized.filter(
      (b) => b.status === "completed"
    );

    return res.json({
      upcomingConfirmedSession,
      pendingVerificationSessions,
      completedHistorySessions,
      allSessions: sanitized,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load your live mentorship sessions.",
      error: error.message,
    });
  }
}

async function bookLiveReceipt(req, res) {
  try {
    const {
      topic,
      patternSlug,
      dateStr,
      timeSlotGMT8,
      timeSlotStudentLocal,
      platform,
      paymentMethod,
      transactionId,
      receiptImageUrl,
    } = req.body;

    if (!topic || !dateStr || !timeSlotGMT8 || !transactionId || !receiptImageUrl) {
      return res.status(400).json({
        message:
          "topic, dateStr, timeSlotGMT8, transactionId, and receiptImageUrl are required.",
      });
    }

    if (isStripePaymentMethod(paymentMethod)) {
      return res.status(400).json({
        message:
          "Stripe / Card payments are disabled. Please pay via Local Bank, JazzCash, or EasyPaisa.",
      });
    }

    const normalizedPlatform = platform === "Zoom" ? "Zoom" : "Google Meet";
    const normalizedMethod = normalizePaymentMethod(paymentMethod);

    const computedLocal =
      timeSlotStudentLocal || `${convertGMT8ToPKT(timeSlotGMT8)} (PKT)`;

    const created = await LiveBooking.create({
      userId: req.user._id,
      studentName: req.user.name || "Student",
      topic: String(topic).trim(),
      mentorName: "Mimsy",
      patternSlug: patternSlug ? String(patternSlug).trim() : "",
      dateStr: String(dateStr).trim(),
      dateLabel: String(dateStr).trim(),
      timeSlotGMT8: String(timeSlotGMT8).trim(),
      timeSlotStudentLocal: computedLocal,
      timeSlotLocal: computedLocal,
      platform: normalizedPlatform,
      paymentMethod: normalizedMethod,
      transactionId: String(transactionId).trim(),
      receiptImageUrl: receiptImageUrl || "",
      status: "pending_verification",
      meetingLink: "",
      meetingId: "",
      meetingPasscode: "",
      passcode: "",
      instructorNotes:
        "Notes will appear here once Mimsy joins your live stitch review.",
      postClassChecklist: [
        {
          id: "chk-1",
          label: "Prepare your current yarn swatch and stitch markers before the call",
          done: false,
        },
        {
          id: "chk-2",
          label: "Mark the exact row where you noticed tension or shaping changes",
          done: false,
        },
      ],
    });

    return res.status(201).json({
      booking: sanitizeLiveBooking(created),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not submit your live mentorship booking receipt.",
      error: error.message,
    });
  }
}

async function verifyLiveBooking(req, res) {
  try {
    const { action, customMeetingLink, customPasscode } = req.body;
    const booking = await LiveBooking.findById(req.params.id);

    if (!booking) {
      return res.status(404).json({ message: "Live booking not found." });
    }

    if (
      String(booking.userId) !== String(req.user._id) &&
      req.user.role !== "admin"
    ) {
      return res.status(403).json({ message: "Not authorized for this booking." });
    }

    if (action === "reject") {
      booking.status = "rejected";
      booking.meetingLink = "";
      booking.meetingPasscode = "";
      booking.passcode = "";
      await booking.save();
      return res.json({ booking: sanitizeLiveBooking(booking) });
    }

    const settings = await getOrCreateInstructorSettings();
    const isZoom = booking.platform === "Zoom";
    const resolvedLink =
      typeof customMeetingLink === "string" && customMeetingLink.trim()
        ? customMeetingLink.trim()
        : isZoom
          ? settings.defaultZoomUrl
          : settings.defaultGoogleMeetUrl;

    const resolvedPasscode =
      typeof customPasscode === "string" && customPasscode.trim()
        ? customPasscode.trim()
        : settings.defaultZoomPasscode || "813740";

    booking.status = "confirmed";
    booking.meetingLink = resolvedLink;
    booking.meetingId = buildMeetingIdFromUrl(resolvedLink, booking.platform);
    booking.meetingPasscode = resolvedPasscode;
    booking.passcode = resolvedPasscode;
    if (!booking.instructorNotes || booking.instructorNotes.startsWith("Notes will appear")) {
      booking.instructorNotes =
        "Mimsy's feedback: Looking forward to checking your stitch tension and guiding you step by step on your current row.";
    }

    await booking.save();

    return res.json({
      booking: sanitizeLiveBooking(booking),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not verify live booking.",
      error: error.message,
    });
  }
}

async function updateLiveChecklist(req, res) {
  try {
    const { checklistItemId, checklist, instructorNotes, markCompleted } =
      req.body;
    const booking = await LiveBooking.findById(req.params.id);

    if (!booking) {
      return res.status(404).json({ message: "Live booking not found." });
    }

    if (
      String(booking.userId) !== String(req.user._id) &&
      req.user.role !== "admin"
    ) {
      return res.status(403).json({ message: "Not authorized for this booking." });
    }

    if (Array.isArray(checklist)) {
      booking.postClassChecklist = checklist.map((item, idx) => ({
        id: String(item.id || `chk-${idx + 1}`),
        label: String(item.label || ""),
        done: Boolean(item.done),
      }));
    } else if (checklistItemId) {
      booking.postClassChecklist = (booking.postClassChecklist || []).map(
        (item) =>
          item.id === checklistItemId ? { ...item.toObject(), done: !item.done } : item
      );
    }

    if (typeof instructorNotes === "string") {
      booking.instructorNotes = instructorNotes;
    }

    if (markCompleted === true) {
      booking.status = "completed";
    }

    await booking.save();

    return res.json({
      booking: sanitizeLiveBooking(booking),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not update session notes or checklist.",
      error: error.message,
    });
  }
}

module.exports = {
  getAvailability,
  getMySessions,
  bookLiveReceipt,
  verifyLiveBooking,
  updateLiveChecklist,
};
