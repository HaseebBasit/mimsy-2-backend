const { isTrustedReceiptUrl, cleanTransactionId } = require("../utils/receipts");
const { validateRequestedSlot } = require("../utils/liveSlots");
const { resolveMeetingDetails } = require("../utils/placeholders");
const Order = require("../models/Order");
const Pattern = require("../models/Pattern");
const Course = require("../models/Course");
const LiveBooking = require("../models/LiveBooking");
const InstructorSettings = require("../models/InstructorSettings");
const User = require("../models/User");
const { uploadReceiptToCloudinary } = require("../config/cloudinary");
const {
  isStripePaymentMethod,
  normalizePaymentMethod,
} = require("../utils/paymentMethod");
const {
  incrementApprovedOrderCatalogCounters,
} = require("../utils/patternHelpers");

const ALLOWED_ITEM_TYPES = new Set(["pattern", "course", "live_session"]);

async function resolveAuthoritativeOrderPricing({ itemType, itemId, tier }) {
  const settings = await InstructorSettings.findOne({ key: "default" });
  const usdToPkrRate = Number(settings?.usdToPkrRate) || 278;

  if (itemType === "course") {
    const course = await Course.findOne({ slug: itemId });
    if (!course) {
      return { errorStatus: 404, errorMessage: "Course not found." };
    }
    const amountUSD = Math.max(0, Number(course.priceUSD) || 0);
    const amountPKR =
      Number(course.pricePKR) > 0
        ? Number(course.pricePKR)
        : Math.round(amountUSD * usdToPkrRate);
    return {
      courseDocId: course._id,
      resolvedTitle: course.title,
      resolvedTier: course.level || "standard",
      amountUSD,
      amountPKR,
    };
  }

  if (itemType === "pattern") {
    const pattern = await Pattern.findOne({ slug: itemId });
    if (!pattern) {
      return { errorStatus: 404, errorMessage: "Pattern not found." };
    }
    const isAdvanced = String(tier || "").toLowerCase().includes("advanced");
    const chosenKey = pattern.isFree
      ? "free"
      : isAdvanced
        ? "advanced"
        : "beginner";
    const chosenTier =
      chosenKey === "advanced"
        ? pattern.advancedTier || pattern.beginnerTier
        : pattern.beginnerTier || pattern.advancedTier;
    const amountUSD = pattern.isFree
      ? 0
      : Math.max(0, Number(chosenTier?.priceUSD) || 0);
    const amountPKR = pattern.isFree
      ? 0
      : Number(chosenTier?.pricePKR) > 0
        ? Number(chosenTier.pricePKR)
        : Math.round(amountUSD * usdToPkrRate);

    return {
      resolvedTitle: pattern.title,
      resolvedTier: chosenKey,
      amountUSD,
      amountPKR,
    };
  }

  if (itemType === "live_session") {
    const amountUSD = Math.max(
      0,
      Number(settings?.hourlyFeeUSD ?? settings?.sessionPriceUSD) || 45
    );
    const amountPKR =
      Number(settings?.hourlyFeePKR ?? settings?.sessionPricePKR) > 0
        ? Number(settings.hourlyFeePKR ?? settings.sessionPricePKR)
        : Math.round(amountUSD * usdToPkrRate);

    return {
      resolvedTitle: "Live 1-on-1 Mentorship & Stitch Review",
      resolvedTier: tier || "Google Meet",
      amountUSD,
      amountPKR,
    };
  }

  return { errorStatus: 400, errorMessage: "Unsupported itemType." };
}

async function unlockOrderForUser(user, order, extraSlotData = {}) {
  if (!user) return;
  if (order.itemType === "pattern") {
    const patternDoc = await Pattern.findOne({ slug: order.itemId });
    const already = user.unlockedPatterns.some((p) => p.slug === order.itemId);
    if (!already) {
      user.unlockedPatterns.unshift({
        patternId: patternDoc?._id,
        slug: order.itemId,
        title: order.itemTitle || patternDoc?.title || order.itemId,
        tier:
          order.tier === "advanced"
            ? "advanced"
            : order.tier === "free"
              ? "free"
              : "beginner",
        hookSize: patternDoc?.hookSize || "3.5mm hook",
        pdfUrl:
          order.tier === "advanced"
            ? patternDoc?.advancedTier?.pdfUrl || ""
            : patternDoc?.beginnerTier?.pdfUrl || "",
        status: "unlocked",
      });
      await user.save();
    }
  } else if (order.itemType === "course") {
    const courseDoc = await Course.findOne({ slug: order.itemId });
    const totalLectures = courseDoc
      ? courseDoc.modules.reduce((sum, m) => sum + m.lectures.length, 0)
      : 20;
    const already = user.enrolledCourses.some((c) => c.slug === order.itemId);
    if (!already) {
      user.enrolledCourses.unshift({
        courseId: courseDoc?._id,
        title: order.itemTitle || courseDoc?.title || order.itemId,
        slug: order.itemId,
        level: courseDoc?.level || "All Levels",
        totalLectures: totalLectures || 20,
        completedLectureIds: [],
        lastWatchedLectureId: "lec-1",
        lastWatchedLectureTitle: "Lecture 1 - Getting Started & Yarn Setup",
        percentComplete: 0,
      });
      await user.save();
    }
  } else if (order.itemType === "live_session") {
    const settings =
      (await InstructorSettings.findOne({ key: "default" })) ||
      (await InstructorSettings.create({ key: "default" }));

    // The booking (date, time, topic) was recorded when the receipt was
    // uploaded; approving the order confirms that booking rather than
    // inventing a new one with a made-up date.
    const booking = await LiveBooking.findOne({
      userId: user._id,
      transactionId: order.transactionId || order.transactionRef,
    }).sort({ createdAt: -1 });
    if (!booking) return;

    const meeting = resolveMeetingDetails(settings, booking.platform);
    booking.status = "confirmed";
    if (!booking.meetingLink) {
      booking.meetingLink = meeting.meetingLink;
      booking.meetingId = meeting.meetingId;
      booking.meetingPasscode = meeting.meetingPasscode;
      booking.passcode = meeting.meetingPasscode;
    }
    await booking.save();
  }
}

/**
 * Splits a slot label such as "Monday, Dec 7, 2026 • 02:00 PM – 02:45 PM (GMT+8)"
 * into its date and time parts.
 */
function splitSlotLabel(raw) {
  const [datePart, ...rest] = String(raw || "").split("•");
  return {
    date: String(datePart || "").trim().slice(0, 80),
    time: rest.join("•").trim().slice(0, 80),
  };
}

async function checkout(req, res) {
  try {
    const {
      itemType,
      itemId,
      tier,
      paymentMethod,
      receiptImageUrl,
      transactionId,
      transactionRef,
    } = req.body;

    if (!itemType || !itemId || !paymentMethod) {
      return res.status(400).json({
        message: "itemType, itemId, and paymentMethod are required.",
      });
    }

    if (!ALLOWED_ITEM_TYPES.has(String(itemType))) {
      return res.status(400).json({ message: "Invalid itemType." });
    }

    if (isStripePaymentMethod(paymentMethod)) {
      return res.status(400).json({
        message:
          "Stripe / Card payments are disabled. Please pay via Local Bank, JazzCash, or EasyPaisa.",
      });
    }

    const cleanTrx = cleanTransactionId(transactionId || transactionRef);
    const cleanReceipt = String(receiptImageUrl || "").trim();
    if (!cleanTrx || !cleanReceipt) {
      return res.status(400).json({
        message:
          "Transaction ID (TID) and payment receipt screenshot are required.",
      });
    }
    if (!isTrustedReceiptUrl(cleanReceipt)) {
      return res.status(400).json({
        message: "Please upload your payment receipt screenshot again.",
      });
    }

    const pricing = await resolveAuthoritativeOrderPricing({
      itemType: String(itemType),
      itemId: String(itemId).trim(),
      tier,
    });
    if (pricing.errorStatus) {
      return res
        .status(pricing.errorStatus)
        .json({ message: pricing.errorMessage });
    }

    const normalizedMethod = normalizePaymentMethod(paymentMethod);

    const order = await Order.create({
      userId: req.user._id,
      courseId: pricing.courseDocId,
      itemType: String(itemType),
      itemId: String(itemId).trim(),
      itemTitle: pricing.resolvedTitle,
      tier: pricing.resolvedTier,
      amountUSD: pricing.amountUSD,
      amountPKR: pricing.amountPKR,
      paymentMethod: normalizedMethod,
      receiptImageUrl: cleanReceipt,
      transactionId: cleanTrx,
      transactionRef: cleanTrx,
      status: "pending",
    });

    return res.status(201).json({
      orderId: String(order._id),
      status: "Pending Verification",
      order,
    });
  } catch (error) {
    console.error("Checkout failed:", error);
    return res.status(500).json({ message: "Checkout failed." });
  }
}

async function approveOrder(req, res) {
  try {
    if (!req.user || req.user.role !== "admin") {
      return res.status(403).json({ message: "Admin access required." });
    }

    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    const student = await User.findById(order.userId);
    if (!student) {
      return res.status(404).json({ message: "Student account not found." });
    }

    const wasAlreadyApproved = order.status === "approved";
    order.status = "approved";
    await order.save();
    await unlockOrderForUser(student, order);
    await incrementApprovedOrderCatalogCounters(order, wasAlreadyApproved);

    return res.json({ message: "Order approved and unlocked.", order });
  } catch (error) {
    console.error("Could not approve order:", error);
    return res.status(500).json({ message: "Could not approve order." });
  }
}

async function uploadReceiptOrder(req, res) {
  try {
    const {
      itemType,
      itemId,
      tier,
      paymentMethod,
      transactionId,
      topic,
      patternSlug,
      dateStr,
      timeSlotGMT8,
      timeSlotStudentLocal,
      platform,
    } = req.body;

    const cleanTrx = cleanTransactionId(transactionId);
    if (!itemType || !paymentMethod || !cleanTrx) {
      return res.status(400).json({
        message: "itemType, paymentMethod, and transactionId are required.",
      });
    }

    if (!ALLOWED_ITEM_TYPES.has(String(itemType))) {
      return res.status(400).json({ message: "Invalid itemType." });
    }

    if (isStripePaymentMethod(paymentMethod)) {
      return res.status(400).json({
        message:
          "Stripe / Card payments are disabled. Please pay via Local Bank, JazzCash, or EasyPaisa.",
      });
    }

    const resolvedItemId = String(
      itemId || (itemType === "live_session" ? "live-1on1" : "")
    ).trim();

    if (!resolvedItemId) {
      return res.status(400).json({ message: "itemId is required." });
    }

    const pricing = await resolveAuthoritativeOrderPricing({
      itemType: String(itemType),
      itemId: resolvedItemId,
      tier,
    });
    if (pricing.errorStatus) {
      return res
        .status(pricing.errorStatus)
        .json({ message: pricing.errorMessage });
    }

    // Live sessions: check the requested slot before taking the receipt.
    const liveSlot = splitSlotLabel(dateStr);
    let slotStartAt = null;
    if (itemType === "live_session") {
      const settings =
        (await InstructorSettings.findOne({ key: "default" })) ||
        (await InstructorSettings.create({ key: "default" }));
      const slotCheck = await validateRequestedSlot({
        settings,
        dateStr: liveSlot.date,
        timeSlotGMT8:
          String(timeSlotGMT8 || "").trim() ||
          (liveSlot.time.includes("GMT+8") ? liveSlot.time : ""),
      });
      if (!slotCheck.ok) {
        return res.status(slotCheck.status).json({ message: slotCheck.message });
      }
      slotStartAt = slotCheck.slotStartAt;
    }

    let receiptUrl = "";
    let receiptPublicId = "";

    if (req.file && req.file.buffer) {
      const uploaded = await uploadReceiptToCloudinary(
        req.file.buffer,
        req.file.originalname
      );
      receiptUrl = uploaded.url;
      receiptPublicId = uploaded.publicId;
    }

    if (!receiptUrl) {
      return res.status(400).json({
        message: "Payment receipt screenshot image is required.",
      });
    }

    const normalizedMethod = normalizePaymentMethod(paymentMethod);
    const resolvedTier =
      itemType === "live_session"
        ? platform || "Google Meet"
        : pricing.resolvedTier;

    const order = await Order.create({
      userId: req.user._id,
      courseId: pricing.courseDocId,
      itemType: String(itemType),
      itemId: resolvedItemId,
      itemTitle: pricing.resolvedTitle || "Mimsy Crochet Purchase",
      tier: resolvedTier,
      amountUSD: pricing.amountUSD,
      amountPKR: pricing.amountPKR,
      paymentMethod: normalizedMethod,
      transactionId: cleanTrx,
      transactionRef: cleanTrx,
      receiptImageUrl: receiptUrl,
      receiptPublicId,
      status: "pending",
    });

    let liveBooking = null;
    if (itemType === "live_session") {
      const normalizedPlatform = platform === "Zoom" ? "Zoom" : "Google Meet";
      // Older clients send the whole slot label ("date • time") in dateStr.
      const slot = liveSlot;
      const slotDate = slot.date || "Upcoming Slot";
      const gmt8Time =
        String(timeSlotGMT8 || "").trim().slice(0, 80) ||
        (slot.time.includes("GMT+8") ? slot.time : "");
      const localTime =
        String(timeSlotStudentLocal || "").trim().slice(0, 80) ||
        (slot.time && !slot.time.includes("GMT+8") ? slot.time : "");
      liveBooking = await LiveBooking.create({
        userId: req.user._id,
        studentName: req.user.name || "Student",
        topic: String(
          topic || pricing.resolvedTitle || "1-on-1 Crochet Mentorship"
        )
          .trim()
          .slice(0, 500),
        mentorName: "Mimsy",
        slotStartAt,
        patternSlug: patternSlug ? String(patternSlug).trim().slice(0, 120) : "",
        dateStr: slotDate,
        dateLabel: slotDate,
        timeSlotGMT8: gmt8Time || localTime || "Time to be confirmed",
        timeSlotStudentLocal: localTime,
        timeSlotLocal: localTime,
        platform: normalizedPlatform,
        paymentMethod: normalizedMethod,
        transactionId: cleanTrx,
        receiptImageUrl: receiptUrl,
        receiptPublicId,
        status: "pending_verification",
        meetingLink: "",
        meetingId: "",
        meetingPasscode: "",
        passcode: "",
      });
    }

    return res.status(201).json({
      message: "Receipt uploaded & submitted for verification.",
      orderId: String(order._id),
      receiptUrl,
      receiptPublicId,
      order: {
        orderId: String(order._id),
        paymentMethod: order.paymentMethod,
        transactionId: order.transactionId,
        receiptImageUrl: order.receiptImageUrl,
        submittedAt: order.createdAt,
      },
      booking: liveBooking
        ? {
            id: String(liveBooking._id),
            studentName: liveBooking.studentName,
            topic: liveBooking.topic,
            mentorName: liveBooking.mentorName,
            patternSlug: liveBooking.patternSlug,
            dateStr: liveBooking.dateStr,
            timeSlotGMT8: liveBooking.timeSlotGMT8,
            timeSlotStudentLocal: liveBooking.timeSlotStudentLocal,
            platform: liveBooking.platform,
            paymentMethod: liveBooking.paymentMethod,
            transactionId: liveBooking.transactionId,
            status: "pending_verification",
            meetingLink: "",
            meetingId: "",
            meetingPasscode: "",
            instructorNotes: liveBooking.instructorNotes,
            postClassChecklist: liveBooking.postClassChecklist,
            createdAt: liveBooking.createdAt,
          }
        : null,
    });
  } catch (error) {
    console.error("Could not upload receipt:", error);
    return res.status(500).json({ message: "Could not upload receipt." });
  }
}

module.exports = {
  checkout,
  approveOrder,
  uploadReceiptOrder,
};
