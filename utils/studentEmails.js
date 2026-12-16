const { sendMail, mailConfigured } = require("./mailer");
const { cleanPlaceholder } = require("./placeholders");

/**
 * Transactional emails to students: payment approved, live session confirmed,
 * and meeting link added or changed.
 *
 * Every sender is fire-and-forget from the caller's point of view: use
 * notify(...) so a mail failure is logged and never fails the admin action.
 */

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function siteUrl() {
  const first = String(process.env.FRONTEND_URL || "")
    .split(",")
    .map((url) => url.trim().replace(/\/+$/, ""))
    .find(Boolean);
  return first || "https://mimsy-sable.vercel.app";
}

function safeHttpUrl(value) {
  const str = cleanPlaceholder(value);
  if (!str) return "";
  try {
    const url = new URL(str);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function button(href, label) {
  return `<p style="margin:22px 0 0 0;"><a href="${escapeHtml(href)}" style="display:inline-block;background-color:#C86442;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">${escapeHtml(label)}</a></p>`;
}

function detailsTable(rows) {
  const body = rows
    .filter(([, value]) => value)
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 0;font-size:13px;color:#8A7B74;width:130px;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:8px 0;font-size:14px;color:#231915;font-weight:600;">${value}</td></tr>`
    )
    .join("");
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0 0 0;background-color:#FAF6F2;border:1px solid #EBD7CC;border-radius:12px;padding:6px 16px;">${body}</table>`;
}

function layout({ heading, bodyHtml }) {
  return `
<!DOCTYPE html>
<html>
  <body style="margin:0;padding:24px;background-color:#FAF6F2;font-family:'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#231915;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#FFFFFF;border:1px solid #EBD7CC;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="background-color:#F4E7E0;padding:24px 28px;border-bottom:1px solid #EBD7CC;">
          <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#C86442;">MIMSY Crochet Studio</p>
          <h1 style="margin:8px 0 0 0;font-family:Georgia,serif;font-size:24px;line-height:1.25;color:#231915;">${escapeHtml(heading)}</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;font-size:14px;line-height:1.6;color:#5E504A;">
          ${bodyHtml}
          <p style="margin:26px 0 0 0;font-size:12px;color:#8A7B74;">Questions? Just reply to this email or use the contact form at ${escapeHtml(siteUrl())}/contact.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim();
}

function greeting(name) {
  return `<p style="margin:0 0 14px 0;font-size:15px;color:#231915;">Hi <strong>${escapeHtml(name || "Maker")}</strong>,</p>`;
}

function replyTo() {
  return String(process.env.STUDIO_CONTACT_EMAIL || "").trim() || undefined;
}

/* ---------- Live session helpers ---------- */

// Written by unlockOrderOnStudentAccount when an order has no matching booking:
// its times are placeholders, not a real slot, so they are never emailed.
const UNSCHEDULED_DATE = "Upcoming Confirmed Slot";

function sessionWhen(booking) {
  if ((booking.dateLabel || booking.dateStr) === UNSCHEDULED_DATE) {
    return { date: "Mimsy will confirm the time with you", local: "", studio: "" };
  }
  const date = booking.dateLabel || booking.dateStr || "";
  const local = booking.timeSlotStudentLocal || booking.timeSlotLocal || "";
  const studio = booking.timeSlotGMT8 || "";
  return { date, local, studio };
}

function meetingRows(booking) {
  const link = safeHttpUrl(booking.meetingLink);
  const passcode = cleanPlaceholder(booking.meetingPasscode || booking.passcode);
  const { date, local, studio } = sessionWhen(booking);
  return {
    link,
    rows: [
      ["Session", escapeHtml(booking.topic || "1-on-1 Live Crochet Session")],
      ["Date", escapeHtml(date)],
      ["Your time", escapeHtml(local)],
      ["Studio time", local && studio === local ? "" : escapeHtml(studio)],
      ["Platform", escapeHtml(booking.platform || "Google Meet")],
      ["Join link", link ? `<a href="${escapeHtml(link)}" style="color:#C86442;">${escapeHtml(link)}</a>` : ""],
      ["Passcode", escapeHtml(passcode)],
    ],
    textLines: [
      `Session: ${booking.topic || "1-on-1 Live Crochet Session"}`,
      date && `Date: ${date}`,
      local && `Your time: ${local}`,
      studio && studio !== local && `Studio time: ${studio}`,
      `Platform: ${booking.platform || "Google Meet"}`,
      link && `Join link: ${link}`,
      passcode && `Passcode: ${passcode}`,
    ].filter(Boolean),
  };
}

/* ---------- Senders ---------- */

async function sendLiveSessionConfirmedEmail({ booking, student }) {
  const name = student?.name || booking.studentName;
  const { link, rows, textLines } = meetingRows(booking);
  const linkNote = link
    ? "Join from the link below a few minutes before your slot. Have your yarn, hook and project ready."
    : "Mimsy will email you the meeting link before your session. You will also find it in your student portal.";
  const portal = `${siteUrl()}/dashboard/live-class`;

  const html = layout({
    heading: "Your live session is confirmed",
    bodyHtml: `${greeting(name)}
      <p style="margin:0;">Your payment has been verified and your 1-on-1 live session with Mimsy is booked.</p>
      ${detailsTable(rows)}
      <p style="margin:18px 0 0 0;">${escapeHtml(linkNote)}</p>
      ${button(link || portal, link ? "Join session" : "Open student portal")}`,
  });

  return sendMail({
    to: student.email,
    replyTo: replyTo(),
    subject: "Confirmed: your 1-on-1 live crochet session",
    text: `Hi ${name || "Maker"},\n\nYour payment has been verified and your 1-on-1 live session with Mimsy is booked.\n\n${textLines.join("\n")}\n\n${linkNote}\n\nStudent portal: ${portal}\n`,
    html,
  });
}

async function sendMeetingLinkEmail({ booking, student, isUpdate }) {
  const name = student?.name || booking.studentName;
  const { link, rows, textLines } = meetingRows(booking);
  if (!link) return { sent: false, reason: "no_link" };

  const heading = isUpdate ? "Your session link has changed" : "Your session link is ready";
  const lead = isUpdate
    ? "Mimsy has updated the meeting link for your live session. Please use the new link below; the old one will not work."
    : "Here is the meeting link for your live session with Mimsy.";

  const html = layout({
    heading,
    bodyHtml: `${greeting(name)}
      <p style="margin:0;">${escapeHtml(lead)}</p>
      ${detailsTable(rows)}
      ${button(link, "Join session")}`,
  });

  return sendMail({
    to: student.email,
    replyTo: replyTo(),
    subject: isUpdate
      ? "Updated meeting link for your live crochet session"
      : "Meeting link for your live crochet session",
    text: `Hi ${name || "Maker"},\n\n${lead}\n\n${textLines.join("\n")}\n`,
    html,
  });
}

async function sendOrderApprovedEmail({ order, student }) {
  const isCourse = order.itemType === "course";
  const title = order.itemTitle || order.itemId || (isCourse ? "your course" : "your pattern");
  const portal = `${siteUrl()}/dashboard/${isCourse ? "courses" : "patterns"}`;
  const kind = isCourse ? "course" : "pattern";
  const tier =
    !isCourse && order.tier && order.tier !== "standard"
      ? `${String(order.tier).charAt(0).toUpperCase()}${String(order.tier).slice(1)}`
      : "";
  const amount =
    Number(order.amountPKR) > 0
      ? `PKR ${Number(order.amountPKR).toLocaleString("en-US")}`
      : Number(order.amountUSD) > 0
        ? `$${Number(order.amountUSD).toFixed(2)}`
        : "";
  const next = isCourse
    ? "All lessons are now open in your student portal. Start whenever you like and your progress is saved as you go."
    : "The pattern and its video guide are now open in your student portal, where you can also track your rows.";

  const html = layout({
    heading: `Your ${kind} is unlocked`,
    bodyHtml: `${greeting(student.name)}
      <p style="margin:0;">Thank you for your purchase. Your payment has been verified and your ${kind} is ready.</p>
      ${detailsTable([
        [isCourse ? "Course" : "Pattern", escapeHtml(title)],
        ["Level", escapeHtml(tier)],
        ["Amount paid", escapeHtml(amount)],
        ["Payment method", escapeHtml(order.paymentMethod === "Free Access" ? "" : order.paymentMethod)],
      ])}
      <p style="margin:18px 0 0 0;">${escapeHtml(next)}</p>
      ${button(portal, `Open my ${kind}`)}`,
  });

  return sendMail({
    to: student.email,
    replyTo: replyTo(),
    subject: `Payment approved: ${title} is unlocked`,
    text: `Hi ${student.name || "Maker"},\n\nThank you for your purchase. Your payment has been verified and "${title}" is now unlocked.\n\n${next}\n\nOpen it here: ${portal}\n`,
    html,
  });
}

/**
 * Runs an email send without blocking or failing the request that triggered it.
 * Skips quietly when no mail transport is configured.
 */
function notify(label, task) {
  if (!mailConfigured()) {
    console.warn(`[MIMSY email] skipped "${label}": email is not configured.`);
    return;
  }
  Promise.resolve()
    .then(task)
    .then((result) => {
      if (result && result.sent === false && result.reason !== "no_link") {
        console.warn(`[MIMSY email] "${label}" not sent: ${result.reason}`);
      }
    })
    .catch((error) => {
      console.error(`[MIMSY email] "${label}" failed: ${error.message}`);
    });
}

/**
 * Emails the buyer after an Order is approved for the first time.
 * For a live_session order, pass the booking that the approval confirmed.
 */
function notifyOrderApproved({ order, student, booking }) {
  if (!student?.email) return;
  if (order.itemType === "live_session") {
    if (booking) {
      notify("live session confirmed", () => sendLiveSessionConfirmedEmail({ booking, student }));
    }
    return;
  }
  notify(`${order.itemType} approved`, () => sendOrderApprovedEmail({ order, student }));
}

function notifyLiveSessionConfirmed({ booking, student }) {
  if (!student?.email) return;
  notify("live session confirmed", () => sendLiveSessionConfirmedEmail({ booking, student }));
}

function notifyMeetingLink({ booking, student, isUpdate }) {
  if (!student?.email) return;
  notify("meeting link", () => sendMeetingLinkEmail({ booking, student, isUpdate }));
}

module.exports = {
  notifyOrderApproved,
  notifyLiveSessionConfirmed,
  notifyMeetingLink,
  // exported for tests / previews
  sendOrderApprovedEmail,
  sendLiveSessionConfirmedEmail,
  sendMeetingLinkEmail,
};
