const nodemailer = require("nodemailer");

/**
 * Single outbound mail path for the backend.
 *
 * 1. EMAIL_WEBHOOK_URL set  -> Google Apps Script web app (docs/apps-script-mailer.gs)
 *    sends from the studio Gmail over HTTPS. Use this on Render, which blocks SMTP ports.
 * 2. otherwise              -> SMTP via nodemailer (local development).
 *
 * Returns { sent: true, via } or { sent: false, reason: "not_configured" }; throws on failure.
 */

function isPlaceholder(value) {
  const lower = String(value || "").toLowerCase().trim();
  return (
    !lower ||
    lower.includes("your-app-password") ||
    lower.includes("your-email") ||
    lower.includes("changeme") ||
    lower.includes("placeholder") ||
    lower === "example@example.com"
  );
}

async function sendViaWebhook({ to, subject, html, text, fromName, replyTo }) {
  const url = String(process.env.EMAIL_WEBHOOK_URL).trim();
  const secret = String(process.env.EMAIL_WEBHOOK_SECRET || "").trim();
  if (!secret) {
    throw new Error("EMAIL_WEBHOOK_SECRET is not set (must match the Apps Script property).");
  }

  const res = await fetch(url, {
    method: "POST",
    // text/plain avoids a CORS-style preflight on the Apps Script side
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      secret,
      to,
      subject,
      html: html || "",
      text: text || "",
      fromName,
      replyTo: replyTo || "",
    }),
    redirect: "follow",
    signal: AbortSignal.timeout(15000),
  });

  const raw = await res.text();
  let data = {};
  try {
    data = JSON.parse(raw);
  } catch {
    // Apps Script returns an HTML page when the URL is wrong or not deployed for "Anyone"
  }

  if (!res.ok || !data.ok) {
    const reason =
      data.error ||
      (raw.includes("<html") ? 'script URL is wrong or not deployed with access "Anyone"' : `HTTP ${res.status}`);
    throw new Error(`Email script rejected the message: ${reason}`);
  }

  return { sent: true, via: "apps-script" };
}

async function sendViaSmtp({ to, subject, html, text, fromName, replyTo }) {
  const user = String(process.env.SMTP_USER || "").trim();
  const pass = String(process.env.SMTP_PASS || "").trim();
  if (isPlaceholder(user) || isPlaceholder(pass)) {
    return { sent: false, reason: "not_configured" };
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const transporter = nodemailer.createTransport({
    host: String(process.env.SMTP_HOST || "smtp.gmail.com").trim(),
    port,
    secure: port === 465,
    auth: { user, pass },
    // fail fast instead of hanging for minutes where SMTP ports are blocked
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  await transporter.sendMail({
    from: `"${fromName}" <${user}>`,
    to,
    replyTo: replyTo || undefined,
    subject,
    text,
    html,
  });

  return { sent: true, via: "smtp" };
}

async function sendMail({ to, subject, html, text, fromName = "MIMSY Crochet Studio", replyTo }) {
  const message = { to, subject, html, text, fromName, replyTo };
  if (String(process.env.EMAIL_WEBHOOK_URL || "").trim()) {
    return sendViaWebhook(message);
  }
  return sendViaSmtp(message);
}

function mailConfigured() {
  return (
    Boolean(String(process.env.EMAIL_WEBHOOK_URL || "").trim()) ||
    (!isPlaceholder(process.env.SMTP_USER) && !isPlaceholder(process.env.SMTP_PASS))
  );
}

module.exports = { sendMail, mailConfigured };
