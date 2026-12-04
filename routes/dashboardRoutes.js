const express = require("express");
const {
  getOverview,
  toggleProgress,
  getSettings,
  updateProfile,
  updatePassword,
} = require("../controllers/dashboardController");
const { getStudentLibrary } = require("../controllers/patternController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/overview", protect, getOverview);
router.get("/patterns", protect, getStudentLibrary);
router.get("/settings", protect, getSettings);
router.patch("/courses/:slug/lectures/:lectureId/toggle", protect, toggleProgress);
router.patch("/courses/:slug/progress", protect, toggleProgress);
router.patch("/progress", protect, toggleProgress);
router.patch("/profile", protect, updateProfile);
router.patch("/password", protect, updatePassword);

module.exports = router;
