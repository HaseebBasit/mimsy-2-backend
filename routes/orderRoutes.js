const express = require("express");
const { checkout, approveOrder } = require("../controllers/orderController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/checkout", protect, checkout);
router.patch("/:orderId/approve", protect, approveOrder);

module.exports = router;
