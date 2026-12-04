const mongoose = require("mongoose");

const timestampSchema = new mongoose.Schema(
  {
    time: { type: String, required: true },
    label: { type: String, required: true },
  },
  { _id: false }
);

const lectureSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    durationMins: { type: Number, required: true },
    youtubeId: { type: String, default: "" },
    youtubeUrl: { type: String, default: "" },
    notes: { type: String, default: "" },
    pdfGuideUrl: { type: String, default: "" },
    timestamps: { type: [timestampSchema], default: [] },
  },
  { _id: false }
);

const moduleSchema = new mongoose.Schema(
  {
    moduleTitle: { type: String, required: true },
    lectures: { type: [lectureSchema], default: [] },
  },
  { _id: false }
);

const courseSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true },
    category: { type: String, default: "Masterclass Course" },
    level: {
      type: String,
      enum: ["Beginner", "Beginner to Intermediate", "Advanced"],
      default: "Beginner",
    },
    description: { type: String, default: "" },
    thumbnailUrl: { type: String, default: "" },
    priceUSD: { type: Number, required: true },
    pricePKR: { type: Number, required: true },
    isPublished: { type: Boolean, default: true },
    enrolledCount: { type: Number, default: 0 },
    downloadCount: { type: Number, default: 0 },
    previewYoutubeId: { type: String, default: "" },
    previewYoutubeUrl: { type: String, default: "" },
    pdfGuideUrl: { type: String, default: "" },
    pdfPublicId: { type: String, default: "" },
    pdfFileName: { type: String, default: "" },
    totalLectures: { type: Number, default: 0 },
    totalHours: { type: Number, default: 0 },
    pdfCount: { type: Number, default: 0 },
    modules: { type: [moduleSchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Course", courseSchema);
