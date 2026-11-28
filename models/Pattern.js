const mongoose = require("mongoose");

const tierDetailsSchema = new mongoose.Schema(
  {
    priceUSD: { type: Number, required: true, default: 0 },
    pricePKR: { type: Number, required: true, default: 0 },
    pdfUrl: { type: String, default: "" },
    youtubeId: { type: String, default: "" },
  },
  { _id: false }
);

const patternSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true },
    category: { type: String, required: true },
    hookSize: { type: String, required: true },
    isFree: { type: Boolean, default: false },
    beginnerTier: { type: tierDetailsSchema, default: undefined },
    advancedTier: { type: tierDetailsSchema, default: undefined },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Pattern", patternSchema);
