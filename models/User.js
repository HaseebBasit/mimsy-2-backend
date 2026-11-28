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
    totalLectures: { type: Number, default: 20 },
    completedLectureIds: {
      type: [String],
      default: [],
    },
    lastWatchedLectureId: {
      type: String,
      default: "lec-14",
    },
    lastWatchedLectureTitle: {
      type: String,
      default: "Lecture 14 - Mastering the Magic Ring & Amigurumi Bases",
    },
    percentComplete: {
      type: Number,
      default: 0,
    },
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
  activeDays: {
    type: Number,
    default: 12,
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
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model("User", userSchema);
