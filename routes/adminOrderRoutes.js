const express = require("express");
const {
  getAdminOrders,
  verifyAdminOrder,
  exportAdminOrdersCsv,
} = require("../controllers/adminOrderController");
const { protect, adminOnly } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect, adminOnly);

router.get("/", getAdminOrders);
router.get("/export-csv", exportAdminOrdersCsv);
router.patch("/:id/verify", verifyAdminOrder);

module.exports = router;
