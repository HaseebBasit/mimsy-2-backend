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
const { uploadImageFile } = require("../controllers/adminCatalogController");
const { uploadMiddleware } = require("../config/cloudinary");
const { protect, adminOnly } = require("../middleware/authMiddleware");

const router = express.Router();

function requireAdminSetupFlag(_req, res, next) {
  if (process.env.ENABLE_ADMIN_SETUP !== "true") {
    return res.status(404).json({ message: "Not found." });
  }
  return next();
}

router.post("/auth/login", loginAdmin);
router.post("/auth/setup", requireAdminSetupFlag, setupAdmin);
router.get("/auth/me", protect, adminOnly, getAdminMe);
router.get("/overview", protect, adminOnly, getAdminOverview);
router.post(
  "/upload",
  protect,
  adminOnly,
  uploadMiddleware.single("image"),
  uploadImageFile
);
router.patch(
  "/orders/:orderId/quick-verify",
  protect,
  adminOnly,
  quickVerifyOrder
);

module.exports = router;
