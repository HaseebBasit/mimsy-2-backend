const mongoose = require("mongoose");

const patternStepSchema = new mongoose.Schema(
  {
    rowNumber: { type: Number, required: true },
    instruction: { type: String, required: true },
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
    isFree: { type: Boolean, default: false },
    isPublished: { type: Boolean, default: true },
    downloadsCount: { type: Number, default: 0 },
    beginnerTier: { type: tierDetailsSchema, default: undefined },
    advancedTier: { type: tierDetailsSchema, default: undefined },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Pattern", patternSchema);
