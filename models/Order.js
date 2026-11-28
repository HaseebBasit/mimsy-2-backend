const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    itemType: {
      type: String,
      enum: ["pattern", "course", "live_session"],
      required: true,
    },
    itemId: { type: String, required: true },
    itemTitle: { type: String, default: "" },
    tier: { type: String, default: "standard" },
    amountUSD: { type: Number, required: true },
    amountPKR: { type: Number, required: true },
    paymentMethod: {
      type: String,
      enum: ["stripe", "local_transfer"],
      required: true,
    },
    receiptImageUrl: { type: String, default: "" },
    transactionRef: { type: String, default: "" },
    status: {
      type: String,
      enum: ["approved", "pending", "rejected"],
      default: "pending",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Order", orderSchema);
