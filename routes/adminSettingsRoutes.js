const express = require("express");
const {
  getAdminSettings,
  updateGeneralAdminSettings,
  updateAdminSecurity,
} = require("../controllers/adminSettingsController");
const { protect, adminOnly } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect, adminOnly);

router.get("/", getAdminSettings);
router.put("/general", updateGeneralAdminSettings);
router.patch("/security", updateAdminSecurity);

module.exports = router;
