const mongoose = require("mongoose");

const stitchQuestionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: false,
  },
  studentName: {
    type: String,
    required: true,
    trim: true,
  },
  studentEmail: {
    type: String,
    default: "",
    trim: true,
  },
  courseTitle: {
    type: String,
    required: true,
    trim: true,
  },
  courseSlug: {
    type: String,
    required: true,
    trim: true,
  },
  lectureTitle: {
    type: String,
    default: "Lecture 14 - Mastering the Magic Ring & Amigurumi Bases",
    trim: true,
  },
  timestampLabel: {
    type: String,
    default: "08:15",
    trim: true,
  },
  questionText: {
    type: String,
    required: true,
    trim: true,
  },
  instructorReply: {
    type: String,
    default: "",
    trim: true,
  },
  status: {
    type: String,
    enum: ["pending", "resolved"],
    default: "pending",
  },
  repliedAt: {
    type: Date,
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model("StitchQuestion", stitchQuestionSchema);
