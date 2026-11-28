const Pattern = require("../models/Pattern");
const Course = require("../models/Course");
const LiveBooking = require("../models/LiveBooking");

const DEMO_PATTERNS = [
  {
    title: "Crochet Pocket Wallet",
    slug: "crochet-pocket-wallet",
    category: "Wallets & Bags",
    hookSize: "3.5mm hook",
    isFree: false,
    beginnerTier: {
      priceUSD: 8,
      pricePKR: 2200,
      pdfUrl: "/pdfs/crochet-pocket-wallet-beginner.pdf",
      youtubeId: "",
    },
    advancedTier: {
      priceUSD: 15,
      pricePKR: 4200,
      pdfUrl: "/pdfs/crochet-pocket-wallet-advanced.pdf",
      youtubeId: "",
    },
  },
  {
    title: "Amigurumi Bunny Plushie",
    slug: "amigurumi-bunny-plushie",
    category: "Amigurumi & Toys",
    hookSize: "3.5mm hook",
    isFree: false,
    beginnerTier: {
      priceUSD: 8,
      pricePKR: 2200,
      pdfUrl: "/pdfs/amigurumi-bunny-beginner.pdf",
      youtubeId: "",
    },
    advancedTier: {
      priceUSD: 14,
      pricePKR: 3900,
      pdfUrl: "/pdfs/amigurumi-bunny-advanced.pdf",
      youtubeId: "",
    },
  },
  {
    title: "Classic Slip Knot Coaster Set",
    slug: "classic-slip-knot-coaster-set",
    category: "Home Decor & Blankets",
    hookSize: "3.5mm hook",
    isFree: true,
    beginnerTier: {
      priceUSD: 0,
      pricePKR: 0,
      pdfUrl: "/pdfs/classic-slip-knot-coaster-set.pdf",
      youtubeId: "",
    },
  },
  {
    title: "Floral Granny Square Tote Bag",
    slug: "floral-granny-square-tote-bag",
    category: "Wallets & Bags",
    hookSize: "3.5mm hook",
    isFree: false,
    advancedTier: {
      priceUSD: 15,
      pricePKR: 4200,
      pdfUrl: "/pdfs/floral-granny-square-tote-bag.pdf",
      youtubeId: "",
    },
  },
  {
    title: "Cozy Chunky Cardigan",
    slug: "cozy-chunky-cardigan",
    category: "Wearables & Garments",
    hookSize: "5.0mm hook",
    isFree: false,
    advancedTier: {
      priceUSD: 15,
      pricePKR: 4200,
      pdfUrl: "/pdfs/cozy-chunky-cardigan.pdf",
      youtubeId: "",
    },
  },
];

function buildMasterclassModules() {
  const titles = [
    "Lecture 1 - Choosing Hooks & Cotton Yarn",
    "Lecture 2 - Tying Your First Slip Knot",
    "Lecture 3 - Foundation Chain Tension Tips",
    "Lecture 4 - Single Crochet Row by Row",
    "Lecture 5 - Counting Stitches & Straight Edges",
    "Lecture 6 - Half Double Crochet Texture",
    "Lecture 7 - Double Crochet & Turning Chains",
    "Lecture 8 - Finishing Your First Mug Coaster",
    "Lecture 9 - Reading Written PDF Patterns",
    "Lecture 10 - Weaving in Ends Neatly",
    "Lecture 11 - Working in Continuous Rounds",
    "Lecture 12 - Stitch Markers & Round Counting",
    "Lecture 13 - Working Continuous Rounds Evenly",
    "Lecture 14 - Mastering the Magic Ring & Amigurumi Bases",
    "Lecture 15 - Shaping the Ears & Embroidering Details",
    "Lecture 16 - Invisible Decreases & Stuffing Evenly",
    "Lecture 17 - Clean Color Changes Mid-Round",
    "Lecture 18 - Joining Granny Squares Flat",
    "Lecture 19 - Blocking & Caring for Handmade Pieces",
    "Lecture 20 - Final Showcase & Next Project Plan",
  ];

  const moduleNames = [
    "Module 1: First Stitches & Tension",
    "Module 2: Reading Patterns & Flat Rows",
    "Module 3: Magic Ring & Amigurumi Shaping",
    "Module 4: Finishing & Assembly",
  ];

  return moduleNames.map((modTitle, modIndex) => ({
    title: modTitle,
    lectures: titles.slice(modIndex * 5, modIndex * 5 + 5).map((title, offset) => {
      const num = modIndex * 5 + offset + 1;
      return {
        id: `lec-${num}`,
        title,
        durationMins: num === 15 ? 14 : 10 + (num % 7),
        youtubeId: "",
        pdfGuideUrl: `/pdfs/basic-crochet-lecture-${num}.pdf`,
      };
    }),
  }));
}

const DEMO_COURSES = [
  {
    title: "Basic Crochet Masterclass",
    slug: "basic-crochet-masterclass",
    level: "Beginner to Intermediate",
    priceUSD: 29,
    pricePKR: 8120,
    modules: buildMasterclassModules(),
  },
  {
    title: "Crochet 101: Foundation Stitches & Techniques",
    slug: "crochet-101",
    level: "Beginner",
    priceUSD: 29,
    pricePKR: 8120,
    modules: buildMasterclassModules().slice(0, 2),
  },
  {
    title: "Amigurumi Masterclass: From Magic Ring to Plushies",
    slug: "amigurumi-magic-ring-plushies",
    level: "Beginner to Intermediate",
    priceUSD: 39,
    pricePKR: 10920,
    modules: buildMasterclassModules().slice(1, 4),
  },
  {
    title: "Garment Making: Textured Sweaters & Cardigans",
    slug: "garment-making-sweaters",
    level: "Advanced",
    priceUSD: 49,
    pricePKR: 13720,
    modules: buildMasterclassModules(),
  },
];

async function seedDemoData() {
  const patternCount = await Pattern.countDocuments();
  if (patternCount === 0) {
    await Pattern.insertMany(DEMO_PATTERNS);
    console.log("Seeded demo crochet patterns.");
  }

  const courseCount = await Course.countDocuments();
  if (courseCount === 0) {
    await Course.insertMany(DEMO_COURSES);
    console.log("Seeded demo crochet courses.");
  }
}

/**
 * Seeds a realistic starter library (65% course progress, unlocked starter PDFs,
 * and 1 upcoming 1-on-1 live mentorship booking) for newly registered students.
 */
async function seedStarterUserLibrary(user) {
  const patterns = await Pattern.find({
    slug: {
      $in: [
        "amigurumi-bunny-plushie",
        "crochet-pocket-wallet",
        "classic-slip-knot-coaster-set",
      ],
    },
  });

  const masterclass = await Course.findOne({ slug: "basic-crochet-masterclass" });

  user.unlockedPatterns = [
    {
      patternId: patterns.find((p) => p.slug === "amigurumi-bunny-plushie")?._id,
      slug: "amigurumi-bunny-plushie",
      title: "Amigurumi Bunny Pattern",
      tier: "beginner",
    },
    {
      patternId: patterns.find((p) => p.slug === "crochet-pocket-wallet")?._id,
      slug: "crochet-pocket-wallet",
      title: "Crochet Pocket Wallet - Beginner Tier",
      tier: "beginner",
    },
    {
      patternId: patterns.find((p) => p.slug === "classic-slip-knot-coaster-set")?._id,
      slug: "classic-slip-knot-coaster-set",
      title: "Classic Slip Knot Coaster Set",
      tier: "free",
    },
  ];

  const completedIds = Array.from({ length: 13 }, (_, idx) => `lec-${idx + 1}`);

  user.courseProgress = [
    {
      courseId: masterclass?._id,
      courseSlug: "basic-crochet-masterclass",
      courseTitle: "Basic Crochet Masterclass",
      completedLectureIds: completedIds,
      lastWatchedLectureId: "lec-14",
      lastWatchedLectureTitle:
        "Lecture 14 - Mastering the Magic Ring & Amigurumi Bases",
      percentComplete: 65,
    },
  ];

  await user.save();

  const existingBooking = await LiveBooking.findOne({ userId: user._id });
  if (!existingBooking) {
    await LiveBooking.create({
      userId: user._id,
      topic: "Reviewing Amigurumi Decreases",
      dateStr: "Thursday, Dec 17, 2026",
      timeSlotGMT8: "02:30 PM GMT+8",
      timeSlotStudentLocal: "11:30 AM PKT",
      platform: "Google Meet",
      meetingLink: "https://meet.google.com/mimsy-stitch-1on1",
      instructorNotes: "Bring your current plushie work-in-progress and 3.5mm hook.",
      status: "upcoming",
    });
  }
}

module.exports = {
  seedDemoData,
  seedStarterUserLibrary,
};
