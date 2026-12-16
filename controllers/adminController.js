const { resolveMeetingDetails } = require("../utils/placeholders");
const Order = require("../models/Order");
const User = require("../models/User");
const Pattern = require("../models/Pattern");
const Course = require("../models/Course");
const LiveBooking = require("../models/LiveBooking");
const InstructorSettings = require("../models/InstructorSettings");
const StitchQuestion = require("../models/StitchQuestion");
const {
  incrementApprovedOrderCatalogCounters,
} = require("../utils/patternHelpers");
const {
  notifyOrderApproved,
  notifyLiveSessionConfirmed,
} = require("../utils/studentEmails");

async function unlockOrderOnStudentAccount(order) {
  const student = await User.findById(order.userId);
  if (!student) return;

  if (order.itemType === "pattern") {
    const patternDoc = await Pattern.findOne({ slug: order.itemId });
    const chosenTier = order.tier === "advanced" ? "advanced" : "beginner";
    const tierInfo =
      chosenTier === "advanced"
        ? patternDoc?.advancedTier
        : patternDoc?.beginnerTier;
    const totalRows = tierInfo?.totalRows || 16;

    const existing = student.unlockedPatterns.find(
      (p) => p.slug === order.itemId
    );
    if (existing) {
      existing.status = "unlocked";
      existing.tier = chosenTier;
      existing.totalRows = totalRows;
      existing.pdfUrl = tierInfo?.pdfUrl || existing.pdfUrl || "";
      existing.youtubeId = tierInfo?.youtubeId || existing.youtubeId || "";
    } else {
      student.unlockedPatterns.unshift({
        patternId: patternDoc?._id,
        slug: order.itemId,
        title: order.itemTitle || patternDoc?.title || order.itemId,
        tier: chosenTier,
        hookSize: patternDoc?.hookSize || "3.5mm hook",
        pdfUrl: tierInfo?.pdfUrl || "",
        youtubeId: tierInfo?.youtubeId || "",
        status: "unlocked",
        completedRows: [],
        currentRow: 1,
        totalRows,
        percentComplete: 0,
      });
    }
    await student.save();
  } else if (order.itemType === "course") {
    const courseDoc = await Course.findOne({
      $or: [{ slug: order.itemId }, { _id: order.courseId || null }],
    });
    const totalLectures = courseDoc
      ? courseDoc.modules.reduce((sum, m) => sum + m.lectures.length, 0)
      : 20;

    const already = student.enrolledCourses.some(
      (c) => c.slug === order.itemId
    );
    if (!already) {
      student.enrolledCourses.unshift({
        courseId: courseDoc?._id,
        title: order.itemTitle || courseDoc?.title || order.itemId,
        slug: order.itemId || courseDoc?.slug || "",
        level: courseDoc?.level || "Beginner to Intermediate",
        totalLectures: totalLectures || 20,
        completedLectureIds: [],
        lastWatchedLectureId: "lec-1",
        lastWatchedLectureTitle: "Lecture 1 - Getting Started & Yarn Setup",
        percentComplete: 0,
      });
      await student.save();
    }
  } else if (order.itemType === "live_session") {
    const settings =
      (await InstructorSettings.findOne({ key: "default" })) ||
      (await InstructorSettings.create({ key: "default" }));

    const platform =
      order.tier && String(order.tier).toLowerCase().includes("zoom")
        ? "Zoom"
        : "Google Meet";
    const meeting = resolveMeetingDetails(settings, platform);
    const assignedLink = meeting.meetingLink;
    const assignedId = meeting.meetingId;
    const assignedPasscode = meeting.meetingPasscode;

    const existingBooking = await LiveBooking.findOne({
      userId: student._id,
      transactionId: order.transactionId || order.transactionRef,
    });

    if (existingBooking) {
      existingBooking.status = "confirmed";
      existingBooking.meetingLink = assignedLink;
      existingBooking.meetingId = assignedId;
      existingBooking.meetingPasscode = assignedPasscode;
      existingBooking.passcode = assignedPasscode;
      await existingBooking.save();
      return existingBooking;
    } else {
      return LiveBooking.create({
        userId: student._id,
        studentName: student.name || "Student",
        topic: order.itemTitle || "1-on-1 Crochet Mentorship",
        mentorName: "Mimsy",
        dateStr: "Upcoming Confirmed Slot",
        dateLabel: "Upcoming Confirmed Slot",
        timeSlotGMT8: "06:00 PM – 06:45 PM (GMT+8)",
        timeSlotStudentLocal: "03:00 PM – 03:45 PM (PKT)",
        timeSlotLocal: "03:00 PM – 03:45 PM (PKT)",
        platform,
        paymentMethod: order.paymentMethod || "Local Bank",
        transactionId: order.transactionId || order.transactionRef || "",
        status: "confirmed",
        meetingLink: assignedLink,
        meetingId: assignedId,
        meetingPasscode: assignedPasscode,
        passcode: assignedPasscode,
        instructorNotes:
          "Confirmed by Mimsy! Ready for your 1-on-1 live stitch review.",
      });
    }
  }
}

async function getAdminOverview(_req, res) {
  try {
    const [
      approvedOrders,
      pendingOrders,
      pendingBookings,
      confirmedBookings,
      studentUsers,
      totalPatterns,
      totalCourses,
      stitchQuestionDocs,
    ] = await Promise.all([
      Order.find({ status: "approved" }),
      Order.find({ status: "pending" })
        .populate("userId", "name email")
        .sort({ createdAt: -1 })
        .limit(5),
      LiveBooking.find({ status: "pending_verification" })
        .populate("userId", "name email")
        .sort({ createdAt: -1 })
        .limit(5),
      LiveBooking.find({ status: { $in: ["confirmed", "upcoming"] } })
        .populate("userId", "name email")
        .sort({ createdAt: -1 }),
      User.find({ role: "student" }).select(
        "name email savedStitchNotes createdAt"
      ),
      Pattern.countDocuments(),
      Course.countDocuments(),
      StitchQuestion.find().sort({ createdAt: -1 }).limit(4),
    ]);

    const totalUSD = approvedOrders.reduce(
      (sum, o) => sum + (Number(o.amountUSD) || 0),
      0
    );
    const totalPKR = approvedOrders.reduce(
      (sum, o) => sum + (Number(o.amountPKR) || 0),
      0
    );

    const formattedOrderPending = pendingOrders.map((o) => ({
      id: String(o._id),
      sourceType: "order",
      studentName: o.userId?.name || "Student",
      studentEmail: o.userId?.email || "",
      itemTitle: o.itemTitle || o.itemId,
      itemType: o.itemType,
      tier: o.tier || "standard",
      amountUSD: Number(o.amountUSD) || 0,
      amountPKR: Number(o.amountPKR) || 0,
      paymentMethod: o.paymentMethod,
      transactionId: o.transactionId || o.transactionRef || "N/A",
      receiptImageUrl: o.receiptImageUrl || "",
      createdAt: o.createdAt,
    }));

    const formattedLivePending = pendingBookings.map((b) => ({
      id: String(b._id),
      sourceType: "live_booking",
      studentName: b.studentName || b.userId?.name || "Student",
      studentEmail: b.userId?.email || "",
      itemTitle: `1-on-1 Live: ${b.topic}`,
      itemType: "live_session",
      tier: b.platform || "Google Meet",
      amountUSD: 45,
      amountPKR: 12500,
      paymentMethod: b.paymentMethod || "Local Bank",
      transactionId: b.transactionId || "N/A",
      receiptImageUrl: b.receiptImageUrl || "",
      createdAt: b.createdAt,
    }));

    const pendingVerificationQueue = [
      ...formattedOrderPending,
      ...formattedLivePending,
    ]
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
      .slice(0, 5);

    const [totalPendingOrdersCount, totalPendingBookingsCount] =
      await Promise.all([
        Order.countDocuments({ status: "pending" }),
        LiveBooking.countDocuments({ status: "pending_verification" }),
      ]);

    const upcomingLiveSessions = confirmedBookings.slice(0, 3).map((b) => ({
      id: String(b._id),
      studentName: b.studentName || b.userId?.name || "Student",
      topic: b.topic || "1-on-1 Crochet Troubleshooting",
      dateStr: b.dateStr || b.dateLabel || "TBD",
      timeSlotGMT8: b.timeSlotGMT8 || "",
      timeSlotStudentLocal: b.timeSlotStudentLocal || b.timeSlotLocal || "",
      platform: b.platform || "Google Meet",
      meetingLink: b.meetingLink || "",
      meetingPasscode: b.meetingPasscode || b.passcode || "",
    }));

    const recentStitchQuestions = (stitchQuestionDocs || []).map((q) => ({
      id: String(q._id),
      studentName: q.studentName || "Student",
      topicTitle: q.courseTitle
        ? `${q.courseTitle} • ${q.lectureTitle || "Lesson"}`
        : q.lectureTitle || "Stitch Question",
      questionOrNote: q.questionText,
      createdAt: q.createdAt,
    }));

    for (const st of studentUsers) {
      for (const note of st.savedStitchNotes || []) {
        recentStitchQuestions.push({
          id: note.id,
          studentName: st.name || "Student",
          topicTitle: note.topicTitle,
          questionOrNote: note.questionOrNote,
          createdAt: note.createdAt,
        });
      }
    }
    recentStitchQuestions.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const approvedCount = approvedOrders.length;
    const growthLabel =
      approvedCount === 0
        ? "No approved orders yet"
        : `${approvedCount} approved order${approvedCount === 1 ? "" : "s"}`;

    return res.json({
      revenue: {
        totalUSD,
        totalPKR,
        growthLabel,
      },
      activeStudents: {
        totalCount: studentUsers.length,
        activeThisWeek: studentUsers.length,
        label:
          studentUsers.length === 0
            ? "No students registered yet"
            : "Beginner & Advanced Tiers",
      },
      pendingReceiptsCount:
        totalPendingOrdersCount + totalPendingBookingsCount,
      upcomingSessionsCount: confirmedBookings.length,
      catalogSummary: {
        totalPatterns,
        totalCourses,
      },
      pendingVerificationQueue,
      upcomingLiveSessions,
      recentStitchQuestions: recentStitchQuestions.slice(0, 4),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to aggregate admin studio overview.",
    });
  }
}

async function quickVerifyOrder(req, res) {
  try {
    const { orderId } = req.params;
    const { action, adminNote } = req.body;
    if (action !== "approve" && action !== "reject") {
      return res.status(400).json({
        message: "action must be 'approve' or 'reject'.",
      });
    }

    const order = await Order.findById(orderId);
    if (order) {
      const wasAlreadyApproved = order.status === "approved";
      order.status = action === "approve" ? "approved" : "rejected";
      if (typeof adminNote === "string") {
        order.adminNote = adminNote.trim();
      }
      await order.save();

      if (action === "approve") {
        const booking = await unlockOrderOnStudentAccount(order);
        await incrementApprovedOrderCatalogCounters(order, wasAlreadyApproved);
        if (!wasAlreadyApproved) {
          const student = await User.findById(order.userId).select("name email");
          notifyOrderApproved({ order, student, booking });
        }
      }

      return res.json({
        message:
          action === "approve"
            ? "Order approved and unlocked in student account."
            : "Order marked as rejected.",
        id: String(order._id),
        status: order.status,
      });
    }

    // Fallback check if itemId belongs to a LiveBooking receipt
    const booking = await LiveBooking.findById(orderId).populate(
      "userId",
      "name email"
    );
    if (!booking) {
      return res.status(404).json({
        message: "Pending order or booking receipt not found.",
      });
    }
    const wasConfirmed = ["confirmed", "upcoming"].includes(booking.status);

    if (action === "approve") {
      const settings =
        (await InstructorSettings.findOne({ key: "default" })) ||
        (await InstructorSettings.create({ key: "default" }));
      const meeting = resolveMeetingDetails(settings, booking.platform);
      booking.status = "confirmed";
      booking.meetingLink = meeting.meetingLink;
      booking.meetingId = meeting.meetingId;
      booking.meetingPasscode = meeting.meetingPasscode;
      booking.passcode = meeting.meetingPasscode;
    } else {
      booking.status = "rejected";
      booking.meetingLink = "";
      booking.meetingPasscode = "";
      booking.passcode = "";
    }

    await booking.save();
    if (action === "approve" && !wasConfirmed) {
      notifyLiveSessionConfirmed({ booking, student: booking.userId });
    }

    return res.json({
      message:
        action === "approve"
          ? "Live booking confirmed and meeting link assigned."
          : "Live booking rejected.",
      id: String(booking._id),
      status: booking.status,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not verify receipt.",
    });
  }
}

module.exports = {
  getAdminOverview,
  quickVerifyOrder,
  unlockOrderOnStudentAccount,
};
