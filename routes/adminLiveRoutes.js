const express = require("express");
const {
  getAdminLiveSlots,
  updateAdminLiveSettings,
  addCustomLiveSlot,
  updateBookingMeetingLink,
} = require("../controllers/adminLiveController");
const { protect, adminOnly } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect, adminOnly);

router.get("/", getAdminLiveSlots);
router.put("/settings", updateAdminLiveSettings);
router.post("/custom-slot", addCustomLiveSlot);
router.patch("/bookings/:id/link", updateBookingMeetingLink);

module.exports = router;
