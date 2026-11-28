const Order = require("../models/Order");
const Pattern = require("../models/Pattern");
const Course = require("../models/Course");
const LiveBooking = require("../models/LiveBooking");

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
      });
      await user.save();
    }
  } else if (order.itemType === "course") {
    const courseDoc = await Course.findOne({ slug: order.itemId });
    const already = user.courseProgress.some(
      (c) => c.courseSlug === order.itemId
    );
    if (!already) {
      user.courseProgress.unshift({
        courseId: courseDoc?._id,
        courseSlug: order.itemId,
        courseTitle: order.itemTitle || courseDoc?.title || order.itemId,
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
    const dateStr = slotParts[0]?.trim() || "Thursday, Dec 17, 2026";
    const timeStr = slotParts[1]?.trim() || "02:30 PM GMT+8";
    const platform = extraSlotData.platform === "Zoom" ? "Zoom" : "Google Meet";

    await LiveBooking.create({
      userId: user._id,
      topic: extraSlotData.topic || "1-on-1 Stitch & Pattern Review",
      dateStr,
      timeSlotGMT8: timeStr.includes("PKT") ? "Synced Slot" : timeStr,
      timeSlotStudentLocal: timeStr.includes("PKT")
        ? timeStr
        : "Converted to Local Time",
      platform,
      meetingLink:
        platform === "Zoom"
          ? "https://zoom.us/j/894-2109-4412"
          : "https://meet.google.com/mimsy-stitch-1on1",
      status: "upcoming",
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
      transactionRef,
      slot,
      platform,
      topic,
    } = req.body;

    if (!itemType || !itemId || !paymentMethod) {
      return res.status(400).json({
        message: "itemType, itemId, and paymentMethod are required.",
      });
    }

    const isStripe = paymentMethod === "stripe";
    const status = isStripe ? "approved" : "pending";

    const order = await Order.create({
      userId: req.user._id,
      itemType,
      itemId,
      itemTitle: itemTitle || itemId,
      tier: tier || "standard",
      amountUSD: Number(amountUSD) || 0,
      amountPKR: Number(amountPKR) || 0,
      paymentMethod: isStripe ? "stripe" : "local_transfer",
      receiptImageUrl: receiptImageUrl || "",
      transactionRef: transactionRef || "",
      status,
    });

    if (isStripe) {
      await unlockOrderForUser(req.user, order, { slot, platform, topic });
    }

    return res.status(201).json({
      orderId: String(order._id),
      status:
        status === "approved"
          ? itemType === "live_session"
            ? "Confirmed"
            : "Unlocked"
          : "Pending Verification",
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

module.exports = {
  checkout,
  approveOrder,
};
