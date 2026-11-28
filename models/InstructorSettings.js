const mongoose = require("mongoose");

const availabilityDaySchema = new mongoose.Schema(
  {
    day: { type: String, required: true },
    enabled: { type: Boolean, default: true },
    slotsGMT8: {
      type: [String],
      default: ["09:00 AM", "02:00 PM", "04:00 PM", "06:30 PM"],
    },
  },
  { _id: false }
);

const DEFAULT_MORNING_OPTIONS = [
  "09:00 AM - 09:45 AM",
  "10:00 AM - 10:45 AM",
  "11:00 AM - 11:45 AM",
];
const DEFAULT_AFTERNOON_OPTIONS = [
  "02:00 PM - 02:45 PM",
  "02:45 PM - 03:30 PM",
  "04:00 PM - 04:45 PM",
];
const DEFAULT_EVENING_OPTIONS = [
  "06:30 PM - 07:15 PM",
  "07:30 PM - 08:15 PM",
];

const instructorSettingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      unique: true,
      default: "default",
    },
    instructorTimezone: {
      type: String,
      default: "Asia/Shanghai",
    },
    instructorName: {
      type: String,
      default: "Mimsy",
    },
    contactEmail: {
      type: String,
      default: "admin@mimsy.crafts.com",
    },
    studioLocation: {
      type: String,
      default: "China (Asia/Shanghai GMT+8)",
    },
    usdToPkrRate: {
      type: Number,
      default: 278,
    },
    adminAccessKey: {
      type: String,
      default: "831740",
    },
    receivingAccounts: {
      bankTransfer: {
        enabled: { type: Boolean, default: true },
        bankName: { type: String, default: "Meezan Bank" },
        accountTitle: { type: String, default: "Mimsy Crafts" },
        accountNumber: { type: String, default: "0104-0105928374" },
        iban: { type: String, default: "PK36MEZN0001040105928374" },
      },
      jazzCash: {
        enabled: { type: Boolean, default: true },
        accountTitle: { type: String, default: "Mimsy Crafts" },
        mobileNumber: { type: String, default: "0300-8492014" },
      },
      easyPaisa: {
        enabled: { type: Boolean, default: true },
        accountTitle: { type: String, default: "Mimsy Crafts" },
        mobileNumber: { type: String, default: "0345-8492014" },
      },
      stripe: {
        enabled: { type: Boolean, default: true },
        publishableKeyPreview: {
          type: String,
          default: "pk_live_mimsy_••••••••94a2",
        },
      },
    },
    paymentInstructionsNote: {
      type: String,
      default:
        "Please transfer the exact PKR amount and upload a clear screenshot showing the Transaction ID (TID) and timestamp.",
    },
    lmsTutorialVideo: {
      title: {
        type: String,
        default: "How to Use MIMSY Crochet Portal",
      },
      youtubeId: {
        type: String,
        default: "",
      },
      youtubeUrl: {
        type: String,
        default: "",
      },
      description: {
        type: String,
        default:
          "Watch this studio walkthrough to learn how to browse patterns, track stitch rows, unlock courses, and book live 1-on-1 calls.",
      },
    },
    acceptingBookings: {
      type: Boolean,
      default: true,
    },
    vacationMode: {
      type: Boolean,
      default: false,
    },
    activeDays: {
      type: [String],
      default: ["Mon", "Tue", "Thu", "Fri", "Sat"],
    },
    morningOptionsGMT8: {
      type: [String],
      default: DEFAULT_MORNING_OPTIONS,
    },
    morningSlotsGMT8: {
      type: [String],
      default: ["09:00 AM - 09:45 AM", "10:00 AM - 10:45 AM"],
    },
    afternoonOptionsGMT8: {
      type: [String],
      default: DEFAULT_AFTERNOON_OPTIONS,
    },
    afternoonSlotsGMT8: {
      type: [String],
      default: ["02:00 PM - 02:45 PM", "04:00 PM - 04:45 PM"],
    },
    eveningOptionsGMT8: {
      type: [String],
      default: DEFAULT_EVENING_OPTIONS,
    },
    eveningSlotsGMT8: {
      type: [String],
      default: ["06:30 PM - 07:15 PM"],
    },
    defaultPlatform: {
      type: String,
      enum: ["Google Meet", "Zoom"],
      default: "Google Meet",
    },
    defaultGoogleMeetUrl: {
      type: String,
      default: "https://meet.google.com/mimsy-crochet-live",
    },
    defaultZoomUrl: {
      type: String,
      default: "https://zoom.us/j/8945123490",
    },
    defaultZoomPasscode: {
      type: String,
      default: "813740",
    },
    bufferMinutes: {
      type: Number,
      default: 15,
    },
    hourlyFeeUSD: {
      type: Number,
      default: 45,
    },
    hourlyFeePKR: {
      type: Number,
      default: 12500,
    },
    sessionPriceUSD: {
      type: Number,
      default: 45,
    },
    sessionPricePKR: {
      type: Number,
      default: 12500,
    },
    sessionDurationMins: {
      type: Number,
      default: 45,
    },
    weeklyAvailability: {
      type: [availabilityDaySchema],
      default: [
        { day: "Mon", enabled: true, slotsGMT8: ["09:00 AM", "02:00 PM", "04:00 PM", "06:30 PM"] },
        { day: "Tue", enabled: true, slotsGMT8: ["09:00 AM", "02:00 PM", "04:00 PM", "06:30 PM"] },
        { day: "Wed", enabled: false, slotsGMT8: [] },
        { day: "Thu", enabled: true, slotsGMT8: ["09:00 AM", "02:00 PM", "04:00 PM", "06:30 PM"] },
        { day: "Fri", enabled: true, slotsGMT8: ["09:00 AM", "02:00 PM", "04:00 PM", "06:30 PM"] },
        { day: "Sat", enabled: true, slotsGMT8: ["10:00 AM", "02:00 PM", "06:30 PM"] },
        { day: "Sun", enabled: false, slotsGMT8: [] },
      ],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("InstructorSettings", instructorSettingsSchema);
