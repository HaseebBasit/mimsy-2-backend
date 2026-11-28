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
      enum: ["beginner", "advanced", "free"],
      default: "beginner",
    },
    unlockedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const courseProgressSchema = new mongoose.Schema(
  {
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
    },
    courseSlug: { type: String, required: true },
    courseTitle: { type: String, required: true },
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
    enum: ["beginner", "advanced"],
    default: "beginner",
  },
  unlockedPatterns: {
    type: [unlockedPatternSchema],
    default: [],
  },
  courseProgress: {
    type: [courseProgressSchema],
    default: [],
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model("User", userSchema);
