const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const InstructorSettings = require("../models/InstructorSettings");

function signAdminToken(userId) {
  const secret =
    process.env.JWT_SECRET || "mimsy_dev_jwt_secret_change_in_production";
  return jwt.sign({ id: userId, role: "admin" }, secret, { expiresIn: "12h" });
}

async function getConfiguredAccessKey() {
  const settings = await InstructorSettings.findOne({ key: "default" }).select(
    "adminAccessKey"
  );
  if (settings?.adminAccessKey) {
    return String(settings.adminAccessKey).trim();
  }
  return String(process.env.ADMIN_ACCESS_KEY || "831740").trim();
}

async function loginAdmin(req, res) {
  try {
    const { email, password, accessKey } = req.body;
    if (!email || !password || !accessKey) {
      return res.status(400).json({
        message: "Admin email, password, and 6-digit access key are required.",
      });
    }

    const expectedKey = await getConfiguredAccessKey();
    if (String(accessKey).trim() !== expectedKey) {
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
      error: error.message,
    });
  }
}

async function setupAdmin(req, res) {
  try {
    const { name, email, password, masterSecretKey } = req.body;
    if (!email || !password || !masterSecretKey) {
      return res.status(400).json({
        message: "email, password, and masterSecretKey are required.",
      });
    }

    const expectedKey = await getConfiguredAccessKey();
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
      error: error.message,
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
      connectedPlatforms: ["Google Meet", "Zoom", "Stripe"],
    },
  });
}

module.exports = {
  loginAdmin,
  setupAdmin,
  getAdminMe,
};
