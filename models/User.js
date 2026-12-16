const mongoose = require("mongoose");

const unlockedPatternSchema = new mongoose.Schema(
  {
    patternId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Pattern",
    },
    slug: { type: String, required: true },
    title: { type: String, required: true },
    tier: {
      type: String,
      enum: ["free", "beginner", "advanced"],
      default: "beginner",
    },
    hookSize: { type: String, default: "3.5mm hook" },
    pdfUrl: { type: String, default: "" },
    youtubeId: { type: String, default: "" },
    status: {
      type: String,
      enum: ["unlocked", "pending_review"],
      default: "unlocked",
    },
    completedRows: {
      type: [Number],
      default: [],
    },
    currentRow: {
      type: Number,
      default: 1,
    },
    totalRows: {
      type: Number,
      default: 8,
    },
    percentComplete: {
      type: Number,
      default: 0,
    },
    lastPracticedAt: {
      type: Date,
      default: Date.now,
    },
    unlockedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const enrolledCourseSchema = new mongoose.Schema(
  {
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
    },
    title: { type: String, required: true },
    slug: { type: String, required: true },
    level: { type: String, default: "Beginner to Intermediate" },
    totalLectures: { type: Number, default: 0 },
    completedLectureIds: {
      type: [String],
      default: [],
    },
    lastWatchedLectureId: {
      type: String,
      default: "",
    },
    lastWatchedLectureTitle: {
      type: String,
      default: "",
    },
    percentComplete: {
      type: Number,
      default: 0,
    },
    // First time the student opened this course (drives the welcome screen).
    startedAt: { type: Date, default: null },
    // Last time the student opened it or changed lecture progress.
    lastActivityAt: { type: Date, default: null },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  passwordHash: {
    type: String,
    required: true,
  },
  role: {
    type: String,
    enum: ["student", "admin"],
    default: "student",
  },
  skillLevel: {
    type: String,
    enum: ["Beginner", "Advanced"],
    default: "Beginner",
  },
  timezone: {
    type: String,
    default: "Asia/Karachi",
  },
  avatarUrl: {
    type: String,
    default: "",
  },
  twoFactorEnabled: {
    type: Boolean,
    default: false,
  },
  isEmailVerified: {
    type: Boolean,
    default: false,
  },
  activeDays: {
    type: Number,
    default: 1,
  },
  // Last authenticated request, at most hourly resolution (see protect()).
  lastActiveAt: {
    type: Date,
    default: null,
  },
  unlockedPatterns: {
    type: [unlockedPatternSchema],
    default: [],
  },
  enrolledCourses: {
    type: [enrolledCourseSchema],
    default: [],
  },
  bookmarkedResourceIds: {
    type: [mongoose.Schema.Types.ObjectId],
    ref: "ResourceItem",
    default: [],
  },
  savedStitchNotes: {
    type: [
      new mongoose.Schema(
        {
          id: { type: String, required: true },
          topicTitle: { type: String, required: true, trim: true },
          questionOrNote: { type: String, required: true, trim: true },
          instructorReply: { type: String, default: "" },
          createdAt: { type: Date, default: Date.now },
        },
        { _id: false }
      ),
    ],
    default: [],
  },
  passwordChangedAt: {
    type: Date,
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model("User", userSchema);
