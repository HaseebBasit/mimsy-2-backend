const fs = require("fs");
const { google } = require("googleapis");

/**
 * Extracts a clean 11-character (or short-form) YouTube video ID from
 * youtube.com/watch?v=..., youtu.be/..., youtube.com/embed/..., youtube.com/shorts/...,
 * or a plain video ID string.
 */
function extractYoutubeId(urlOrId) {
  const raw = String(urlOrId || "").trim();
  if (!raw) return "";

  const match = raw.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,15})/i
  );
  if (match) return match[1];

  return /^[A-Za-z0-9_-]{6,15}$/.test(raw) ? raw : "";
}

function parseYoutubeVideo(urlOrId) {
  const youtubeId = extractYoutubeId(urlOrId);
  const youtubeUrl = youtubeId
    ? `https://www.youtube.com/watch?v=${youtubeId}`
    : String(urlOrId || "").trim();

  return {
    youtubeId,
    youtubeUrl,
  };
}

/**
 * Uploads an instructor video file (.mp4 / video/*) from temporary disk path
 * directly to the authenticated Mimsy YouTube channel as an `unlisted` video.
 */
async function uploadUnlistedVideoToYoutube({
  filePath,
  title,
  description = "Unlisted instructional crochet lesson hosted for MIMSY Crochet Studio.",
}) {
  const clientId = (process.env.YOUTUBE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.YOUTUBE_CLIENT_SECRET || "").trim();
  const refreshToken = (process.env.YOUTUBE_REFRESH_TOKEN || "").trim();

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "Missing YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, or YOUTUBE_REFRESH_TOKEN in .env."
    );
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  const youtube = google.youtube({ version: "v3", auth: oauth2Client });
  const response = await youtube.videos.insert({
    part: ["snippet", "status"],
    requestBody: {
      snippet: {
        title: String(title || "MIMSY Crochet Lesson").slice(0, 95),
        description,
        categoryId: "26", // Howto & Style
      },
      status: {
        privacyStatus: "unlisted",
        selfDeclaredMadeForKids: false,
      },
    },
    media: {
      body: fs.createReadStream(filePath),
    },
  });

  const videoId = response.data?.id;
  if (!videoId) {
    throw new Error("YouTube upload finished without returning a video ID.");
  }

  return {
    youtubeId: videoId,
    youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

module.exports = {
  extractYoutubeId,
  parseYoutubeVideo,
  uploadUnlistedVideoToYoutube,
};
