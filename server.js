require("dotenv").config();

const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const connectDB = require("./config/db");
const { seedDemoData } = require("./utils/seedDemoData");

const authRoutes = require("./routes/authRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const orderRoutes = require("./routes/orderRoutes");
const courseRoutes = require("./routes/courseRoutes");
const patternRoutes = require("./routes/patternRoutes");
const liveRoutes = require("./routes/liveRoutes");
const resourceRoutes = require("./routes/resourceRoutes");
const adminRoutes = require("./routes/adminRoutes");
const adminCatalogRoutes = require("./routes/adminCatalogRoutes");
const adminLiveRoutes = require("./routes/adminLiveRoutes");
const adminOrderRoutes = require("./routes/adminOrderRoutes");
const adminStudentRoutes = require("./routes/adminStudentRoutes");
const adminSettingsRoutes = require("./routes/adminSettingsRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const healthRoutes = require("./routes/healthRoutes");

const app = express();
app.set("trust proxy", 1);

const configuredFrontendUrls = String(process.env.FRONTEND_URL || "")
  .split(",")
  .map((url) => url.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const exactAllowedOrigins = new Set([
  "http://localhost:3000",
  ...configuredFrontendUrls,
]);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }
      const normalizedOrigin = origin.trim().replace(/\/+$/, "");
      const isVercelPreview = /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(
        normalizedOrigin
      );

      if (exactAllowedOrigins.has(normalizedOrigin) || isVercelPreview) {
        return callback(null, true);
      }

      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use(express.json({ limit: "15mb" }));

for (const subdir of ["receipts", "pdfs", "tmp"]) {
  fs.mkdirSync(path.join(__dirname, "uploads", subdir), { recursive: true });
}
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.use("/api/health", healthRoutes);

app.use("/api/auth", authRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/courses", courseRoutes);
app.use("/api/patterns", patternRoutes);
app.use("/api/live", liveRoutes);
app.use("/api/resources", resourceRoutes);
app.use("/api/admin/catalog", adminCatalogRoutes);
app.use("/api/admin/live-slots", adminLiveRoutes);
app.use("/api/admin/orders", adminOrderRoutes);
app.use("/api/admin/student-progress", adminStudentRoutes);
app.use("/api/admin/settings", adminSettingsRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/admin", adminRoutes);

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    await connectDB();
    await seedDemoData();
    const server = app.listen(PORT, () => {
      console.log(`Mimsy backend listening on http://localhost:${PORT}`);
    });
    server.timeout = 600000; // 10 minutes for direct .mp4 YouTube uploads
  } catch (error) {
    console.error("Failed to start server:", error.message);
    process.exit(1);
  }
}

startServer();
