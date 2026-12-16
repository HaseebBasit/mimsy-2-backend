const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { getJwtSecret } = require("../config/secrets");

async function protect(req, res, next) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Not authorized, token missing." });
  }

  const token = authHeader.slice("Bearer ".length).trim();
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    const user = await User.findById(decoded.id).select("-passwordHash");

    if (!user) {
      return res.status(401).json({ message: "User account not found." });
    }

    // Tokens issued before the last password change are revoked.
    if (
      user.passwordChangedAt &&
      Number(decoded.iat || 0) * 1000 < user.passwordChangedAt.getTime() - 1000
    ) {
      return res
        .status(401)
        .json({ message: "Session expired. Please sign in again." });
    }

    req.user = user;

    // Record activity for the admin's "active learners" count, at most once an hour.
    const HOUR = 60 * 60 * 1000;
    if (!user.lastActiveAt || Date.now() - user.lastActiveAt.getTime() > HOUR) {
      const now = new Date();
      user.lastActiveAt = now;
      User.updateOne({ _id: user._id }, { $set: { lastActiveAt: now } }).catch(() => {});
    }

    next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired token." });
  }
}

function adminOnly(req, res, next) {
  if (req.user && req.user.role === "admin") {
    return next();
  }
  return res.status(403).json({ message: "Admin access required." });
}

module.exports = {
  protect,
  adminOnly,
};
