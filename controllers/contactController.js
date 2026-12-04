const nodemailer = require("nodemailer");
const ContactInquiry = require("../models/ContactInquiry");

function sanitizePlainText(value, maxLen = 1000) {
  return String(value || "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, maxLen);
}

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || "").trim());
}

async function notifyStudioByEmail(inquiry) {
  const user = String(process.env.SMTP_USER || "").trim();
  const pass = String(process.env.SMTP_PASS || "").trim();
  if (!user || !pass || user.includes("your-email") || pass.includes("your-app")) {
    return;
  }

  const host = String(process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const toEmail = String(
    process.env.STUDIO_CONTACT_EMAIL || process.env.ADMIN_EMAIL || user
  ).trim();

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: `"MIMSY Studio Contact" <${user}>`,
    replyTo: inquiry.email,
    to: toEmail,
    subject: `[MIMSY Inquiry] ${inquiry.topic} — ${inquiry.name}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;padding:16px;color:#231915;">
        <h2 style="margin:0 0 12px;color:#9E4427;">New Studio Support Inquiry</h2>
        <p><strong>From:</strong> ${escapeHtml(inquiry.name)} (${escapeHtml(inquiry.email)})</p>
        <p><strong>Topic:</strong> ${escapeHtml(inquiry.topic)}</p>
        ${inquiry.receiptRef ? `<p><strong>Receipt / Ref ID:</strong> ${escapeHtml(inquiry.receiptRef)}</p>` : ""}
        <p><strong>Message:</strong></p>
        <p style="white-space:pre-wrap;background:#FAF6F2;padding:12px;border-radius:8px;border:1px solid #EFE4DD;">${escapeHtml(inquiry.message)}</p>
      </div>
    `,
  });
}

/**
 * POST /api/contact
 * Validates, sanitizes, and persists student/visitor studio inquiries.
 */
async function submitContactInquiry(req, res) {
  try {
    const name = sanitizePlainText(req.body?.name, 120);
    const email = sanitizePlainText(req.body?.email, 160).toLowerCase();
    const topic = sanitizePlainText(req.body?.topic || "General Studio Question", 80);
    const receiptRef = sanitizePlainText(req.body?.receiptRef || "", 120);
    const message = sanitizePlainText(req.body?.message, 2500);

    if (name.length < 2) {
      return res.status(400).json({
        message: "Please enter your full name (at least 2 characters).",
      });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({
        message: "Please enter a valid email address so we can reply.",
      });
    }

    if (message.length < 10) {
      return res.status(400).json({
        message: "Please include a short message (at least 10 characters).",
      });
    }

    const inquiry = await ContactInquiry.create({
      name,
      email,
      topic,
      receiptRef,
      message,
    });

    notifyStudioByEmail(inquiry).catch((mailErr) => {
      console.error("Contact email notification skipped:", mailErr.message);
    });

    return res.status(201).json({
      message: "Thank you! Your message has been sent to Mimsy Studio.",
      inquiryId: String(inquiry._id),
    });
  } catch (error) {
    console.error("Contact inquiry error:", error);
    return res.status(500).json({
      message: "Could not submit your inquiry right now. Please try again shortly.",
    });
  }
}

module.exports = {
  submitContactInquiry,
};
