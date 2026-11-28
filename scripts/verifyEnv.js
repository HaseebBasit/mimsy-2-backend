require("dotenv").config();

const mongoose = require("mongoose");
const connectDB = require("../config/db");
const { seedDemoData } = require("../utils/seedDemoData");
const { runServiceDiagnostics } = require("../utils/serviceDiagnostics");

async function main() {
  console.log("\n=== MIMSY BACKEND ENVIRONMENT & SERVICE VERIFICATION ===\n");

  try {
    await connectDB();
    await seedDemoData();
  } catch (error) {
    console.error(`❌ MongoDB Connection Failed: ${error.message}`);
  }

  const report = await runServiceDiagnostics();
  const { mongodb, cloudinary, youtube, adminAuth } = report.services;

  if (report.envWarnings.length > 0) {
    console.log("⚠️  Environment Formatting Warnings:");
    for (const warn of report.envWarnings) {
      console.log(`   - ${warn}`);
    }
    console.log("");
  }

  if (mongodb.ok) {
    console.log(
      `✅ MongoDB Connected (${mongodb.databaseName}) — Users: ${mongodb.counts.users}, Patterns: ${mongodb.counts.patterns}, Courses: ${mongodb.counts.courses}, Orders: ${mongodb.counts.orders}, LiveBookings: ${mongodb.counts.liveBookings}`
    );
  } else {
    console.log(`❌ MongoDB Disconnected: ${mongodb.error}`);
  }

  if (cloudinary.ok) {
    console.log(
      `✅ Cloudinary Ping OK (cloud_name: ${cloudinary.cloudName}, status: ${cloudinary.status})`
    );
  } else {
    console.log(`❌ Cloudinary Ping Failed: ${cloudinary.error}`);
  }

  if (youtube.ok) {
    if (youtube.channelId) {
      console.log(
        `✅ YouTube Channel Authenticated: ${youtube.channelTitle} (ID: ${youtube.channelId})`
      );
    } else {
      console.log(
        `✅ YouTube OAuth2 Upload Ready (${youtube.scopeNote || youtube.channelTitle})`
      );
    }
  } else {
    console.log(`❌ YouTube Data API v3 Failed: ${youtube.error}`);
  }

  if (adminAuth.ok) {
    console.log(
      `✅ Admin Account Ready (${adminAuth.adminEmail}, JWT & 2FA key active)`
    );
  } else {
    console.log(`❌ Admin Auth Check Failed: ${adminAuth.error}`);
  }

  console.log("");
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }

  process.exit(report.status === "healthy" ? 0 : 1);
}

main().catch((err) => {
  console.error("Verification crashed:", err);
  process.exit(1);
});
