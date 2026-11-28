const mongoose = require("mongoose");
const { google } = require("googleapis");
const { cloudinary } = require("../config/cloudinary");
const User = require("../models/User");
const Pattern = require("../models/Pattern");
const Course = require("../models/Course");
const Order = require("../models/Order");
const LiveBooking = require("../models/LiveBooking");

function checkEnvFormattingIssues() {
  const keysToCheck = [
    "MONGODB_URI",
    "JWT_SECRET",
    "ADMIN_EMAIL",
    "ADMIN_ACCESS_KEY",
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET",
    "YOUTUBE_CLIENT_ID",
    "YOUTUBE_CLIENT_SECRET",
    "YOUTUBE_REFRESH_TOKEN",
  ];

  const warnings = [];
  for (const key of keysToCheck) {
    const val = process.env[key];
    if (!val) {
      warnings.push(`${key} is missing or empty.`);
      continue;
    }
    if (val !== val.trim()) {
      warnings.push(`${key} has leading or trailing whitespace.`);
    }
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      warnings.push(`${key} is wrapped in extra quotes.`);
    }
  }
  return warnings;
}

async function runServiceDiagnostics() {
  const envWarnings = checkEnvFormattingIssues();

  // 1. MongoDB Check
  const mongoResult = {
    ok: false,
    readyState: mongoose.connection.readyState,
    databaseName: mongoose.connection.name || null,
    counts: {
      users: 0,
      patterns: 0,
      courses: 0,
      orders: 0,
      liveBookings: 0,
    },
    error: null,
  };

  try {
    if (mongoose.connection.readyState === 1) {
      const [users, patterns, courses, orders, liveBookings] =
        await Promise.all([
          User.countDocuments(),
          Pattern.countDocuments(),
          Course.countDocuments(),
          Order.countDocuments(),
          LiveBooking.countDocuments(),
        ]);
      mongoResult.ok = true;
      mongoResult.counts = { users, patterns, courses, orders, liveBookings };
    } else {
      mongoResult.error = "MongoDB connection is not active (readyState !== 1).";
    }
  } catch (error) {
    mongoResult.error = error.message;
  }

  // 2. Cloudinary Check
  const cloudinaryResult = {
    ok: false,
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || null,
    status: null,
    error: null,
  };

  try {
    if (
      !process.env.CLOUDINARY_CLOUD_NAME ||
      !process.env.CLOUDINARY_API_KEY ||
      !process.env.CLOUDINARY_API_SECRET
    ) {
      cloudinaryResult.error =
        "Missing CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, or CLOUDINARY_API_SECRET.";
    } else {
      const ping = await cloudinary.api.ping();
      cloudinaryResult.ok = ping?.status === "ok";
      cloudinaryResult.status = ping?.status || "unknown";
    }
  } catch (error) {
    cloudinaryResult.error =
      error?.error?.message || error.message || "Cloudinary ping failed.";
  }

  // 3. YouTube Data API v3 Check
  const youtubeResult = {
    ok: false,
    channelId: null,
    channelTitle: null,
    customUrl: null,
    scopes: [],
    scopeNote: null,
    error: null,
  };

  try {
    const clientId = (process.env.YOUTUBE_CLIENT_ID || "").trim();
    const clientSecret = (process.env.YOUTUBE_CLIENT_SECRET || "").trim();
    const refreshToken = (process.env.YOUTUBE_REFRESH_TOKEN || "").trim();

    if (!clientId || !clientSecret || !refreshToken) {
      youtubeResult.error =
        "Missing YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, or YOUTUBE_REFRESH_TOKEN.";
    } else {
      const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
      oauth2Client.setCredentials({ refresh_token: refreshToken });
      const tokenRes = await oauth2Client.getAccessToken();
      const accessToken = tokenRes?.token || "";

      if (accessToken) {
        try {
          const tokenInfo = await oauth2Client.getTokenInfo(accessToken);
          youtubeResult.scopes = Array.isArray(tokenInfo?.scopes)
            ? tokenInfo.scopes
            : [];
        } catch {
          // Non-fatal; channels.list or fallback message still provides diagnostics
        }
      }

      const youtube = google.youtube({ version: "v3", auth: oauth2Client });
      try {
        const channelRes = await youtube.channels.list({
          part: ["snippet"],
          mine: true,
        });
        const channel = channelRes.data?.items?.[0];
        if (!channel) {
          youtubeResult.error =
            "Authenticated OAuth token returned no YouTube channel for this account.";
        } else {
          youtubeResult.ok = true;
          youtubeResult.channelId = channel.id;
          youtubeResult.channelTitle = channel.snippet?.title || "Mimsy Studio";
          youtubeResult.customUrl = channel.snippet?.customUrl || null;
        }
      } catch (channelErr) {
        const errMsg =
          channelErr?.response?.data?.error?.message || channelErr.message || "";
        const hasUploadScope = youtubeResult.scopes.some(
          (s) =>
            s.endsWith("/youtube.upload") ||
            s.endsWith("/youtube") ||
            s.endsWith("/youtube.force-ssl")
        );

        if (hasUploadScope) {
          youtubeResult.ok = true;
          youtubeResult.channelTitle = "OAuth2 Unlisted Upload Active";
          youtubeResult.scopeNote =
            "Authenticated with youtube.upload scope for unlisted uploads (channels.list metadata requires youtube.readonly scope).";
        } else {
          youtubeResult.error = youtubeResult.scopes.length
            ? `${errMsg} (Active scopes: ${youtubeResult.scopes.join(", ")})`
            : errMsg;
        }
      }
    }
  } catch (error) {
    youtubeResult.error =
      error?.response?.data?.error_description ||
      error?.response?.data?.error?.message ||
      error.message;
  }

  // 4. Admin & JWT Auth Check
  const adminEmail = (
    process.env.ADMIN_EMAIL || "admin@mimsy.crafts.com"
  )
    .toLowerCase()
    .trim();

  const authResult = {
    ok: false,
    adminEmail,
    adminExists: false,
    jwtSecretConfigured: Boolean(process.env.JWT_SECRET),
    accessKeyConfigured: Boolean(process.env.ADMIN_ACCESS_KEY),
    error: null,
  };

  try {
    if (mongoResult.ok) {
      const adminDoc = await User.findOne({
        email: adminEmail,
        role: "admin",
      }).select("_id email role");
      authResult.adminExists = Boolean(adminDoc);
      authResult.ok =
        authResult.adminExists &&
        authResult.jwtSecretConfigured &&
        authResult.accessKeyConfigured;
      if (!authResult.adminExists) {
        authResult.error = `Admin account (${adminEmail}) with role 'admin' not found in MongoDB.`;
      }
    } else {
      authResult.error = "Skipped MongoDB admin lookup because DB is offline.";
    }
  } catch (error) {
    authResult.error = error.message;
  }

  const allOk =
    mongoResult.ok &&
    cloudinaryResult.ok &&
    youtubeResult.ok &&
    authResult.ok;

  return {
    status: allOk ? "healthy" : "degraded",
    timestamp: new Date().toISOString(),
    envWarnings,
    services: {
      mongodb: mongoResult,
      cloudinary: cloudinaryResult,
      youtube: youtubeResult,
      adminAuth: authResult,
    },
  };
}

module.exports = {
  runServiceDiagnostics,
  checkEnvFormattingIssues,
};
