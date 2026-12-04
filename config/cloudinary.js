const fs = require("fs");
const path = require("path");
const multer = require("multer");
const { v2: cloudinary } = require("cloudinary");

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || "",
  api_key: process.env.CLOUDINARY_API_KEY || "",
  api_secret: process.env.CLOUDINARY_API_SECRET || "",
});

const ALLOWED_UPLOAD_TYPES = new Map([
  ["image/jpeg", [".jpg", ".jpeg"]],
  ["image/png", [".png"]],
  ["image/webp", [".webp"]],
  ["application/pdf", [".pdf"]],
]);

function isAllowedUploadFile(file) {
  const mime = String(file?.mimetype || "").toLowerCase().trim();
  const ext = path.extname(String(file?.originalname || "")).toLowerCase();
  const allowedExts = ALLOWED_UPLOAD_TYPES.get(mime);
  if (!allowedExts) return false;
  return ext ? allowedExts.includes(ext) : true;
}

function hasValidImageMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  const isJpeg =
    buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isWebp =
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP";
  return isJpeg || isPng || isWebp;
}

function hasValidPdfMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (isAllowedUploadFile(file)) {
      return cb(null, true);
    }
    return cb(
      new Error(
        "Unsupported file type. Only JPEG, PNG, WebP images and PDF files are allowed."
      )
    );
  },
});

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

function uploadBufferToCloudinary(buffer, options) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      options,
      (error, result) => {
        if (error) return reject(error);
        return resolve(result);
      }
    );
    stream.end(buffer);
  });
}

function saveLocalFallback(buffer, subfolder, originalName, defaultExt) {
  const dir = path.join(__dirname, "..", "uploads", subfolder);
  fs.mkdirSync(dir, { recursive: true });

  const ext = path.extname(String(originalName || "")) || defaultExt;
  const base = path
    .basename(String(originalName || "file"), path.extname(String(originalName || "")))
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-");
  const safeName = `${base || "upload"}-${Date.now()}${ext}`;

  fs.writeFileSync(path.join(dir, safeName), buffer);
  return {
    url: `/api/uploads/${subfolder}/${safeName}`,
    publicId: `local/${subfolder}/${safeName}`,
  };
}

/**
 * Uploads a student payment receipt screenshot to Cloudinary `mimsy/receipts`.
 * Falls back cleanly to protected `/api/uploads/receipts` when Cloudinary keys are unset.
 */
async function uploadReceiptToCloudinary(fileBuffer, originalName = "receipt.png") {
  if (!hasValidImageMagicBytes(fileBuffer)) {
    throw new Error("Invalid receipt image file. Please upload a valid PNG, JPEG, or WebP image.");
  }

  if (!isCloudinaryConfigured()) {
    return saveLocalFallback(fileBuffer, "receipts", originalName, ".png");
  }

  const result = await uploadBufferToCloudinary(fileBuffer, {
    folder: "mimsy/receipts",
    resource_type: "image",
    use_filename: true,
    unique_filename: true,
  });

  return {
    url: result.secure_url,
    publicId: result.public_id,
  };
}

/**
 * Uploads an admin crochet PDF guide to Cloudinary `mimsy/pdfs` with public delivery.
 * Falls back cleanly to protected `/api/uploads/pdfs` when Cloudinary keys are unset.
 */
async function uploadPdfToCloudinary(fileBuffer, originalName = "pattern.pdf") {
  if (!hasValidPdfMagicBytes(fileBuffer)) {
    throw new Error("Invalid PDF file. Please upload a valid PDF document.");
  }

  if (!isCloudinaryConfigured()) {
    const saved = saveLocalFallback(fileBuffer, "pdfs", originalName, ".pdf");
    return {
      url: saved.url,
      publicId: saved.publicId,
      fileName: originalName,
    };
  }

  const result = await uploadBufferToCloudinary(fileBuffer, {
    folder: "mimsy/pdfs",
    resource_type: "auto",
    type: "upload",
    access_mode: "public",
    use_filename: true,
    unique_filename: true,
  });

  return {
    url: result.secure_url,
    publicId: result.public_id,
    fileName: originalName,
  };
}

/**
 * Uploads an admin cover or gallery photo to Cloudinary `mimsy/covers`.
 * Falls back cleanly to `/api/uploads/covers` when Cloudinary keys are unset.
 */
async function uploadCoverImageToCloudinary(
  fileBuffer,
  originalName = "cover.png"
) {
  if (!hasValidImageMagicBytes(fileBuffer)) {
    throw new Error(
      "Invalid image file. Please upload a valid PNG, JPEG, or WebP image."
    );
  }

  if (!isCloudinaryConfigured()) {
    return saveLocalFallback(fileBuffer, "covers", originalName, ".png");
  }

  const result = await uploadBufferToCloudinary(fileBuffer, {
    folder: "mimsy/covers",
    resource_type: "image",
    use_filename: true,
    unique_filename: true,
  });

  return {
    url: result.secure_url,
    publicId: result.public_id,
  };
}

module.exports = {
  cloudinary,
  uploadMiddleware,
  uploadReceiptToCloudinary,
  uploadPdfToCloudinary,
  uploadCoverImageToCloudinary,
};
