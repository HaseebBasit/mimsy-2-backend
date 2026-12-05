const MAX_TRANSACTION_ID_LENGTH = 64;

/**
 * Receipt screenshots must be ones this API stored: a Cloudinary upload in our
 * own cloud's mimsy/receipts folder. Accepting arbitrary URLs would let a
 * student point an order at someone else's receipt (and read it via the
 * ownership check on /api/uploads/receipts) or at a hostile URL shown to admin.
 */
function isTrustedReceiptUrl(url) {
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || "").trim();
  if (!cloudName) return false;
  try {
    const parsed = new URL(String(url || ""));
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "res.cloudinary.com" &&
      parsed.pathname.startsWith(`/${cloudName}/image/upload/`) &&
      parsed.pathname.includes("/mimsy/receipts/")
    );
  } catch {
    return false;
  }
}

function cleanTransactionId(raw) {
  return String(raw || "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .slice(0, MAX_TRANSACTION_ID_LENGTH);
}

module.exports = {
  isTrustedReceiptUrl,
  cleanTransactionId,
};
