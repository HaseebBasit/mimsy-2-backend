const mongoose = require("mongoose");
const ResourceItem = require("../models/ResourceItem");
const Pattern = require("../models/Pattern");
const Course = require("../models/Course");
const InstructorSettings = require("../models/InstructorSettings");

const CYC_CONVERSION_CHART = [
  {
    cycCategory: "0 • Lace",
    metricHook: "1.5 – 2.25 mm",
    usHook: "Steel 6–8 / B-1",
    recommendedProjects: "Fine doilies, delicate lacework, heirloom trims",
  },
  {
    cycCategory: "1 • Super Fine",
    metricHook: "2.25 – 3.5 mm",
    usHook: "B-1 to E-4",
    recommendedProjects: "Lightweight socks, baby booties, fine amigurumi",
  },
  {
    cycCategory: "2 • Fine (Sport)",
    metricHook: "3.5 – 4.5 mm",
    usHook: "E-4 to 7",
    recommendedProjects: "Breathable spring scarves, light coasters, summer tops",
  },
  {
    cycCategory: "3 • Light (DK)",
    metricHook: "4.5 – 5.5 mm",
    usHook: "7 to I-9",
    recommendedProjects: "Amigurumi plushies, pocket wallets, everyday totes",
  },
  {
    cycCategory: "4 • Medium (Worsted)",
    metricHook: "5.5 – 6.5 mm",
    usHook: "I-9 to K-10½",
    recommendedProjects: "Beginner granny squares, blankets, cozy hats, bags",
  },
  {
    cycCategory: "5 • Bulky (Chunky)",
    metricHook: "6.5 – 9.0 mm",
    usHook: "K-10½ to M-13",
    recommendedProjects: "Chunky cardigans, structured baskets, winter cowls",
  },
  {
    cycCategory: "6 • Super Bulky",
    metricHook: "9.0 – 15.0 mm",
    usHook: "M-13 to Q",
    recommendedProjects: "Quick weekend throws, oversized floor poufs, plush toys",
  },
];

async function getPublicResources(_req, res) {
  try {
    const [resourceItems, freePatterns, videoPatterns, publishedCourses, settings] =
      await Promise.all([
        ResourceItem.find({}).sort({ type: -1, createdAt: -1 }),
        Pattern.find({
          isPublished: { $ne: false },
          $or: [{ isFree: true }, { "beginnerTier.priceUSD": 0 }],
        }).sort({
          createdAt: -1,
        }),
        Pattern.find({
          isPublished: { $ne: false },
          $or: [
            { "beginnerTier.youtubeId": { $ne: "" } },
            { "advancedTier.youtubeId": { $ne: "" } },
            { beginnerVideoUrl: { $ne: "" } },
            { videoUrl: { $ne: "" } },
          ],
        }).sort({ createdAt: -1 }),
        Course.find({ isPublished: { $ne: false } }).sort({ createdAt: -1 }),
        InstructorSettings.findOne({ key: "default" }),
      ]);

    const starterPdfs = [
      ...freePatterns.map((p) => {
        const pdfUrl = String(
          p.beginnerPdfUrl || p.beginnerTier?.pdfUrl || ""
        ).trim();
        const videoUrl = String(
          p.beginnerVideoUrl || p.videoUrl || p.beginnerTier?.youtubeUrl || ""
        ).trim();
        const cover = String(p.coverImage || p.thumbnailUrl || "").trim();
        return {
          id: `pattern-${p._id}`,
          slug: p.slug,
          kind: "pattern",
          isFree: true,
          priceUsd: 0,
          title: p.title,
          subtitle: `${p.category} • ${p.hookSize}`,
          category: p.category,
          pdfUrl,
          videoUrl,
          pdfFileName:
            p.beginnerTier?.pdfFileName || `${p.slug}.pdf`,
          coverImage: cover,
          thumbnailUrl: cover,
          totalRows: p.beginnerTier?.totalRows || p.beginnerRows?.length || 16,
        };
      }),
      ...publishedCourses
        .filter((c) => Number(c.priceUSD) === 0 && c.pdfGuideUrl)
        .map((c) => ({
          id: `course-${c._id}`,
          slug: c.slug,
          kind: "course",
          isFree: true,
          priceUsd: 0,
          title: c.title,
          subtitle: `${c.category || "Free Mini-Course"} • ${c.level}`,
          category: c.category || "Free Mini-Course",
          pdfUrl: c.pdfGuideUrl || "",
          videoUrl: c.previewYoutubeUrl || "",
          pdfFileName: c.pdfFileName || `${c.slug}.pdf`,
          coverImage: c.thumbnailUrl || "",
          thumbnailUrl: c.thumbnailUrl || "",
          totalRows: c.totalLectures || 1,
        })),
      ...resourceItems
        .filter((r) => r.type === "free_pdf")
        .map((r) => ({
          id: String(r._id),
          slug: r.slug,
          kind: "resource",
          isFree: true,
          priceUsd: 0,
          title: r.title,
          subtitle: r.summary || r.category,
          category: r.category,
          pdfUrl: r.pdfUrl || "",
          videoUrl: "",
          pdfFileName: `${r.slug}.pdf`,
          coverImage: "",
          thumbnailUrl: "",
          totalRows: 8,
        })),
    ];

    const stitchVideos = [
      ...resourceItems
        .filter((r) => r.type === "stitch_video")
        .map((r) => ({
          id: String(r._id),
          slug: r.slug,
          isFree: true,
          title: r.title,
          topic: r.category || "Foundation Stitches",
          skillLevel: r.level || "Beginner Friendly",
          durationLabel: r.durationOrPages || "Video Guide",
          description: r.summary || "",
          youtubeId: r.youtubeId || "",
          videoUrl: r.youtubeId
            ? `https://www.youtube.com/watch?v=${r.youtubeId}`
            : "",
          timestamps: Array.isArray(r.timestamps) ? r.timestamps : [],
        })),
      ...videoPatterns
        .filter(
          (p) =>
            (p.isFree || Number(p.beginnerTier?.priceUSD) === 0) &&
            (p.beginnerTier?.youtubeId || p.beginnerVideoUrl || p.videoUrl)
        )
        .map((p) => {
          const videoUrl = String(
            p.beginnerVideoUrl || p.videoUrl || p.beginnerTier?.youtubeUrl || ""
          ).trim();
          return {
            id: `vid-pattern-${p._id}`,
            slug: p.slug,
            isFree: true,
            title: p.title,
            topic: p.category || "Foundation Stitches",
            skillLevel: "Beginner Friendly",
            durationLabel: p.estimatedTime || "Video Guide",
            description: `${p.hookSize} tutorial walkthrough for ${p.title}.`,
            youtubeId: p.beginnerTier?.youtubeId || "",
            videoUrl,
            timestamps: [],
          };
        }),
      ...publishedCourses
        .filter(
          (c) =>
            Number(c.priceUSD) === 0 &&
            (c.previewYoutubeId || c.previewYoutubeUrl)
        )
        .map((c) => ({
          id: `vid-course-${c._id}`,
          slug: c.slug,
          isFree: true,
          title: c.title,
          topic: c.category || "Crochet Tips",
          skillLevel: c.level || "Beginner Friendly",
          durationLabel: `${c.totalHours || 1} hrs`,
          description: c.description || "",
          youtubeId: c.previewYoutubeId || "",
          videoUrl: c.previewYoutubeUrl || "",
          timestamps: [],
        })),
    ];

    const lmsTutorialVideo = settings?.lmsTutorialVideo?.youtubeId
      ? {
          title:
            settings.lmsTutorialVideo.title ||
            "How to Use MIMSY Crochet Portal",
          youtubeId: settings.lmsTutorialVideo.youtubeId,
          youtubeUrl: settings.lmsTutorialVideo.youtubeUrl || "",
          description: settings.lmsTutorialVideo.description || "",
        }
      : null;

    return res.json({
      starterPdfs,
      stitchVideos,
      conversionChart: CYC_CONVERSION_CHART,
      lmsTutorialVideo,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load public resources.",
    });
  }
}

/**
 * POST /api/resources/public/:id/track-download
 * Atomically increments downloadCount on ResourceItem, free Pattern, or free Course.
 */
async function trackPublicResourceDownload(req, res) {
  try {
    const rawId = String(req.params.id || "").trim();
    if (!rawId) {
      return res.status(400).json({ message: "Resource identifier is required." });
    }

    if (rawId.startsWith("pattern-")) {
      const patternId = rawId.replace(/^pattern-/, "");
      const query = mongoose.Types.ObjectId.isValid(patternId)
        ? { _id: patternId }
        : { slug: patternId };
      const updated = await Pattern.findOneAndUpdate(
        query,
        { $inc: { downloadCount: 1, downloadsCount: 1 } },
        { returnDocument: "after" }
      ).select("downloadCount downloadsCount");
      if (!updated) {
        return res.status(404).json({ message: "Pattern resource not found." });
      }
      return res.json({
        id: rawId,
        downloadCount: Math.max(
          Number(updated.downloadCount) || 0,
          Number(updated.downloadsCount) || 0
        ),
      });
    }

    if (rawId.startsWith("course-")) {
      const courseId = rawId.replace(/^course-/, "");
      const query = mongoose.Types.ObjectId.isValid(courseId)
        ? { _id: courseId }
        : { slug: courseId };
      const updated = await Course.findOneAndUpdate(
        query,
        { $inc: { downloadCount: 1 } },
        { returnDocument: "after" }
      ).select("downloadCount");
      if (!updated) {
        return res.status(404).json({ message: "Course resource not found." });
      }
      return res.json({
        id: rawId,
        downloadCount: Number(updated.downloadCount) || 0,
      });
    }

    const resourceQuery = mongoose.Types.ObjectId.isValid(rawId)
      ? { _id: rawId }
      : { slug: rawId };
    const updatedResource = await ResourceItem.findOneAndUpdate(
      resourceQuery,
      { $inc: { downloadCount: 1 } },
      { returnDocument: "after" }
    ).select("downloadCount");

    if (updatedResource) {
      return res.json({
        id: rawId,
        downloadCount: Number(updatedResource.downloadCount) || 0,
      });
    }

    const fallbackPattern = await Pattern.findOneAndUpdate(
      { slug: rawId },
      { $inc: { downloadCount: 1, downloadsCount: 1 } },
      { returnDocument: "after" }
    ).select("downloadCount downloadsCount");

    if (!fallbackPattern) {
      return res.status(404).json({ message: "Resource not found." });
    }

    return res.json({
      id: rawId,
      downloadCount: Math.max(
        Number(fallbackPattern.downloadCount) || 0,
        Number(fallbackPattern.downloadsCount) || 0
      ),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not track resource download.",
    });
  }
}

async function getStudentLibrary(req, res) {
  try {
    const items = await ResourceItem.find({}).sort({ type: -1, createdAt: 1 });
    const bookmarkSet = new Set(
      (req.user.bookmarkedResourceIds || []).map((id) => String(id))
    );

    const resources = items.map((item) => ({
      id: String(item._id),
      title: item.title,
      slug: item.slug,
      type: item.type,
      category: item.category,
      level: item.level,
      durationOrPages: item.durationOrPages,
      summary: item.summary,
      pdfUrl: item.pdfUrl || "",
      youtubeId: item.youtubeId || "",
      timestamps: Array.isArray(item.timestamps) ? item.timestamps : [],
      isBookmarked: bookmarkSet.has(String(item._id)),
    }));

    return res.json({
      resources,
      conversionChart: CYC_CONVERSION_CHART,
      savedStitchNotes: req.user.savedStitchNotes || [],
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load student resource library.",
    });
  }
}

async function toggleResourceBookmark(req, res) {
  try {
    const identifier = req.params.id;
    let resource = null;

    if (mongoose.Types.ObjectId.isValid(identifier)) {
      resource = await ResourceItem.findById(identifier);
    }
    if (!resource) {
      resource = await ResourceItem.findOne({ slug: identifier });
    }
    if (!resource) {
      return res.status(404).json({ message: "Resource item not found." });
    }

    const user = req.user;
    const targetIdStr = String(resource._id);
    const existingIdx = (user.bookmarkedResourceIds || []).findIndex(
      (id) => String(id) === targetIdStr
    );

    let isBookmarked;
    if (existingIdx >= 0) {
      user.bookmarkedResourceIds.splice(existingIdx, 1);
      isBookmarked = false;
    } else {
      user.bookmarkedResourceIds.push(resource._id);
      isBookmarked = true;
    }

    await user.save();

    return res.json({
      resourceId: targetIdStr,
      slug: resource.slug,
      isBookmarked,
      bookmarkedResourceIds: user.bookmarkedResourceIds.map((id) => String(id)),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not toggle resource bookmark.",
    });
  }
}

async function saveStitchNote(req, res) {
  try {
    const { topicTitle, questionOrNote } = req.body;
    if (!topicTitle || !questionOrNote) {
      return res.status(400).json({
        message: "topicTitle and questionOrNote are required.",
      });
    }

    const user = req.user;
    const note = {
      id: `note-${Date.now()}`,
      topicTitle: String(topicTitle).trim(),
      questionOrNote: String(questionOrNote).trim(),
      instructorReply:
        "Saved in your stitch notebook — bring this reminder to your next 1-on-1 call if you would like Mimsy to demonstrate it live.",
      createdAt: new Date(),
    };

    user.savedStitchNotes.unshift(note);
    await user.save();

    return res.status(201).json({
      note,
      savedStitchNotes: user.savedStitchNotes,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not save stitch note.",
    });
  }
}

module.exports = {
  getPublicResources,
  trackPublicResourceDownload,
  getStudentLibrary,
  toggleResourceBookmark,
  saveStitchNote,
};
