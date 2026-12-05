const mongoose = require("mongoose");

const checklistItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    label: { type: String, required: true },
    done: { type: Boolean, default: false },
  },
  { _id: false }
);

const liveBookingSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    studentName: {
      type: String,
      default: "",
      trim: true,
    },
    topic: {
      type: String,
      default: "Amigurumi Decreases & Tension Check",
      trim: true,
    },
    mentorName: {
      type: String,
      default: "Mimsy",
    },
    patternSlug: {
      type: String,
      default: "",
    },
    dateStr: {
      type: String,
      default: "",
    },
    dateLabel: {
      type: String,
      default: "",
    },
    timeSlotGMT8: {
      type: String,
      required: true,
    },
    timeSlotStudentLocal: {
      type: String,
      default: "",
    },
    timeSlotLocal: {
      type: String,
      default: "",
    },
    platform: {
      type: String,
      enum: ["Google Meet", "Zoom"],
      default: "Google Meet",
    },
    paymentMethod: {
      type: String,
      enum: ["Local Bank", "JazzCash", "EasyPaisa"],
      default: "JazzCash",
    },
    transactionId: {
      type: String,
      default: "",
    },
    receiptImageUrl: {
      type: String,
      default: "",
    },
    receiptPublicId: {
      type: String,
      default: "",
    },
    // Absolute session start (UTC); used to stop two students booking one slot.
    slotStartAt: {
      type: Date,
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: [
        "pending_verification",
        "confirmed",
        "completed",
        "rejected",
        "upcoming",
      ],
      default: "pending_verification",
    },
    meetingLink: {
      type: String,
      default: "",
    },
    meetingId: {
      type: String,
      default: "",
    },
    meetingPasscode: {
      type: String,
      default: "",
    },
    passcode: {
      type: String,
      default: "",
    },
    instructorNotes: {
      type: String,
      default: "",
    },
    postClassChecklist: {
      type: [checklistItemSchema],
      default: [
        {
          id: "chk-1",
          label: "Practice invisible decreases (front loops only) for clean shaping",
          done: false,
        },
        {
          id: "chk-2",
          label: "Check stitch tension gauge after row 15 before stuffing",
          done: false,
        },
        {
          id: "chk-3",
          label: "Upload progress photo inside your course checklist",
          done: false,
        },
      ],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("LiveBooking", liveBookingSchema);
