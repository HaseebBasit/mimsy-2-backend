const mongoose = require("mongoose");

const patternStepSchema = new mongoose.Schema(
  {
    rowNumber: { type: Number, required: true },
    title: { type: String, default: "" },
    instruction: { type: String, required: true },
    stitchCount: { type: String, default: "" },
  },
  { _id: false }
);

const tierDetailsSchema = new mongoose.Schema(
  {
    priceUSD: { type: Number, required: true, default: 0 },
    pricePKR: { type: Number, required: true, default: 0 },
    pdfUrl: { type: String, default: "" },
    pdfPublicId: { type: String, default: "" },
    pdfFileName: { type: String, default: "" },
    youtubeId: { type: String, default: "" },
    youtubeUrl: { type: String, default: "" },
    totalRows: { type: Number, default: 8 },
    steps: { type: [patternStepSchema], default: [] },
  },
  { _id: false }
);

const patternSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true },
    category: { type: String, required: true },
    hookSize: { type: String, required: true },
    yarnWeight: { type: String, default: "Cotton DK (Weight 3)" },
    estimatedTime: { type: String, default: "2–3 hours" },
    thumbnailUrl: { type: String, default: "" },
    coverImage: { type: String, default: "" },
    galleryImages: { type: [String], default: [] },
    beginnerVideoUrl: { type: String, default: "" },
    advancedVideoUrl: { type: String, default: "" },
    videoUrl: { type: String, default: "" },
    beginnerPdfUrl: { type: String, default: "" },
    advancedPdfUrl: { type: String, default: "" },
    beginnerRows: { type: [patternStepSchema], default: [] },
    advancedRows: { type: [patternStepSchema], default: [] },
    isFree: { type: Boolean, default: false },
    isPublished: { type: Boolean, default: true },
    downloadsCount: { type: Number, default: 0 },
    downloadCount: { type: Number, default: 0 },
    enrolledCount: { type: Number, default: 0 },
    beginnerTier: { type: tierDetailsSchema, default: undefined },
    advancedTier: { type: tierDetailsSchema, default: undefined },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Pattern", patternSchema);
