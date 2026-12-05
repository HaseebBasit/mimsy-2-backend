const crypto = require("crypto");

// RFC 6238 time-based one-time passwords (Google Authenticator, 1Password,
// Authy, Microsoft Authenticator...): SHA-1, 6 digits, 30-second steps.
const STEP_SECONDS = 30;
const DIGITS = 6;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(input) {
  const clean = String(input || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    value = (value << 5) | BASE32.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}

function hotp(secretBuffer, counter) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", secretBuffer).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS;
  return String(code).padStart(DIGITS, "0");
}

function currentCounter(now = Date.now()) {
  return Math.floor(now / 1000 / STEP_SECONDS);
}

/**
 * Checks a code against the previous, current and next 30-second windows.
 * Returns the matching counter (store it to stop the same code being reused)
 * or null. Codes at or below `lastUsedCounter` are rejected.
 */
function verifyTotp(secret, code, { lastUsedCounter = -1, now = Date.now() } = {}) {
  const clean = String(code || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean) || !secret) return null;
  const key = base32Decode(secret);
  const counter = currentCounter(now);
  for (const candidate of [counter - 1, counter, counter + 1]) {
    if (candidate <= lastUsedCounter) continue;
    const expected = hotp(key, candidate);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(clean))) {
      return candidate;
    }
  }
  return null;
}

function buildOtpauthUrl({ secret, accountName, issuer = "MIMSY Crochet" }) {
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: String(DIGITS),
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

module.exports = {
  generateTotpSecret,
  verifyTotp,
  buildOtpauthUrl,
  hotp,
  base32Decode,
  currentCounter,
};
