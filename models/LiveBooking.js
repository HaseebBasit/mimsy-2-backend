const mongoose = require("mongoose");

const liveBookingSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    topic: {
      type: String,
      default: "Reviewing Amigurumi Decreases",
    },
    dateStr: {
      type: String,
      required: true,
    },
    timeSlotGMT8: {
      type: String,
      required: true,
    },
    timeSlotStudentLocal: {
      type: String,
      required: true,
    },
    platform: {
      type: String,
      enum: ["Google Meet", "Zoom"],
      default: "Google Meet",
    },
    meetingLink: {
      type: String,
      default: "https://meet.google.com/mimsy-stitch-1on1",
    },
    instructorNotes: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      enum: ["upcoming", "completed"],
      default: "upcoming",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("LiveBooking", liveBookingSchema);
