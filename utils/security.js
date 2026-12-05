const crypto = require("crypto");
const net = require("net");

/**
 * Constant-time string comparison that does not leak length or prefix
 * information through timing.
 */
function safeEqual(a, b) {
  const left = crypto.createHash("sha256").update(String(a ?? "")).digest();
  const right = crypto.createHash("sha256").update(String(b ?? "")).digest();
  return crypto.timingSafeEqual(left, right);
}

/**
 * Resolves the real visitor IP.
 *
 * Browsers reach this API through the Vercel `/api/*` rewrite, so the TCP peer
 * Render sees is a shared Vercel egress IP. Keying rate limits on that IP puts
 * every visitor in one bucket. The Next.js middleware forwards the visitor IP
 * in `x-mimsy-client-ip` together with a shared secret; we only trust that
 * header when the secret matches, otherwise we fall back to `req.ip`.
 */
function getClientIp(req) {
  const secret = String(process.env.API_PROXY_SECRET || "").trim();
  if (secret) {
    const presented = String(req.get("x-mimsy-proxy-secret") || "");
    if (presented && safeEqual(presented, secret)) {
      const forwarded = String(req.get("x-mimsy-client-ip") || "").trim();
      if (net.isIP(forwarded)) {
        return forwarded;
      }
    }
  }
  return req.ip || "unknown";
}

module.exports = {
  safeEqual,
  getClientIp,
};
