const express = require("express");
const {
  getAvailability,
  getMySessions,
  bookLiveReceipt,
  verifyLiveBooking,
  updateLiveChecklist,
} = require("../controllers/liveController");
const { protect, adminOnly } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/availability", getAvailability);
router.get("/my-sessions", protect, getMySessions);
router.post("/book-receipt", protect, bookLiveReceipt);
router.patch("/:id/verify", protect, adminOnly, verifyLiveBooking);
router.patch("/:id/checklist", protect, updateLiveChecklist);

module.exports = router;
