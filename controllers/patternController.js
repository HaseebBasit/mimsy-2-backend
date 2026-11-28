const Pattern = require("../models/Pattern");
const Order = require("../models/Order");
const {
  isStripePaymentMethod,
  normalizePaymentMethod,
} = require("../utils/paymentMethod");

function serializePublicPattern(pattern) {
  const bPriceUsd = pattern.isFree
    ? 0
    : Number(pattern.beginnerTier?.priceUSD) || 0;
  const bPricePkr = pattern.isFree
    ? 0
    : Number(pattern.beginnerTier?.pricePKR) || 0;

  return {
    id: String(pattern._id),
    slug: pattern.slug,
    title: pattern.title,
    category: pattern.category,
    hookSize: pattern.hookSize || "3.5mm hook",
    yarnWeight: pattern.yarnWeight || "Cotton DK (Weight 3)",
    estimatedTime: pattern.estimatedTime || "2–3 hours",
    thumbnailUrl: pattern.thumbnailUrl || "",
    isFree: Boolean(pattern.isFree),
    downloadsCount: Number(pattern.downloadsCount) || 0,
    priceUsd: bPriceUsd,
    pricePkr: bPricePkr,
    beginnerTier: pattern.beginnerTier || null,
    advancedTier: pattern.advancedTier || null,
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
      error: error.message,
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
      error: error.message,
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

      let accessStatus = "locked";
      if (pattern.isFree) {
        accessStatus = "free";
      } else if (unlockedEntry || latestOrder?.status === "approved") {
        accessStatus = "unlocked";
      } else if (latestOrder?.status === "pending") {
        accessStatus = "pending";
      }

      const activeTierKey =
        unlockedEntry?.tier ||
        (pattern.isFree
          ? "free"
          : pattern.advancedTier && !pattern.beginnerTier
            ? "advanced"
            : "beginner");

      const defaultTotalRows =
        activeTierKey === "advanced"
          ? pattern.advancedTier?.totalRows || 22
          : pattern.beginnerTier?.totalRows || 8;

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
        isFree: pattern.isFree,
        beginnerTier: pattern.beginnerTier,
        advancedTier: pattern.advancedTier,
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
      error: error.message,
    });
  }
}

/**
 * POST /api/patterns/:slug/purchase-receipt
 * Creates a 'pending' Order for a Beginner or Advanced pattern tier.
 */
async function submitPatternPurchaseReceipt(req, res) {
  try {
    const { slug } = req.params;
    const { tier = "beginner", paymentMethod, transactionId, receiptImageUrl } =
      req.body;

    if (!transactionId || !String(transactionId).trim() || !receiptImageUrl) {
      return res.status(400).json({
        message:
          "Transaction ID / Reference Number and payment receipt screenshot are required.",
      });
    }

    if (isStripePaymentMethod(paymentMethod)) {
      return res.status(400).json({
        message:
          "Stripe / Card payments are disabled. Please pay via Local Bank, JazzCash, or EasyPaisa.",
      });
    }

    const pattern = await Pattern.findOne({ slug });
    if (!pattern) {
      return res.status(404).json({ message: "Pattern not found." });
    }

    const chosenTier = tier === "advanced" ? "advanced" : "beginner";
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
      transactionId: String(transactionId).trim(),
      transactionRef: String(transactionId).trim(),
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
      error: error.message,
    });
  }
}

/**
 * PATCH /api/patterns/orders/:orderId/verify
 * Approves a pending pattern order and unlocks that pattern & tier for the student.
 */
async function verifyPatternOrder(req, res) {
  try {
    const { orderId } = req.params;
    const { action = "approve" } = req.body || {};

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    if (
      String(order.userId) !== String(req.user._id) &&
      req.user.role !== "admin"
    ) {
      return res.status(403).json({ message: "Not authorized for this order." });
    }

    if (action === "reject") {
      order.status = "rejected";
      await order.save();
      return res.json({ accessStatus: "locked", order });
    }

    order.status = "approved";
    await order.save();

    const pattern = await Pattern.findOne({ slug: order.itemId });
    if (pattern) {
      const chosenTier = order.tier === "advanced" ? "advanced" : "beginner";
      const tierInfo =
        chosenTier === "advanced"
          ? pattern.advancedTier || pattern.beginnerTier
          : pattern.beginnerTier || pattern.advancedTier;

      const existingIdx = (req.user.unlockedPatterns || []).findIndex(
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
        req.user.unlockedPatterns[existingIdx] = newEntry;
      } else {
        req.user.unlockedPatterns.unshift(newEntry);
      }

      await req.user.save();
    }

    return res.json({
      message: "Pattern order approved and unlocked.",
      accessStatus: "unlocked",
      order,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not verify pattern order.",
      error: error.message,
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

    if (!entry && pattern.isFree) {
      req.user.unlockedPatterns.push({
        patternId: pattern._id,
        slug: pattern.slug,
        title: pattern.title,
        tier: "free",
        hookSize: pattern.hookSize,
        pdfUrl: pattern.beginnerTier?.pdfUrl || "",
        status: "unlocked",
        completedRows: [],
        currentRow: 1,
        totalRows: pattern.beginnerTier?.totalRows || 8,
        percentComplete: 0,
      });
      entry = req.user.unlockedPatterns[req.user.unlockedPatterns.length - 1];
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
      error: error.message,
    });
  }
}

module.exports = {
  getPublicPatterns,
  getPublicPatternBySlug,
  getStudentLibrary,
  submitPatternPurchaseReceipt,
  verifyPatternOrder,
  togglePatternRowProgress,
};
