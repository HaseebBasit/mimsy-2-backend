const { isTrustedReceiptUrl } = require("../utils/receipts");
const Pattern = require("../models/Pattern");
const Order = require("../models/Order");
const User = require("../models/User");
const {
  isStripePaymentMethod,
  normalizePaymentMethod,
} = require("../utils/paymentMethod");
const {
  buildPatternResponseFields,
  buildSafePatternMediaForAccess,
  isPatternTierFree,
  unlockPatternForStudent,
  incrementApprovedOrderCatalogCounters,
} = require("../utils/patternHelpers");

function serializePublicPattern(pattern) {
  const allowBeginner = isPatternTierFree(pattern, "beginner");
  const allowAdvanced = isPatternTierFree(pattern, "advanced");
  const safeMedia = buildSafePatternMediaForAccess(pattern, {
    allowBeginner,
    allowAdvanced,
  });

  const bPriceUsd = safeMedia.beginnerTier.priceUSD;
  const bPricePkr = safeMedia.beginnerTier.pricePKR;
  const isEffectiveFree = Boolean(
    pattern.isFree ||
      (bPriceUsd === 0 &&
        (!pattern.advancedTier || safeMedia.advancedTier.priceUSD === 0))
  );

  return {
    id: String(pattern._id),
    slug: pattern.slug,
    title: pattern.title,
    category: pattern.category,
    hookSize: pattern.hookSize || "3.5mm hook",
    yarnWeight: pattern.yarnWeight || "Cotton DK (Weight 3)",
    estimatedTime: pattern.estimatedTime || "2–3 hours",
    isFree: isEffectiveFree,
    downloadsCount: Number(pattern.downloadsCount) || 0,
    priceUsd: bPriceUsd,
    pricePkr: bPricePkr,
    ...safeMedia,
    createdAt: pattern.createdAt,
  };
}

/**
 * GET /api/patterns/public
 * Public catalog of all published patterns (100% admin-managed).
 */
async function getPublicPatterns(_req, res) {
  try {
    const patterns = await Pattern.find({
      isPublished: { $ne: false },
    }).sort({ createdAt: -1 });

    return res.json({
      patterns: patterns.map(serializePublicPattern),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load patterns catalog.",
    });
  }
}

/**
 * GET /api/patterns/public/:slug
 * Public detail lookup for a single published pattern.
 */
async function getPublicPatternBySlug(req, res) {
  try {
    const pattern = await Pattern.findOne({
      slug: req.params.slug,
      isPublished: { $ne: false },
    });
    if (!pattern) {
      return res.status(404).json({ message: "Pattern not found." });
    }
    return res.json({ pattern: serializePublicPattern(pattern) });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load pattern details.",
    });
  }
}

/**
 * POST /api/patterns/public/:slug/track-download
 * Atomically increments downloadCount and downloadsCount when a visitor downloads a PDF.
 */
async function trackPublicPatternDownload(req, res) {
  try {
    const updated = await Pattern.findOneAndUpdate(
      { slug: req.params.slug, isPublished: { $ne: false } },
      { $inc: { downloadCount: 1, downloadsCount: 1 } },
      { returnDocument: "after" }
    ).select("slug downloadCount downloadsCount enrolledCount");

    if (!updated) {
      return res.status(404).json({ message: "Pattern not found." });
    }

    const downloadCount = Math.max(
      Number(updated.downloadCount) || 0,
      Number(updated.downloadsCount) || 0
    );

    return res.json({
      slug: updated.slug,
      downloadCount,
      downloadsCount: downloadCount,
      enrolledCount: Number(updated.enrolledCount) || 0,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not track pattern download.",
    });
  }
}

/**
 * GET /api/patterns/student-library
 * Returns all published Pattern records merged with the student's unlockedPatterns
 * (including stitch row progress) and pending receipt Orders.
 */
async function getStudentLibrary(req, res) {
  try {
    const user = req.user;
    const [patterns, orders] = await Promise.all([
      Pattern.find({ isPublished: { $ne: false } }).sort({
        isFree: -1,
        createdAt: -1,
      }),
      Order.find({ userId: user._id, itemType: "pattern" }).sort({
        createdAt: -1,
      }),
    ]);

    const library = patterns.map((pattern) => {
      const unlockedEntry = (user.unlockedPatterns || []).find(
        (u) =>
          u.slug === pattern.slug ||
          (u.patternId && String(u.patternId) === String(pattern._id))
      );

      const latestOrder = orders.find((o) => o.itemId === pattern.slug);
      const isBegFree = isPatternTierFree(pattern, "beginner");
      const isAdvFree = isPatternTierFree(pattern, "advanced");
      const patternIsFree = Boolean(
        pattern.isFree || (isBegFree && (!pattern.advancedTier || isAdvFree))
      );

      let accessStatus = "locked";
      if (patternIsFree) {
        accessStatus = "free";
      } else if (unlockedEntry || latestOrder?.status === "approved") {
        accessStatus = "unlocked";
      } else if (latestOrder?.status === "pending") {
        accessStatus = "pending";
      }

      const activeTierKey =
        unlockedEntry?.tier ||
        (latestOrder?.status === "approved" && latestOrder?.tier === "advanced"
          ? "advanced"
          : patternIsFree
            ? "free"
            : pattern.advancedTier && !pattern.beginnerTier
              ? "advanced"
              : "beginner");

      const isAdminUser = user.role === "admin";
      const hasUnlockedAccess = accessStatus === "unlocked" || accessStatus === "free";
      const allowBeginner = Boolean(
        isAdminUser ||
          isBegFree ||
          (hasUnlockedAccess && activeTierKey !== "advanced")
      );
      const allowAdvanced = Boolean(
        isAdminUser ||
          isAdvFree ||
          (hasUnlockedAccess && activeTierKey === "advanced")
      );

      const safeMedia = buildSafePatternMediaForAccess(pattern, {
        allowBeginner,
        allowAdvanced,
      });

      const defaultTotalRows =
        activeTierKey === "advanced"
          ? safeMedia.advancedTier.totalRows || 22
          : safeMedia.beginnerTier.totalRows || 16;

      const totalRows = unlockedEntry?.totalRows || defaultTotalRows;
      const completedRows = unlockedEntry?.completedRows || [];
      const currentRow = unlockedEntry?.currentRow || 1;
      const percentComplete =
        unlockedEntry?.percentComplete ??
        Math.round((completedRows.length / Math.max(1, totalRows)) * 100);

      return {
        id: String(pattern._id),
        title: pattern.title,
        slug: pattern.slug,
        category: pattern.category,
        hookSize: pattern.hookSize,
        yarnWeight: pattern.yarnWeight,
        estimatedTime: pattern.estimatedTime,
        isFree: patternIsFree,
        ...safeMedia,
        accessStatus,
        unlockedTier: activeTierKey,
        progress: {
          currentRow,
          totalRows,
          completedRows,
          percentComplete,
        },
        pendingOrder:
          accessStatus === "pending" && latestOrder
            ? {
                orderId: String(latestOrder._id),
                tier: latestOrder.tier,
                paymentMethod: latestOrder.paymentMethod,
                transactionId:
                  latestOrder.transactionId || latestOrder.transactionRef,
                submittedAt: latestOrder.createdAt,
              }
            : null,
      };
    });

    return res.json({ patterns: library });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load student patterns library.",
    });
  }
}

async function claimFreePatternInternal(user, pattern, requestedTier = "beginner") {
  const chosenTier = requestedTier === "advanced" ? "advanced" : "beginner";
  const newEntry = unlockPatternForStudent(user, pattern, chosenTier);
  await user.save();

  const existingOrder = await Order.findOne({
    userId: user._id,
    itemType: "pattern",
    itemId: pattern.slug,
    status: "approved",
  });

    if (!existingOrder) {
      await Order.create({
        userId: user._id,
        itemType: "pattern",
        itemId: pattern.slug,
        itemTitle: pattern.title,
        tier: newEntry.tier,
        amountUSD: 0,
        amountPKR: 0,
        paymentMethod: "Free Access",
        transactionId: `FREE-PAT-${Date.now()}`,
        transactionRef: `FREE-PAT-${Date.now()}`,
        receiptImageUrl: "",
        status: "approved",
      });
      await Pattern.findByIdAndUpdate(pattern._id, {
        $inc: { enrolledCount: 1 },
      });
    }

  const media = buildPatternResponseFields(pattern);
  return {
    accessStatus: "unlocked",
    pdfUrl: newEntry.pdfUrl || media.beginnerPdfUrl || "",
    videoUrl:
      chosenTier === "advanced"
        ? media.advancedVideoUrl || media.videoUrl
        : media.beginnerVideoUrl || media.videoUrl,
    unlockedPattern: newEntry,
  };
}

/**
 * POST /api/patterns/:slug/claim-free
 * Unlocks a free ($0 or isFree: true) pattern immediately without any receipt or payment.
 */
async function claimFreePattern(req, res) {
  try {
    const { slug } = req.params;
    const requestedTier = req.body?.tier === "advanced" ? "advanced" : "beginner";

    const pattern = await Pattern.findOne({
      slug,
      isPublished: { $ne: false },
    });
    if (!pattern) {
      return res.status(404).json({ message: "Pattern not found." });
    }

    if (!isPatternTierFree(pattern, requestedTier)) {
      return res.status(400).json({
        message: "This pattern tier requires payment verification.",
      });
    }

    const result = await claimFreePatternInternal(
      req.user,
      pattern,
      requestedTier
    );

    return res.status(200).json({
      message: "Free pattern unlocked immediately in your library.",
      ...result,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not claim free pattern.",
    });
  }
}

/**
 * POST /api/patterns/:slug/purchase-receipt
 * Creates a 'pending' Order for a paid pattern tier, or auto-unlocks immediately if $0 / isFree.
 */
async function submitPatternPurchaseReceipt(req, res) {
  try {
    const { slug } = req.params;
    const { tier = "beginner", paymentMethod, transactionId, receiptImageUrl } =
      req.body;

    const pattern = await Pattern.findOne({ slug });
    if (!pattern) {
      return res.status(404).json({ message: "Pattern not found." });
    }

    const chosenTier = tier === "advanced" ? "advanced" : "beginner";
    if (isPatternTierFree(pattern, chosenTier)) {
      const result = await claimFreePatternInternal(req.user, pattern, chosenTier);
      return res.status(200).json({
        message: "Free pattern unlocked immediately with zero payment required.",
        ...result,
      });
    }

    if (!transactionId || !String(transactionId).trim().slice(0, 64) || !receiptImageUrl) {
      return res.status(400).json({
        message:
          "Transaction ID / Reference Number and payment receipt screenshot are required.",
      });
    }

    if (!isTrustedReceiptUrl(receiptImageUrl)) {
      return res.status(400).json({
        message: "Please upload your payment receipt screenshot again.",
      });
    }

    if (isStripePaymentMethod(paymentMethod)) {
      return res.status(400).json({
        message:
          "Stripe / Card payments are disabled. Please pay via Local Bank, JazzCash, or EasyPaisa.",
      });
    }

    const tierDetails =
      chosenTier === "advanced"
        ? pattern.advancedTier || pattern.beginnerTier
        : pattern.beginnerTier || pattern.advancedTier;

    const normalizedMethod = normalizePaymentMethod(paymentMethod);

    const order = await Order.create({
      userId: req.user._id,
      itemType: "pattern",
      itemId: pattern.slug,
      itemTitle: pattern.title,
      tier: chosenTier,
      amountUSD: tierDetails?.priceUSD || 8,
      amountPKR: tierDetails?.pricePKR || 2200,
      paymentMethod: normalizedMethod,
      transactionId: String(transactionId).trim().slice(0, 64),
      transactionRef: String(transactionId).trim().slice(0, 64),
      receiptImageUrl: receiptImageUrl || "",
      status: "pending",
    });

    return res.status(201).json({
      message: "Pattern transfer receipt submitted for verification.",
      accessStatus: "pending",
      order: {
        orderId: String(order._id),
        tier: chosenTier,
        paymentMethod: order.paymentMethod,
        transactionId: order.transactionId,
        submittedAt: order.createdAt,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not submit pattern receipt.",
    });
  }
}

/**
 * PATCH /api/patterns/orders/:orderId/verify
 * Approves a pending pattern order and unlocks that pattern & tier for the student.
 */
async function verifyPatternOrder(req, res) {
  try {
    if (!req.user || req.user.role !== "admin") {
      return res.status(403).json({ message: "Admin access required." });
    }

    const { orderId } = req.params;
    const { action = "approve" } = req.body || {};

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    if (action === "reject") {
      order.status = "rejected";
      await order.save();
      return res.json({ accessStatus: "locked", order });
    }

    const student = await User.findById(order.userId);
    if (!student) {
      return res.status(404).json({ message: "Student account not found." });
    }

    const wasAlreadyApproved = order.status === "approved";
    order.status = "approved";
    await order.save();

    await incrementApprovedOrderCatalogCounters(order, wasAlreadyApproved);

    const pattern = await Pattern.findOne({ slug: order.itemId });
    if (pattern) {
      const chosenTier = order.tier === "advanced" ? "advanced" : "beginner";
      const tierInfo =
        chosenTier === "advanced"
          ? pattern.advancedTier || pattern.beginnerTier
          : pattern.beginnerTier || pattern.advancedTier;

      const existingIdx = (student.unlockedPatterns || []).findIndex(
        (u) => u.slug === pattern.slug
      );

      const newEntry = {
        patternId: pattern._id,
        slug: pattern.slug,
        title: pattern.title,
        tier: chosenTier,
        hookSize: pattern.hookSize,
        pdfUrl: tierInfo?.pdfUrl || "",
        youtubeId: tierInfo?.youtubeId || "",
        status: "unlocked",
        completedRows: [],
        currentRow: 1,
        totalRows: tierInfo?.totalRows || 16,
        percentComplete: 0,
      };

      if (existingIdx >= 0) {
        student.unlockedPatterns[existingIdx] = newEntry;
      } else {
        student.unlockedPatterns.unshift(newEntry);
      }

      await student.save();
    }

    return res.json({
      message: "Pattern order approved and unlocked.",
      accessStatus: "unlocked",
      order,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not verify pattern order.",
    });
  }
}

/**
 * PATCH /api/patterns/:slug/progress
 * Toggles a specific rowNumber in completedRows, updates currentRow to the next
 * uncompleted row, recalculates percentComplete, and saves to MongoDB.
 */
async function togglePatternRowProgress(req, res) {
  try {
    const { slug } = req.params;
    const rowNumber = Number(req.body?.rowNumber);

    if (!Number.isInteger(rowNumber) || rowNumber < 1) {
      return res.status(400).json({ message: "Valid rowNumber is required." });
    }

    const pattern = await Pattern.findOne({ slug });
    if (!pattern) {
      return res.status(404).json({ message: "Pattern not found." });
    }

    let entry = (req.user.unlockedPatterns || []).find((u) => u.slug === slug);

    if (!entry && isPatternTierFree(pattern, "beginner")) {
      entry = unlockPatternForStudent(req.user, pattern, "beginner");
    }

    if (!entry) {
      return res.status(403).json({
        message: "Unlock this pattern before tracking stitch rows.",
      });
    }

    const totalRows =
      entry.totalRows ||
      (entry.tier === "advanced"
        ? pattern.advancedTier?.totalRows
        : pattern.beginnerTier?.totalRows) ||
      8;

    const currentCompleted = new Set(entry.completedRows || []);
    if (currentCompleted.has(rowNumber)) {
      currentCompleted.delete(rowNumber);
    } else {
      currentCompleted.add(rowNumber);
    }

    const sortedRows = Array.from(currentCompleted).sort((a, b) => a - b);

    let nextRow = totalRows;
    for (let r = 1; r <= totalRows; r++) {
      if (!currentCompleted.has(r)) {
        nextRow = r;
        break;
      }
    }

    const percentComplete = Math.min(
      100,
      Math.round((sortedRows.length / Math.max(1, totalRows)) * 100)
    );

    entry.completedRows = sortedRows;
    entry.currentRow = nextRow;
    entry.totalRows = totalRows;
    entry.percentComplete = percentComplete;
    entry.lastPracticedAt = new Date();

    await req.user.save();

    return res.json({
      slug: entry.slug,
      progress: {
        currentRow: entry.currentRow,
        totalRows: entry.totalRows,
        completedRows: entry.completedRows,
        percentComplete: entry.percentComplete,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not update stitch row progress.",
    });
  }
}

module.exports = {
  getPublicPatterns,
  getPublicPatternBySlug,
  trackPublicPatternDownload,
  getStudentLibrary,
  claimFreePattern,
  submitPatternPurchaseReceipt,
  verifyPatternOrder,
  togglePatternRowProgress,
};
