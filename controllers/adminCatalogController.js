const fs = require("fs");
const Pattern = require("../models/Pattern");
const Course = require("../models/Course");
const { uploadPdfToCloudinary } = require("../config/cloudinary");
const {
  extractYoutubeId,
  parseYoutubeVideo,
  uploadUnlistedVideoToYoutube,
} = require("../utils/youtubeHelper");

function slugifyTitle(title) {
  return (
    String(title || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || `item-${Date.now()}`
  );
}

function formatPatternItem(p) {
  return {
    id: String(p._id),
    kind: "pattern",
    title: p.title,
    slug: p.slug,
    category: p.category,
    hookSize: p.hookSize || "3.5mm hook",
    level: p.isFree ? "Free Resource" : "Dual-Tier Pattern",
    thumbnailUrl: p.thumbnailUrl || "",
    isFree: Boolean(p.isFree),
    isPublished: p.isPublished !== false,
    metricsCount: Number(p.downloadsCount) || 0,
    beginnerTier: {
      priceUSD: p.isFree ? 0 : Number(p.beginnerTier?.priceUSD) || 0,
      pricePKR: p.isFree ? 0 : Number(p.beginnerTier?.pricePKR) || 0,
      pdfUrl: p.beginnerTier?.pdfUrl || "",
      pdfPublicId: p.beginnerTier?.pdfPublicId || "",
      pdfFileName: p.beginnerTier?.pdfFileName || "",
      youtubeId: p.beginnerTier?.youtubeId || "",
      youtubeUrl: p.beginnerTier?.youtubeUrl || "",
      totalRows: Number(p.beginnerTier?.totalRows) || 12,
    },
    advancedTier: {
      priceUSD: p.isFree
        ? 0
        : Number(p.advancedTier?.priceUSD) ||
          Number(p.beginnerTier?.priceUSD) ||
          0,
      pricePKR: p.isFree
        ? 0
        : Number(p.advancedTier?.pricePKR) ||
          Number(p.beginnerTier?.pricePKR) ||
          0,
      pdfUrl: p.advancedTier?.pdfUrl || "",
      pdfPublicId: p.advancedTier?.pdfPublicId || "",
      pdfFileName: p.advancedTier?.pdfFileName || "",
      youtubeId: p.advancedTier?.youtubeId || "",
      youtubeUrl: p.advancedTier?.youtubeUrl || "",
      totalRows: Number(p.advancedTier?.totalRows) || 18,
    },
    priceUSD: p.isFree ? 0 : Number(p.beginnerTier?.priceUSD) || 0,
    pricePKR: p.isFree ? 0 : Number(p.beginnerTier?.pricePKR) || 0,
    createdAt: p.createdAt,
  };
}

function formatCourseItem(c) {
  return {
    id: String(c._id),
    kind: "course",
    title: c.title,
    slug: c.slug,
    category: c.category || "Masterclass Course",
    hookSize: `${c.totalLectures || 12} lectures`,
    level: c.level || "Beginner to Intermediate",
    thumbnailUrl: c.thumbnailUrl || "",
    isFree: Number(c.priceUSD) === 0,
    isPublished: c.isPublished !== false,
    metricsCount: Number(c.enrolledCount) || 0,
    beginnerTier: {
      priceUSD: Number(c.priceUSD) || 0,
      pricePKR: Number(c.pricePKR) || 0,
      pdfUrl: c.pdfGuideUrl || "",
      pdfPublicId: c.pdfPublicId || "",
      pdfFileName: c.pdfFileName || "",
      youtubeId: c.previewYoutubeId || "",
      youtubeUrl: c.previewYoutubeUrl || "",
      totalRows: Number(c.totalLectures) || 12,
    },
    advancedTier: {
      priceUSD: Number(c.priceUSD) || 0,
      pricePKR: Number(c.pricePKR) || 0,
      pdfUrl: c.pdfGuideUrl || "",
      pdfPublicId: c.pdfPublicId || "",
      pdfFileName: c.pdfFileName || "",
      youtubeId: c.previewYoutubeId || "",
      youtubeUrl: c.previewYoutubeUrl || "",
      totalRows: Number(c.totalLectures) || 12,
    },
    priceUSD: Number(c.priceUSD) || 0,
    pricePKR: Number(c.pricePKR) || 0,
    createdAt: c.createdAt,
  };
}

async function uploadPdfFile(req, res) {
  try {
    let buffer;
    let fileName;

    if (req.file && req.file.buffer) {
      buffer = req.file.buffer;
      fileName = req.file.originalname || "pattern-guide.pdf";
    } else if (req.body?.base64Data && req.body?.fileName) {
      const stripped = String(req.body.base64Data).replace(
        /^data:application\/pdf;base64,/i,
        ""
      );
      buffer = Buffer.from(stripped, "base64");
      fileName = String(req.body.fileName);
    } else {
      return res
        .status(400)
        .json({ message: "A PDF file ('pdf') or base64 payload is required." });
    }

    const uploaded = await uploadPdfToCloudinary(buffer, fileName);

    return res.status(201).json({
      pdfUrl: uploaded.url,
      pdfPublicId: uploaded.publicId,
      pdfFileName: uploaded.fileName,
      fileSizeBytes: buffer.length,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not upload PDF file to Cloudinary.",
      error: error.message,
    });
  }
}

async function uploadVideoFile(req, res) {
  const tempPath = req.file?.path;
  try {
    if (!tempPath) {
      return res
        .status(400)
        .json({ message: "A video file ('video') is required." });
    }

    const uploaded = await uploadUnlistedVideoToYoutube({
      filePath: tempPath,
      title: req.body?.title || req.file.originalname || "MIMSY Crochet Lesson",
      description:
        req.body?.description ||
        "Unlisted instructional crochet tutorial hosted for MIMSY Crochet Studio.",
    });

    return res.status(201).json({
      youtubeId: uploaded.youtubeId,
      youtubeUrl: uploaded.youtubeUrl,
      privacyStatus: "unlisted",
      originalName: req.file.originalname || "lesson.mp4",
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not upload video to YouTube as unlisted.",
      error: error.message,
    });
  } finally {
    if (tempPath && fs.existsSync(tempPath)) {
      try {
        fs.unlinkSync(tempPath);
      } catch {
        // Ignore temp file cleanup error
      }
    }
  }
}

async function getAdminCatalog(_req, res) {
  try {
    const [patterns, courses] = await Promise.all([
      Pattern.find({}).sort({ createdAt: -1 }),
      Course.find({}).sort({ createdAt: -1 }),
    ]);

    const items = [
      ...patterns.map(formatPatternItem),
      ...courses.map(formatCourseItem),
    ].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return res.json({
      items,
      counts: {
        all: items.length,
        dualTierPatterns: patterns.filter((p) => !p.isFree).length,
        recordedCourses: courses.length,
        freeResources:
          patterns.filter((p) => p.isFree).length +
          courses.filter((c) => Number(c.priceUSD) === 0).length,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load admin catalog.",
      error: error.message,
    });
  }
}

async function createCatalogItem(req, res) {
  try {
    const {
      kind,
      title,
      category,
      hookSize,
      level,
      thumbnailUrl,
      isFree,
      isPublished,
      beginnerTier,
      advancedTier,
      priceUSD,
      pricePKR,
      pdfUrl,
      pdfFileName,
      youtubeId,
    } = req.body;

    if (!title || !category) {
      return res
        .status(400)
        .json({ message: "title and category are required." });
    }

    const isCourse =
      kind === "course" || category === "Masterclass Course";
    const baseSlug = slugifyTitle(title);

    if (isCourse) {
      const exists = await Course.findOne({ slug: baseSlug });
      const slug = exists ? `${baseSlug}-${Date.now()}` : baseSlug;
      const usd = isFree
        ? 0
        : Number(priceUSD ?? beginnerTier?.priceUSD) || 29;
      const pkr = isFree
        ? 0
        : Number(pricePKR ?? beginnerTier?.pricePKR) || 8100;

      const parsedCourseVideo = parseYoutubeVideo(
        youtubeId || beginnerTier?.youtubeUrl || beginnerTier?.youtubeId
      );

      const created = await Course.create({
        title: String(title).trim(),
        slug,
        category: String(category).trim(),
        level: ["Beginner", "Beginner to Intermediate", "Advanced"].includes(
          level
        )
          ? level
          : "Beginner to Intermediate",
        thumbnailUrl: thumbnailUrl || "",
        priceUSD: usd,
        pricePKR: pkr,
        isPublished: isPublished !== false,
        previewYoutubeId: parsedCourseVideo.youtubeId,
        previewYoutubeUrl: parsedCourseVideo.youtubeUrl,
        pdfGuideUrl: pdfUrl || beginnerTier?.pdfUrl || "",
        pdfPublicId: req.body.pdfPublicId || beginnerTier?.pdfPublicId || "",
        pdfFileName: pdfFileName || beginnerTier?.pdfFileName || "",
        totalLectures: 12,
        totalHours: 6,
        pdfCount: pdfUrl || beginnerTier?.pdfUrl ? 1 : 0,
      });

      return res.status(201).json({ item: formatCourseItem(created) });
    }

    const exists = await Pattern.findOne({ slug: baseSlug });
    const slug = exists ? `${baseSlug}-${Date.now()}` : baseSlug;
    const freeFlag = Boolean(isFree);
    const parsedBeginnerVideo = parseYoutubeVideo(
      beginnerTier?.youtubeUrl || beginnerTier?.youtubeId
    );
    const parsedAdvancedVideo = parseYoutubeVideo(
      advancedTier?.youtubeUrl || advancedTier?.youtubeId
    );

    const createdPattern = await Pattern.create({
      title: String(title).trim(),
      slug,
      category: String(category).trim(),
      hookSize: hookSize || "3.5mm hook",
      thumbnailUrl: thumbnailUrl || "",
      isFree: freeFlag,
      isPublished: isPublished !== false,
      beginnerTier: {
        priceUSD: freeFlag ? 0 : Number(beginnerTier?.priceUSD) || 0,
        pricePKR: freeFlag ? 0 : Number(beginnerTier?.pricePKR) || 0,
        pdfUrl: beginnerTier?.pdfUrl || "",
        pdfPublicId: beginnerTier?.pdfPublicId || "",
        pdfFileName: beginnerTier?.pdfFileName || "",
        youtubeId: parsedBeginnerVideo.youtubeId,
        youtubeUrl: parsedBeginnerVideo.youtubeUrl,
        totalRows: Number(beginnerTier?.totalRows) || 12,
        steps: [],
      },
      advancedTier: {
        priceUSD: freeFlag ? 0 : Number(advancedTier?.priceUSD) || 0,
        pricePKR: freeFlag ? 0 : Number(advancedTier?.pricePKR) || 0,
        pdfUrl: advancedTier?.pdfUrl || "",
        pdfPublicId: advancedTier?.pdfPublicId || "",
        pdfFileName: advancedTier?.pdfFileName || "",
        youtubeId: parsedAdvancedVideo.youtubeId,
        youtubeUrl: parsedAdvancedVideo.youtubeUrl,
        totalRows: Number(advancedTier?.totalRows) || 18,
        steps: [],
      },
    });

    return res.status(201).json({ item: formatPatternItem(createdPattern) });
  } catch (error) {
    return res.status(500).json({
      message: "Could not create catalog item.",
      error: error.message,
    });
  }
}

async function updateCatalogItem(req, res) {
  try {
    const { id } = req.params;
    const {
      title,
      category,
      hookSize,
      level,
      thumbnailUrl,
      isFree,
      isPublished,
      beginnerTier,
      advancedTier,
      priceUSD,
      pricePKR,
      pdfUrl,
      pdfFileName,
      youtubeId,
    } = req.body;

    const pattern = await Pattern.findById(id);
    if (pattern) {
      if (typeof title === "string" && title.trim()) {
        pattern.title = title.trim();
      }
      if (typeof category === "string" && category.trim()) {
        pattern.category = category.trim();
      }
      if (typeof hookSize === "string" && hookSize.trim()) {
        pattern.hookSize = hookSize.trim();
      }
      if (typeof thumbnailUrl === "string") {
        pattern.thumbnailUrl = thumbnailUrl;
      }
      if (typeof isFree === "boolean") {
        pattern.isFree = isFree;
      }
      if (typeof isPublished === "boolean") {
        pattern.isPublished = isPublished;
      }

      const freeFlag = pattern.isFree;
      if (beginnerTier) {
        const parsedBegVideo = parseYoutubeVideo(
          beginnerTier.youtubeUrl ??
            beginnerTier.youtubeId ??
            pattern.beginnerTier?.youtubeId ??
            ""
        );
        pattern.beginnerTier = {
          ...(pattern.beginnerTier?.toObject?.() || pattern.beginnerTier || {}),
          priceUSD: freeFlag
            ? 0
            : Number(beginnerTier.priceUSD ?? pattern.beginnerTier?.priceUSD) || 0,
          pricePKR: freeFlag
            ? 0
            : Number(beginnerTier.pricePKR ?? pattern.beginnerTier?.pricePKR) || 0,
          pdfUrl: beginnerTier.pdfUrl ?? pattern.beginnerTier?.pdfUrl ?? "",
          pdfPublicId:
            beginnerTier.pdfPublicId ??
            pattern.beginnerTier?.pdfPublicId ??
            "",
          pdfFileName:
            beginnerTier.pdfFileName ??
            pattern.beginnerTier?.pdfFileName ??
            "",
          youtubeId: parsedBegVideo.youtubeId,
          youtubeUrl: parsedBegVideo.youtubeUrl,
          totalRows:
            Number(
              beginnerTier.totalRows ?? pattern.beginnerTier?.totalRows
            ) || 12,
        };
      }

      if (advancedTier) {
        const parsedAdvVideo = parseYoutubeVideo(
          advancedTier.youtubeUrl ??
            advancedTier.youtubeId ??
            pattern.advancedTier?.youtubeId ??
            ""
        );
        pattern.advancedTier = {
          ...(pattern.advancedTier?.toObject?.() || pattern.advancedTier || {}),
          priceUSD: freeFlag
            ? 0
            : Number(advancedTier.priceUSD ?? pattern.advancedTier?.priceUSD) || 0,
          pricePKR: freeFlag
            ? 0
            : Number(advancedTier.pricePKR ?? pattern.advancedTier?.pricePKR) || 0,
          pdfUrl: advancedTier.pdfUrl ?? pattern.advancedTier?.pdfUrl ?? "",
          pdfPublicId:
            advancedTier.pdfPublicId ??
            pattern.advancedTier?.pdfPublicId ??
            "",
          pdfFileName:
            advancedTier.pdfFileName ??
            pattern.advancedTier?.pdfFileName ??
            "",
          youtubeId: parsedAdvVideo.youtubeId,
          youtubeUrl: parsedAdvVideo.youtubeUrl,
          totalRows:
            Number(
              advancedTier.totalRows ?? pattern.advancedTier?.totalRows
            ) || 18,
        };
      }

      await pattern.save();
      return res.json({ item: formatPatternItem(pattern) });
    }

    const course = await Course.findById(id);
    if (!course) {
      return res.status(404).json({ message: "Catalog item not found." });
    }

    if (typeof title === "string" && title.trim()) {
      course.title = title.trim();
    }
    if (typeof category === "string" && category.trim()) {
      course.category = category.trim();
    }
    if (typeof level === "string" && level.trim()) {
      course.level = level.trim();
    }
    if (typeof thumbnailUrl === "string") {
      course.thumbnailUrl = thumbnailUrl;
    }
    if (typeof isPublished === "boolean") {
      course.isPublished = isPublished;
    }
    course.priceUSD = isFree
      ? 0
      : Number(priceUSD ?? beginnerTier?.priceUSD ?? course.priceUSD) || 0;
    course.pricePKR = isFree
      ? 0
      : Number(pricePKR ?? beginnerTier?.pricePKR ?? course.pricePKR) || 0;
    if (pdfUrl || beginnerTier?.pdfUrl) {
      course.pdfGuideUrl = pdfUrl || beginnerTier?.pdfUrl;
    }
    if (req.body.pdfPublicId || beginnerTier?.pdfPublicId) {
      course.pdfPublicId = req.body.pdfPublicId || beginnerTier?.pdfPublicId;
    }
    if (pdfFileName || beginnerTier?.pdfFileName) {
      course.pdfFileName = pdfFileName || beginnerTier?.pdfFileName;
    }
    if (youtubeId || beginnerTier?.youtubeUrl || beginnerTier?.youtubeId) {
      const parsedCourseUpd = parseYoutubeVideo(
        youtubeId || beginnerTier?.youtubeUrl || beginnerTier?.youtubeId
      );
      course.previewYoutubeId = parsedCourseUpd.youtubeId;
      course.previewYoutubeUrl = parsedCourseUpd.youtubeUrl;
    }

    await course.save();
    return res.json({ item: formatCourseItem(course) });
  } catch (error) {
    return res.status(500).json({
      message: "Could not update catalog item.",
      error: error.message,
    });
  }
}

async function togglePublishCatalogItem(req, res) {
  try {
    const { id } = req.params;
    const pattern = await Pattern.findById(id);
    if (pattern) {
      pattern.isPublished = pattern.isPublished === false;
      await pattern.save();
      return res.json({
        id: String(pattern._id),
        isPublished: pattern.isPublished,
        item: formatPatternItem(pattern),
      });
    }

    const course = await Course.findById(id);
    if (!course) {
      return res.status(404).json({ message: "Catalog item not found." });
    }
    course.isPublished = course.isPublished === false;
    await course.save();
    return res.json({
      id: String(course._id),
      isPublished: course.isPublished,
      item: formatCourseItem(course),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not toggle publish state.",
      error: error.message,
    });
  }
}

async function deleteCatalogItem(req, res) {
  try {
    const { id } = req.params;
    const deletedPattern = await Pattern.findByIdAndDelete(id);
    if (deletedPattern) {
      return res.json({ deletedId: id });
    }

    const deletedCourse = await Course.findByIdAndDelete(id);
    if (deletedCourse) {
      return res.json({ deletedId: id });
    }

    return res.status(404).json({ message: "Catalog item not found." });
  } catch (error) {
    return res.status(500).json({
      message: "Could not delete catalog item.",
      error: error.message,
    });
  }
}

module.exports = {
  uploadPdfFile,
  uploadVideoFile,
  getAdminCatalog,
  createCatalogItem,
  updateCatalogItem,
  togglePublishCatalogItem,
  deleteCatalogItem,
};
