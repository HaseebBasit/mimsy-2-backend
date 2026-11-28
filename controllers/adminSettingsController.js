const bcrypt = require("bcryptjs");
const InstructorSettings = require("../models/InstructorSettings");
const { parseYoutubeVideo } = require("../utils/youtubeHelper");

async function getOrCreateSettings() {
  let settings = await InstructorSettings.findOne({ key: "default" });
  if (!settings) {
    settings = await InstructorSettings.create({ key: "default" });
  }
  return settings;
}

function buildLmsTutorialPayload(settings) {
  const raw = settings?.lmsTutorialVideo || {};
  const parsed = parseYoutubeVideo(raw.youtubeUrl || raw.youtubeId || "");
  return {
    title: raw.title || "How to Use MIMSY Crochet Portal",
    youtubeId: parsed.youtubeId || raw.youtubeId || "",
    youtubeUrl: parsed.youtubeUrl || raw.youtubeUrl || "",
    description:
      raw.description ||
      "Watch this studio walkthrough to learn how to browse patterns, track stitch rows, unlock courses, and book live 1-on-1 coaching calls.",
  };
}

function buildReceivingAccountsPayload(settings) {
  const rec = settings.receivingAccounts || {};
  return {
    bankTransfer: {
      enabled: rec.bankTransfer?.enabled !== false,
      bankName: rec.bankTransfer?.bankName || "Meezan Bank",
      accountTitle: rec.bankTransfer?.accountTitle || "Mimsy Crafts",
      accountNumber: rec.bankTransfer?.accountNumber || "0104-0105928374",
      iban: rec.bankTransfer?.iban || "PK36MEZN0001040105928374",
    },
    jazzCash: {
      enabled: rec.jazzCash?.enabled !== false,
      accountTitle: rec.jazzCash?.accountTitle || "Mimsy Crafts",
      mobileNumber: rec.jazzCash?.mobileNumber || "0300-8492014",
    },
    easyPaisa: {
      enabled: rec.easyPaisa?.enabled !== false,
      accountTitle: rec.easyPaisa?.accountTitle || "Mimsy Crafts",
      mobileNumber: rec.easyPaisa?.mobileNumber || "0345-8492014",
    },
    stripe: {
      enabled: rec.stripe?.enabled !== false,
      publishableKeyPreview:
        rec.stripe?.publishableKeyPreview || "pk_live_mimsy_••••••••94a2",
    },
  };
}

async function getAdminSettings(req, res) {
  try {
    const settings = await getOrCreateSettings();

    return res.json({
      settings: {
        instructorName: settings.instructorName || req.user.name || "Mimsy",
        contactEmail: settings.contactEmail || req.user.email,
        studioLocation:
          settings.studioLocation || "China (Asia/Shanghai GMT+8)",
        usdToPkrRate: Number(settings.usdToPkrRate) || 278,
        receivingAccounts: buildReceivingAccountsPayload(settings),
        paymentInstructionsNote:
          settings.paymentInstructionsNote ||
          "Please transfer the exact PKR amount and upload a clear screenshot showing the Transaction ID (TID) and timestamp.",
        lmsTutorialVideo: buildLmsTutorialPayload(settings),
        adminAccessKey:
          settings.adminAccessKey || process.env.ADMIN_ACCESS_KEY || "831740",
      },
      adminProfile: {
        id: String(req.user._id),
        name: req.user.name || "Mimsy",
        email: req.user.email,
        role: req.user.role,
        avatarUrl: req.user.avatarUrl || "",
        lastLoginAt: req.user.updatedAt || req.user.createdAt,
        twoFactorEnabled: true,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load admin settings.",
      error: error.message,
    });
  }
}

async function getPublicReceivingAccounts(_req, res) {
  try {
    const settings = await getOrCreateSettings();
    return res.json({
      receivingAccounts: buildReceivingAccountsPayload(settings),
      usdToPkrRate: Number(settings.usdToPkrRate) || 278,
      paymentInstructionsNote:
        settings.paymentInstructionsNote ||
        "Please transfer the exact PKR amount and upload a clear screenshot showing the Transaction ID (TID) and timestamp.",
      lmsTutorialVideo: buildLmsTutorialPayload(settings),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load payment receiving accounts.",
      error: error.message,
    });
  }
}

async function updateGeneralAdminSettings(req, res) {
  try {
    const settings = await getOrCreateSettings();
    const {
      instructorName,
      contactEmail,
      studioLocation,
      usdToPkrRate,
      receivingAccounts,
      paymentInstructionsNote,
      lmsTutorialVideo,
    } = req.body || {};

    if (typeof instructorName === "string" && instructorName.trim()) {
      settings.instructorName = instructorName.trim();
      req.user.name = instructorName.trim();
      await req.user.save();
    }
    if (typeof contactEmail === "string" && contactEmail.trim()) {
      settings.contactEmail = contactEmail.trim();
    }
    if (typeof studioLocation === "string" && studioLocation.trim()) {
      settings.studioLocation = studioLocation.trim();
    }
    if (typeof usdToPkrRate === "number" && usdToPkrRate > 0) {
      settings.usdToPkrRate = usdToPkrRate;
    }
    if (typeof paymentInstructionsNote === "string") {
      settings.paymentInstructionsNote = paymentInstructionsNote.trim();
    }

    if (lmsTutorialVideo && typeof lmsTutorialVideo === "object") {
      const parsed = parseYoutubeVideo(
        lmsTutorialVideo.youtubeUrl || lmsTutorialVideo.youtubeId || ""
      );
      const currTut = buildLmsTutorialPayload(settings);
      settings.lmsTutorialVideo = {
        title:
          typeof lmsTutorialVideo.title === "string"
            ? lmsTutorialVideo.title.trim() || currTut.title
            : currTut.title,
        youtubeId: parsed.youtubeId,
        youtubeUrl: parsed.youtubeUrl,
        description:
          typeof lmsTutorialVideo.description === "string"
            ? lmsTutorialVideo.description.trim()
            : currTut.description,
      };
    }

    if (receivingAccounts && typeof receivingAccounts === "object") {
      const curr = buildReceivingAccountsPayload(settings);
      settings.receivingAccounts = {
        bankTransfer: {
          ...curr.bankTransfer,
          ...(receivingAccounts.bankTransfer || {}),
        },
        jazzCash: {
          ...curr.jazzCash,
          ...(receivingAccounts.jazzCash || {}),
        },
        easyPaisa: {
          ...curr.easyPaisa,
          ...(receivingAccounts.easyPaisa || {}),
        },
        stripe: {
          ...curr.stripe,
          ...(receivingAccounts.stripe || {}),
        },
      };
    }

    await settings.save();

    return res.json({
      message: "Studio profile & payment accounts saved.",
      settings: {
        instructorName: settings.instructorName,
        contactEmail: settings.contactEmail,
        studioLocation: settings.studioLocation,
        usdToPkrRate: settings.usdToPkrRate,
        receivingAccounts: buildReceivingAccountsPayload(settings),
        paymentInstructionsNote: settings.paymentInstructionsNote,
        lmsTutorialVideo: buildLmsTutorialPayload(settings),
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not save studio settings.",
      error: error.message,
    });
  }
}

async function updateAdminSecurity(req, res) {
  try {
    const { currentPassword, newPassword, newAccessKey } = req.body || {};
    const settings = await getOrCreateSettings();

    if (newAccessKey !== undefined && newAccessKey !== "") {
      const trimmedKey = String(newAccessKey).trim();
      if (!/^\d{6}$/.test(trimmedKey)) {
        return res.status(400).json({
          message: "Admin 2FA Access Key must be exactly 6 numeric digits.",
        });
      }
      settings.adminAccessKey = trimmedKey;
      await settings.save();
    }

    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({
          message: "Current password is required to change your admin password.",
        });
      }
      if (String(newPassword).length < 6) {
        return res.status(400).json({
          message: "New admin password must be at least 6 characters.",
        });
      }

      const matches = await bcrypt.compare(
        String(currentPassword),
        req.user.passwordHash
      );
      if (!matches) {
        return res.status(400).json({
          message: "Current admin password does not match.",
        });
      }

      req.user.passwordHash = await bcrypt.hash(String(newPassword), 10);
      await req.user.save();
    }

    return res.json({
      message: "Administrator security credentials updated.",
      adminAccessKey:
        settings.adminAccessKey || process.env.ADMIN_ACCESS_KEY || "831740",
      twoFactorEnabled: true,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not update administrator security.",
      error: error.message,
    });
  }
}

module.exports = {
  getAdminSettings,
  getPublicReceivingAccounts,
  updateGeneralAdminSettings,
  updateAdminSecurity,
};
