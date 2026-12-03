const express = require("express");
const { runServiceDiagnostics } = require("../utils/serviceDiagnostics");
const { protect, adminOnly } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/", (_req, res) => {
  res.json({ status: "ok", service: "mimsy-crochet-backend" });
});

router.get("/services", protect, adminOnly, async (_req, res) => {
  try {
    const report = await runServiceDiagnostics();
    const code = report.status === "healthy" ? 200 : 503;
    return res.status(code).json(report);
  } catch (error) {
    console.error("Service diagnostics error:", error);
    return res.status(500).json({
      status: "error",
      message: "Service diagnostics failed.",
    });
  }
});

module.exports = router;
