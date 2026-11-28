const express = require("express");
const {
  checkout,
  approveOrder,
  uploadReceiptOrder,
} = require("../controllers/orderController");
const { protect } = require("../middleware/authMiddleware");
const { uploadMiddleware } = require("../config/cloudinary");

const router = express.Router();

router.post("/checkout", protect, checkout);
router.post(
  "/upload-receipt",
  protect,
  uploadMiddleware.single("receipt"),
  uploadReceiptOrder
);
router.patch("/:orderId/approve", protect, approveOrder);

module.exports = router;
