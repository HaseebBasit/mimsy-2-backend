const bcrypt = require("bcryptjs");
const Course = require("../models/Course");
const Order = require("../models/Order");
const LiveBooking = require("../models/LiveBooking");
const { formatUserResponse } = require("./authController");

function buildDemoOverviewExtras(userProfile) {
  return {
    user: userProfile,
    activeCourse: {
      id: "basic-crochet-masterclass",
      slug: "basic-crochet-masterclass",
      title: "Basic Crochet Masterclass",
      instructor: "Mimsy",
      levelLabel: "Beginner to Intermediate",
      completedLectures: 13,
      totalLectures: 20,
      completedLectureIds: Array.from({ length: 13 }, (_, i) => `lec-${i + 1}`),
      lastWatchedLectureId: "lec-14",
      lastWatchedTitle:
        "Lecture 14 - Mastering the Magic Ring & Amigurumi Bases",
      percentComplete: 65,
      estimatedCompletion: "Dec 12, 2026",
      status: "Unlocked",
    },
    upcomingLiveSession: {
      id: "session-1",
      title: "Amigurumi Decreases & Tension Check",
      dateLabel: "Thursday, Dec 17, 2026",
      gmt8Time: "02:30 PM GMT+8",
      pktTime: "11:30 AM PKT",
      platform: "Google Meet",
      mentor: "Mimsy",
      topic: "Reviewing Amigurumi Decreases & Tension Control",
      meetingLink: "https://meet.google.com/mimsy-stitch-1on1",
      meetingId: "mimsy-stitch-1on1",
      passcode: "CROCHET26",
      status: "Confirmed",
    },
    unlockedPatterns: [
      {
        slug: "amigurumi-bunny-plushie",
        title: "Amigurumi Bunny Pattern (PDF)",
        tierLabel: "Beginner-Friendly Tier",
        hookSize: "3.5mm hook",
        pdfUrl: "/pdfs/amigurumi-bunny-beginner.pdf",
        status: "Unlocked",
        purchasedAt: "Nov 18, 2026",
      },
      {
        slug: "easy-floral-coaster",
        title: "Floral Coaster Pattern (PDF)",
        tierLabel: "Free Starter PDF",
        hookSize: "3.5mm hook",
        pdfUrl: "/pdfs/floral-coaster-pattern.pdf",
        status: "Unlocked",
        purchasedAt: "Nov 12, 2026",
      },
    ],
    stats: {
      coursesInProgress: 1,
      completedCourses: 3,
      totalHoursWatched: 18.5,
      certificatesEarned: 2,
    },
    nextLecture: {
      id: "lec-15",
      title: "Lecture 15 - Shaping the Ears & Embroidering Details",
      durationMins: 14,
    },
  };
}

async function getOverview(req, res) {
  try {
    const user = req.user;
    const isDemoMode = req.query.demo === "1" || req.query.demo === "true";

    const [courses, bookings, pendingOrders] = await Promise.all([
      Course.find({}),
      LiveBooking.find({ userId: user._id }).sort({ createdAt: -1 }),
      Order.find({ userId: user._id, status: "pending" }).sort({
        createdAt: -1,
      }),
    ]);

    const enrolledCourses = (user.enrolledCourses || []).map((entry) => {
      const courseDoc = courses.find(
        (c) =>
          c.slug === entry.slug ||
          (entry.courseId && String(c._id) === String(entry.courseId))
      );
      const totalLectures =
        entry.totalLectures ||
        (courseDoc
          ? courseDoc.modules.reduce((sum, mod) => sum + mod.lectures.length, 0)
          : 20);

      return {
        id: entry.slug,
        slug: entry.slug,
        title: entry.title,
        instructor: "Mimsy",
        levelLabel: entry.level || courseDoc?.level || "Beginner to Intermediate",
        completedLectures: entry.completedLectureIds.length,
        totalLectures: totalLectures || 20,
        completedLectureIds: entry.completedLectureIds,
        lastWatchedTitle: entry.lastWatchedLectureTitle,
        lastWatchedLectureId: entry.lastWatchedLectureId,
        percentComplete: entry.percentComplete,
        estimatedCompletion: "Dec 12, 2026",
        status: "Unlocked",
      };
    });

    const pendingCourseOrders = pendingOrders
      .filter((o) => o.itemType === "course")
      .map((o) => ({
        id: o.itemId,
        slug: o.itemId,
        orderId: String(o._id),
        title: o.itemTitle || o.itemId,
        instructor: "Mimsy",
        levelLabel: o.tier || "All Levels",
        completedLectures: 0,
        totalLectures: 18,
        completedLectureIds: [],
        lastWatchedTitle: "Lecture 1 - Getting Started & Yarn Setup",
        percentComplete: 0,
        estimatedCompletion: "Pending Verification",
        status: "Pending Verification",
        receiptRef: o.transactionRef,
      }));

    const unlockedPatterns = (user.unlockedPatterns || []).map((p) => ({
      slug: p.slug,
      title: p.title,
      tierLabel:
        p.tier === "free"
          ? "Free Starter PDF"
          : p.tier === "advanced"
            ? "Advanced Tier"
            : "Beginner-Friendly Tier",
      hookSize: p.hookSize || "3.5mm hook",
      pdfUrl: p.pdfUrl || "",
      status:
        p.status === "pending_review" ? "Pending Verification" : "Unlocked",
      purchasedAt: new Date(p.unlockedAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    }));

    const pendingPatternOrders = pendingOrders
      .filter((o) => o.itemType === "pattern")
      .map((o) => ({
        slug: o.itemId,
        orderId: String(o._id),
        title: o.itemTitle || o.itemId,
        tierLabel:
          o.tier === "advanced" ? "Advanced Tier" : "Beginner-Friendly Tier",
        hookSize: "3.5mm hook",
        status: "Pending Verification",
        purchasedAt: new Date(o.createdAt).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
        receiptRef: o.transactionRef,
      }));

    const formattedBookings = bookings.map((b) => {
      const isConfirmed = b.status === "confirmed" || b.status === "upcoming";
      return {
        id: String(b._id),
        title: b.topic || "Amigurumi Decreases & Tension Check",
        dateLabel: b.dateStr || b.dateLabel,
        gmt8Time: b.timeSlotGMT8,
        pktTime: b.timeSlotStudentLocal || b.timeSlotLocal,
        platform: b.platform,
        mentor: b.mentorName || "Mimsy",
        topic: b.topic,
        meetingLink: isConfirmed ? b.meetingLink : "",
        meetingId: isConfirmed ? b.meetingId : "",
        passcode: isConfirmed ? b.meetingPasscode || b.passcode : "",
        status:
          b.status === "completed"
            ? "Completed"
            : b.status === "pending_verification"
              ? "Pending Verification"
              : b.status === "rejected"
                ? "Rejected"
                : "Confirmed",
      };
    });

    const pendingLiveOrders = pendingOrders
      .filter((o) => o.itemType === "live_session")
      .map((o) => ({
        id: String(o._id),
        orderId: String(o._id),
        title: o.itemTitle || "Amigurumi Decreases & Tension Check",
        dateLabel: "Requested Slot",
        gmt8Time: o.tier || "02:30 PM GMT+8",
        pktTime: "Pending Confirmation",
        platform: "Google Meet",
        mentor: "Mimsy",
        topic: "1-on-1 Stitch & Pattern Review",
        status: "Pending Verification",
        receiptRef: o.transactionRef,
      }));

    const allCourses = [...pendingCourseOrders, ...enrolledCourses];
    const allPatterns = [...pendingPatternOrders, ...unlockedPatterns];
    const allBookings = [...pendingLiveOrders, ...formattedBookings];

    const userProfile = formatUserResponse(user);
    const demoFallback = buildDemoOverviewExtras(userProfile);

    if (isDemoMode) {
      return res.json({
        ...demoFallback,
        unlockedCourses:
          allCourses.length > 0 ? allCourses : [demoFallback.activeCourse],
        unlockedPatterns:
          allPatterns.length > 1 ? allPatterns : demoFallback.unlockedPatterns,
        liveBookings:
          allBookings.length > 0
            ? allBookings
            : [demoFallback.upcomingLiveSession],
        pendingOrders,
        isDemoMode: true,
      });
    }

    return res.json({
      user: userProfile,
      activeCourse: allCourses[0] || null,
      unlockedCourses: allCourses,
      upcomingLiveSession: allBookings[0] || null,
      liveBookings: allBookings,
      unlockedPatterns: allPatterns,
      pendingOrders,
      stats: {
        coursesInProgress: allCourses.length,
        completedCourses: allCourses.filter((c) => c.percentComplete === 100)
          .length,
        totalHoursWatched: allCourses.length > 0 ? 18.5 : 1.5,
        certificatesEarned: allCourses.length > 0 ? 2 : 0,
      },
      nextLecture: allCourses[0] ? demoFallback.nextLecture : null,
      isDemoMode: false,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load dashboard overview.",
      error: error.message,
    });
  }
}

async function toggleProgress(req, res) {
  try {
    const targetSlug =
      req.params.slug ||
      req.body.courseSlug ||
      req.body.courseId ||
      "basic-crochet-masterclass";
    const lectureId = req.params.lectureId || req.body.lectureId;
    const { lectureTitle } = req.body || {};

    if (!lectureId) {
      return res.status(400).json({ message: "lectureId is required." });
    }

    const user = req.user;
    const courseDoc = await Course.findOne({ slug: targetSlug });
    const totalLectures = courseDoc
      ? courseDoc.modules.reduce((sum, m) => sum + m.lectures.length, 0)
      : 20;

    let entry = user.enrolledCourses.find((c) => c.slug === targetSlug);
    if (!entry) {
      user.enrolledCourses.push({
        courseId: courseDoc?._id,
        title: courseDoc?.title || "Basic Crochet Masterclass",
        slug: targetSlug,
        level: courseDoc?.level || "Beginner to Intermediate",
        totalLectures: totalLectures || 20,
        completedLectureIds: [],
        lastWatchedLectureId: lectureId,
        lastWatchedLectureTitle: lectureTitle || lectureId,
        percentComplete: 0,
      });
      entry = user.enrolledCourses[user.enrolledCourses.length - 1];
    }

    const existsIndex = entry.completedLectureIds.indexOf(lectureId);
    if (existsIndex >= 0) {
      entry.completedLectureIds.splice(existsIndex, 1);
    } else {
      entry.completedLectureIds.push(lectureId);
    }

    entry.lastWatchedLectureId = lectureId;
    if (lectureTitle) {
      entry.lastWatchedLectureTitle = lectureTitle;
    }
    entry.percentComplete = Math.min(
      100,
      Math.round(
        (entry.completedLectureIds.length / Math.max(1, totalLectures)) * 100
      )
    );

    await user.save();

    return res.json({
      courseSlug: entry.slug,
      completedLectureIds: entry.completedLectureIds,
      lastWatchedLectureId: entry.lastWatchedLectureId,
      lastWatchedLectureTitle: entry.lastWatchedLectureTitle,
      percentComplete: entry.percentComplete,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not update lecture progress.",
      error: error.message,
    });
  }
}

async function getSettings(req, res) {
  try {
    const user = req.user;
    const rawOrders = await Order.find({ userId: user._id }).sort({
      createdAt: -1,
    });

    const orders = rawOrders.map((o) => ({
      id: String(o._id),
      itemTitle: o.itemTitle || o.itemId,
      itemType: o.itemType,
      tier: o.tier || "standard",
      amountUSD: Number(o.amountUSD) || 0,
      amountPKR: Number(o.amountPKR) || 0,
      paymentMethod: o.paymentMethod,
      transactionId: o.transactionId || o.transactionRef || "REC-MIMSY",
      status: o.status,
      createdAt: o.createdAt,
    }));

    const approvedOrders = orders.filter((o) => o.status === "approved");
    const totalSpendUSD = approvedOrders.reduce(
      (sum, o) => sum + o.amountUSD,
      0
    );
    const totalSpendPKR = approvedOrders.reduce(
      (sum, o) => sum + o.amountPKR,
      0
    );

    return res.json({
      profile: {
        ...formatUserResponse(user),
        createdAt: user.createdAt,
      },
      orders,
      summary: {
        totalSpendUSD,
        totalSpendPKR,
        approvedCount: approvedOrders.length,
        pendingCount: orders.filter((o) => o.status === "pending").length,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load account settings and billing history.",
      error: error.message,
    });
  }
}

async function updateProfile(req, res) {
  try {
    const { name, skillLevel, timezone, avatarUrl, twoFactorEnabled } =
      req.body;
    const user = req.user;

    if (typeof name === "string" && name.trim()) {
      user.name = name.trim();
    }
    if (skillLevel === "Beginner" || skillLevel === "Advanced") {
      user.skillLevel = skillLevel;
    } else if (typeof skillLevel === "string") {
      user.skillLevel =
        skillLevel.toLowerCase() === "advanced" ? "Advanced" : "Beginner";
    }
    if (typeof timezone === "string" && timezone.trim()) {
      user.timezone = timezone.trim();
    }
    if (typeof avatarUrl === "string") {
      user.avatarUrl = avatarUrl;
    }
    if (typeof twoFactorEnabled === "boolean") {
      user.twoFactorEnabled = twoFactorEnabled;
    }

    await user.save();

    return res.json({
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not update profile.",
      error: error.message,
    });
  }
}

async function updatePassword(req, res) {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        message: "Both currentPassword and newPassword are required.",
      });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({
        message: "New password must be at least 6 characters long.",
      });
    }

    const user = req.user;
    const matches = await bcrypt.compare(
      String(currentPassword),
      user.passwordHash
    );
    if (!matches) {
      return res.status(400).json({
        message: "Current password does not match your account.",
      });
    }

    user.passwordHash = await bcrypt.hash(String(newPassword), 10);
    await user.save();

    return res.json({
      message: "Password updated successfully.",
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not update password.",
      error: error.message,
    });
  }
}

module.exports = {
  getOverview,
  toggleProgress,
  getSettings,
  updateProfile,
  updatePassword,
};
