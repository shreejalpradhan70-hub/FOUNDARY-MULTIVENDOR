import cloudinary from "../config/cloudinary.js";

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
  return false;
};

export const uploadCategoryIcon = async (
  req,
  res
) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        message: "No category icon file provided",
      });
    }

    if (
      ![
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
      ].includes(req.file.mimetype)
    ) {
      return res.status(400).json({
        message:
          "Only PNG, JPEG, WebP, or GIF files are allowed for category icons",
      });
    }

    if (!hasExpectedImageSignature(req.file.buffer, req.file.mimetype)) {
      return res.status(400).json({
        message: "File contents do not match the selected image type",
      });
    }

    const result =
      await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: "ecommerce/category-icons",
            resource_type: "image",
            transformation: [
              { width: 500, height: 500, crop: "limit" },
              { quality: "auto" },
            ],
          },
          (error, value) =>
            error ? reject(error) : resolve(value)
        );
        stream.end(req.file.buffer);
      });

    return res.status(201).json({
      url: result.secure_url,
      public_id: result.public_id,
    });
  } catch (error) {
    console.error(
      "Category icon upload error:",
      error
    );

    return res.status(500).json({
      message:
        error.message ||
        "Category icon upload failed",
    });
  }
};
