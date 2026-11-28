const fs = require("fs");
const path = require("path");
const multer = require("multer");
const { v2: cloudinary } = require("cloudinary");

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || "",
  api_key: process.env.CLOUDINARY_API_KEY || "",
  api_secret: process.env.CLOUDINARY_API_SECRET || "",
});

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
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
    url: `/uploads/${subfolder}/${safeName}`,
    publicId: `local/${subfolder}/${safeName}`,
  };
}

/**
 * Uploads a student payment receipt screenshot to Cloudinary `mimsy/receipts`.
 * Falls back cleanly to local `/uploads/receipts` when Cloudinary keys are unset.
 */
async function uploadReceiptToCloudinary(fileBuffer, originalName = "receipt.png") {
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
 * Falls back cleanly to local `/uploads/pdfs` when Cloudinary keys are unset.
 */
async function uploadPdfToCloudinary(fileBuffer, originalName = "pattern.pdf") {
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

module.exports = {
  cloudinary,
  uploadMiddleware,
  uploadReceiptToCloudinary,
  uploadPdfToCloudinary,
};
