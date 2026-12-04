const fs = require("fs");
const path = require("path");
const express = require("express");
const multer = require("multer");
const {
  uploadImageFile,
  uploadPdfFile,
  uploadVideoFile,
  getAdminCatalog,
  createCatalogItem,
  updateCatalogItem,
  togglePublishCatalogItem,
  deleteCatalogItem,
} = require("../controllers/adminCatalogController");
const { protect, adminOnly } = require("../middleware/authMiddleware");
const { uploadMiddleware } = require("../config/cloudinary");

const tmpVideoDir = path.join(__dirname, "..", "uploads", "tmp");
if (!fs.existsSync(tmpVideoDir)) {
  fs.mkdirSync(tmpVideoDir, { recursive: true });
}

const videoUploadMiddleware = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, tmpVideoDir),
    filename: (_req, file, cb) => {
      const safeName = String(file.originalname || "lesson.mp4")
        .replace(/[^a-zA-Z0-9._-]/g, "_")
        .slice(-80);
      cb(null, `${Date.now()}-${safeName}`);
    },
  }),
  limits: {
    fileSize: 250 * 1024 * 1024, // 250 MB video ceiling
  },
  fileFilter: (_req, file, cb) => {
    const isVideoMime = String(file.mimetype || "").startsWith("video/");
    const isVideoExt = /\.(mp4|mov|m4v|webm|mkv)$/i.test(file.originalname || "");
    if (isVideoMime || isVideoExt) {
      return cb(null, true);
    }
    return cb(new Error("Only video files (.mp4, .mov, .webm, .mkv) are supported."));
  },
});

const router = express.Router();

router.use(protect, adminOnly);

router.post("/upload-image", uploadMiddleware.single("image"), uploadImageFile);
router.post("/upload-pdf", uploadMiddleware.single("pdf"), uploadPdfFile);
router.post("/upload-video", videoUploadMiddleware.single("video"), uploadVideoFile);
router.get("/", getAdminCatalog);
router.post("/", createCatalogItem);
router.put("/:id", updateCatalogItem);
router.patch("/:id/toggle-publish", togglePublishCatalogItem);
router.delete("/:id", deleteCatalogItem);

module.exports = router;
