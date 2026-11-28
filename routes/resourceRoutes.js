const express = require("express");
const {
  getPublicResources,
  getStudentLibrary,
  toggleResourceBookmark,
  saveStitchNote,
} = require("../controllers/resourceController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/public", getPublicResources);
router.get("/student-library", protect, getStudentLibrary);
router.post("/:id/bookmark", protect, toggleResourceBookmark);
router.post("/notes", protect, saveStitchNote);

module.exports = router;
