const { isTrustedReceiptUrl } = require("../utils/receipts");
const Course = require("../models/Course");
const Order = require("../models/Order");
const StitchQuestion = require("../models/StitchQuestion");
const User = require("../models/User");
const {
  isStripePaymentMethod,
  normalizePaymentMethod,
} = require("../utils/paymentMethod");
const {
  incrementApprovedOrderCatalogCounters,
} = require("../utils/patternHelpers");
const { notifyOrderApproved } = require("../utils/studentEmails");

function buildEffectiveCourseModules(course) {
  if (Array.isArray(course.modules) && course.modules.length > 0) {
    return course.modules;
  }

  return [
    {
      moduleTitle: "Course Overview & Lesson",
      lectures: [
        {
          id: `${course.slug}-lesson-1`,
          title: course.title,
          durationMins: Math.max(10, Number(course.totalHours) ? 18 : 15),
          youtubeId: course.previewYoutubeId || "",
          youtubeUrl: course.previewYoutubeUrl || "",
          notes:
            course.description ||
            `Step-by-step video walkthrough for ${course.title}.`,
          pdfGuideUrl: course.pdfGuideUrl || "",
          timestamps: [],
        },
      ],
    },
  ];
}

/**
 * GET /api/courses/public
 * Public catalog of all published courses (100% admin-managed).
 */
async function getPublicCourses(_req, res) {
  try {
    const courses = await Course.find({
      isPublished: { $ne: false },
    }).sort({ createdAt: -1 });

    return res.json({
      courses: courses.map((course) => {
        const modules = buildEffectiveCourseModules(course);
        const totalLectures =
          course.totalLectures ||
          modules.reduce((sum, m) => sum + (m.lectures?.length || 0), 0);

        return {
          id: String(course._id),
          slug: course.slug,
          title: course.title,
          category: course.category || "Masterclass Course",
          level: course.level || "Beginner to Intermediate",
          description: course.description || "",
          thumbnailUrl: course.thumbnailUrl || "",
          isFree: Number(course.priceUSD) === 0,
          priceUSD: Number(course.priceUSD) || 0,
          pricePKR: Number(course.pricePKR) || 0,
          totalLectures,
          totalHours: Number(course.totalHours) || 0,
          pdfCount: Number(course.pdfCount) || (course.pdfGuideUrl ? 1 : 0),
          previewYoutubeId: course.previewYoutubeId || "",
          previewYoutubeUrl: course.previewYoutubeUrl || "",
          videoUrl:
            course.previewYoutubeUrl ||
            (course.previewYoutubeId
              ? `https://www.youtube.com/watch?v=${course.previewYoutubeId}`
              : ""),
          pdfGuideUrl: course.pdfGuideUrl || "",
          pdfUrl: course.pdfGuideUrl || "",
          pdfFileName: course.pdfFileName || "",
          createdAt: course.createdAt,
        };
      }),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load public courses catalog.",
    });
  }
}

/**
 * GET /api/courses/student-catalog
 * Returns all published courses with the authenticated student's exact status
 * ('unlocked' | 'pending' | 'locked'), progress, and pending receipt details.
 */
async function getStudentCatalog(req, res) {
  try {
    const user = req.user;
    const [courses, orders] = await Promise.all([
      Course.find({ isPublished: { $ne: false } }).sort({ createdAt: -1 }),
      Order.find({
        userId: user._id,
        itemType: "course",
      }).sort({ createdAt: -1 }),
    ]);

    const catalog = courses.map((course) => {
      const enrolled = (user.enrolledCourses || []).find(
        (e) =>
          e.slug === course.slug ||
          (e.courseId && String(e.courseId) === String(course._id))
      );

      const latestOrder = orders.find(
        (o) =>
          o.itemId === course.slug ||
          (o.courseId && String(o.courseId) === String(course._id))
      );

      const courseIsFree = Number(course.priceUSD) === 0;
      let enrollmentStatus = "locked";
      if (courseIsFree || enrolled || latestOrder?.status === "approved") {
        enrollmentStatus = "unlocked";
      } else if (latestOrder?.status === "pending") {
        enrollmentStatus = "pending";
      }

      const modules = buildEffectiveCourseModules(course);
      const totalLectures =
        course.totalLectures ||
        modules.reduce((sum, m) => sum + (m.lectures?.length || 0), 0);

      return {
        id: String(course._id),
        title: course.title,
        slug: course.slug,
        level: course.level,
        description: course.description,
        priceUSD: course.priceUSD,
        pricePKR: course.pricePKR,
        totalLectures,
        totalHours: course.totalHours,
        pdfCount: course.pdfCount,
        modules,
        enrollmentStatus,
        // Paid course whose payment Mimsy has verified.
        verifiedPurchase:
          enrollmentStatus === "unlocked" &&
          !courseIsFree &&
          (latestOrder?.status === "approved" || Boolean(enrolled)),
        percentComplete: enrolled?.percentComplete ?? 0,
        completedLectureIds: enrolled?.completedLectureIds ?? [],
        lastWatchedLectureId: enrolled?.lastWatchedLectureId ?? "",
        lastWatchedLectureTitle: enrolled?.lastWatchedLectureTitle ?? "",
        pendingOrder:
          enrollmentStatus === "pending" && latestOrder
            ? {
                orderId: String(latestOrder._id),
                paymentMethod: latestOrder.paymentMethod,
                transactionId:
                  latestOrder.transactionId || latestOrder.transactionRef,
                submittedAt: latestOrder.createdAt,
              }
            : null,
      };
    });

    return res.json({ courses: catalog });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load student course catalog.",
    });
  }
}

async function enrollCourseForStudent(student, course) {
  let enrolled = (student.enrolledCourses || []).find(
    (c) =>
      c.slug === course.slug ||
      (c.courseId && String(c.courseId) === String(course._id))
  );

  if (!enrolled) {
    const firstLecture = course.modules?.[0]?.lectures?.[0];
    student.enrolledCourses.unshift({
      courseId: course._id,
      title: course.title,
      slug: course.slug,
      level: course.level,
      totalLectures:
        course.totalLectures ||
        (course.modules || []).reduce((sum, m) => sum + (m.lectures?.length || 0), 0),
      completedLectureIds: [],
      lastWatchedLectureId: firstLecture?.id || "",
      lastWatchedLectureTitle: firstLecture?.title || "",
      percentComplete: 0,
    });
    await student.save();
    enrolled = student.enrolledCourses[0];
  }

  return enrolled;
}

/**
 * POST /api/courses/:slug/claim-free
 * Unlocks/enrolls a free ($0) course immediately with zero receipt upload.
 */
async function claimFreeCourse(req, res) {
  try {
    const { slug } = req.params;
    const course = await Course.findOne({
      slug,
      isPublished: { $ne: false },
    });
    if (!course) {
      return res.status(404).json({ message: "Course not found." });
    }

    if (Number(course.priceUSD) !== 0) {
      return res.status(400).json({
        message: "This course requires payment verification.",
      });
    }

    const enrolled = await enrollCourseForStudent(req.user, course);
    const existingOrder = await Order.findOne({
      userId: req.user._id,
      itemType: "course",
      itemId: course.slug,
      status: "approved",
    });

    if (!existingOrder) {
      await Order.create({
        userId: req.user._id,
        courseId: course._id,
        itemType: "course",
        itemId: course.slug,
        itemTitle: course.title,
        tier: course.level || "Beginner",
        amountUSD: 0,
        amountPKR: 0,
        paymentMethod: "Free Access",
        transactionId: `FREE-CRS-${Date.now()}`,
        transactionRef: `FREE-CRS-${Date.now()}`,
        receiptImageUrl: "",
        status: "approved",
      });
    }

    return res.status(200).json({
      message: "Free course unlocked immediately in your library.",
      enrollmentStatus: "unlocked",
      pdfUrl: course.pdfGuideUrl || "",
      videoUrl: course.previewYoutubeUrl || "",
      enrolledCourse: enrolled,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not claim free course.",
    });
  }
}

/**
 * POST /api/courses/:slug/purchase-receipt
 * Saves a manual transfer receipt (Bank Transfer / JazzCash / EasyPaisa)
 * or unlocks free ($0) courses immediately without requiring a receipt.
 */
async function submitPurchaseReceipt(req, res) {
  try {
    const { slug } = req.params;
    const { paymentMethod, transactionId, receiptImageUrl } = req.body;

    const course = await Course.findOne({ slug });
    if (!course) {
      return res.status(404).json({ message: "Course not found." });
    }

    if (Number(course.priceUSD) === 0) {
      req.params.slug = course.slug;
      return claimFreeCourse(req, res);
    }

    if (!transactionId || !String(transactionId).trim().slice(0, 64) || !receiptImageUrl) {
      return res.status(400).json({
        message:
          "Transaction ID / Reference Number and payment receipt screenshot are required.",
      });
    }

    if (!isTrustedReceiptUrl(receiptImageUrl)) {
      return res.status(400).json({
        message: "Please upload your payment receipt screenshot again.",
      });
    }

    if (isStripePaymentMethod(paymentMethod)) {
      return res.status(400).json({
        message:
          "Stripe / Card payments are disabled. Please pay via Local Bank, JazzCash, or EasyPaisa.",
      });
    }

    const normalizedMethod = normalizePaymentMethod(paymentMethod);

    const order = await Order.create({
      userId: req.user._id,
      courseId: course._id,
      itemType: "course",
      itemId: course.slug,
      itemTitle: course.title,
      tier: course.level,
      amountUSD: course.priceUSD,
      amountPKR: course.pricePKR,
      paymentMethod: normalizedMethod,
      transactionId: String(transactionId).trim().slice(0, 64),
      transactionRef: String(transactionId).trim().slice(0, 64),
      receiptImageUrl: receiptImageUrl || "",
      status: "pending",
    });

    return res.status(201).json({
      message: "Payment screenshot submitted for verification.",
      enrollmentStatus: "pending",
      order: {
        orderId: String(order._id),
        paymentMethod: order.paymentMethod,
        transactionId: order.transactionId,
        submittedAt: order.createdAt,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not submit payment receipt.",
    });
  }
}

/**
 * PATCH /api/courses/orders/:orderId/verify
 * Approves or rejects a pending course receipt order and unlocks the course
 * inside User.enrolledCourses on approval.
 */
async function verifyCourseOrder(req, res) {
  try {
    if (!req.user || req.user.role !== "admin") {
      return res.status(403).json({ message: "Admin access required." });
    }

    const { orderId } = req.params;
    const { action = "approve", adminNote = "" } = req.body || {};

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    if (action === "reject") {
      order.status = "rejected";
      order.adminNote = adminNote;
      await order.save();
      return res.json({ enrollmentStatus: "locked", order });
    }

    const student = await User.findById(order.userId);
    if (!student) {
      return res.status(404).json({ message: "Student account not found." });
    }

    const wasAlreadyApproved = order.status === "approved";
    order.status = "approved";
    order.adminNote = adminNote;
    await order.save();
    await incrementApprovedOrderCatalogCounters(order, wasAlreadyApproved);

    const course =
      (order.courseId && (await Course.findById(order.courseId))) ||
      (await Course.findOne({ slug: order.itemId }));

    if (course) {
      const alreadyEnrolled = (student.enrolledCourses || []).some(
        (c) =>
          c.slug === course.slug ||
          (c.courseId && String(c.courseId) === String(course._id))
      );

      if (!alreadyEnrolled) {
        const firstLecture = course.modules?.[0]?.lectures?.[0];
        student.enrolledCourses.unshift({
          courseId: course._id,
          title: course.title,
          slug: course.slug,
          level: course.level,
          totalLectures:
            course.totalLectures ||
            course.modules.reduce((sum, m) => sum + m.lectures.length, 0),
          completedLectureIds: [],
          lastWatchedLectureId: firstLecture?.id || "",
          lastWatchedLectureTitle: firstLecture?.title || "",
          percentComplete: 0,
        });
        await student.save();
      }
    }

    if (!wasAlreadyApproved) {
      notifyOrderApproved({ order, student });
    }

    return res.json({
      message: "Course order approved and unlocked.",
      enrollmentStatus: "unlocked",
      order,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not verify course order.",
    });
  }
}

/**
 * POST /api/courses/:slug/open
 * Called when a student opens a course they can access. Makes sure the
 * enrollment exists (free courses and approved orders), records activity, and
 * reports whether this is the first time so the portal can welcome them.
 */
async function openCourse(req, res) {
  try {
    const { slug } = req.params;
    const course = await Course.findOne({ slug, isPublished: { $ne: false } });
    if (!course) {
      return res.status(404).json({ message: "Course not found." });
    }

    const student = req.user;
    const isFree = Number(course.priceUSD) === 0;
    let enrolled = (student.enrolledCourses || []).find(
      (c) =>
        c.slug === course.slug ||
        (c.courseId && String(c.courseId) === String(course._id))
    );

    if (!enrolled) {
      const approved = isFree
        ? null
        : await Order.findOne({
            userId: student._id,
            itemType: "course",
            status: "approved",
            $or: [{ itemId: course.slug }, { courseId: course._id }],
          });
      if (!isFree && !approved) {
        return res.status(403).json({ message: "This course is not unlocked yet." });
      }
      enrolled = await enrollCourseForStudent(student, course);
    }

    const firstOpen = !enrolled.startedAt;
    const now = new Date();
    if (firstOpen) enrolled.startedAt = now;
    enrolled.lastActivityAt = now;
    student.lastActiveAt = now;
    await student.save();

    return res.json({
      firstOpen,
      verifiedPurchase: !isFree,
      courseTitle: course.title,
      totalLectures:
        course.totalLectures ||
        (course.modules || []).reduce((sum, m) => sum + (m.lectures?.length || 0), 0),
    });
  } catch (error) {
    return res.status(500).json({ message: "Could not open course." });
  }
}

/**
 * PATCH /api/courses/:slug/lectures/:lectureId/toggle
 * Verifies the user has unlocked access to :slug, toggles lecture completion,
 * recalculates percentComplete, and persists to MongoDB.
 */
async function toggleCourseLecture(req, res) {
  try {
    const { slug, lectureId } = req.params;
    const { lectureTitle } = req.body || {};

    const courseDoc = await Course.findOne({ slug });
    let enrolled = (req.user.enrolledCourses || []).find((c) => c.slug === slug);

    if (!enrolled && courseDoc && Number(courseDoc.priceUSD) === 0) {
      enrolled = await enrollCourseForStudent(req.user, courseDoc);
    }

    if (!enrolled) {
      return res.status(403).json({
        message: "You must unlock this course before tracking lecture progress.",
      });
    }
    const totalLectures =
      courseDoc?.totalLectures ||
      enrolled.totalLectures ||
      (courseDoc
        ? courseDoc.modules.reduce((sum, m) => sum + m.lectures.length, 0)
        : 20);

    const idx = enrolled.completedLectureIds.indexOf(lectureId);
    if (idx >= 0) {
      enrolled.completedLectureIds.splice(idx, 1);
    } else {
      enrolled.completedLectureIds.push(lectureId);
    }

    enrolled.lastWatchedLectureId = lectureId;
    if (lectureTitle) {
      enrolled.lastWatchedLectureTitle = lectureTitle;
    }
    enrolled.percentComplete = Math.min(
      100,
      Math.round(
        (enrolled.completedLectureIds.length / Math.max(1, totalLectures)) * 100
      )
    );
    enrolled.totalLectures = totalLectures;
    enrolled.lastActivityAt = new Date();
    if (!enrolled.startedAt) enrolled.startedAt = enrolled.lastActivityAt;

    await req.user.save();

    return res.json({
      courseSlug: enrolled.slug,
      completedLectureIds: enrolled.completedLectureIds,
      lastWatchedLectureId: enrolled.lastWatchedLectureId,
      lastWatchedLectureTitle: enrolled.lastWatchedLectureTitle,
      percentComplete: enrolled.percentComplete,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not toggle lecture progress.",
    });
  }
}

async function getCourseQuestions(req, res) {
  try {
    const questions = await StitchQuestion.find({
      courseSlug: req.params.slug,
    }).sort({ createdAt: -1 });

    return res.json({
      questions: questions.map((q) => ({
        id: String(q._id),
        studentName: q.studentName,
        lectureTitle: q.lectureTitle,
        timestampLabel: q.timestampLabel,
        questionText: q.questionText,
        instructorReply: q.instructorReply || "",
        status: q.status,
        repliedAt: q.repliedAt,
        createdAt: q.createdAt,
      })),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not load lecture questions.",
    });
  }
}

async function postCourseQuestion(req, res) {
  try {
    const { slug } = req.params;
    const { lectureTitle, timestampLabel, questionText } = req.body;
    if (!questionText || !String(questionText).trim()) {
      return res
        .status(400)
        .json({ message: "questionText is required." });
    }

    const course = await Course.findOne({ slug });
    const created = await StitchQuestion.create({
      userId: req.user._id,
      studentName: req.user.name || "Student",
      studentEmail: req.user.email || "",
      courseTitle: course?.title || slug,
      courseSlug: slug,
      lectureTitle: String(lectureTitle || "Course Lecture").trim(),
      timestampLabel: String(timestampLabel || "00:00").trim(),
      questionText: String(questionText).trim(),
      status: "pending",
    });

    return res.status(201).json({
      question: {
        id: String(created._id),
        studentName: created.studentName,
        lectureTitle: created.lectureTitle,
        timestampLabel: created.timestampLabel,
        questionText: created.questionText,
        instructorReply: created.instructorReply || "",
        status: created.status,
        repliedAt: created.repliedAt,
        createdAt: created.createdAt,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not submit stitch question.",
    });
  }
}

module.exports = {
  getPublicCourses,
  getStudentCatalog,
  claimFreeCourse,
  submitPurchaseReceipt,
  verifyCourseOrder,
  toggleCourseLecture,
  openCourse,
  getCourseQuestions,
  postCourseQuestion,
};
