const express = require("express");
const {
  getAdminStudentProgress,
  replyToStitchQuestion,
} = require("../controllers/adminStudentController");
const { protect, adminOnly } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect, adminOnly);

router.get("/", getAdminStudentProgress);
router.patch("/questions/:id/reply", replyToStitchQuestion);

module.exports = router;
