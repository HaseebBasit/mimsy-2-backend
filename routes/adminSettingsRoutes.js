const express = require("express");
const {
  getAdminSettings,
  updateGeneralAdminSettings,
  updateAdminSecurity,
  startAdminTotpSetup,
  confirmAdminTotpSetup,
  disableAdminTotp,
} = require("../controllers/adminSettingsController");
const { protect, adminOnly } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect, adminOnly);

router.get("/", getAdminSettings);
router.put("/general", updateGeneralAdminSettings);
router.patch("/security", updateAdminSecurity);
router.post("/security/totp/setup", startAdminTotpSetup);
router.post("/security/totp/confirm", confirmAdminTotpSetup);
router.post("/security/totp/disable", disableAdminTotp);

module.exports = router;
