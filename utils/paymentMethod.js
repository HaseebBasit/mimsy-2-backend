const ALLOWED_PAYMENT_METHODS = ["Local Bank", "JazzCash", "EasyPaisa"];

function isStripePaymentMethod(value) {
  return String(value || "").trim().toLowerCase() === "stripe";
}

/**
 * Normalizes incoming manual payment channel values to the strict MongoDB enum.
 */
function normalizePaymentMethod(raw) {
  const cleaned = String(raw || "").trim().toLowerCase();
  if (cleaned === "jazzcash") return "JazzCash";
  if (cleaned === "easypaisa") return "EasyPaisa";
  if (
    cleaned === "local bank" ||
    cleaned === "local_bank" ||
    cleaned === "local bank transfer" ||
    cleaned === "bank_transfer" ||
    cleaned === "local_transfer"
  ) {
    return "Local Bank";
  }
  return "JazzCash";
}

module.exports = {
  ALLOWED_PAYMENT_METHODS,
  isStripePaymentMethod,
  normalizePaymentMethod,
};
