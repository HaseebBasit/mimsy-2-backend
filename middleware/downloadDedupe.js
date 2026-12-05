const { getClientIp } = require("../utils/security");

const WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 50000;
const seen = new Map(); // key -> expiry timestamp

function prune(now) {
  for (const [key, expires] of seen) {
    if (expires <= now || seen.size > MAX_ENTRIES) seen.delete(key);
    else break; // insertion order ≈ expiry order
  }
}

/**
 * Download counters are public, so count each visitor at most once per item
 * per 24 hours. Repeats are acknowledged without touching the count.
 * (In-memory: resets on restart, which only means a few extra counts.)
 */
function dedupeDownloadTracking(req, res, next) {
  const now = Date.now();
  prune(now);
  const key = `${getClientIp(req)}|${req.baseUrl}|${req.params.slug || req.params.id || ""}`;
  const expires = seen.get(key);
  if (expires && expires > now) {
    return res.json({ counted: false });
  }
  seen.delete(key);
  seen.set(key, now + WINDOW_MS);
  return next();
}

module.exports = { dedupeDownloadTracking };
