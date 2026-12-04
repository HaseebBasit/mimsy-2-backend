const { extractYoutubeId } = require("./youtubeHelper");
const Pattern = require("../models/Pattern");
const Course = require("../models/Course");

/**
 * Generates default row-by-row stitch checklist steps so InteractivePatternReader
 * always displays meaningful steps even when the admin leaves custom rows blank.
 */
function generateDefaultPatternRows(
  totalRows = 16,
  projectTitle = "Crochet Pattern",
  tier = "beginner"
) {
  const safeTotal = Math.max(4, Math.min(Number(totalRows) || 16, 60));
  const isAdvanced = tier === "advanced";

  const templates = isAdvanced
    ? [
        {
          title: "Slip Knot & Foundation Chain",
          instruction: `Make a slip knot leaving a 6-inch yarn tail and chain the foundation base for ${projectTitle} with firm, even tension.`,
          stitchCount: "Base ch",
        },
        {
          title: "Structured Base Row",
          instruction:
            "Work 1 sc into 2nd ch from hook and across; work 3 sc into corner stitch to turn cleanly.",
          stitchCount: "28 sts",
        },
        {
          title: "Back-Loop Ribbed Ridge",
          instruction:
            "Ch 1, turn. Work sc in back loop only (BLO) across row to establish clean architectural edge.",
          stitchCount: "28 sts",
        },
        {
          title: "Textured Stitch Panel",
          instruction:
            "Work alternating front-post and back-post stitches (or herringbone sc) across the main body panel.",
          stitchCount: "28 sts",
        },
        {
          title: "Gusset / Fold Shaping",
          instruction:
            "Work 2 invisible decreases at outer corners and place stitch markers on pivot corners.",
          stitchCount: "26 sts",
        },
        {
          title: "Inner Compartment / Accent Seam",
          instruction:
            "Attach contrast yarn or fold panel inward; crochet slip-stitch join smoothly through both layers.",
          stitchCount: "26 sts",
        },
        {
          title: "Closure Loop & Hardware Tab",
          instruction:
            "Center closure placement, chain button/snap loop, and anchor securely with 2 sc across base.",
          stitchCount: "18 sts",
        },
        {
          title: "Reinforced Edging & Finishing",
          instruction:
            "Work crab stitch (reverse sc) or tight slip-stitch border around outer rim, fasten off, and weave in ends.",
          stitchCount: "Border",
        },
      ]
    : [
        {
          title: "Slip Knot & Foundation Chain",
          instruction: `Tie a comfortable slip knot and create your starting foundation chain for ${projectTitle}.`,
          stitchCount: "Base ch",
        },
        {
          title: "First Single Crochet Row",
          instruction:
            "Insert hook into 2nd ch from hook and work 1 single crochet (sc) into each stitch across. Ch 1 and turn.",
          stitchCount: "18 sts",
        },
        {
          title: "Turning & Tension Check",
          instruction:
            "Work 1 sc into each stitch across row 3. Keep hook movements relaxed so edges stay straight.",
          stitchCount: "18 sts",
        },
        {
          title: "Main Body Progress",
          instruction:
            "Continue working 1 sc in every stitch across the row; count stitches at the end before chaining 1.",
          stitchCount: "18 sts",
        },
        {
          title: "Pocket / Shaping Section",
          instruction:
            "Fold bottom edge up or place stitch markers at side edges to guide your seam alignment.",
          stitchCount: "18 sts",
        },
        {
          title: "Seam Join & Flap Start",
          instruction:
            "Join side seams cleanly using a yarn needle or simple slip stitches along both edges.",
          stitchCount: "16 sts",
        },
        {
          title: "Top Flap & Button Hole",
          instruction:
            "Work center stitches, chain 3 for button opening (if applicable), skip 2 stitches, and finish row.",
          stitchCount: "14 sts",
        },
        {
          title: "Fasten Off & Weave Ends",
          instruction:
            "Pull yarn tail through final loop, sew hardware/button neatly, and weave in all loose ends.",
          stitchCount: "Finish",
        },
      ];

  return Array.from({ length: safeTotal }, (_, index) => {
    const rowNumber = index + 1;
    const templateIndex =
      index === 0
        ? 0
        : index === safeTotal - 1
          ? templates.length - 1
          : 1 + ((index - 1) % (templates.length - 2));
    const template = templates[templateIndex];

    return {
      rowNumber,
      title: `Row ${rowNumber}: ${template.title}`,
      instruction: template.instruction,
      stitchCount: template.stitchCount,
    };
  });
}

/**
 * Validates and normalizes incoming row checklist arrays from admin payloads or Mongo docs.
 */
function normalizePatternRows(
  rawRows,
  fallbackTotalRows = 16,
  projectTitle = "Crochet Pattern",
  tier = "beginner"
) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return generateDefaultPatternRows(fallbackTotalRows, projectTitle, tier);
  }

  const cleaned = rawRows
    .map((row, idx) => {
      const instruction = String(row?.instruction || "").trim();
      const title = String(row?.title || "").trim();
      if (!instruction && !title) return null;
      const parsedNum = Number(row?.rowNumber);
      return {
        rowNumber: Number.isFinite(parsedNum) && parsedNum > 0 ? parsedNum : idx + 1,
        title: title || `Row ${idx + 1}`,
        instruction:
          instruction ||
          title ||
          `Work Row ${idx + 1} evenly across with consistent stitch tension.`,
        stitchCount: String(row?.stitchCount || "").trim(),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.rowNumber - b.rowNumber)
    .map((row, idx) => ({
      rowNumber: idx + 1,
      title: row.title || `Row ${idx + 1}`,
      instruction: row.instruction,
      stitchCount: row.stitchCount || "",
    }));

  if (cleaned.length === 0) {
    return generateDefaultPatternRows(fallbackTotalRows, projectTitle, tier);
  }

  return cleaned;
}

/**
 * Resolves a tier's video URL + extracted YouTube ID without stripping non-YouTube MP4 links.
 */
function resolveTierVideo(videoUrlInput, tierObj) {
  const candidate = String(
    videoUrlInput ??
      tierObj?.youtubeUrl ??
      (tierObj?.youtubeId
        ? `https://www.youtube.com/watch?v=${tierObj.youtubeId}`
        : "") ??
      ""
  ).trim();

  const youtubeId = extractYoutubeId(candidate);
  const videoUrl =
    youtubeId && !/^https?:\/\//i.test(candidate)
      ? `https://www.youtube.com/watch?v=${youtubeId}`
      : candidate;

  return {
    videoUrl,
    youtubeId,
    youtubeUrl: videoUrl,
  };
}

function cleanImageList(rawList) {
  if (!Array.isArray(rawList)) return [];
  return Array.from(
    new Set(
      rawList
        .map((url) => String(url || "").trim())
        .filter(Boolean)
    )
  );
}

/**
 * Produces consistent normalized media, video, PDF, and row fields for any Pattern document.
 * Reused across admin, public storefront, student library, and dashboard endpoints.
 */
function buildPatternResponseFields(pattern) {
  const coverImage = String(
    pattern.coverImage || pattern.thumbnailUrl || ""
  ).trim();
  const galleryImages = cleanImageList(pattern.galleryImages);

  const begVideo = resolveTierVideo(
    pattern.beginnerVideoUrl || pattern.videoUrl,
    pattern.beginnerTier
  );
  const advVideo = resolveTierVideo(
    pattern.advancedVideoUrl,
    pattern.advancedTier
  );

  const beginnerPdfUrl = String(
    pattern.beginnerPdfUrl || pattern.beginnerTier?.pdfUrl || ""
  ).trim();
  const advancedPdfUrl = String(
    pattern.advancedPdfUrl || pattern.advancedTier?.pdfUrl || ""
  ).trim();

  const begTotalRows = Math.max(
    1,
    Number(pattern.beginnerTier?.totalRows) ||
      (Array.isArray(pattern.beginnerRows) && pattern.beginnerRows.length) ||
      (Array.isArray(pattern.beginnerTier?.steps) &&
        pattern.beginnerTier.steps.length) ||
      16
  );
  const advTotalRows = Math.max(
    1,
    Number(pattern.advancedTier?.totalRows) ||
      (Array.isArray(pattern.advancedRows) && pattern.advancedRows.length) ||
      (Array.isArray(pattern.advancedTier?.steps) &&
        pattern.advancedTier.steps.length) ||
      22
  );

  const rawBeginnerRows =
    Array.isArray(pattern.beginnerRows) && pattern.beginnerRows.length > 0
      ? pattern.beginnerRows
      : pattern.beginnerTier?.steps;
  const rawAdvancedRows =
    Array.isArray(pattern.advancedRows) && pattern.advancedRows.length > 0
      ? pattern.advancedRows
      : pattern.advancedTier?.steps;

  const beginnerRows = normalizePatternRows(
    rawBeginnerRows,
    begTotalRows,
    pattern.title,
    "beginner"
  );
  const advancedRows = normalizePatternRows(
    rawAdvancedRows,
    advTotalRows,
    pattern.title,
    "advanced"
  );

  const beginnerTier = {
    priceUSD: pattern.isFree ? 0 : Number(pattern.beginnerTier?.priceUSD) || 0,
    pricePKR: pattern.isFree ? 0 : Number(pattern.beginnerTier?.pricePKR) || 0,
    pdfUrl: beginnerPdfUrl,
    pdfPublicId: pattern.beginnerTier?.pdfPublicId || "",
    pdfFileName: pattern.beginnerTier?.pdfFileName || "",
    youtubeId: begVideo.youtubeId,
    youtubeUrl: begVideo.youtubeUrl,
    totalRows: beginnerRows.length || begTotalRows,
    steps: beginnerRows,
  };

  const advancedTier = {
    priceUSD: pattern.isFree
      ? 0
      : Number(pattern.advancedTier?.priceUSD) ||
        Number(pattern.beginnerTier?.priceUSD) ||
        0,
    pricePKR: pattern.isFree
      ? 0
      : Number(pattern.advancedTier?.pricePKR) ||
        Number(pattern.beginnerTier?.pricePKR) ||
        0,
    pdfUrl: advancedPdfUrl,
    pdfPublicId: pattern.advancedTier?.pdfPublicId || "",
    pdfFileName: pattern.advancedTier?.pdfFileName || "",
    youtubeId: advVideo.youtubeId,
    youtubeUrl: advVideo.youtubeUrl,
    totalRows: advancedRows.length || advTotalRows,
    steps: advancedRows,
  };

  const topLevelVideoUrl = String(
    pattern.videoUrl || begVideo.videoUrl || advVideo.videoUrl || ""
  ).trim();

  const isFreeEffective = Boolean(
    pattern.isFree ||
      (Number(beginnerTier.priceUSD) === 0 &&
        Number(advancedTier.priceUSD) === 0)
  );

  return {
    coverImage,
    thumbnailUrl: coverImage,
    galleryImages,
    beginnerVideoUrl: begVideo.videoUrl,
    advancedVideoUrl: advVideo.videoUrl,
    videoUrl: topLevelVideoUrl,
    beginnerPdfUrl,
    advancedPdfUrl,
    pdfUrl: isFreeEffective ? beginnerPdfUrl || advancedPdfUrl : "",
    beginnerRows,
    advancedRows,
    beginnerTier,
    advancedTier,
  };
}

/**
 * Checks whether a pattern or specific tier has zero price / is marked free.
 */
function isPatternTierFree(pattern, tier = "beginner") {
  if (!pattern) return false;
  if (pattern.isFree) return true;
  if (tier === "advanced") {
    return (
      Number(
        pattern.advancedTier?.priceUSD ?? pattern.beginnerTier?.priceUSD ?? 0
      ) === 0
    );
  }
  return Number(pattern.beginnerTier?.priceUSD ?? 0) === 0;
}

/**
 * Unlocks a pattern tier immediately on the student's User document without duplicates.
 */
function unlockPatternForStudent(user, pattern, chosenTier = "beginner") {
  const media = buildPatternResponseFields(pattern);
  const tierKey = isPatternTierFree(pattern, chosenTier) && pattern.isFree
    ? "free"
    : chosenTier === "advanced"
      ? "advanced"
      : "beginner";
  const tierInfo =
    tierKey === "advanced" ? media.advancedTier : media.beginnerTier;

  const existingIdx = (user.unlockedPatterns || []).findIndex(
    (u) =>
      u.slug === pattern.slug ||
      (u.patternId && String(u.patternId) === String(pattern._id))
  );

  const existing = existingIdx >= 0 ? user.unlockedPatterns[existingIdx] : null;
  const newEntry = {
    patternId: pattern._id,
    slug: pattern.slug,
    title: pattern.title,
    tier: tierKey,
    hookSize: pattern.hookSize || "3.5mm hook",
    pdfUrl: tierInfo?.pdfUrl || media.beginnerPdfUrl || "",
    youtubeId: tierInfo?.youtubeId || "",
    status: "unlocked",
    completedRows: existing?.completedRows || [],
    currentRow: existing?.currentRow || 1,
    totalRows: tierInfo?.totalRows || existing?.totalRows || 16,
    percentComplete: existing?.percentComplete || 0,
  };

  if (existingIdx >= 0) {
    user.unlockedPatterns[existingIdx] = newEntry;
  } else {
    user.unlockedPatterns.unshift(newEntry);
  }

  return newEntry;
}

/**
 * Atomically increments enrolledCount and downloadCount on the catalog item when
 * an order transitions into the 'approved' state (safe against re-approval).
 */
async function incrementApprovedOrderCatalogCounters(
  order,
  wasAlreadyApproved = false
) {
  if (!order || wasAlreadyApproved) return;

  if (order.itemType === "pattern" && order.itemId) {
    await Pattern.findOneAndUpdate(
      { slug: order.itemId },
      { $inc: { enrolledCount: 1, downloadCount: 1, downloadsCount: 1 } }
    );
  } else if (order.itemType === "course") {
    const query = order.courseId
      ? { $or: [{ _id: order.courseId }, { slug: order.itemId }] }
      : { slug: order.itemId };
    await Course.findOneAndUpdate(query, {
      $inc: { enrolledCount: 1, downloadCount: 1 },
    });
  }
}

/**
 * Redacts private/paid PDFs, video URLs, and full row-by-row instructions unless
 * the caller owns or has free access to that tier.
 */
function buildSafeTierPayload(tierObj, rows, isAllowed) {
  const base = {
    priceUSD: Number(tierObj.priceUSD) || 0,
    pricePKR: Number(tierObj.pricePKR) || 0,
    totalRows: rows.length || Number(tierObj.totalRows) || 16,
    hasVideo: Boolean(tierObj.youtubeUrl || tierObj.youtubeId),
    hasPdf: Boolean(tierObj.pdfUrl),
    previewRows: rows.slice(0, 2).map((r) => ({
      rowNumber: r.rowNumber,
      title: r.title || `Row ${r.rowNumber}`,
      stitchCount: r.stitchCount || "",
    })),
  };

  if (isAllowed) {
    return {
      ...base,
      pdfUrl: tierObj.pdfUrl || "",
      pdfPublicId: tierObj.pdfPublicId || "",
      pdfFileName: tierObj.pdfFileName || "",
      youtubeId: tierObj.youtubeId || "",
      youtubeUrl: tierObj.youtubeUrl || "",
      steps: rows,
    };
  }

  return {
    ...base,
    pdfUrl: "",
    pdfPublicId: "",
    pdfFileName: "",
    youtubeId: "",
    youtubeUrl: "",
    steps: [],
  };
}

/**
 * Returns normalized pattern media with strict paid-content redaction per tier.
 */
function buildSafePatternMediaForAccess(
  pattern,
  { allowBeginner = false, allowAdvanced = false } = {}
) {
  const media = buildPatternResponseFields(pattern);
  const beginnerTier = buildSafeTierPayload(
    media.beginnerTier,
    media.beginnerRows,
    allowBeginner
  );
  const advancedTier = buildSafeTierPayload(
    media.advancedTier,
    media.advancedRows,
    allowAdvanced
  );

  const allowedVideoUrl = allowBeginner
    ? media.beginnerVideoUrl
    : allowAdvanced
      ? media.advancedVideoUrl
      : "";
  const allowedPdfUrl = allowBeginner
    ? media.beginnerPdfUrl
    : allowAdvanced
      ? media.advancedPdfUrl
      : "";

  return {
    coverImage: media.coverImage,
    thumbnailUrl: media.thumbnailUrl,
    galleryImages: media.galleryImages,
    hasVideo: Boolean(
      media.beginnerVideoUrl || media.advancedVideoUrl || media.videoUrl
    ),
    totalRows: beginnerTier.totalRows,
    beginnerVideoUrl: allowBeginner ? media.beginnerVideoUrl : "",
    advancedVideoUrl: allowAdvanced ? media.advancedVideoUrl : "",
    videoUrl: allowedVideoUrl,
    beginnerPdfUrl: allowBeginner ? media.beginnerPdfUrl : "",
    advancedPdfUrl: allowAdvanced ? media.advancedPdfUrl : "",
    pdfUrl: allowedPdfUrl,
    beginnerRows: allowBeginner ? media.beginnerRows : [],
    advancedRows: allowAdvanced ? media.advancedRows : [],
    previewRows: beginnerTier.previewRows,
    beginnerTier,
    advancedTier,
  };
}

module.exports = {
  generateDefaultPatternRows,
  normalizePatternRows,
  resolveTierVideo,
  cleanImageList,
  buildPatternResponseFields,
  buildSafePatternMediaForAccess,
  isPatternTierFree,
  unlockPatternForStudent,
  incrementApprovedOrderCatalogCounters,
};
