const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const EmailOtp = require("../models/EmailOtp");
const PasswordResetOtp = require("../models/PasswordResetOtp");
const { sendVerificationOtpEmail } = require("../utils/sendOtpEmail");
const { getJwtSecret } = require("../config/secrets");

const MIN_PASSWORD_LENGTH = 8;

function signSessionToken(userId) {
  return jwt.sign({ id: userId }, getJwtSecret(), { expiresIn: "14d" });
}

function formatUserResponse(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    skillLevel: user.skillLevel === "Advanced" ? "Advanced" : "Beginner",
    timezone: user.timezone || "Asia/Karachi",
    avatarUrl: user.avatarUrl || "",
    twoFactorEnabled: Boolean(user.twoFactorEnabled),
    isEmailVerified: Boolean(user.isEmailVerified),
    activeDays: user.activeDays ?? 1,
  };
}

function normalizeSkillLevel(raw) {
  const lower = String(raw || "").toLowerCase();
  if (lower.includes("advanced") || lower.includes("inter")) {
    return "Advanced";
  }
  return "Beginner";
}

async function sendSignupOtp(req, res) {
  try {
    const { name, email, password, skillLevel } = req.body || {};

    if (!name || !String(name).trim() || !email || !password) {
      return res
        .status(400)
        .json({ message: "Full name, email address, and password are required." });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res
        .status(400)
        .json({ message: "Please enter a valid email address." });
    }

    if (String(password).length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      });
    }

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({
        message: "An account with this email already exists. Please log in.",
      });
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const [otpHash, passwordHash] = await Promise.all([
      bcrypt.hash(otpCode, 10),
      bcrypt.hash(String(password), 10),
    ]);

    const normalizedSkill = normalizeSkillLevel(skillLevel);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await EmailOtp.findOneAndUpdate(
      { email: normalizedEmail },
      {
        email: normalizedEmail,
        name: String(name).trim(),
        passwordHash,
        skillLevel: normalizedSkill,
        otpHash,
        attempts: 0,
        expiresAt,
      },
      { upsert: true, returnDocument: "after" }
    );

    await sendVerificationOtpEmail({
      toEmail: normalizedEmail,
      studentName: String(name).trim(),
      otpCode,
    });

    return res.json({
      success: true,
      message: "Verification code sent to your email",
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not send verification email.",
    });
  }
}

async function verifySignupOtp(req, res) {
  try {
    const { email, otp } = req.body || {};
    const normalizedEmail = String(email || "").toLowerCase().trim();
    const cleanOtp = String(otp || "").trim();

    if (!normalizedEmail || !/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({
        message: "Please provide a valid email and 6-digit verification code.",
      });
    }

    const otpRecord = await EmailOtp.findOne({ email: normalizedEmail });
    if (!otpRecord) {
      return res.status(400).json({
        message: "No pending verification found. Please request a new code.",
      });
    }

    if (otpRecord.expiresAt.getTime() <= Date.now()) {
      await EmailOtp.deleteOne({ _id: otpRecord._id });
      return res.status(400).json({
        message: "Verification code has expired. Please request a new code.",
      });
    }

    if ((otpRecord.attempts || 0) >= 5) {
      return res.status(429).json({
        message:
          "Maximum verification attempts reached. Please click Resend Code.",
      });
    }

    const isMatch = await bcrypt.compare(cleanOtp, otpRecord.otpHash);
    if (!isMatch) {
      otpRecord.attempts = (otpRecord.attempts || 0) + 1;
      await otpRecord.save();
      return res.status(400).json({
        message: "Invalid verification code. Please check your inbox and try again.",
      });
    }

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      await EmailOtp.deleteOne({ _id: otpRecord._id });
      return res.status(409).json({
        message: "An account with this email already exists. Please log in.",
      });
    }

    const user = await User.create({
      name: otpRecord.name,
      email: normalizedEmail,
      passwordHash: otpRecord.passwordHash,
      role: "student",
      skillLevel: otpRecord.skillLevel || "Beginner",
      timezone: "Asia/Karachi",
      isEmailVerified: true,
      activeDays: 1,
      unlockedPatterns: [],
      enrolledCourses: [],
    });

    await EmailOtp.deleteOne({ _id: otpRecord._id });

    const token = signSessionToken(user._id);
    return res.status(201).json({
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not verify email code.",
    });
  }
}

async function login(req, res) {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res
        .status(400)
        .json({ message: "Email and password are required." });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    const matches = await bcrypt.compare(String(password), user.passwordHash);
    if (!matches) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    const token = signSessionToken(user._id);
    return res.json({
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Could not sign in." });
  }
}

async function getMe(req, res) {
  return res.json({
    user: formatUserResponse(req.user),
  });
}

const GENERIC_RESET_MESSAGE =
  "If an account exists for that email, a 6-digit reset code has been sent.";

/**
 * POST /api/auth/password/forgot
 * Emails a 6-digit reset code. Always answers with the same message so the
 * endpoint cannot be used to discover which emails have accounts.
 */
async function requestPasswordReset(req, res) {
  try {
    const normalizedEmail = String(req.body?.email || "").toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res
        .status(400)
        .json({ message: "Please enter a valid email address." });
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (!user || user.role !== "student") {
      return res.json({ success: true, message: GENERIC_RESET_MESSAGE });
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    await PasswordResetOtp.findOneAndUpdate(
      { email: normalizedEmail },
      {
        email: normalizedEmail,
        otpHash: await bcrypt.hash(otpCode, 10),
        attempts: 0,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
      { upsert: true, returnDocument: "after" }
    );

    await sendVerificationOtpEmail({
      toEmail: normalizedEmail,
      studentName: user.name,
      otpCode,
      purpose: "password_reset",
    });

    return res.json({ success: true, message: GENERIC_RESET_MESSAGE });
  } catch (error) {
    console.error("Password reset request failed:", error?.message || error);
    return res.status(500).json({
      message: "Could not send a reset code right now. Please try again shortly.",
    });
  }
}

/**
 * POST /api/auth/password/reset
 * Verifies the emailed code and sets a new password. Revokes older sessions.
 */
async function resetPassword(req, res) {
  try {
    const normalizedEmail = String(req.body?.email || "").toLowerCase().trim();
    const cleanOtp = String(req.body?.otp || "").trim();
    const newPassword = String(req.body?.newPassword || "");

    if (!normalizedEmail || !/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({
        message: "Please provide your email and the 6-digit reset code.",
      });
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      });
    }

    const invalidMessage = "Invalid or expired reset code. Please request a new one.";
    const record = await PasswordResetOtp.findOne({ email: normalizedEmail });
    if (!record || record.expiresAt.getTime() <= Date.now()) {
      if (record) await PasswordResetOtp.deleteOne({ _id: record._id });
      return res.status(400).json({ message: invalidMessage });
    }
    if ((record.attempts || 0) >= 5) {
      return res.status(429).json({
        message: "Too many incorrect codes. Please request a new reset code.",
      });
    }

    const isMatch = await bcrypt.compare(cleanOtp, record.otpHash);
    if (!isMatch) {
      record.attempts = (record.attempts || 0) + 1;
      await record.save();
      return res.status(400).json({ message: invalidMessage });
    }

    const user = await User.findOne({ email: normalizedEmail });
    await PasswordResetOtp.deleteOne({ _id: record._id });
    if (!user || user.role !== "student") {
      return res.status(400).json({ message: invalidMessage });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.passwordChangedAt = new Date();
    await user.save();

    return res.json({
      token: signSessionToken(user._id),
      user: formatUserResponse(user),
    });
  } catch (error) {
    console.error("Password reset failed:", error?.message || error);
    return res.status(500).json({ message: "Could not reset password." });
  }
}

module.exports = {
  sendSignupOtp,
  verifySignupOtp,
  requestPasswordReset,
  resetPassword,
  login,
  getMe,
  formatUserResponse,
  signSessionToken,
};
