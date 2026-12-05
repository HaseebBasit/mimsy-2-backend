/**
 * Sample values that earlier builds wrote into InstructorSettings as schema
 * defaults. They are not real accounts or meeting rooms, so they must never be
 * shown to buyers or students as if they were. Existing settings documents may
 * still contain them, so they are filtered out when read.
 */
const PLACEHOLDER_VALUES = new Set(
  [
    "0104-0105928374",
    "PK36MEZN0001040105928374",
    "0300-8492014",
    "0345-8492014",
    "admin@mimsy.crafts.com",
    "https://meet.google.com/mimsy-crochet-live",
    "https://zoom.us/j/8945123490",
    "813740",
  ].map((v) => v.toLowerCase())
);

function cleanPlaceholder(value) {
  const str = String(value ?? "").trim();
  return PLACEHOLDER_VALUES.has(str.toLowerCase()) ? "" : str;
}

module.exports = {
  cleanPlaceholder,
};

function meetingIdFromUrl(url) {
  const clean = String(url || "").trim();
  if (!clean) return "";
  try {
    const parts = new URL(clean).pathname.split("/").filter(Boolean);
    return parts[parts.length - 1] || "";
  } catch {
    return "";
  }
}

/**
 * Resolves the meeting room for a live booking from the instructor's saved
 * defaults (or an explicit link/passcode). Never invents a room: when nothing
 * real is configured the fields stay empty so the admin is prompted to add one.
 */
function resolveMeetingDetails(settings, platform, { link, passcode } = {}) {
  const isZoom = platform === "Zoom";
  const meetingLink =
    String(link || "").trim() ||
    cleanPlaceholder(isZoom ? settings?.defaultZoomUrl : settings?.defaultGoogleMeetUrl);
  const meetingPasscode =
    String(passcode || "").trim() ||
    (isZoom ? cleanPlaceholder(settings?.defaultZoomPasscode) : "");
  return {
    meetingLink,
    meetingId: meetingIdFromUrl(meetingLink),
    meetingPasscode,
  };
}

module.exports.meetingIdFromUrl = meetingIdFromUrl;
module.exports.resolveMeetingDetails = resolveMeetingDetails;
