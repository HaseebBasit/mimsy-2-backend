const bcrypt = require("bcryptjs");
const InstructorSettings = require("../models/InstructorSettings");
const { parseYoutubeVideo } = require("../utils/youtubeHelper");
const User = require("../models/User");
const {
  signAdminToken,
  getEffectiveAdminAccessKey,
} = require("../utils/adminAuth");
const { cleanPlaceholder } = require("../utils/placeholders");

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
  const bankAccountNumber = cleanPlaceholder(rec.bankTransfer?.accountNumber);
  const bankIban = cleanPlaceholder(rec.bankTransfer?.iban);
  const jazzNumber = cleanPlaceholder(rec.jazzCash?.mobileNumber);
  const easyNumber = cleanPlaceholder(rec.easyPaisa?.mobileNumber);

  // A channel is only offered to buyers when it is switched on AND has real
  // account details; otherwise buyers could be told to pay into nothing.
  return {
    bankTransfer: {
      enabled:
        rec.bankTransfer?.enabled === true &&
        Boolean(bankAccountNumber || bankIban),
      bankName: String(rec.bankTransfer?.bankName || "").trim(),
      accountTitle: String(rec.bankTransfer?.accountTitle || "").trim(),
      accountNumber: bankAccountNumber,
      iban: bankIban,
    },
    jazzCash: {
      enabled: rec.jazzCash?.enabled === true && Boolean(jazzNumber),
      accountTitle: String(rec.jazzCash?.accountTitle || "").trim(),
      mobileNumber: jazzNumber,
    },
    easyPaisa: {
      enabled: rec.easyPaisa?.enabled === true && Boolean(easyNumber),
      accountTitle: String(rec.easyPaisa?.accountTitle || "").trim(),
      mobileNumber: easyNumber,
    },
  };
}

function sanitizeChannelInput(input, allowedKeys) {
  const out = {};
  if (!input || typeof input !== "object") return out;
  for (const key of allowedKeys) {
    if (key === "enabled") {
      if (typeof input.enabled === "boolean") out.enabled = input.enabled;
    } else if (typeof input[key] === "string") {
      out[key] = input[key].trim().slice(0, 120);
    }
  }
  return out;
}


async function getAdminSettings(req, res) {
  try {
    const settings = await getOrCreateSettings();

    return res.json({
      settings: {
        instructorName: settings.instructorName || req.user.name || "Mimsy",
        contactEmail: cleanPlaceholder(settings.contactEmail) || req.user.email,
        studioLocation:
          settings.studioLocation || "China (Asia/Shanghai GMT+8)",
        usdToPkrRate: Number(settings.usdToPkrRate) || 278,
        receivingAccounts: buildReceivingAccountsPayload(settings),
        paymentInstructionsNote:
          settings.paymentInstructionsNote ||
          "Please transfer the exact PKR amount and upload a clear screenshot showing the Transaction ID (TID) and timestamp.",
        lmsTutorialVideo: buildLmsTutorialPayload(settings),
        adminAccessKey: getEffectiveAdminAccessKey(settings),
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
      const cleanContact = contactEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanContact)) {
        return res.status(400).json({ message: "Please enter a valid contact email." });
      }
      settings.contactEmail = cleanContact;
    }
    if (typeof studioLocation === "string" && studioLocation.trim()) {
      settings.studioLocation = studioLocation.trim();
    }
    if (
      typeof usdToPkrRate === "number" &&
      Number.isFinite(usdToPkrRate) &&
      usdToPkrRate > 0 &&
      usdToPkrRate < 100000
    ) {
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
      const rec = settings.receivingAccounts || {};
      const current = (channel) =>
        typeof rec[channel]?.toObject === "function"
          ? rec[channel].toObject()
          : { ...(rec[channel] || {}) };
      settings.receivingAccounts = {
        bankTransfer: {
          ...current("bankTransfer"),
          ...sanitizeChannelInput(receivingAccounts.bankTransfer, [
            "enabled",
            "bankName",
            "accountTitle",
            "accountNumber",
            "iban",
          ]),
        },
        jazzCash: {
          ...current("jazzCash"),
          ...sanitizeChannelInput(receivingAccounts.jazzCash, [
            "enabled",
            "accountTitle",
            "mobileNumber",
          ]),
        },
        easyPaisa: {
          ...current("easyPaisa"),
          ...sanitizeChannelInput(receivingAccounts.easyPaisa, [
            "enabled",
            "accountTitle",
            "mobileNumber",
          ]),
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
    });
  }
}

async function updateAdminSecurity(req, res) {
  try {
    const { currentPassword, newPassword, newAccessKey } = req.body || {};
    const settings = await getOrCreateSettings();
    let passwordChanged = false;

    let nextAccessKey = "";
    if (newAccessKey !== undefined && newAccessKey !== "") {
      nextAccessKey = String(newAccessKey).trim();
      if (!/^\d{6}$/.test(nextAccessKey)) {
        return res.status(400).json({
          message: "Admin 2FA Access Key must be exactly 6 numeric digits.",
        });
      }
    }

    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({
          message: "Current password is required to change your admin password.",
        });
      }
      if (String(newPassword).length < 10) {
        return res.status(400).json({
          message: "New admin password must be at least 10 characters.",
        });
      }

      // protect() strips passwordHash from req.user, so load it explicitly.
      const adminUser = await User.findById(req.user._id);
      const matches =
        adminUser &&
        (await bcrypt.compare(String(currentPassword), adminUser.passwordHash));
      if (!matches) {
        return res.status(400).json({
          message: "Current admin password does not match.",
        });
      }

      adminUser.passwordHash = await bcrypt.hash(String(newPassword), 10);
      adminUser.passwordChangedAt = new Date();
      await adminUser.save();
      passwordChanged = true;
    }

    if (nextAccessKey) {
      settings.adminAccessKey = nextAccessKey;
      await settings.save();
    }

    return res.json({
      message: "Administrator security credentials updated.",
      adminAccessKey: getEffectiveAdminAccessKey(settings),
      twoFactorEnabled: true,
      ...(passwordChanged
        ? { token: signAdminToken(req.user._id), passwordChanged: true }
        : {}),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not update administrator security.",
    });
  }
}

module.exports = {
  getAdminSettings,
  getPublicReceivingAccounts,
  updateGeneralAdminSettings,
  updateAdminSecurity,
};
