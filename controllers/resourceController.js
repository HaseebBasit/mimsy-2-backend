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
        Pattern.find({ isFree: true, isPublished: { $ne: false } }).sort({
          createdAt: -1,
        }),
        Pattern.find({
          isPublished: { $ne: false },
          $or: [
            { "beginnerTier.youtubeId": { $ne: "" } },
            { "advancedTier.youtubeId": { $ne: "" } },
          ],
        }).sort({ createdAt: -1 }),
        Course.find({ isPublished: { $ne: false } }).sort({ createdAt: -1 }),
        InstructorSettings.findOne({ key: "default" }),
      ]);

    const starterPdfs = [
      ...freePatterns.map((p) => ({
        id: `pattern-${p._id}`,
        slug: p.slug,
        title: p.title,
        subtitle: `${p.category} • ${p.hookSize}`,
        category: p.category,
        pdfUrl: p.beginnerTier?.pdfUrl || "",
        pdfFileName:
          p.beginnerTier?.pdfFileName || `${p.slug}.pdf`,
        thumbnailUrl: p.thumbnailUrl || "",
        totalRows: p.beginnerTier?.totalRows || 8,
      })),
      ...resourceItems
        .filter((r) => r.type === "free_pdf")
        .map((r) => ({
          id: String(r._id),
          slug: r.slug,
          title: r.title,
          subtitle: r.summary || r.category,
          category: r.category,
          pdfUrl: r.pdfUrl || "",
          pdfFileName: `${r.slug}.pdf`,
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
          title: r.title,
          topic: r.category || "Foundation Stitches",
          skillLevel: r.level || "Beginner Friendly",
          durationLabel: r.durationOrPages || "Video Guide",
          description: r.summary || "",
          youtubeId: r.youtubeId || "",
          timestamps: Array.isArray(r.timestamps) ? r.timestamps : [],
        })),
      ...videoPatterns
        .filter((p) => p.isFree && p.beginnerTier?.youtubeId)
        .map((p) => ({
          id: `vid-pattern-${p._id}`,
          slug: p.slug,
          title: p.title,
          topic: p.category || "Foundation Stitches",
          skillLevel: "Beginner Friendly",
          durationLabel: p.estimatedTime || "Video Guide",
          description: `${p.hookSize} tutorial walkthrough for ${p.title}.`,
          youtubeId: p.beginnerTier?.youtubeId || "",
          timestamps: [],
        })),
      ...publishedCourses
        .filter((c) => Number(c.priceUSD) === 0 && c.previewYoutubeId)
        .map((c) => ({
          id: `vid-course-${c._id}`,
          slug: c.slug,
          title: c.title,
          topic: c.category || "Crochet Tips",
          skillLevel: c.level || "Beginner Friendly",
          durationLabel: `${c.totalHours || 1} hrs`,
          description: c.description || "",
          youtubeId: c.previewYoutubeId,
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
      error: error.message,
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
      error: error.message,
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
      error: error.message,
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
      error: error.message,
    });
  }
}

module.exports = {
  getPublicResources,
  getStudentLibrary,
  toggleResourceBookmark,
  saveStitchNote,
};
