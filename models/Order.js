const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      default: undefined,
    },
    itemType: {
      type: String,
      enum: ["course", "pattern", "live_session"],
      required: true,
    },
    itemId: { type: String, default: "" },
    itemTitle: { type: String, default: "" },
    tier: { type: String, default: "standard" },
    amountUSD: { type: Number, required: true },
    amountPKR: { type: Number, required: true },
    paymentMethod: {
      type: String,
      enum: [
        "bank_transfer",
        "jazzcash",
        "easypaisa",
        "stripe",
        "local_transfer",
      ],
      required: true,
    },
    transactionId: { type: String, default: "" },
    transactionRef: { type: String, default: "" },
    receiptImageUrl: { type: String, default: "" },
    receiptPublicId: { type: String, default: "" },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    adminNote: { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Order", orderSchema);
