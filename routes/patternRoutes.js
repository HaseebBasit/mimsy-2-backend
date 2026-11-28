const express = require("express");
const {
  getStudentLibrary,
  submitPatternPurchaseReceipt,
  verifyPatternOrder,
  togglePatternRowProgress,
} = require("../controllers/patternController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/student-library", protect, getStudentLibrary);
router.post("/:slug/purchase-receipt", protect, submitPatternPurchaseReceipt);
router.patch("/orders/:orderId/verify", protect, verifyPatternOrder);
router.patch("/:slug/progress", protect, togglePatternRowProgress);

module.exports = router;
