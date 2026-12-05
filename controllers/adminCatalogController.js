const fs = require("fs");
const Pattern = require("../models/Pattern");
const Course = require("../models/Course");
const Order = require("../models/Order");
const {
  uploadPdfToCloudinary,
  uploadCoverImageToCloudinary,
} = require("../config/cloudinary");
const {
  parseYoutubeVideo,
  uploadUnlistedVideoToYoutube,
} = require("../utils/youtubeHelper");
const {
  normalizePatternRows,
  resolveTierVideo,
  cleanImageList,
  buildPatternResponseFields,
} = require("../utils/patternHelpers");

function slugifyTitle(title) {
  return (
    String(title || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || `item-${Date.now()}`
  );
}

function formatPatternItem(p, approvedOrders = 0) {
  const media = buildPatternResponseFields(p);
  const downloadCount = Math.max(
    Number(p.downloadCount) || 0,
    Number(p.downloadsCount) || 0
  );
  const enrolledCount = Math.max(
    Number(p.enrolledCount) || 0,
    Number(approvedOrders) || 0
  );
  const totalActivityCount = Math.max(downloadCount, enrolledCount);

  return {
    id: String(p._id),
    kind: "pattern",
    title: p.title,
    slug: p.slug,
    category: p.category,
    hookSize: p.hookSize || "3.5mm hook",
    yarnWeight: p.yarnWeight || "Cotton DK (Weight 3)",
    estimatedTime: p.estimatedTime || "2–3 hours",
    level: p.isFree ? "Free Resource" : "Dual-Tier Pattern",
    isFree: Boolean(p.isFree),
    isPublished: p.isPublished !== false,
    downloadCount,
    enrolledCount,
    totalActivityCount,
    metricsCount: totalActivityCount,
    ...media,
    priceUSD: media.beginnerTier.priceUSD,
    pricePKR: media.beginnerTier.pricePKR,
    createdAt: p.createdAt,
  };
}

function formatCourseItem(c, approvedOrders = 0) {
  const downloadCount = Number(c.downloadCount) || 0;
  const enrolledCount = Math.max(
    Number(c.enrolledCount) || 0,
    Number(approvedOrders) || 0
  );
  const totalActivityCount = Math.max(downloadCount, enrolledCount);

  return {
    id: String(c._id),
    kind: "course",
    title: c.title,
    slug: c.slug,
    category: c.category || "Masterclass Course",
    hookSize: `${c.totalLectures || (c.modules || []).reduce((n, m) => n + (m.lectures?.length || 0), 0) || 1} lectures`,
    level: c.level || "Beginner to Intermediate",
    thumbnailUrl: c.thumbnailUrl || "",
    coverImage: c.thumbnailUrl || "",
    galleryImages: [],
    beginnerVideoUrl: c.previewYoutubeUrl || "",
    advancedVideoUrl: c.previewYoutubeUrl || "",
    videoUrl: c.previewYoutubeUrl || "",
    beginnerPdfUrl: c.pdfGuideUrl || "",
    advancedPdfUrl: c.pdfGuideUrl || "",
    beginnerRows: [],
    advancedRows: [],
    isFree: Number(c.priceUSD) === 0,
    isPublished: c.isPublished !== false,
    downloadCount,
    enrolledCount,
    totalActivityCount,
    metricsCount: totalActivityCount,
    beginnerTier: {
      priceUSD: Number(c.priceUSD) || 0,
      pricePKR: Number(c.pricePKR) || 0,
      pdfUrl: c.pdfGuideUrl || "",
      pdfPublicId: c.pdfPublicId || "",
      pdfFileName: c.pdfFileName || "",
      youtubeId: c.previewYoutubeId || "",
      youtubeUrl: c.previewYoutubeUrl || "",
      totalRows: Number(c.totalLectures) || (c.modules || []).reduce((n, m) => n + (m.lectures?.length || 0), 0) || 1,
    },
    advancedTier: {
      priceUSD: Number(c.priceUSD) || 0,
      pricePKR: Number(c.pricePKR) || 0,
      pdfUrl: c.pdfGuideUrl || "",
      pdfPublicId: c.pdfPublicId || "",
      pdfFileName: c.pdfFileName || "",
      youtubeId: c.previewYoutubeId || "",
      youtubeUrl: c.previewYoutubeUrl || "",
      totalRows: Number(c.totalLectures) || (c.modules || []).reduce((n, m) => n + (m.lectures?.length || 0), 0) || 1,
    },
    priceUSD: Number(c.priceUSD) || 0,
    pricePKR: Number(c.pricePKR) || 0,
    createdAt: c.createdAt,
  };
}

async function uploadImageFile(req, res) {
  try {
    if (!req.file || !req.file.buffer) {
      return res
        .status(400)
        .json({ message: "An image file ('image') is required." });
    }

    const originalName = req.file.originalname || "cover.png";
    const uploaded = await uploadCoverImageToCloudinary(
      req.file.buffer,
      originalName
    );

    return res.status(201).json({
      url: uploaded.url,
      imageUrl: uploaded.url,
      publicId: uploaded.publicId,
      fileName: originalName,
    });
  } catch (error) {
    return res.status(400).json({
      message: error.message || "Could not upload cover image.",
    });
  }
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
    const [patterns, courses, approvedOrderGroups] = await Promise.all([
      Pattern.find({}).sort({ createdAt: -1 }),
      Course.find({}).sort({ createdAt: -1 }),
      Order.aggregate([
        { $match: { status: "approved" } },
        {
          $group: {
            _id: { itemType: "$itemType", itemId: "$itemId" },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const approvedCountMap = new Map();
    for (const group of approvedOrderGroups) {
      const key = `${group._id?.itemType || ""}:${group._id?.itemId || ""}`;
      approvedCountMap.set(key, Number(group.count) || 0);
    }

    const items = [
      ...patterns.map((p) =>
        formatPatternItem(p, approvedCountMap.get(`pattern:${p.slug}`) || 0)
      ),
      ...courses.map((c) =>
        formatCourseItem(c, approvedCountMap.get(`course:${c.slug}`) || 0)
      ),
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
    });
  }
}

function buildTierInput({
  tierKey,
  projectTitle,
  isFree,
  incomingTier,
  existingTier,
  explicitVideoUrl,
  explicitPdfUrl,
  explicitRows,
  existingRows,
  defaultRowCount,
}) {
  const existingObj = existingTier?.toObject?.() || existingTier || {};
  const videoInput =
    explicitVideoUrl ??
    incomingTier?.youtubeUrl ??
    incomingTier?.youtubeId ??
    existingObj.youtubeUrl ??
    existingObj.youtubeId ??
    "";
  const resolvedVideo = resolveTierVideo(videoInput, existingObj);

  const resolvedPdfUrl = String(
    explicitPdfUrl ?? incomingTier?.pdfUrl ?? existingObj.pdfUrl ?? ""
  ).trim();

  const candidateRows =
    explicitRows !== undefined
      ? explicitRows
      : incomingTier?.steps !== undefined
        ? incomingTier.steps
        : existingRows !== undefined && existingRows.length > 0
          ? existingRows
          : existingObj.steps;

  const requestedRowTotal =
    Number(incomingTier?.totalRows ?? existingObj.totalRows) || defaultRowCount;

  const normalizedRows = normalizePatternRows(
    candidateRows,
    requestedRowTotal,
    projectTitle,
    tierKey
  );

  return {
    tierDoc: {
      ...existingObj,
      priceUSD: isFree
        ? 0
        : Number(incomingTier?.priceUSD ?? existingObj.priceUSD) || 0,
      pricePKR: isFree
        ? 0
        : Number(incomingTier?.pricePKR ?? existingObj.pricePKR) || 0,
      pdfUrl: resolvedPdfUrl,
      pdfPublicId: String(
        incomingTier?.pdfPublicId ?? existingObj.pdfPublicId ?? ""
      ).trim(),
      pdfFileName: String(
        incomingTier?.pdfFileName ?? existingObj.pdfFileName ?? ""
      ).trim(),
      youtubeId: resolvedVideo.youtubeId,
      youtubeUrl: resolvedVideo.videoUrl,
      totalRows: normalizedRows.length,
      steps: normalizedRows,
    },
    videoUrl: resolvedVideo.videoUrl,
    pdfUrl: resolvedPdfUrl,
    rows: normalizedRows,
  };
}

async function createCatalogItem(req, res) {
  try {
    const {
      kind,
      title,
      category,
      hookSize,
      yarnWeight,
      estimatedTime,
      level,
      thumbnailUrl,
      coverImage,
      galleryImages,
      beginnerVideoUrl,
      advancedVideoUrl,
      videoUrl,
      beginnerPdfUrl,
      advancedPdfUrl,
      beginnerRows,
      advancedRows,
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
    const resolvedCover = String(coverImage || thumbnailUrl || "").trim();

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
        beginnerVideoUrl ||
          videoUrl ||
          youtubeId ||
          beginnerTier?.youtubeUrl ||
          beginnerTier?.youtubeId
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
        thumbnailUrl: resolvedCover,
        priceUSD: usd,
        pricePKR: pkr,
        isPublished: isPublished !== false,
        previewYoutubeId: parsedCourseVideo.youtubeId,
        previewYoutubeUrl: parsedCourseVideo.youtubeUrl,
        pdfGuideUrl: pdfUrl || beginnerPdfUrl || beginnerTier?.pdfUrl || "",
        pdfPublicId: req.body.pdfPublicId || beginnerTier?.pdfPublicId || "",
        pdfFileName: pdfFileName || beginnerTier?.pdfFileName || "",
        // Only what the admin entered; otherwise counted from real lessons.
        totalLectures: Math.max(0, Math.min(500, Math.floor(Number(req.body.totalLectures) || 0))),
        totalHours: Math.max(0, Math.min(500, Number(req.body.totalHours) || 0)),
        pdfCount:
          pdfUrl || beginnerPdfUrl || beginnerTier?.pdfUrl ? 1 : 0,
      });

      return res.status(201).json({ item: formatCourseItem(created) });
    }

    const exists = await Pattern.findOne({ slug: baseSlug });
    const slug = exists ? `${baseSlug}-${Date.now()}` : baseSlug;
    const freeFlag = Boolean(isFree);
    const trimmedTitle = String(title).trim();

    const begBuilt = buildTierInput({
      tierKey: "beginner",
      projectTitle: trimmedTitle,
      isFree: freeFlag,
      incomingTier: beginnerTier,
      explicitVideoUrl: beginnerVideoUrl ?? videoUrl,
      explicitPdfUrl: beginnerPdfUrl ?? pdfUrl,
      explicitRows: beginnerRows,
      defaultRowCount: 16,
    });

    const advBuilt = buildTierInput({
      tierKey: "advanced",
      projectTitle: trimmedTitle,
      isFree: freeFlag,
      incomingTier: advancedTier,
      explicitVideoUrl: advancedVideoUrl,
      explicitPdfUrl: advancedPdfUrl,
      explicitRows: advancedRows,
      defaultRowCount: 22,
    });

    const createdPattern = await Pattern.create({
      title: trimmedTitle,
      slug,
      category: String(category).trim(),
      hookSize: hookSize || "3.5mm hook",
      yarnWeight: yarnWeight || "Cotton DK (Weight 3)",
      estimatedTime: estimatedTime || "2–3 hours",
      thumbnailUrl: resolvedCover,
      coverImage: resolvedCover,
      galleryImages: cleanImageList(galleryImages),
      beginnerVideoUrl: begBuilt.videoUrl,
      advancedVideoUrl: advBuilt.videoUrl,
      videoUrl: String(
        videoUrl || begBuilt.videoUrl || advBuilt.videoUrl || ""
      ).trim(),
      beginnerPdfUrl: begBuilt.pdfUrl,
      advancedPdfUrl: advBuilt.pdfUrl,
      beginnerRows: begBuilt.rows,
      advancedRows: advBuilt.rows,
      isFree: freeFlag,
      isPublished: isPublished !== false,
      beginnerTier: begBuilt.tierDoc,
      advancedTier: advBuilt.tierDoc,
    });

    return res.status(201).json({ item: formatPatternItem(createdPattern) });
  } catch (error) {
    return res.status(500).json({
      message: "Could not create catalog item.",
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
      yarnWeight,
      estimatedTime,
      level,
      thumbnailUrl,
      coverImage,
      galleryImages,
      beginnerVideoUrl,
      advancedVideoUrl,
      videoUrl,
      beginnerPdfUrl,
      advancedPdfUrl,
      beginnerRows,
      advancedRows,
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
      if (typeof yarnWeight === "string" && yarnWeight.trim()) {
        pattern.yarnWeight = yarnWeight.trim();
      }
      if (typeof estimatedTime === "string" && estimatedTime.trim()) {
        pattern.estimatedTime = estimatedTime.trim();
      }
      if (typeof coverImage === "string") {
        pattern.coverImage = coverImage.trim();
        pattern.thumbnailUrl = coverImage.trim();
      } else if (typeof thumbnailUrl === "string") {
        pattern.thumbnailUrl = thumbnailUrl.trim();
        pattern.coverImage = thumbnailUrl.trim();
      }
      if (Array.isArray(galleryImages)) {
        pattern.galleryImages = cleanImageList(galleryImages);
      }
      if (typeof isFree === "boolean") {
        pattern.isFree = isFree;
      }
      if (typeof isPublished === "boolean") {
        pattern.isPublished = isPublished;
      }

      const freeFlag = pattern.isFree;

      const begBuilt = buildTierInput({
        tierKey: "beginner",
        projectTitle: pattern.title,
        isFree: freeFlag,
        incomingTier: beginnerTier,
        existingTier: pattern.beginnerTier,
        explicitVideoUrl: beginnerVideoUrl ?? videoUrl,
        explicitPdfUrl: beginnerPdfUrl ?? pdfUrl,
        explicitRows: beginnerRows,
        existingRows: pattern.beginnerRows,
        defaultRowCount: 16,
      });

      const advBuilt = buildTierInput({
        tierKey: "advanced",
        projectTitle: pattern.title,
        isFree: freeFlag,
        incomingTier: advancedTier,
        existingTier: pattern.advancedTier,
        explicitVideoUrl: advancedVideoUrl,
        explicitPdfUrl: advancedPdfUrl,
        explicitRows: advancedRows,
        existingRows: pattern.advancedRows,
        defaultRowCount: 22,
      });

      pattern.beginnerTier = begBuilt.tierDoc;
      pattern.advancedTier = advBuilt.tierDoc;
      pattern.beginnerVideoUrl = begBuilt.videoUrl;
      pattern.advancedVideoUrl = advBuilt.videoUrl;
      pattern.videoUrl = String(
        videoUrl ?? begBuilt.videoUrl ?? advBuilt.videoUrl ?? pattern.videoUrl ?? ""
      ).trim();
      pattern.beginnerPdfUrl = begBuilt.pdfUrl;
      pattern.advancedPdfUrl = advBuilt.pdfUrl;
      pattern.beginnerRows = begBuilt.rows;
      pattern.advancedRows = advBuilt.rows;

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
    if (typeof coverImage === "string") {
      course.thumbnailUrl = coverImage.trim();
    } else if (typeof thumbnailUrl === "string") {
      course.thumbnailUrl = thumbnailUrl.trim();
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
    if (pdfUrl || beginnerPdfUrl || beginnerTier?.pdfUrl) {
      course.pdfGuideUrl = pdfUrl || beginnerPdfUrl || beginnerTier?.pdfUrl;
    }
    if (req.body.pdfPublicId || beginnerTier?.pdfPublicId) {
      course.pdfPublicId = req.body.pdfPublicId || beginnerTier?.pdfPublicId;
    }
    if (pdfFileName || beginnerTier?.pdfFileName) {
      course.pdfFileName = pdfFileName || beginnerTier?.pdfFileName;
    }
    if (
      beginnerVideoUrl ||
      videoUrl ||
      youtubeId ||
      beginnerTier?.youtubeUrl ||
      beginnerTier?.youtubeId
    ) {
      const parsedCourseUpd = parseYoutubeVideo(
        beginnerVideoUrl ||
          videoUrl ||
          youtubeId ||
          beginnerTier?.youtubeUrl ||
          beginnerTier?.youtubeId
      );
      course.previewYoutubeId = parsedCourseUpd.youtubeId;
      course.previewYoutubeUrl = parsedCourseUpd.youtubeUrl;
    }

    await course.save();
    return res.json({ item: formatCourseItem(course) });
  } catch (error) {
    return res.status(500).json({
      message: "Could not update catalog item.",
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
    });
  }
}

module.exports = {
  uploadImageFile,
  uploadPdfFile,
  uploadVideoFile,
  getAdminCatalog,
  createCatalogItem,
  updateCatalogItem,
  togglePublishCatalogItem,
  deleteCatalogItem,
};
