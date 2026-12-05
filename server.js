require("dotenv").config();

const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const { getClientIp } = require("./utils/security");
const connectDB = require("./config/db");
const { syncAdminFromEnv } = require("./utils/seedDemoData");
const { validateRequiredSecurityEnv } = require("./config/secrets");
const { protect } = require("./middleware/authMiddleware");
const Order = require("./models/Order");
const Pattern = require("./models/Pattern");
const Course = require("./models/Course");
const ResourceItem = require("./models/ResourceItem");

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
const contactRoutes = require("./routes/contactRoutes");
const healthRoutes = require("./routes/healthRoutes");

validateRequiredSecurityEnv();

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

const configuredFrontendUrls = String(process.env.FRONTEND_URL || "")
  .split(",")
  .map((url) => url.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const isProductionEnv =
  process.env.NODE_ENV === "production" || process.env.RENDER === "true";

const devOrigins = isProductionEnv
  ? []
  : ["http://localhost:3000", "http://127.0.0.1:3000"];

const exactAllowedOrigins = new Set([
  "https://mimsy-sable.vercel.app",
  ...devOrigins,
  ...configuredFrontendUrls,
]);

const corsOptions = {
  origin(origin, callback) {
    if (!origin) {
      return callback(null, true);
    }
    const normalizedOrigin = String(origin).trim().replace(/\/+$/, "");
    if (exactAllowedOrigins.has(normalizedOrigin)) {
      return callback(null, true);
    }

    console.warn(`Blocked CORS origin: ${normalizedOrigin}`);
    return callback(new Error("Origin not allowed by CORS"));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));
app.use(express.json({ limit: "2mb" }));

for (const subdir of ["receipts", "pdfs", "tmp"]) {
  fs.mkdirSync(path.join(__dirname, "uploads", subdir), { recursive: true });
}

const clientIpKey = (req) => ipKeyGenerator(getClientIp(req));

const normalizedBodyEmail = (req) =>
  String(req.body?.email || "")
    .toLowerCase()
    .trim()
    .slice(0, 254);

function buildLimiter({ max, message, keyGenerator = clientIpKey, skip }) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator,
    skip,
    message: { message },
  });
}

const isReadOnlyRequest = (req) =>
  req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS";

// Per-visitor limit on credential / OTP endpoints. Read-only calls such as
// GET /api/auth/me run on every page load and are not rate limited here.
const authLimiter = buildLimiter({
  max: 25,
  message: "Too many authentication attempts. Please try again later.",
  skip: isReadOnlyRequest,
});

// Per-account limit that holds even when an attacker rotates IPs.
const authAccountLimiter = buildLimiter({
  max: 10,
  message: "Too many attempts for this account. Please wait 15 minutes and try again.",
  keyGenerator: (req) => `acct:${normalizedBodyEmail(req)}`,
  skip: (req) => isReadOnlyRequest(req) || !normalizedBodyEmail(req),
});

const adminAuthLimiter = buildLimiter({
  max: 10,
  message: "Too many administrator login attempts. Please try again later.",
  skip: isReadOnlyRequest,
});

const uploadLimiter = buildLimiter({
  max: 30,
  message: "Too many upload requests. Please slow down and try again.",
  skip: isReadOnlyRequest,
});

// Public access for catalog cover & gallery image fallbacks (safe path-validated read-only)
app.get("/api/uploads/covers/:filename", (req, res) => {
  try {
    const safeFileName = path.basename(String(req.params.filename || ""));
    if (!safeFileName || safeFileName !== req.params.filename) {
      return res.status(400).json({ message: "Invalid filename." });
    }

    const baseDir = path.resolve(__dirname, "uploads", "covers");
    const fullPath = path.resolve(baseDir, safeFileName);
    if (!fullPath.startsWith(`${baseDir}${path.sep}`)) {
      return res.status(400).json({ message: "Invalid file path." });
    }

    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ message: "Image not found." });
    }

    return res.sendFile(fullPath);
  } catch (error) {
    console.error("Cover upload read error:", error);
    return res.status(500).json({ message: "Could not read cover image." });
  }
});

// Access for local upload fallback files (public for verified free/resource PDFs, authenticated otherwise)
app.get("/api/uploads/:subfolder/:filename", async (req, res, next) => {
  try {
    const subfolder = String(req.params.subfolder || "");
    if (subfolder !== "receipts" && subfolder !== "pdfs") {
      return res.status(404).json({ message: "File not found." });
    }

    const safeFileName = path.basename(String(req.params.filename || ""));
    if (!safeFileName || safeFileName !== req.params.filename) {
      return res.status(400).json({ message: "Invalid filename." });
    }

    const baseDir = path.resolve(__dirname, "uploads", subfolder);
    const fullPath = path.resolve(baseDir, safeFileName);
    if (!fullPath.startsWith(`${baseDir}${path.sep}`)) {
      return res.status(400).json({ message: "Invalid file path." });
    }

    const requestedPath = `/api/uploads/${subfolder}/${safeFileName}`;

    if (subfolder === "pdfs") {
      const [isFreePattern, isFreeCourse, isFreeResource] = await Promise.all([
        Pattern.exists({
          isPublished: { $ne: false },
          $or: [{ isFree: true }, { "beginnerTier.priceUSD": 0 }],
          $and: [
            {
              $or: [
                { "beginnerTier.pdfUrl": requestedPath },
                { beginnerPdfUrl: requestedPath },
              ],
            },
          ],
        }),
        Course.exists({
          priceUSD: 0,
          isPublished: { $ne: false },
          pdfGuideUrl: requestedPath,
        }),
        ResourceItem.exists({
          pdfUrl: requestedPath,
        }),
      ]);

      if (isFreePattern || isFreeCourse || isFreeResource) {
        if (!fs.existsSync(fullPath)) {
          return res.status(404).json({ message: "File not found." });
        }
        return res.sendFile(fullPath);
      }
    }

    return protect(req, res, async (authErr) => {
      if (authErr) return next(authErr);
      try {
        if (req.user.role !== "admin") {
          if (subfolder === "receipts") {
            const ownsReceipt = await Order.exists({
              userId: req.user._id,
              receiptImageUrl: requestedPath,
            });
            if (!ownsReceipt) {
              return res.status(403).json({ message: "Forbidden." });
            }
          } else if (subfolder === "pdfs") {
            const hasUnlocked = (req.user.unlockedPatterns || []).some(
              (p) => p.pdfUrl === requestedPath
            );
            if (!hasUnlocked) {
              return res.status(403).json({ message: "Forbidden." });
            }
          }
        }
        if (!fs.existsSync(fullPath)) {
          return res.status(404).json({ message: "File not found." });
        }
        return res.sendFile(fullPath);
      } catch (err) {
        console.error("Protected upload read error:", err);
        return res.status(500).json({ message: "Could not read file." });
      }
    });
  } catch (error) {
    console.error("Upload read error:", error);
    return res.status(500).json({ message: "Could not read file." });
  }
});

app.use("/api/health", healthRoutes);

app.use("/api/auth", authLimiter, authAccountLimiter, authRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/orders", uploadLimiter, orderRoutes);
app.use("/api/courses", courseRoutes);
app.use("/api/patterns", patternRoutes);
app.use("/api/live", liveRoutes);
app.use("/api/resources", resourceRoutes);
app.use(
  "/api/admin/catalog/upload-pdf",
  uploadLimiter
);
app.use(
  "/api/admin/catalog/upload-video",
  uploadLimiter
);
app.use("/api/admin/catalog", adminCatalogRoutes);
app.use("/api/admin/live-slots", adminLiveRoutes);
app.use("/api/admin/orders", adminOrderRoutes);
app.use("/api/admin/student-progress", adminStudentRoutes);
app.use("/api/admin/settings", adminSettingsRoutes);
const contactLimiter = buildLimiter({
  max: 12,
  message: "Too many inquiry submissions. Please wait a few minutes and try again.",
});

app.use("/api/payments", paymentRoutes);
app.use("/api/contact", contactLimiter, contactRoutes);
app.use("/api/admin/auth", adminAuthLimiter);
app.use("/api/admin", adminRoutes);

app.use("/api", (_req, res) => {
  return res.status(404).json({ message: "Endpoint not found." });
});

app.use((err, _req, res, _next) => {
  console.error("Express error:", err);
  if (err?.message === "Origin not allowed by CORS") {
    return res.status(403).json({ message: "Origin not allowed." });
  }
  if (err?.name === "MulterError" || err?.message?.includes("Unsupported file type")) {
    return res.status(400).json({ message: err.message || "Invalid file upload." });
  }
  return res.status(500).json({ message: "Internal server error." });
});

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    await connectDB();
    await syncAdminFromEnv();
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
