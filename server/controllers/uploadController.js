import cloudinary from "../config/cloudinary.js";

const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/bmp",
  "image/tiff",
];

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

const hasExpectedImageSignature = (buffer, mimeType) => {
  if (mimeType === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimeType === "image/gif") {
    return /^GIF8[79]a/.test(buffer.subarray(0, 6).toString("ascii"));
  }
  if (mimeType === "image/webp") {
    return buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP";
  }
  if (mimeType === "image/bmp") {
    return buffer.length >= 2 && buffer.subarray(0, 2).toString("ascii") === "BM";
  }
  if (mimeType === "image/tiff") {
    const header = buffer.subarray(0, 4).toString("ascii");
    return header === "II*\u0000" || header === "MM\u0000*";
  }
  return false;
};

/**
 * Upload a Buffer to Cloudinary via stream (avoids base64 overhead).
 */
const uploadToCloudinary = (buffer, mimeType, options = {}) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
        {
          folder: "ecommerce",
          resource_type: "image",
          transformation: [
            { width: 1600, height: 1600, crop: "limit" },
            { quality: "auto" },
            { fetch_format: "auto" },
          ],
          ...options,
        },
        (error, result) => {
          if (error) return reject(error);
          resolve(result);
        }
      );
      stream.end(buffer);
  });
};

export const uploadImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "No image file provided",
      });
    }

    if (!ALLOWED_MIME_TYPES.includes(req.file.mimetype)) {
      return res.status(400).json({
        success: false,
        message: "Invalid image type. Allowed: JPEG, PNG, WebP, GIF, BMP, TIFF",
      });
    }

    if (req.file.size > MAX_FILE_SIZE) {
      return res.status(400).json({
        success: false,
        message: "Image size must be less than 10 MB",
      });
    }

    if (!req.file.buffer) {
      return res.status(400).json({
        success: false,
        message: "Invalid image file (no buffer)",
      });
    }

    if (!hasExpectedImageSignature(req.file.buffer, req.file.mimetype)) {
      return res.status(400).json({
        success: false,
        message: "File contents do not match the selected image type",
      });
    }

    const result = await uploadToCloudinary(req.file.buffer, req.file.mimetype);

    return res.status(201).json({
      success: true,
      message: "Image uploaded successfully",
      url: result.secure_url,
      public_id: result.public_id,
    });
  } catch (error) {
    console.error("Cloudinary upload error:", error);
    return res.status(500).json({
      success: false,
      message: "Image upload failed",
    });
  }
};
