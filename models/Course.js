const mongoose = require("mongoose");

const lectureSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    durationMins: { type: Number, required: true },
    youtubeId: { type: String, default: "" },
    pdfGuideUrl: { type: String, default: "" },
  },
  { _id: false }
);

const moduleSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    lectures: { type: [lectureSchema], default: [] },
  },
  { _id: false }
);

const courseSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true },
    level: { type: String, required: true },
    priceUSD: { type: Number, required: true },
    pricePKR: { type: Number, required: true },
    modules: { type: [moduleSchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Course", courseSchema);
