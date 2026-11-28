const Course = require("../models/Course");
const Order = require("../models/Order");
const LiveBooking = require("../models/LiveBooking");

async function getOverview(req, res) {
  try {
    const user = req.user;
    const [courses, bookings, pendingOrders] = await Promise.all([
      Course.find({}),
      LiveBooking.find({ userId: user._id }).sort({ createdAt: -1 }),
      Order.find({ userId: user._id, status: "pending" }).sort({
        createdAt: -1,
      }),
    ]);

    const unlockedCourses = (user.courseProgress || []).map((entry) => {
      const courseDoc = courses.find(
        (c) =>
          c.slug === entry.courseSlug ||
          (entry.courseId && String(c._id) === String(entry.courseId))
      );
      const totalLectures = courseDoc
        ? courseDoc.modules.reduce((sum, mod) => sum + mod.lectures.length, 0)
        : 20;

      return {
        id: entry.courseSlug,
        title: entry.courseTitle,
        instructor: "Mimsy",
        levelLabel: courseDoc?.level || "Beginner to Intermediate",
        completedLectures: entry.completedLectureIds.length,
        totalLectures: totalLectures || 20,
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
        orderId: String(o._id),
        title: o.itemTitle || o.itemId,
        instructor: "Mimsy",
        levelLabel: o.tier || "All Levels",
        completedLectures: 0,
        totalLectures: 18,
        lastWatchedTitle: "Lecture 1 - Getting Started & Yarn Setup",
        estimatedCompletion: "Pending Payment Review",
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
      status: "Unlocked",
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
        tierLabel: o.tier === "advanced" ? "Advanced Tier" : "Beginner-Friendly Tier",
        status: "Pending Verification",
        purchasedAt: new Date(o.createdAt).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
        receiptRef: o.transactionRef,
      }));

    const formattedBookings = bookings.map((b) => ({
      id: String(b._id),
      title: "Live Mentorship & Stitch Review",
      dateLabel: b.dateStr,
      gmt8Time: b.timeSlotGMT8,
      pktTime: b.timeSlotStudentLocal,
      platform: b.platform,
      mentor: "Mimsy",
      topic: b.topic,
      meetingLink: b.meetingLink,
      status: "Confirmed",
    }));

    const pendingLiveOrders = pendingOrders
      .filter((o) => o.itemType === "live_session")
      .map((o) => ({
        id: String(o._id),
        orderId: String(o._id),
        title: o.itemTitle || "Live Mentorship & Stitch Review",
        dateLabel: "Requested Slot",
        gmt8Time: o.tier || "02:30 PM GMT+8",
        pktTime: "Pending Confirmation",
        platform: "Google Meet",
        mentor: "Mimsy",
        topic: "1-on-1 Stitch & Pattern Review",
        status: "Pending Verification",
        receiptRef: o.transactionRef,
      }));

    const allCourses = [...pendingCourseOrders, ...unlockedCourses];
    const allPatterns = [...pendingPatternOrders, ...unlockedPatterns];
    const allBookings = [...pendingLiveOrders, ...formattedBookings];

    return res.json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        skillLevel: user.skillLevel === "advanced" ? "Advanced" : "Beginner",
      },
      activeCourse: unlockedCourses[0] || allCourses[0] || null,
      unlockedCourses: allCourses,
      upcomingSession: allBookings[0] || null,
      liveBookings: allBookings,
      unlockedPatterns: allPatterns,
      pendingOrders,
      stats: {
        coursesInProgress: allCourses.length || 1,
        completedCourses: 3,
        totalHoursWatched: 18.5,
        certificatesEarned: 2,
      },
      nextLecture: {
        id: "lec-15",
        title: "Lecture 15 - Shaping the Ears & Embroidering Details",
        durationMins: 14,
      },
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Failed to load dashboard overview.", error: error.message });
  }
}

async function toggleProgress(req, res) {
  try {
    const { courseId, courseSlug, lectureId, lectureTitle } = req.body;
    const targetSlug = courseSlug || courseId || "basic-crochet-masterclass";

    if (!lectureId) {
      return res.status(400).json({ message: "lectureId is required." });
    }

    const user = req.user;
    const courseDoc = await Course.findOne({ slug: targetSlug });
    const totalLectures = courseDoc
      ? courseDoc.modules.reduce((sum, m) => sum + m.lectures.length, 0)
      : 20;

    let entry = user.courseProgress.find((c) => c.courseSlug === targetSlug);
    if (!entry) {
      entry = {
        courseId: courseDoc?._id,
        courseSlug: targetSlug,
        courseTitle: courseDoc?.title || "Basic Crochet Masterclass",
        completedLectureIds: [],
        lastWatchedLectureId: lectureId,
        lastWatchedLectureTitle: lectureTitle || lectureId,
        percentComplete: 0,
      };
      user.courseProgress.push(entry);
      entry = user.courseProgress[user.courseProgress.length - 1];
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
      Math.round((entry.completedLectureIds.length / Math.max(1, totalLectures)) * 100)
    );

    await user.save();

    return res.json({
      courseSlug: entry.courseSlug,
      completedLectureIds: entry.completedLectureIds,
      lastWatchedLectureId: entry.lastWatchedLectureId,
      lastWatchedLectureTitle: entry.lastWatchedLectureTitle,
      percentComplete: entry.percentComplete,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Could not update lecture progress.", error: error.message });
  }
}

module.exports = {
  getOverview,
  toggleProgress,
};
