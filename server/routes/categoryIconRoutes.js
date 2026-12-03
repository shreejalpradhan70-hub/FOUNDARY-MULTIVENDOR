import express from "express";
import multer from "multer";

import {
  uploadCategoryIcon,
} from "../controllers/categoryIconController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";

const router = express.Router();

const storage =
  multer.memoryStorage();

const uploadIcon = multer({
  storage,

  fileFilter: (req, file, cb) => {
    if (
      [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
      ].includes(file.mimetype)
    ) {
      cb(null, true);
    } else {
      cb(
        new Error(
          "Only PNG, JPEG, WebP, or GIF files are allowed"
        ),
        false
      );
    }
  },

  limits: {
    fileSize: 500 * 1024,
  },
});

/*
 * ADMIN ONLY
 *
 * Vendor cannot use this.
 * Client cannot use this.
 */
router.post(
  "/",
  protect,
  authorize("admin"),
  uploadIcon.single("icon"),
  uploadCategoryIcon
);

export default router;
