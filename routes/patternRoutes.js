const express = require("express");
const {
  getPublicPatterns,
  getPublicPatternBySlug,
  getStudentLibrary,
  submitPatternPurchaseReceipt,
  verifyPatternOrder,
  togglePatternRowProgress,
} = require("../controllers/patternController");
const { protect, adminOnly } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/public", getPublicPatterns);
router.get("/public/:slug", getPublicPatternBySlug);
router.get("/student-library", protect, getStudentLibrary);
router.post("/:slug/purchase-receipt", protect, submitPatternPurchaseReceipt);
router.patch("/orders/:orderId/verify", protect, adminOnly, verifyPatternOrder);
router.patch("/:slug/progress", protect, togglePatternRowProgress);

module.exports = router;
