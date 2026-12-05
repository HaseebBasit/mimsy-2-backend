const bcrypt = require("bcryptjs");
const { verifyTotp } = require("../utils/totp");
const User = require("../models/User");
const InstructorSettings = require("../models/InstructorSettings");
const { getEnvAdminAccessKey } = require("../config/secrets");
const {
  signAdminToken,
  getEffectiveAdminAccessKey,
} = require("../utils/adminAuth");
const { safeEqual } = require("../utils/security");

// A real bcrypt hash used to keep response timing uniform when the email is
// unknown, so timing does not reveal whether an admin account exists.
const DUMMY_PASSWORD_HASH =
  "$2a$10$CwTycUXWue0Thq9StjUM0uJ8.MUgZb4pU1cSDIbT5DQ3SCdxWyzWa";

async function loginAdmin(req, res) {
  try {
    const email = req.body?.email;
    const password = req.body?.password;
    const submittedKey = String(
      req.body?.accessKey ??
        req.body?.secretKey ??
        req.body?.otp ??
        req.body?.twoFactorCode ??
        ""
    ).trim();

    if (!email || !password || !submittedKey) {
      return res.status(400).json({
        message: "Admin email, password, and 6-digit code are required.",
      });
    }

    const settings = await InstructorSettings.findOne({ key: "default" });
    const totpEnabled = Boolean(settings?.adminTotpEnabled && settings.adminTotpSecret);
    const expectedKey = getEffectiveAdminAccessKey(settings);
    if (!totpEnabled && !expectedKey) {
      console.error(
        "CONFIGURATION ERROR: no admin access key is configured (ADMIN_ACCESS_KEY)."
      );
      return res.status(500).json({
        message: "Administrator sign-in is temporarily unavailable.",
      });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });

    // Always run the password hash and key comparison, and answer every
    // failure with the same message, so no single factor can be confirmed or
    // brute-forced on its own.
    const passwordMatches = await bcrypt.compare(
      String(password),
      user?.passwordHash || DUMMY_PASSWORD_HASH
    );
    let totpCounter = null;
    if (totpEnabled) {
      totpCounter = verifyTotp(settings.adminTotpSecret, submittedKey, {
        lastUsedCounter: settings.adminTotpLastCounter ?? -1,
      });
    }
    const keyMatches = totpEnabled
      ? totpCounter !== null
      : safeEqual(submittedKey, expectedKey);

    if (!user || user.role !== "admin" || !passwordMatches || !keyMatches) {
      return res.status(401).json({
        message: "Invalid administrator credentials.",
      });
    }

    if (totpEnabled) {
      // Each authenticator code works once.
      settings.adminTotpLastCounter = totpCounter;
      await settings.save();
    }

    const token = signAdminToken(user._id);
    return res.json({
      token,
      admin: {
        id: String(user._id),
        name: user.name || "Mimsy",
        email: user.email,
        role: "admin",
        avatarUrl: user.avatarUrl || "",
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not complete administrator login.",
    });
  }
}

async function setupAdmin(req, res) {
  try {
    const { name, email, password, masterSecretKey } = req.body || {};
    if (!email || !password || !masterSecretKey) {
      return res.status(400).json({
        message: "email, password, and masterSecretKey are required.",
      });
    }

    const expectedKey = getEnvAdminAccessKey();
    if (!expectedKey) {
      console.error(
        "CONFIGURATION ERROR: ADMIN_ACCESS_KEY environment variable is not set on the server."
      );
      return res.status(500).json({
        message: "Server configuration error: administrator access key is not configured.",
      });
    }

    if (!safeEqual(String(masterSecretKey).trim(), expectedKey)) {
      return res.status(403).json({
        message: "Forbidden: Invalid master secret key.",
      });
    }

    if (String(password).length < 10) {
      return res.status(400).json({
        message: "Admin password must be at least 10 characters.",
      });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const passwordHash = await bcrypt.hash(String(password), 10);

    let adminUser = await User.findOne({ email: normalizedEmail });
    if (adminUser) {
      adminUser.name = name ? String(name).trim() : adminUser.name || "Mimsy";
      adminUser.passwordHash = passwordHash;
      adminUser.role = "admin";
      adminUser.isEmailVerified = true;
      adminUser.twoFactorEnabled = true;
      await adminUser.save();
    } else {
      adminUser = await User.create({
        name: name ? String(name).trim() : "Mimsy",
        email: normalizedEmail,
        passwordHash,
        role: "admin",
        skillLevel: "Advanced",
        timezone: "Asia/Shanghai",
        isEmailVerified: true,
        twoFactorEnabled: true,
      });
    }

    return res.status(201).json({
      admin: {
        id: String(adminUser._id),
        name: adminUser.name || "Mimsy",
        email: adminUser.email,
        role: "admin",
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not configure instructor admin account.",
    });
  }
}

async function getAdminMe(req, res) {
  return res.json({
    admin: {
      id: String(req.user._id),
      name: req.user.name || "Mimsy",
      email: req.user.email,
      role: "admin",
      avatarUrl: req.user.avatarUrl || "",
    },
    operationalStatus: {
      timezone: "Asia/Shanghai (GMT+8)",
      sslActive: true,
      systemSyncStatus: "Active",
      connectedPlatforms: ["Google Meet", "Zoom"],
    },
  });
}

module.exports = {
  loginAdmin,
  setupAdmin,
  getAdminMe,
};
