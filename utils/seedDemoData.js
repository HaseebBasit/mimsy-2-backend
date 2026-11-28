const bcrypt = require("bcryptjs");
const Pattern = require("../models/Pattern");
const Course = require("../models/Course");
const InstructorSettings = require("../models/InstructorSettings");
const LiveBooking = require("../models/LiveBooking");
const ResourceItem = require("../models/ResourceItem");
const Order = require("../models/Order");
const User = require("../models/User");
const StitchQuestion = require("../models/StitchQuestion");

const DEFAULT_TIMESTAMPS = [
  { time: "00:00", label: "Intro" },
  { time: "02:15", label: "Yarn Position" },
  { time: "05:10", label: "First Loop" },
  { time: "08:15", label: "Magic Ring" },
  { time: "15:45", label: "Troubleshooting" },
];

function buildPatternSteps(totalRows, projectLabel) {
  const sampleTemplates = [
    "Tie a slip knot and work foundation chain loosely with even tension.",
    "Work 1 sc in each stitch across; ch 1 and turn cleanly.",
    "Increase evenly around to establish the base width.",
    "Continue in main stitch repeat, checking stitch markers every row.",
    "Work back-loop-only row to form crisp structured fold edge.",
    "Maintain steady stitch count; verify edges align vertically.",
    "Shape corner or pocket gusset with neat sl st joins.",
    "Fasten off leaving a 6-inch tail and weave in ends neatly.",
  ];

  return Array.from({ length: totalRows }, (_, i) => {
    const rowNum = i + 1;
    let instruction = sampleTemplates[i % sampleTemplates.length];
    if (rowNum === 1) {
      instruction = `Start ${projectLabel}: make a magic ring or foundation chain and place stitch marker.`;
    } else if (rowNum === totalRows) {
      instruction = `Final Row ${rowNum}: finish edge border, fasten off, and weave in all yarn tails.`;
    } else {
      instruction = `Row ${rowNum}: ${instruction}`;
    }
    return { rowNumber: rowNum, instruction };
  });
}

const DEMO_PATTERNS = [
  {
    title: "Easy Floral Coaster",
    slug: "easy-floral-coaster",
    category: "Home Decor & Blankets",
    hookSize: "3.5mm hook",
    yarnWeight: "100% Cotton DK (Weight 3)",
    estimatedTime: "45 mins",
    isFree: true,
    beginnerTier: {
      priceUSD: 0,
      pricePKR: 0,
      pdfUrl: "/pdfs/easy-floral-coaster.pdf",
      youtubeId: "",
      totalRows: 8,
      steps: buildPatternSteps(8, "Easy Floral Coaster"),
    },
  },
  {
    title: "Classic Slip Knot Coaster Set",
    slug: "classic-slip-knot-coaster-set",
    category: "Home Decor & Blankets",
    hookSize: "3.5mm hook",
    yarnWeight: "100% Cotton Worsted (Weight 4)",
    estimatedTime: "40 mins",
    isFree: true,
    beginnerTier: {
      priceUSD: 0,
      pricePKR: 0,
      pdfUrl: "/pdfs/classic-slip-knot-coaster-set.pdf",
      youtubeId: "",
      totalRows: 6,
      steps: buildPatternSteps(6, "Classic Slip Knot Coaster Set"),
    },
  },
  {
    title: "Crochet Pocket Wallet",
    slug: "crochet-pocket-wallet",
    category: "Wallets & Bags",
    hookSize: "3.5mm hook",
    yarnWeight: "Cotton DK (Weight 3)",
    estimatedTime: "2–3 hours",
    isFree: false,
    beginnerTier: {
      priceUSD: 8,
      pricePKR: 2200,
      pdfUrl: "/pdfs/crochet-pocket-wallet-beginner.pdf",
      youtubeId: "",
      totalRows: 16,
      steps: buildPatternSteps(16, "Pocket Wallet (Beginner)"),
    },
    advancedTier: {
      priceUSD: 15,
      pricePKR: 4200,
      pdfUrl: "/pdfs/crochet-pocket-wallet-advanced.pdf",
      youtubeId: "",
      totalRows: 22,
      steps: buildPatternSteps(22, "Pocket Wallet (Advanced)"),
    },
  },
  {
    title: "Amigurumi Bunny Plushie",
    slug: "amigurumi-bunny-plushie",
    category: "Amigurumi & Toys",
    hookSize: "3.5mm hook",
    yarnWeight: "Soft Cotton DK (Weight 3)",
    estimatedTime: "4–5 hours",
    isFree: false,
    beginnerTier: {
      priceUSD: 8,
      pricePKR: 2200,
      pdfUrl: "/pdfs/amigurumi-bunny-beginner.pdf",
      youtubeId: "",
      totalRows: 18,
      steps: buildPatternSteps(18, "Amigurumi Bunny (Beginner)"),
    },
    advancedTier: {
      priceUSD: 14,
      pricePKR: 3900,
      pdfUrl: "/pdfs/amigurumi-bunny-advanced.pdf",
      youtubeId: "",
      totalRows: 24,
      steps: buildPatternSteps(24, "Amigurumi Bunny (Advanced)"),
    },
  },
  {
    title: "Floral Granny Square Tote Bag",
    slug: "floral-granny-square-tote-bag",
    category: "Wallets & Bags",
    hookSize: "3.5mm hook",
    yarnWeight: "Mercerized Cotton (Weight 3)",
    estimatedTime: "6–8 hours",
    isFree: false,
    beginnerTier: {
      priceUSD: 9,
      pricePKR: 2500,
      pdfUrl: "/pdfs/floral-tote-beginner.pdf",
      youtubeId: "",
      totalRows: 14,
      steps: buildPatternSteps(14, "Floral Tote Bag (Beginner)"),
    },
    advancedTier: {
      priceUSD: 15,
      pricePKR: 4200,
      pdfUrl: "/pdfs/floral-tote-advanced.pdf",
      youtubeId: "",
      totalRows: 20,
      steps: buildPatternSteps(20, "Floral Tote Bag (Advanced)"),
    },
  },
  {
    title: "Cozy Chunky Cardigan",
    slug: "cozy-chunky-cardigan",
    category: "Wearables & Garments",
    hookSize: "5.0mm hook",
    yarnWeight: "Worsted Wool Blend (Weight 4)",
    estimatedTime: "12–16 hours",
    isFree: false,
    beginnerTier: {
      priceUSD: 10,
      pricePKR: 2800,
      pdfUrl: "/pdfs/cozy-cardigan-beginner.pdf",
      youtubeId: "",
      totalRows: 24,
      steps: buildPatternSteps(24, "Cozy Cardigan (Beginner)"),
    },
    advancedTier: {
      priceUSD: 15,
      pricePKR: 4200,
      pdfUrl: "/pdfs/cozy-cardigan-advanced.pdf",
      youtubeId: "",
      totalRows: 32,
      steps: buildPatternSteps(32, "Cozy Cardigan (Advanced)"),
    },
  },
];

function buildCourseModules(lectureCount, prefix) {
  const baseTitles = [
    "Choosing Hooks & Cotton Yarn",
    "Tying Your First Slip Knot",
    "Foundation Chain Tension Tips",
    "Single Crochet Row by Row",
    "Counting Stitches & Straight Edges",
    "Half Double Crochet Texture",
    "Double Crochet & Turning Chains",
    "Finishing Your First Mug Coaster",
    "Reading Written PDF Patterns",
    "Weaving in Ends Neatly",
    "Working in Continuous Rounds",
    "Stitch Markers & Round Counting",
    "Working Continuous Rounds Evenly",
    "Mastering the Magic Ring & Amigurumi Bases",
    "Shaping the Ears & Embroidering Details",
    "Invisible Decreases & Stuffing Evenly",
    "Clean Color Changes Mid-Round",
    "Joining Granny Squares Flat",
    "Blocking & Caring for Handmade Pieces",
    "Final Showcase & Next Project Plan",
  ];

  const moduleTitles = [
    "Module 1: Foundations",
    "Module 2: Essential Stitches",
    "Module 3: Shaping & Amigurumi Bases",
    "Module 4: Advanced Projects",
  ];

  const perModule = Math.ceil(lectureCount / moduleTitles.length);
  const modules = [];

  for (let m = 0; m < moduleTitles.length; m++) {
    const start = m * perModule;
    const end = Math.min(lectureCount, start + perModule);
    if (start >= lectureCount) break;

    const lectures = [];
    for (let i = start; i < end; i++) {
      const num = i + 1;
      const baseTitle =
        baseTitles[i % baseTitles.length] || `Lesson ${num} Workshop`;
      lectures.push({
        id: `${prefix}-lec-${num}`,
        title: `Lecture ${num} - ${baseTitle}`,
        durationMins: num === 15 ? 14 : 10 + (num % 8),
        youtubeId: "",
        notes:
          num === 14
            ? "Keep a 5-inch yarn tail before tightening the magic ring so the center stays closed without gaps."
            : `Follow along slowly for ${baseTitle.toLowerCase()} and check your stitch count at the end of every round.`,
        pdfGuideUrl:
          num === 14
            ? "/pdfs/Magic Ring Stitch Guide.pdf"
            : `/pdfs/${prefix}-lecture-${num}.pdf`,
        timestamps: DEFAULT_TIMESTAMPS,
      });
    }

    modules.push({
      moduleTitle: moduleTitles[m],
      lectures,
    });
  }

  return modules;
}

const DEMO_COURSES = [
  {
    title: "Basic Crochet Masterclass",
    slug: "basic-crochet-masterclass",
    level: "Beginner to Intermediate",
    description:
      "Go from tying your very first slip knot to shaping neat amigurumi bases, textured stitches, and clean borders.",
    priceUSD: 29,
    pricePKR: 8100,
    totalLectures: 20,
    totalHours: 12,
    pdfCount: 5,
    modules: buildCourseModules(20, "basic"),
  },
  {
    title: "Amigurumi Masterclass: From Magic Ring to Plushies",
    slug: "amigurumi-masterclass",
    level: "Beginner to Intermediate",
    description:
      "Learn tight magic rings, invisible decreases, smooth color changes, and clean limb assembly for handmade plushies.",
    priceUSD: 39,
    pricePKR: 10900,
    totalLectures: 18,
    totalHours: 9.5,
    pdfCount: 8,
    modules: buildCourseModules(18, "amigurumi"),
  },
  {
    title: "Garment Making: Textured Sweaters & Cardigans",
    slug: "garment-making",
    level: "Advanced",
    description:
      "Crochet size-inclusive sweaters and cardigans with gauge swatches, cable textures, raglan yokes, and ribbed cuffs.",
    priceUSD: 49,
    pricePKR: 13700,
    totalLectures: 32,
    totalHours: 16,
    pdfCount: 4,
    modules: buildCourseModules(32, "garment"),
  },
];

const DEMO_RESOURCES = [
  {
    title: "Mastering the Magic Ring Loop",
    slug: "mastering-the-magic-ring-loop",
    type: "stitch_video",
    category: "Foundation",
    level: "Beginner",
    durationOrPages: "12 mins",
    summary:
      "Close center holes cleanly on coasters, amigurumi heads, and round bags without yarn splitting.",
    pdfUrl: "",
    youtubeId: "dQw4w9WgXcQ",
    timestamps: [
      { time: "00:00", label: "Wrapping Yarn Around Fingers" },
      { time: "03:15", label: "Pulling Up the First Loop" },
      { time: "06:40", label: "Working 6 sc Without Twisting" },
      { time: "09:50", label: "Locking & Tightening the Tail" },
    ],
  },
  {
    title: "Invisible Decrease Technique",
    slug: "invisible-decrease-technique",
    type: "stitch_video",
    category: "Amigurumi",
    level: "Intermediate",
    durationOrPages: "9 mins",
    summary:
      "Shape plushie cheeks and tapered rounds smoothly using front loops only so stuffing never peeks through.",
    pdfUrl: "",
    youtubeId: "dQw4w9WgXcQ",
    timestamps: [
      { time: "00:00", label: "Standard Decrease vs Invisible" },
      { time: "02:30", label: "Picking Up Two Front Loops" },
      { time: "05:45", label: "Maintaining Snug Hook Tension" },
    ],
  },
  {
    title: "Seamless Color Changes",
    slug: "seamless-color-changes",
    type: "stitch_video",
    category: "Colorwork",
    level: "Intermediate",
    durationOrPages: "15 mins",
    summary:
      "Switch yarn shades cleanly on the last yarn-over and avoid jagged jogs when crocheting stripes in the round.",
    pdfUrl: "",
    youtubeId: "dQw4w9WgXcQ",
    timestamps: [
      { time: "00:00", label: "Switching on Final Yarn-Over" },
      { time: "04:50", label: "Jogless Round Technique" },
      { time: "10:15", label: "Carrying Yarn Ends Invisibly" },
    ],
  },
  {
    title: "Easy Floral Coaster Pattern",
    slug: "easy-floral-coaster-pdf",
    type: "free_pdf",
    category: "Foundation",
    level: "Beginner",
    durationOrPages: "4-Page Printable PDF",
    summary:
      "Step-by-step petal rounds, stitch counts, and cotton yarn blocking guide for a 35-minute handmade coaster.",
    pdfUrl: "/pdfs/easy-floral-coaster.pdf",
    youtubeId: "",
    timestamps: [],
  },
  {
    title: "Lace Flower Bookmark Pattern",
    slug: "lace-flower-bookmark-pdf",
    type: "free_pdf",
    category: "Foundation",
    level: "Beginner",
    durationOrPages: "3-Page Printable PDF",
    summary:
      "Lightweight chain-loop flower bookmark ideal for using up leftover DK or sport cotton scrap yarn.",
    pdfUrl: "/pdfs/lace-flower-bookmark.pdf",
    youtubeId: "",
    timestamps: [],
  },
  {
    title: "Classic Granny Square Starter",
    slug: "classic-granny-square-pdf",
    type: "free_pdf",
    category: "Colorwork",
    level: "Beginner",
    durationOrPages: "5-Page Printable PDF",
    summary:
      "Clear corner chain guide and tension tips so your granny squares stay crisp and square for totes or blankets.",
    pdfUrl: "/pdfs/classic-granny-square.pdf",
    youtubeId: "",
    timestamps: [],
  },
];

async function seedDemoData() {
  const patternCount = await Pattern.countDocuments();
  if (patternCount === 0) {
    await Pattern.insertMany(DEMO_PATTERNS);
    console.log("Seeded 6 demo crochet patterns.");
  }

  const courseCount = await Course.countDocuments();
  if (courseCount === 0) {
    await Course.insertMany(DEMO_COURSES);
    console.log("Seeded 3 paid crochet courses.");
  }

  const settingsCount = await InstructorSettings.countDocuments();
  if (settingsCount === 0) {
    await InstructorSettings.create({ key: "default" });
    console.log("Initialized default Mimsy live classroom settings.");
  }

  const resourceCount = await ResourceItem.countDocuments();
  if (resourceCount === 0) {
    await ResourceItem.insertMany(DEMO_RESOURCES);
    console.log("Seeded 6 starter resource library items.");
  }

  const adminEmail = (
    process.env.ADMIN_EMAIL || "admin@mimsy.crafts.com"
  )
    .toLowerCase()
    .trim();
  const existingAdmin = await User.findOne({ email: adminEmail });
  if (!existingAdmin) {
    const adminPassword = process.env.ADMIN_PASSWORD || "MimsyAdmin@2026";
    const passwordHash = await bcrypt.hash(String(adminPassword), 10);
    await User.create({
      name: "Mimsy",
      email: adminEmail,
      passwordHash,
      role: "admin",
      skillLevel: "Advanced",
      timezone: "Asia/Shanghai",
      twoFactorEnabled: true,
    });
    console.log(`Seeded default Mimsy admin account (${adminEmail}).`);
  }

  const questionCount = await StitchQuestion.countDocuments();
  if (questionCount === 0) {
    await StitchQuestion.insertMany([
      {
        studentName: "Haseeb Basit",
        studentEmail: "haseeb@mimsy.crafts",
        courseTitle: "Basic Crochet Masterclass",
        courseSlug: "basic-crochet-masterclass",
        lectureTitle: "Lecture 14",
        timestampLabel: "08:15",
        questionText:
          "At 08:15 when pulling the magic ring tail closed, how tight should I pull so the center circle stays flat without curling upward?",
        instructorReply: "",
        status: "pending",
        createdAt: new Date("2026-11-28T05:45:00.000Z"),
      },
      {
        studentName: "Fatima Zahra",
        studentEmail: "fatima.z@example.com",
        courseTitle: "Garment Making: Textured Sweaters & Cardigans",
        courseSlug: "garment-making",
        lectureTitle: "Lecture 18",
        timestampLabel: "05:10",
        questionText:
          "My flat granny square join stitches pull slightly tight along one corner — should I switch up half a hook size just for the joining round?",
        instructorReply: "",
        status: "pending",
        createdAt: new Date("2026-11-27T18:20:00.000Z"),
      },
      {
        studentName: "Sarah Khan",
        studentEmail: "sarah.khan@example.com",
        courseTitle: "Amigurumi Masterclass: From Magic Ring to Plushies",
        courseSlug: "amigurumi-masterclass",
        lectureTitle: "Lecture 9",
        timestampLabel: "11:40",
        questionText:
          "On bunny head round 9, do we count the slip stitch join as stitch 24 or skip it completely before starting round 10?",
        instructorReply:
          "Skip the slip stitch and keep working in continuous rounds — place your locking marker on the first sc of each round so you always count 24 true stitches!",
        status: "resolved",
        repliedAt: new Date("2026-11-26T14:10:00.000Z"),
        createdAt: new Date("2026-11-26T11:15:00.000Z"),
      },
    ]);
    console.log("Seeded 3 starter student stitch questions.");
  }
}

/**
 * Seeds starter free coasters, unlocked Pocket Wallet & Bunny patterns with row progress,
 * and Basic Crochet Masterclass at 65% for demo testing.
 */
async function seedStarterUserLibrary(user) {
  const [floralCoaster, slipCoaster, wallet, bunny, masterclass] =
    await Promise.all([
      Pattern.findOne({ slug: "easy-floral-coaster" }),
      Pattern.findOne({ slug: "classic-slip-knot-coaster-set" }),
      Pattern.findOne({ slug: "crochet-pocket-wallet" }),
      Pattern.findOne({ slug: "amigurumi-bunny-plushie" }),
      Course.findOne({ slug: "basic-crochet-masterclass" }),
    ]);

  if (user.unlockedPatterns.length === 0) {
    user.unlockedPatterns = [
      {
        patternId: wallet?._id,
        slug: "crochet-pocket-wallet",
        title: "Crochet Pocket Wallet",
        tier: "advanced",
        hookSize: "3.5mm hook",
        pdfUrl: "/pdfs/crochet-pocket-wallet-advanced.pdf",
        status: "unlocked",
        completedRows: Array.from({ length: 14 }, (_, i) => i + 1),
        currentRow: 15,
        totalRows: 22,
        percentComplete: 64,
      },
      {
        patternId: bunny?._id,
        slug: "amigurumi-bunny-plushie",
        title: "Amigurumi Bunny Plushie",
        tier: "advanced",
        hookSize: "3.5mm hook",
        pdfUrl: "/pdfs/amigurumi-bunny-advanced.pdf",
        status: "unlocked",
        completedRows: Array.from({ length: 8 }, (_, i) => i + 1),
        currentRow: 9,
        totalRows: 24,
        percentComplete: 33,
      },
      {
        patternId: floralCoaster?._id,
        slug: "easy-floral-coaster",
        title: "Easy Floral Coaster",
        tier: "free",
        hookSize: "3.5mm hook",
        pdfUrl: "/pdfs/easy-floral-coaster.pdf",
        status: "unlocked",
        completedRows: [1, 2, 3],
        currentRow: 4,
        totalRows: 8,
        percentComplete: 38,
      },
      {
        patternId: slipCoaster?._id,
        slug: "classic-slip-knot-coaster-set",
        title: "Classic Slip Knot Coaster Set",
        tier: "free",
        hookSize: "3.5mm hook",
        pdfUrl: "/pdfs/classic-slip-knot-coaster-set.pdf",
        status: "unlocked",
        completedRows: [],
        currentRow: 1,
        totalRows: 6,
        percentComplete: 0,
      },
    ];
  }

  if (user.enrolledCourses.length === 0 && masterclass) {
    const completedIds = Array.from(
      { length: 13 },
      (_, i) => `basic-lec-${i + 1}`
    );
    user.enrolledCourses = [
      {
        courseId: masterclass._id,
        title: masterclass.title,
        slug: masterclass.slug,
        level: masterclass.level,
        totalLectures: 20,
        completedLectureIds: completedIds,
        lastWatchedLectureId: "basic-lec-14",
        lastWatchedLectureTitle:
          "Lecture 14 - Mastering the Magic Ring & Amigurumi Bases",
        percentComplete: 65,
      },
    ];
  }

  if ((user.bookmarkedResourceIds || []).length === 0) {
    const starterResources = await ResourceItem.find({});
    if (starterResources.length > 0) {
      user.bookmarkedResourceIds = starterResources.map((r) => r._id);
    }
  }

  if ((user.savedStitchNotes || []).length === 0) {
    user.savedStitchNotes = [
      {
        id: "note-amigurumi-tension",
        topicTitle: "Amigurumi Tension Reminder",
        questionOrNote:
          "Use 3.5mm hook with Cotton DK yarn for tighter amigurumi stitches so stuffing never shows through.",
        instructorReply:
          "Mimsy tip: Great pairing! Also try yarn-under single crochet for even tighter plushie stitches.",
        createdAt: new Date("2026-11-22T10:15:00.000Z"),
      },
      {
        id: "note-coaster-tail",
        topicTitle: "Floral Coaster Center Tail",
        questionOrNote:
          "Leave a 5-inch tail on the magic ring before pulling tight, then weave clockwise twice so washing won't loosen it.",
        instructorReply:
          "Saved in your stitch notebook — bring this reminder to your next 1-on-1 call if you would like Mimsy to demonstrate it live.",
        createdAt: new Date("2026-11-18T14:30:00.000Z"),
      },
    ];
  }

  await user.save();

  const existingBookings = await LiveBooking.countDocuments({
    userId: user._id,
  });
  if (existingBookings === 0) {
    await LiveBooking.insertMany([
      {
        userId: user._id,
        studentName: user.name || "Demo Student",
        topic: "Amigurumi Decreases & Tension Check",
        mentorName: "Mimsy",
        patternSlug: "amigurumi-bunny-plushie",
        dateStr: "Thursday, Dec 17, 2026",
        dateLabel: "Thursday, Dec 17, 2026",
        timeSlotGMT8: "06:00 PM – 06:45 PM (GMT+8)",
        timeSlotStudentLocal: "03:00 PM – 03:45 PM (PKT)",
        timeSlotLocal: "03:00 PM – 03:45 PM (PKT)",
        platform: "Google Meet",
        paymentMethod: "bank_transfer",
        transactionId: "DEMO-LIVE-2026",
        status: "confirmed",
        meetingLink: "https://meet.google.com/mimsy-crochet-live",
        meetingId: "mimsy-crochet-live",
        meetingPasscode: "813740",
        passcode: "813740",
        instructorNotes:
          "Mimsy's feedback: Keep hook tension even during decrease rounds. Work invisible decreases through the front loops only on rows 14–16 so stuffing stays hidden.",
        postClassChecklist: [
          {
            id: "chk-bunny-1",
            label: "Complete Row 14 ([Sc 4, dec] x 6) using front-loop invisible decreases",
            done: true,
          },
          {
            id: "chk-bunny-2",
            label: "Place safety eyes cleanly between Rows 9 and 10 before narrowing the neck",
            done: false,
          },
          {
            id: "chk-bunny-3",
            label: "Add firm polyester fiberfill in small pinches for smooth ear shaping",
            done: false,
          },
        ],
      },
      {
        userId: user._id,
        studentName: user.name || "Demo Student",
        topic: "Pocket Wallet Fold & Straight Edges Review",
        mentorName: "Mimsy",
        patternSlug: "crochet-pocket-wallet",
        dateStr: "Thursday, Nov 26, 2026",
        dateLabel: "Thursday, Nov 26, 2026",
        timeSlotGMT8: "04:00 PM – 04:45 PM (GMT+8)",
        timeSlotStudentLocal: "01:00 PM – 01:45 PM (PKT)",
        timeSlotLocal: "01:00 PM – 01:45 PM (PKT)",
        platform: "Google Meet",
        paymentMethod: "jazzcash",
        transactionId: "JC-884210",
        status: "completed",
        meetingLink: "https://meet.google.com/mimsy-crochet-live",
        meetingId: "mimsy-crochet-live",
        meetingPasscode: "813740",
        passcode: "813740",
        instructorNotes:
          "Mimsy's feedback: Turning chains looked crisp after switching to a 3.5mm hook! Keep counting 22 stitches per row so the snap-button flap stays centered.",
        postClassChecklist: [
          {
            id: "chk-wallet-1",
            label: "Steam block the folded card pocket panel flat for 15 minutes",
            done: true,
          },
          {
            id: "chk-wallet-2",
            label: "Whip-stitch side seams with matching Mercerized Cotton yarn",
            done: true,
          },
        ],
      },
      {
        userId: user._id,
        studentName: user.name || "Demo Student",
        topic: "Magic Ring & Foundation Chain Starter Clinic",
        mentorName: "Mimsy",
        patternSlug: "easy-floral-coaster",
        dateStr: "Tuesday, Nov 10, 2026",
        dateLabel: "Tuesday, Nov 10, 2026",
        timeSlotGMT8: "02:30 PM – 03:15 PM (GMT+8)",
        timeSlotStudentLocal: "11:30 AM – 12:15 PM (PKT)",
        timeSlotLocal: "11:30 AM – 12:15 PM (PKT)",
        platform: "Zoom",
        paymentMethod: "easypaisa",
        transactionId: "EP-319402",
        status: "completed",
        meetingLink: "https://zoom.us/j/8945123490",
        meetingId: "8945123490",
        meetingPasscode: "813740",
        passcode: "813740",
        instructorNotes:
          "Mimsy's feedback: Great wrist relaxation! Keep your yarn over relaxed before pulling through the magic ring loop so center petals sit completely flat.",
        postClassChecklist: [
          {
            id: "chk-coaster-1",
            label: "Weave center yarn tail twice clockwise before trimming",
            done: true,
          },
        ],
      },
    ]);
  }

  const existingOrders = await Order.countDocuments({ userId: user._id });
  if (existingOrders === 0) {
    await Order.insertMany([
      {
        userId: user._id,
        itemType: "course",
        itemId: "basic-crochet-masterclass",
        itemTitle: "Basic Crochet Masterclass",
        tier: "All Levels",
        amountUSD: 29,
        amountPKR: 8100,
        paymentMethod: "bank_transfer",
        transactionId: "IBFT-401928",
        transactionRef: "IBFT-401928",
        status: "approved",
        createdAt: new Date("2026-11-08T10:30:00.000Z"),
      },
      {
        userId: user._id,
        itemType: "pattern",
        itemId: "crochet-pocket-wallet",
        itemTitle: "Crochet Pocket Wallet",
        tier: "advanced",
        amountUSD: 15,
        amountPKR: 4200,
        paymentMethod: "jazzcash",
        transactionId: "JC-992014",
        transactionRef: "JC-992014",
        status: "approved",
        createdAt: new Date("2026-11-16T14:20:00.000Z"),
      },
      {
        userId: user._id,
        itemType: "pattern",
        itemId: "amigurumi-bunny-plushie",
        itemTitle: "Amigurumi Bunny Plushie",
        tier: "beginner",
        amountUSD: 8,
        amountPKR: 2200,
        paymentMethod: "easypaisa",
        transactionId: "EP-773105",
        transactionRef: "EP-773105",
        status: "approved",
        createdAt: new Date("2026-11-24T09:15:00.000Z"),
      },
    ]);
  }
}

module.exports = {
  seedDemoData,
  seedStarterUserLibrary,
};
