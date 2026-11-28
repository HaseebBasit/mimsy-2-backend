const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { seedStarterUserLibrary } = require("../utils/seedDemoData");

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
    activeDays: user.activeDays ?? 12,
  };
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
    const normalizedSkill =
      String(skillLevel).toLowerCase() === "advanced" ? "Advanced" : "Beginner";

    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      passwordHash,
      role: "student",
      skillLevel: normalizedSkill,
      timezone: timezone || "Asia/Karachi",
      activeDays: 12,
    });

    await seedStarterUserLibrary(user);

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
  register,
  login,
  getMe,
  formatUserResponse,
};
