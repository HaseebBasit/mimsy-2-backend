const User = require("../models/User");
const LiveBooking = require("../models/LiveBooking");
const StitchQuestion = require("../models/StitchQuestion");
const Course = require("../models/Course");

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function courseLectureCount(course) {
  if (!course) return 0;
  return (
    Number(course.totalLectures) ||
    (course.modules || []).reduce((sum, m) => sum + (m.lectures?.length || 0), 0)
  );
}

function timeOf(date) {
  return date ? new Date(date).getTime() : 0;
}

/**
 * One enrollment with its numbers taken from the course as it is now, so a
 * course that gained or lost lectures still shows a correct bar.
 */
function summarizeEnrollment(entry, coursesBySlug) {
  const course = coursesBySlug.get(entry.slug);
  const total = courseLectureCount(course) || Number(entry.totalLectures) || 0;
  const done = Math.min(entry.completedLectureIds?.length ?? 0, total || Infinity);
  return {
    slug: entry.slug,
    title: course?.title || entry.title,
    completedCount: done,
    totalLectures: total,
    percentComplete: total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0,
    lastWatchedLectureTitle: entry.lastWatchedLectureTitle || "",
    startedAt: entry.startedAt || null,
    lastActivityAt: entry.lastActivityAt || entry.startedAt || null,
  };
}

async function getAdminStudentProgress(_req, res) {
  try {
    const [students, liveBookings, questions, courses] = await Promise.all([
      User.find({ role: "student" }).sort({ createdAt: -1 }),
      LiveBooking.find({}).sort({ createdAt: -1 }),
      StitchQuestion.find({}).sort({ createdAt: -1 }),
      Course.find({}).select("slug title totalLectures modules.lectures.id"),
    ]);
    const coursesBySlug = new Map(courses.map((c) => [c.slug, c]));
    const weekAgo = Date.now() - WEEK_MS;
    const recentQuestionEmails = new Set(
      questions
        .filter((q) => timeOf(q.createdAt) >= weekAgo && q.studentEmail)
        .map((q) => String(q.studentEmail).toLowerCase())
    );
    let activeLearnersThisWeek = 0;
    const allEnrollments = [];

    const studentsDirectory = students.map((student) => {
      // Most recently active course first; the first one is shown in the table.
      const enrollments = (student.enrolledCourses || [])
        .map((entry) => summarizeEnrollment(entry, coursesBySlug))
        .sort((a, b) => timeOf(b.lastActivityAt) - timeOf(a.lastActivityAt));
      allEnrollments.push(...enrollments);
      const primaryCourse = enrollments[0] || null;

      const lastActive = Math.max(
        timeOf(student.lastActiveAt),
        ...enrollments.map((e) => timeOf(e.lastActivityAt))
      );
      if (
        lastActive >= weekAgo ||
        recentQuestionEmails.has(String(student.email || "").toLowerCase())
      ) {
        activeLearnersThisWeek += 1;
      }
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
        otherCoursesCount: Math.max(0, enrollments.length - 1),
        lastActiveAt: lastActive ? new Date(lastActive) : null,
        percentComplete: primaryCourse?.percentComplete ?? 0,
        completedLecturesCount: primaryCourse?.completedCount ?? 0,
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
        enrolledCourses: enrollments.map((c) => ({
          slug: c.slug,
          title: c.title,
          percentComplete: c.percentComplete,
          completedCount: c.completedCount,
          totalLectures: c.totalLectures,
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

    // Average over every enrollment, not only each student's first course.
    const enrolledPercents = allEnrollments
      .filter((e) => e.totalLectures > 0)
      .map((e) => e.percentComplete);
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
        activeLearnersThisWeek,
        totalStudents: students.length,
        completedCourses: allEnrollments.filter((e) => e.percentComplete >= 100).length,
        unansweredQuestionsCount,
      },
      studentsDirectory,
      stitchQuestions: sortedQuestions,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load student progress and stitch Q&A inbox.",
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
    });
  }
}

module.exports = {
  getAdminStudentProgress,
  replyToStitchQuestion,
};
