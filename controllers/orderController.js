const Order = require("../models/Order");
const Pattern = require("../models/Pattern");
const Course = require("../models/Course");
const LiveBooking = require("../models/LiveBooking");
const { uploadReceiptToCloudinary } = require("../config/cloudinary");
const {
  isStripePaymentMethod,
  normalizePaymentMethod,
} = require("../utils/paymentMethod");

async function unlockOrderForUser(user, order, extraSlotData = {}) {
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
    const slotParts = String(
      extraSlotData.slot || "Thursday, Dec 17, 2026 • 2:30 PM (GMT+8)"
    ).split("•");
    const dateLabel = slotParts[0]?.trim() || "Thursday, Dec 17, 2026";
    const timeStr = slotParts[1]?.trim() || "02:30 PM GMT+8";
    const platform = extraSlotData.platform === "Zoom" ? "Zoom" : "Google Meet";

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
      meetingLink:
        platform === "Zoom"
          ? "https://zoom.us/j/8945123490"
          : "https://meet.google.com/mimsy-crochet-live",
      meetingId:
        platform === "Zoom" ? "8945123490" : "mimsy-crochet-live",
      meetingPasscode: "813740",
      passcode: "813740",
      status: "confirmed",
    });
  }
}

async function checkout(req, res) {
  try {
    const {
      itemType,
      itemId,
      itemTitle,
      tier,
      amountUSD,
      amountPKR,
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

    const normalizedMethod = normalizePaymentMethod(paymentMethod);

    const order = await Order.create({
      userId: req.user._id,
      itemType,
      itemId,
      itemTitle: itemTitle || itemId,
      tier: tier || "standard",
      amountUSD: Number(amountUSD) || 0,
      amountPKR: Number(amountPKR) || 0,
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
    return res
      .status(500)
      .json({ message: "Checkout failed.", error: error.message });
  }
}

async function approveOrder(req, res) {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    if (
      String(order.userId) !== String(req.user._id) &&
      req.user.role !== "admin"
    ) {
      return res.status(403).json({ message: "Not authorized for this order." });
    }

    order.status = "approved";
    await order.save();
    await unlockOrderForUser(req.user, order);

    return res.json({ message: "Order approved and unlocked.", order });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Could not approve order.", error: error.message });
  }
}

async function uploadReceiptOrder(req, res) {
  try {
    const {
      itemType,
      itemId,
      itemTitle,
      tier,
      amountUSD,
      amountPKR,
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

    if (isStripePaymentMethod(paymentMethod)) {
      return res.status(400).json({
        message:
          "Stripe / Card payments are disabled. Please pay via Local Bank, JazzCash, or EasyPaisa.",
      });
    }

    const normalizedMethod = normalizePaymentMethod(paymentMethod);

    let courseDocId;
    let resolvedTitle = itemTitle || itemId;
    let resolvedUSD = Number(amountUSD) || 0;
    let resolvedPKR = Number(amountPKR) || 0;

    if (itemType === "course" && itemId) {
      const course = await Course.findOne({ slug: itemId });
      if (course) {
        courseDocId = course._id;
        resolvedTitle = resolvedTitle || course.title;
        if (!resolvedUSD) resolvedUSD = course.priceUSD;
        if (!resolvedPKR) resolvedPKR = course.pricePKR;
      }
    } else if (itemType === "pattern" && itemId) {
      const pattern = await Pattern.findOne({ slug: itemId });
      if (pattern) {
        resolvedTitle = resolvedTitle || pattern.title;
        const chosenTier =
          tier === "advanced" ? pattern.advancedTier : pattern.beginnerTier;
        if (!resolvedUSD) resolvedUSD = chosenTier?.priceUSD || 0;
        if (!resolvedPKR) resolvedPKR = chosenTier?.pricePKR || 0;
      }
    }

    const order = await Order.create({
      userId: req.user._id,
      courseId: courseDocId,
      itemType,
      itemId: itemId || (itemType === "live_session" ? "live-1on1" : ""),
      itemTitle: resolvedTitle || "Mimsy Crochet Purchase",
      tier: tier || (itemType === "live_session" ? platform || "Google Meet" : "standard"),
      amountUSD: resolvedUSD,
      amountPKR: resolvedPKR,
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
        topic: String(topic || resolvedTitle || "1-on-1 Crochet Mentorship").trim(),
        mentorName: "Mimsy",
        patternSlug: patternSlug ? String(patternSlug).trim() : "",
        dateStr: String(dateStr || "Upcoming Slot").trim(),
        dateLabel: String(dateStr || "Upcoming Slot").trim(),
        timeSlotGMT8: String(timeSlotGMT8 || "02:00 PM – 02:45 PM (GMT+8)").trim(),
        timeSlotStudentLocal: String(timeSlotStudentLocal || "11:00 AM – 11:45 AM (PKT)").trim(),
        timeSlotLocal: String(timeSlotStudentLocal || "11:00 AM – 11:45 AM (PKT)").trim(),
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
      message: "Receipt uploaded to Cloudinary & submitted for review.",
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
    return res.status(500).json({
      message: "Could not upload receipt.",
      error: error.message,
    });
  }
}

module.exports = {
  checkout,
  approveOrder,
  uploadReceiptOrder,
};
