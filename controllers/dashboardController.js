const bcrypt = require("bcryptjs");
const Course = require("../models/Course");
const InstructorSettings = require("../models/InstructorSettings");
const Order = require("../models/Order");
const LiveBooking = require("../models/LiveBooking");
const { formatUserResponse } = require("./authController");

async function getOverview(req, res) {
  try {
    const user = req.user;

    const [courses, bookings, pendingOrders, settings] = await Promise.all([
      Course.find({ isPublished: { $ne: false } }),
      LiveBooking.find({ userId: user._id }).sort({ createdAt: -1 }),
      Order.find({ userId: user._id, status: "pending" }).sort({
        createdAt: -1,
      }),
      InstructorSettings.findOne({ key: "default" }),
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
    const totalLecturesCompleted = enrolledCourses.reduce(
      (sum, c) => sum + (Number(c.completedLectures) || 0),
      0
    );
    const completedCoursesCount = enrolledCourses.filter(
      (c) => Number(c.percentComplete) >= 100
    ).length;

    let nextLecture = null;
    if (enrolledCourses.length > 0) {
      const firstCourseDoc = courses.find(
        (c) => c.slug === enrolledCourses[0].slug
      );
      const completedSet = new Set(enrolledCourses[0].completedLectureIds || []);
      const flatLectures = (firstCourseDoc?.modules || []).flatMap(
        (m) => m.lectures || []
      );
      const nextUnwatched = flatLectures.find((l) => !completedSet.has(l.id));
      if (nextUnwatched) {
        nextLecture = {
          id: nextUnwatched.id,
          title: nextUnwatched.title,
          durationMins: Number(nextUnwatched.durationMins) || 12,
        };
      }
    }

    const lmsTutorialVideo = settings?.lmsTutorialVideo?.youtubeId
      ? {
          title:
            settings.lmsTutorialVideo.title ||
            "How to Use MIMSY Crochet Portal",
          youtubeId: settings.lmsTutorialVideo.youtubeId,
          youtubeUrl: settings.lmsTutorialVideo.youtubeUrl || "",
          description: settings.lmsTutorialVideo.description || "",
        }
      : null;

    return res.json({
      user: userProfile,
      activeCourse: allCourses[0] || null,
      unlockedCourses: allCourses,
      upcomingLiveSession: allBookings[0] || null,
      liveBookings: allBookings,
      unlockedPatterns: allPatterns,
      pendingOrders,
      lmsTutorialVideo,
      stats: {
        coursesInProgress: enrolledCourses.filter(
          (c) => Number(c.percentComplete) < 100
        ).length,
        completedCourses: completedCoursesCount,
        totalHoursWatched: Number((totalLecturesCompleted * 0.5).toFixed(1)),
        certificatesEarned: completedCoursesCount,
      },
      nextLecture,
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
