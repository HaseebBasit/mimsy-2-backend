const express = require("express");
const {
  getOverview,
  toggleProgress,
} = require("../controllers/dashboardController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/overview", protect, getOverview);
router.patch("/progress", protect, toggleProgress);

module.exports = router;
