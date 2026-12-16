const express = require("express");
const {
  getPublicCourses,
  getStudentCatalog,
  claimFreeCourse,
  submitPurchaseReceipt,
  verifyCourseOrder,
  toggleCourseLecture,
  openCourse,
  getCourseQuestions,
  postCourseQuestion,
} = require("../controllers/courseController");
const { protect, adminOnly } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/public", getPublicCourses);
router.get("/student-catalog", protect, getStudentCatalog);
router.post("/:slug/claim-free", protect, claimFreeCourse);
router.post("/:slug/open", protect, openCourse);
router.post("/:slug/purchase-receipt", protect, submitPurchaseReceipt);
router.patch("/orders/:orderId/verify", protect, adminOnly, verifyCourseOrder);
router.patch("/:slug/lectures/:lectureId/toggle", protect, toggleCourseLecture);
router.get("/:slug/questions", protect, getCourseQuestions);
router.post("/:slug/questions", protect, postCourseQuestion);

module.exports = router;
