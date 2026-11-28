const User = require("../models/User");
const LiveBooking = require("../models/LiveBooking");
const StitchQuestion = require("../models/StitchQuestion");

async function getAdminStudentProgress(_req, res) {
  try {
    const [students, liveBookings, questions] = await Promise.all([
      User.find({ role: "student" }).sort({ createdAt: -1 }),
      LiveBooking.find({}).sort({ createdAt: -1 }),
      StitchQuestion.find({}).sort({ createdAt: -1 }),
    ]);

    const studentsDirectory = students.map((student) => {
      const primaryCourse = (student.enrolledCourses || [])[0] || null;
      const studentBookings = liveBookings.filter(
        (b) => String(b.userId) === String(student._id)
      );

      return {
        id: String(student._id),
        name: student.name || "Student",
        email: student.email || "",
        avatarUrl: student.avatarUrl || "",
        skillLevel: student.skillLevel || "Beginner",
        enrolledCourseTitle:
          primaryCourse?.title || "No active course yet",
        percentComplete: primaryCourse?.percentComplete ?? 0,
        completedLecturesCount: primaryCourse?.completedLectureIds?.length ?? 0,
        totalLecturesCount: primaryCourse?.totalLectures ?? 0,
        lastWatchedLecture: primaryCourse
          ? primaryCourse.lastWatchedLectureTitle || "Not started yet"
          : "No lectures watched yet",
        estimatedCompletionDate: !primaryCourse
          ? "N/A"
          : (primaryCourse.percentComplete ?? 0) >= 100
            ? "Completed"
            : (primaryCourse.percentComplete ?? 0) >= 85
              ? "Nearly Complete"
              : "In Progress",
        unlockedPatternsCount: (student.unlockedPatterns || []).length,
        unlockedPatterns: (student.unlockedPatterns || []).map((p) => ({
          slug: p.slug,
          title: p.title,
          tier: p.tier,
          percentComplete: p.percentComplete ?? 0,
        })),
        enrolledCourses: (student.enrolledCourses || []).map((c) => ({
          slug: c.slug,
          title: c.title,
          percentComplete: c.percentComplete ?? 0,
          completedCount: c.completedLectureIds?.length ?? 0,
          totalLectures: c.totalLectures ?? 20,
        })),
        liveSessionsCount: studentBookings.length,
        liveSessions: studentBookings.slice(0, 4).map((b) => ({
          id: String(b._id),
          topic: b.topic,
          dateStr: b.dateStr || b.dateLabel,
          status: b.status,
          platform: b.platform,
        })),
      };
    });

    const enrolledPercents = studentsDirectory
      .filter((s) => s.totalLecturesCount > 0)
      .map((s) => s.percentComplete);
    const avgCompletionRate =
      enrolledPercents.length > 0
        ? Math.round(
            enrolledPercents.reduce((sum, v) => sum + v, 0) /
              enrolledPercents.length
          )
        : 0;

    const sortedQuestions = [...questions]
      .sort((a, b) => {
        if (a.status === b.status) {
          return (
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        }
        return a.status === "pending" ? -1 : 1;
      })
      .map((q) => ({
        id: String(q._id),
        studentName: q.studentName,
        studentEmail: q.studentEmail || "",
        courseTitle: q.courseTitle,
        courseSlug: q.courseSlug,
        lectureTitle: q.lectureTitle,
        timestampLabel: q.timestampLabel,
        questionText: q.questionText,
        instructorReply: q.instructorReply || "",
        status: q.status,
        repliedAt: q.repliedAt,
        createdAt: q.createdAt,
      }));

    const unansweredQuestionsCount = sortedQuestions.filter(
      (q) => q.status === "pending"
    ).length;

    const trendLabel =
      students.length === 0
        ? "No students enrolled yet"
        : `${enrolledPercents.length} active course enrollment${
            enrolledPercents.length === 1 ? "" : "s"
          }`;

    return res.json({
      kpis: {
        avgCompletionRate,
        trendLabel,
        activeLearnersThisWeek: students.length,
        unansweredQuestionsCount,
      },
      studentsDirectory,
      stitchQuestions: sortedQuestions,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load student progress and stitch Q&A inbox.",
      error: error.message,
    });
  }
}

async function replyToStitchQuestion(req, res) {
  try {
    const { id } = req.params;
    const { replyText, markResolved = true } = req.body || {};

    const question = await StitchQuestion.findById(id);
    if (!question) {
      return res.status(404).json({ message: "Stitch question not found." });
    }

    if (typeof replyText === "string" && replyText.trim()) {
      question.instructorReply = replyText.trim();
    }
    question.status = markResolved !== false ? "resolved" : "pending";
    if (question.status === "resolved") {
      question.repliedAt = new Date();
    }

    await question.save();

    const unansweredQuestionsCount = await StitchQuestion.countDocuments({
      status: "pending",
    });

    return res.json({
      question: {
        id: String(question._id),
        studentName: question.studentName,
        studentEmail: question.studentEmail || "",
        courseTitle: question.courseTitle,
        courseSlug: question.courseSlug,
        lectureTitle: question.lectureTitle,
        timestampLabel: question.timestampLabel,
        questionText: question.questionText,
        instructorReply: question.instructorReply || "",
        status: question.status,
        repliedAt: question.repliedAt,
        createdAt: question.createdAt,
      },
      unansweredQuestionsCount,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not save reply to stitch question.",
      error: error.message,
    });
  }
}

module.exports = {
  getAdminStudentProgress,
  replyToStitchQuestion,
};
