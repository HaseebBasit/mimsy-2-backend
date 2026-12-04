const mongoose = require("mongoose");

const timestampSchema = new mongoose.Schema(
  {
    time: { type: String, required: true },
    label: { type: String, required: true },
  },
  { _id: false }
);

const resourceItemSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true },
    type: {
      type: String,
      enum: ["free_pdf", "stitch_video"],
      required: true,
    },
    category: {
      type: String,
      enum: ["Foundation", "Amigurumi", "Colorwork", "Troubleshooting"],
      default: "Foundation",
    },
    level: {
      type: String,
      enum: ["Beginner", "Intermediate"],
      default: "Beginner",
    },
    durationOrPages: { type: String, default: "10 mins" },
    summary: { type: String, default: "" },
    pdfUrl: { type: String, default: "" },
    youtubeId: { type: String, default: "" },
    downloadCount: { type: Number, default: 0 },
    enrolledCount: { type: Number, default: 0 },
    timestamps: {
      type: [timestampSchema],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("ResourceItem", resourceItemSchema);
