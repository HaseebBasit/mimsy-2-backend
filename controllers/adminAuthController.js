const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { getJwtSecret, getEnvAdminAccessKey } = require("../config/secrets");

function signAdminToken(userId) {
  return jwt.sign({ id: userId, role: "admin" }, getJwtSecret(), {
    expiresIn: "12h",
  });
}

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
        message: "Admin email, password, and 6-digit access key are required.",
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

    if (submittedKey !== expectedKey) {
      return res.status(401).json({
        message: "Invalid 6-digit Secret Admin Access Key.",
      });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user || user.role !== "admin") {
      return res.status(403).json({
        message: "Restricted: Instructor / Admin credentials required.",
      });
    }

    const matches = await bcrypt.compare(String(password), user.passwordHash);
    if (!matches) {
      return res.status(401).json({
        message: "Invalid administrator email or password.",
      });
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

    if (String(masterSecretKey).trim() !== expectedKey) {
      return res.status(403).json({
        message: "Forbidden: Invalid master secret key.",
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
