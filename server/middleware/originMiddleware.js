const normalized = (value) =>
  String(value || "")
    .replace(/^["']|["']$/g, "")
    .trim()
    .replace(/\/$/, "");

export const requireTrustedOrigin = (req, res, next) => {
  const origin = normalized(req.get("origin"));
  const referer = normalized(req.get("referer"));
  if (!origin && !referer) return next();

  const requestOrigin = origin || referer;
  const allowedOrigins = [
    "http://localhost:5173",
    "http://localhost:5174",
    "https://foundry-ruby.vercel.app",
    "https://final-ecommerce-website-three.vercel.app",
    "https://finalecommercewebsite.vercel.app",
    normalized(process.env.CLIENT_URL),
  ].filter(Boolean);

  const vercelPreview =
    /^https:\/\/(foundry|final-ecommerce-website)-[a-z0-9-]+\.vercel\.app$/i;

  let originUrl;
  try {
    originUrl = new URL(requestOrigin);
  } catch {
    return res.status(403).json({ message: "Untrusted request origin" });
  }

  const originBase = `${originUrl.protocol}//${originUrl.host}`;
  if (
    !allowedOrigins.includes(originBase) &&
    !vercelPreview.test(originUrl.origin)
  ) {
    return res.status(403).json({ message: "Untrusted request origin" });
  }

  next();
};
