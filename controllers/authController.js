const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const EmailOtp = require("../models/EmailOtp");
const { sendVerificationOtpEmail } = require("../utils/sendOtpEmail");

function signToken(userId) {
  const secret =
    process.env.JWT_SECRET || "mimsy_dev_jwt_secret_change_in_production";
  return jwt.sign({ id: userId }, secret, { expiresIn: "14d" });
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

    if (String(password).length < 6) {
      return res
        .status(400)
        .json({ message: "Password must be at least 6 characters long." });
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
      { upsert: true, new: true }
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
      message: error.message || "Could not send verification email.",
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

    const token = signToken(user._id);
    return res.status(201).json({
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not verify email code.",
      error: error.message,
    });
  }
}

async function register(req, res) {
  try {
    const { name, email, password, skillLevel, timezone } = req.body;

    if (!name || !email || !password) {
      return res
        .status(400)
        .json({ message: "Name, email, and password are required." });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res
        .status(409)
        .json({ message: "An account with this email already exists." });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const normalizedSkill = normalizeSkillLevel(skillLevel);

    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      passwordHash,
      role: "student",
      skillLevel: normalizedSkill,
      timezone: timezone || "Asia/Karachi",
      activeDays: 1,
      unlockedPatterns: [],
      enrolledCourses: [],
    });

    const token = signToken(user._id);
    return res.status(201).json({
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Could not register account.", error: error.message });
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

    const token = signToken(user._id);
    return res.json({
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Could not sign in.", error: error.message });
  }
}

async function getMe(req, res) {
  return res.json({
    user: formatUserResponse(req.user),
  });
}

module.exports = {
  sendSignupOtp,
  verifySignupOtp,
  register,
  login,
  getMe,
  formatUserResponse,
};
