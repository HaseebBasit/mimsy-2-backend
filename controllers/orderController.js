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
    const slotParts = String(
      extraSlotData.slot || "Thursday, Dec 17, 2026 • 2:30 PM (GMT+8)"
    ).split("•");
    const dateLabel = slotParts[0]?.trim() || "Thursday, Dec 17, 2026";
    const timeStr = slotParts[1]?.trim() || "02:30 PM GMT+8";
    const platform = extraSlotData.platform === "Zoom" ? "Zoom" : "Google Meet";
    const isZoom = platform === "Zoom";

    await LiveBooking.create({
      userId: user._id,
      studentName: user.name || "Student",
      topic:
        extraSlotData.topic || "Reviewing Amigurumi Decreases & Tension Control",
      mentorName: "Mimsy",
      dateStr: dateLabel,
      dateLabel,
      timeSlotGMT8: timeStr.includes("PKT") ? "Synced Slot" : timeStr,
      timeSlotStudentLocal: timeStr.includes("PKT")
        ? timeStr
        : "Converted to Local Time",
      timeSlotLocal: timeStr.includes("PKT")
        ? timeStr
        : "Converted to Local Time",
      platform,
      meetingLink: isZoom
        ? settings.defaultZoomUrl
        : settings.defaultGoogleMeetUrl,
      meetingId: isZoom ? "8945123490" : "mimsy-crochet-live",
      meetingPasscode: settings.defaultZoomPasscode || "",
      passcode: settings.defaultZoomPasscode || "",
      status: "confirmed",
    });
  }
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

    const cleanTrx = String(transactionId || transactionRef || "").trim();
    const cleanReceipt = String(receiptImageUrl || "").trim();
    if (!cleanTrx || !cleanReceipt) {
      return res.status(400).json({
        message:
          "Transaction ID (TID) and Cloudinary payment receipt screenshot are required.",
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

    if (!itemType || !paymentMethod || !transactionId) {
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

    let receiptUrl = req.body.receiptImageUrl || "";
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
      transactionId: String(transactionId).trim(),
      transactionRef: String(transactionId).trim(),
      receiptImageUrl: receiptUrl,
      receiptPublicId,
      status: "pending",
    });

    let liveBooking = null;
    if (itemType === "live_session") {
      const normalizedPlatform = platform === "Zoom" ? "Zoom" : "Google Meet";
      liveBooking = await LiveBooking.create({
        userId: req.user._id,
        studentName: req.user.name || "Student",
        topic: String(
          topic || pricing.resolvedTitle || "1-on-1 Crochet Mentorship"
        ).trim(),
        mentorName: "Mimsy",
        patternSlug: patternSlug ? String(patternSlug).trim() : "",
        dateStr: String(dateStr || "Upcoming Slot").trim(),
        dateLabel: String(dateStr || "Upcoming Slot").trim(),
        timeSlotGMT8: String(
          timeSlotGMT8 || "02:00 PM – 02:45 PM (GMT+8)"
        ).trim(),
        timeSlotStudentLocal: String(
          timeSlotStudentLocal || "11:00 AM – 11:45 AM (PKT)"
        ).trim(),
        timeSlotLocal: String(
          timeSlotStudentLocal || "11:00 AM – 11:45 AM (PKT)"
        ).trim(),
        platform: normalizedPlatform,
        paymentMethod: normalizedMethod,
        transactionId: String(transactionId).trim(),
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
