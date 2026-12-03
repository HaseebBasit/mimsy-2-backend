const nodemailer = require("nodemailer");

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isPlaceholderCredential(value) {
  const lower = String(value || "").toLowerCase().trim();
  if (!lower) return true;
  return (
    lower.includes("your-app-password") ||
    lower.includes("your-email") ||
    lower.includes("changeme") ||
    lower.includes("placeholder") ||
    lower === "example@example.com"
  );
}

function getTransporter() {
  const user = String(process.env.SMTP_USER || "").trim();
  const pass = String(process.env.SMTP_PASS || "").trim();

  if (isPlaceholderCredential(user) || isPlaceholderCredential(pass)) {
    return null;
  }

  const host = String(process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const port = Number(process.env.SMTP_PORT || 587);

  return {
    user,
    transporter: nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: {
        user,
        pass,
      },
    }),
  };
}

/**
 * Sends a MIMSY-branded 6-digit verification OTP email for new student signups.
 * Safely logs the OTP to the server console if SMTP credentials are not yet configured.
 */
async function sendVerificationOtpEmail({ toEmail, studentName, otpCode }) {
  const transportConfig = getTransporter();
  if (!transportConfig) {
    if (process.env.NODE_ENV === "development") {
      console.log(
        `[MIMSY OTP DEV FALLBACK] SMTP_USER/SMTP_PASS not configured — Email: ${toEmail} | Name: ${
          studentName || "Maker"
        } | 6-Digit OTP: ${otpCode}`
      );
      return { deliveredVia: "console", devFallback: true };
    }
    throw new Error("Email verification service is not configured.");
  }

  const { user, transporter } = transportConfig;
  const safeName = escapeHtml(studentName || "Maker");
  const safeCode = escapeHtml(otpCode);

  const html = `
<!DOCTYPE html>
<html>
  <body style="margin:0;padding:24px;background-color:#FAF6F2;font-family:'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#231915;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background-color:#FFFFFF;border:1px solid #EBD7CC;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="background-color:#F4E7E0;padding:24px 28px;border-bottom:1px solid #EBD7CC;">
          <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#C86442;">
            MIMSY Crochet Studio
          </p>
          <h1 style="margin:8px 0 0 0;font-family:Georgia,serif;font-size:24px;line-height:1.25;color:#231915;">
            Verify Your Email Address
          </h1>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#231915;">
            Hi <strong>${safeName}</strong>,
          </p>
          <p style="margin:0 0 22px 0;font-size:14px;line-height:1.6;color:#5E504A;">
            Welcome to MIMSY! Enter the 6-digit verification code below to confirm your email and activate your student portal account:
          </p>
          <div style="background-color:#FAF6F2;border:1.5px dashed #D5C2B7;border-radius:14px;padding:20px;text-align:center;margin:0 0 22px 0;">
            <span style="display:inline-block;font-family:monospace;font-size:34px;font-weight:700;letter-spacing:8px;color:#C86442;">
              ${safeCode}
            </span>
          </div>
          <p style="margin:0 0 8px 0;font-size:13px;color:#5E504A;">
            This verification code expires in <strong>10 minutes</strong>.
          </p>
          <p style="margin:0;font-size:12px;color:#8A7B74;">
            If you didn&apos;t request this code, you can safely ignore this email.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim();

  await transporter.sendMail({
    from: `"MIMSY Crochet Studio" <${user}>`,
    to: toEmail,
    subject: `${otpCode} is your MIMSY verification code`,
    text: `Hi ${studentName || "Maker"},\n\nYour MIMSY Crochet Studio verification code is: ${otpCode}\n\nThis code expires in 10 minutes.\n`,
    html,
  });

  return { deliveredVia: "smtp", devFallback: false };
}

module.exports = {
  sendVerificationOtpEmail,
};
