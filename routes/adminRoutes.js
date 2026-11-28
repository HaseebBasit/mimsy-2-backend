const express = require("express");
const {
  loginAdmin,
  setupAdmin,
  getAdminMe,
} = require("../controllers/adminAuthController");
const {
  getAdminOverview,
  quickVerifyOrder,
} = require("../controllers/adminController");
const { protect, adminOnly } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/auth/login", loginAdmin);
router.post("/auth/setup", setupAdmin);
router.get("/auth/me", protect, adminOnly, getAdminMe);
router.get("/overview", protect, adminOnly, getAdminOverview);
router.patch(
  "/orders/:orderId/quick-verify",
  protect,
  adminOnly,
  quickVerifyOrder
);

module.exports = router;
