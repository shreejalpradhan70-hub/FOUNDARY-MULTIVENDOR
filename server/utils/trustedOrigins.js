const normalizeOrigin = (value) =>
  String(value || "")
    .replace(/^["']|["']$/g, "")
    .trim()
    .replace(/\/$/, "");

export const getAllowedOrigins = () =>
  [
    "http://localhost:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
    "https://foundry-ruby.vercel.app",
    "https://final-ecommerce-website-three.vercel.app",
    "https://finalecommercewebsite.vercel.app",
    process.env.CLIENT_URL,
    ...String(process.env.ADDITIONAL_ALLOWED_ORIGINS || "").split(","),
  ]
    .map(normalizeOrigin)
    .filter(Boolean);

export const isTrustedVercelPreviewOrigin = (origin) =>
  /^https:\/\/(foundry|final-ecommerce-website)-[a-z0-9-]+\.vercel\.app$/i.test(
    origin
  );
