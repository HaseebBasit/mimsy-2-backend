const bcrypt = require("bcryptjs");
const InstructorSettings = require("../models/InstructorSettings");
const User = require("../models/User");

/**
 * Ensures only essential platform state exists on boot:
 * - Default InstructorSettings singleton
 * - Seeded Admin instructor account (admin@mimsy.crafts.com)
 * Never seeds fake patterns, courses, orders, bookings, or Q&As.
 */
async function seedDemoData() {
  const settingsCount = await InstructorSettings.countDocuments();
  if (settingsCount === 0) {
    await InstructorSettings.create({ key: "default" });
    console.log("Initialized default Mimsy live classroom settings.");
  }

  const adminEmail = (
    process.env.ADMIN_EMAIL || "admin@mimsy.crafts.com"
  )
    .toLowerCase()
    .trim();

  const existingAdmin = await User.findOne({ email: adminEmail });
  if (!existingAdmin) {
    const adminPassword = process.env.ADMIN_PASSWORD || "MimsyAdmin@2026";
    const passwordHash = await bcrypt.hash(String(adminPassword), 10);
    await User.create({
      name: "Mimsy",
      email: adminEmail,
      passwordHash,
      role: "admin",
      skillLevel: "Advanced",
      timezone: "Asia/Shanghai",
      twoFactorEnabled: true,
      activeDays: 1,
    });
    console.log(`Seeded default Mimsy admin account (${adminEmail}).`);
  }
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
};
