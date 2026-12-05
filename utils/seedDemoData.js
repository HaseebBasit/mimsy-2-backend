const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const InstructorSettings = require("../models/InstructorSettings");
const User = require("../models/User");

/**
 * Keeps the default InstructorSettings and MongoDB admin account in sync
 * with ADMIN_EMAIL, ADMIN_PASSWORD, and ADMIN_ACCESS_KEY environment variables
 * on startup without hardcoding any credentials or altering non-admin data.
 */
function fingerprint(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

async function syncAdminFromEnv() {
  try {
    const envAccessKey = String(process.env.ADMIN_ACCESS_KEY || "").trim();
    const envEmail = String(process.env.ADMIN_EMAIL || "")
      .trim()
      .toLowerCase();
    const envPassword = String(process.env.ADMIN_PASSWORD || "").trim();

    let settings = await InstructorSettings.findOne({ key: "default" });
    if (!settings) {
      settings = await InstructorSettings.create({ key: "default" });
      console.log("Initialized default Mimsy live classroom settings.");
    }

    // Apply ADMIN_ACCESS_KEY only when the env value itself has changed, so a
    // key rotated from the admin Settings screen survives restarts.
    if (envAccessKey) {
      const keyPrint = fingerprint(envAccessKey);
      if (settings.envAccessKeyFingerprint !== keyPrint || !settings.adminAccessKey) {
        settings.adminAccessKey = envAccessKey;
        if (settings.envAccessKeyFingerprint && settings.envAccessKeyFingerprint !== keyPrint) {
          // Recovery path for a lost authenticator: changing ADMIN_ACCESS_KEY
          // on the server switches sign-in back to the access key.
          settings.adminTotpEnabled = false;
          settings.adminTotpSecret = "";
          settings.adminTotpPendingSecret = "";
          settings.adminTotpLastCounter = -1;
        }
        settings.envAccessKeyFingerprint = keyPrint;
        await settings.save();
        console.log("Applied ADMIN_ACCESS_KEY from environment.");
      }
    }

    if (!envEmail || !envPassword) {
      console.warn(
        "Skipping MongoDB admin user sync: ADMIN_EMAIL or ADMIN_PASSWORD is not configured."
      );
      return;
    }

    let adminUser = await User.findOne({ email: envEmail });
    if (!adminUser) {
      adminUser = await User.findOne({ role: "admin" });
    }

    const envPasswordAlreadyApplied =
      Boolean(settings.envAdminPasswordHash) &&
      (await bcrypt.compare(envPassword, settings.envAdminPasswordHash));

    if (adminUser) {
      let changed = false;
      if (adminUser.role !== "admin" || adminUser.email !== envEmail) {
        adminUser.email = envEmail;
        adminUser.role = "admin";
        changed = true;
      }
      // Reset the password from env only when ADMIN_PASSWORD changed, so a
      // password changed from the admin Settings screen is not reverted on boot.
      if (!envPasswordAlreadyApplied) {
        adminUser.passwordHash = await bcrypt.hash(envPassword, 10);
        adminUser.passwordChangedAt = new Date();
        changed = true;
      }
      adminUser.name = adminUser.name || "Mimsy";
      adminUser.isEmailVerified = true;
      if (changed) {
        await adminUser.save();
        console.log(`Synced admin account in MongoDB (${envEmail}).`);
      }
    } else {
      await User.create({
        name: "Mimsy",
        email: envEmail,
        passwordHash: await bcrypt.hash(envPassword, 10),
        role: "admin",
        skillLevel: "Advanced",
        timezone: "Asia/Shanghai",
        isEmailVerified: true,
        twoFactorEnabled: true,
        activeDays: 1,
      });
      console.log(`Created admin account in MongoDB (${envEmail}).`);
    }

    if (!envPasswordAlreadyApplied) {
      settings.envAdminPasswordHash = await bcrypt.hash(envPassword, 10);
      await settings.save();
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
