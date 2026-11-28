const express = require("express");
const { runServiceDiagnostics } = require("../utils/serviceDiagnostics");

const router = express.Router();

router.get("/", (_req, res) => {
  res.json({ status: "ok", service: "mimsy-crochet-backend" });
});

router.get("/services", async (_req, res) => {
  try {
    const report = await runServiceDiagnostics();
    const code = report.status === "healthy" ? 200 : 503;
    return res.status(code).json(report);
  } catch (error) {
    return res.status(500).json({
      status: "error",
      message: "Service diagnostics failed.",
      error: error.message,
    });
  }
});

module.exports = router;
