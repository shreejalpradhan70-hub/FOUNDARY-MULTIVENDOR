import express from "express";
import {
  register,
  login,
  logout,
  refresh,
  getMe,
  updateMe,
  deleteMe,
  forgotPassword,
   resetPassword,
} from "../controllers/authController.js";
import { protect } from "../middleware/authMiddleware.js";
import { requireTrustedOrigin } from "../middleware/originMiddleware.js";
import {
  loginAccountLimiter,
  resetPasswordAccountLimiter,
  resetPasswordLimiter,
} from "../middleware/rateLimiters.js";

const router = express.Router();

router.post("/register", requireTrustedOrigin, register);
router.post("/login", requireTrustedOrigin, loginAccountLimiter, login);
router.post("/logout", requireTrustedOrigin, logout);
router.post("/refresh", requireTrustedOrigin, refresh);

router.get("/me", protect, getMe);
router.put("/me", protect, requireTrustedOrigin, updateMe);
router.delete("/me", protect, requireTrustedOrigin, deleteMe);
router.post("/forgot-password", requireTrustedOrigin, forgotPassword);
router.post(
  "/reset-password",
  requireTrustedOrigin,
  resetPasswordLimiter,
  resetPasswordAccountLimiter,
  resetPassword
);
router.post(
  "/reset-password/:token",
  requireTrustedOrigin,
  resetPasswordLimiter,
  resetPasswordAccountLimiter,
  resetPassword
);

export default router;
