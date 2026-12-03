import {
  getAllowedOrigins,
  isTrustedVercelPreviewOrigin,
} from "../utils/trustedOrigins.js";

export const requireTrustedOrigin = (req, res, next) => {
  const origin = req.get("origin");
  const referer = req.get("referer");
  if (!origin && !referer) return next();

  const requestOrigin = origin || referer;
  let originUrl;
  try {
    originUrl = new URL(requestOrigin);
  } catch {
    return res.status(403).json({ message: "Untrusted request origin" });
  }

  const originBase = `${originUrl.protocol}//${originUrl.host}`;
  if (
    !getAllowedOrigins().includes(originBase) &&
    !isTrustedVercelPreviewOrigin(originUrl.origin)
  ) {
    return res.status(403).json({ message: "Untrusted request origin" });
  }

  next();
};
