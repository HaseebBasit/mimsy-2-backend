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
      default: "",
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
      default: "",
    },
    // Authenticator-app (TOTP) second factor for admin sign-in. When enabled
    // it replaces the static access key at login.
    adminTotpEnabled: {
      type: Boolean,
      default: false,
    },
    adminTotpSecret: {
      type: String,
      default: "",
    },
    adminTotpPendingSecret: {
      type: String,
      default: "",
    },
    adminTotpLastCounter: {
      type: Number,
      default: -1,
    },
    // Fingerprints of the ADMIN_ACCESS_KEY / ADMIN_PASSWORD env values last
    // applied on boot. Env changes take effect once; changes made in the admin
    // UI are not overwritten on every restart.
    envAccessKeyFingerprint: {
      type: String,
      default: "",
    },
    envAdminPasswordHash: {
      type: String,
      default: "",
    },
    receivingAccounts: {
      bankTransfer: {
        enabled: { type: Boolean, default: false },
        bankName: { type: String, default: "" },
        accountTitle: { type: String, default: "" },
        accountNumber: { type: String, default: "" },
        iban: { type: String, default: "" },
      },
      jazzCash: {
        enabled: { type: Boolean, default: false },
        accountTitle: { type: String, default: "" },
        mobileNumber: { type: String, default: "" },
      },
      easyPaisa: {
        enabled: { type: Boolean, default: false },
        accountTitle: { type: String, default: "" },
        mobileNumber: { type: String, default: "" },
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
      default: "",
    },
    defaultZoomUrl: {
      type: String,
      default: "",
    },
    defaultZoomPasscode: {
      type: String,
      default: "",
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
