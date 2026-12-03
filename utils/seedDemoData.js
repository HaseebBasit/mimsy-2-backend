const bcrypt = require("bcryptjs");
const InstructorSettings = require("../models/InstructorSettings");
const User = require("../models/User");

/**
 * Keeps the default InstructorSettings and MongoDB admin account in sync
 * with ADMIN_EMAIL, ADMIN_PASSWORD, and ADMIN_ACCESS_KEY environment variables
 * on startup without hardcoding any credentials or altering non-admin data.
 */
async function syncAdminFromEnv() {
  try {
    const envAccessKey = String(process.env.ADMIN_ACCESS_KEY || "").trim();
    const envEmail = String(process.env.ADMIN_EMAIL || "")
      .trim()
      .toLowerCase();
    const envPassword = String(process.env.ADMIN_PASSWORD || "").trim();

    let settings = await InstructorSettings.findOne({ key: "default" });
    if (!settings) {
      settings = await InstructorSettings.create({
        key: "default",
        ...(envAccessKey ? { adminAccessKey: envAccessKey } : {}),
      });
      console.log("Initialized default Mimsy live classroom settings.");
    } else if (envAccessKey && settings.adminAccessKey !== envAccessKey) {
      settings.adminAccessKey = envAccessKey;
      await settings.save();
      console.log("Synced studio adminAccessKey setting from environment.");
    }

    if (!envEmail || !envPassword) {
      console.warn(
        "Skipping MongoDB admin user sync: ADMIN_EMAIL or ADMIN_PASSWORD is not configured."
      );
      return;
    }

    const passwordHash = await bcrypt.hash(envPassword, 10);

    let adminUser = await User.findOne({ email: envEmail });
    if (!adminUser) {
      adminUser = await User.findOne({ role: "admin" });
    }

    if (adminUser) {
      adminUser.name = adminUser.name || "Mimsy";
      adminUser.email = envEmail;
      adminUser.passwordHash = passwordHash;
      adminUser.role = "admin";
      adminUser.isEmailVerified = true;
      adminUser.twoFactorEnabled = true;
      if (User.schema.path("isVerified")) {
        adminUser.isVerified = true;
      }
      if (User.schema.path("adminAccessKey") && envAccessKey) {
        adminUser.adminAccessKey = envAccessKey;
      }
      await adminUser.save();
      console.log(`Synced admin account in MongoDB (${envEmail}).`);
    } else {
      const newAdminPayload = {
        name: "Mimsy",
        email: envEmail,
        passwordHash,
        role: "admin",
        skillLevel: "Advanced",
        timezone: "Asia/Shanghai",
        isEmailVerified: true,
        twoFactorEnabled: true,
        activeDays: 1,
      };
      if (User.schema.path("isVerified")) {
        newAdminPayload.isVerified = true;
      }
      if (User.schema.path("adminAccessKey") && envAccessKey) {
        newAdminPayload.adminAccessKey = envAccessKey;
      }
      await User.create(newAdminPayload);
      console.log(`Created admin account in MongoDB (${envEmail}).`);
    }
  } catch (error) {
    console.error(
      "syncAdminFromEnv error (non-fatal):",
      error?.message || error
    );
  }
}

/**
 * Ensures only essential platform state exists on boot:
 * - Default InstructorSettings singleton
 * - Synced Admin instructor account when env vars are configured
 * Never seeds fake patterns, courses, orders, bookings, or Q&As.
 */
async function seedDemoData() {
  await syncAdminFromEnv();
}

/**
 * New students always start with an empty library (0 unlocked paid items).
 * Kept as a no-op helper for backwards compatibility.
 */
async function seedStarterUserLibrary() {
  return;
}

module.exports = {
  seedDemoData,
  seedStarterUserLibrary,
  syncAdminFromEnv,
};
