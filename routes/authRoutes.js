const express = require("express");
const {
  sendSignupOtp,
  verifySignupOtp,
  login,
  getMe,
} = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/signup/send-otp", sendSignupOtp);
router.post("/signup/verify-otp", verifySignupOtp);
router.post("/register", (_req, res) =>
  res.status(410).json({
    message:
      "Direct registration is disabled. Please verify your email via OTP signup.",
  })
);
router.post("/login", login);
router.get("/me", protect, getMe);

module.exports = router;
