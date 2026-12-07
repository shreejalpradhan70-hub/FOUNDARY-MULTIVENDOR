import "dotenv/config";
import crypto from "node:crypto";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { createClient } from "redis";

const redisUrl = process.env.RATE_LIMIT_REDIS_URL?.trim();
let redisClient;

if (redisUrl) {
  redisClient = createClient({ url: redisUrl });
  redisClient.on("error", (error) =>
    console.error("Rate-limit Redis error:", error.message)
  );
  await redisClient.connect();
} else if (process.env.NODE_ENV === "production") {
  console.warn(
    "RATE_LIMIT_REDIS_URL is not set; rate limits are process-local and will not be shared across server instances."
  );
}

const storeFor = (prefix) =>
  redisClient
    ? new RedisStore({
        prefix: `ecommerce:ratelimit:${prefix}:`,
        sendCommand: (...args) => redisClient.sendCommand(args),
      })
    : undefined;

const clientIpKey = (req) => ipKeyGenerator(req.ip);

const emailKey = (req) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  return email
    ? crypto.createHash("sha256").update(email).digest("hex")
    : clientIpKey(req);
};

const userKey = (req) =>
  req.user?._id ? `user:${req.user._id}` : clientIpKey(req);

const limiter = ({
  windowMs,
  limit,
  message,
  prefix,
  keyGenerator = clientIpKey,
  skipSuccessfulRequests = false,
}) =>
  rateLimit({
    windowMs,
    limit,
    keyGenerator,
    message: { message },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    store: storeFor(prefix),
  });

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

// Count failed attempts only; successful logins by customers behind a shared
// NAT do not consume the abuse budget.
export const loginLimiter = limiter({
  windowMs: FIFTEEN_MINUTES,
  limit: 1000,
  message: "Too many failed login attempts from this network. Please try again later.",
  prefix: "login-ip",
  skipSuccessfulRequests: true,
});

export const loginAccountLimiter = limiter({
  windowMs: ONE_HOUR,
  limit: 12,
  message: "Too many failed sign-in attempts for this account. Please try again later.",
  prefix: "login-account",
  keyGenerator: emailKey,
  skipSuccessfulRequests: true,
});

export const forgotPasswordLimiter = limiter({
  windowMs: ONE_HOUR,
  limit: 5,
  message: "Too many password reset requests. Please try again later.",
  prefix: "forgot-password",
  keyGenerator: emailKey,
});

export const forgotPasswordIpLimiter = limiter({
  windowMs: FIFTEEN_MINUTES,
  limit: 40,
  message: "Too many password reset requests from this network. Please try again later.",
  prefix: "forgot-password-ip",
});

export const resetPasswordLimiter = limiter({
  windowMs: ONE_HOUR,
  limit: 20,
  message: "Too many password reset attempts. Please try again later.",
  prefix: "reset-password",
});

export const resetPasswordAccountLimiter = limiter({
  windowMs: 10 * 60 * 1000,
  limit: 5,
  message: "Too many reset-code attempts. Request a new code and try again later.",
  prefix: "reset-password-account",
  keyGenerator: emailKey,
});

export const registerLimiter = limiter({
  windowMs: ONE_HOUR,
  limit: 20,
  message: "Too many registration attempts from this network. Please try again later.",
  prefix: "register",
});

export const geocodingLimiter = limiter({
  windowMs: FIFTEEN_MINUTES,
  limit: 60,
  message: "Too many location lookups. Please try again later.",
  prefix: "geocoding",
});

export const orderCreationLimiter = limiter({
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  message: "Too many orders in a short time. Please try again later.",
  prefix: "order-create",
  keyGenerator: userKey,
});

export const paymentAttemptLimiter = limiter({
  windowMs: FIFTEEN_MINUTES,
  limit: 20,
  message: "Too many payment attempts. Please try again later.",
  prefix: "payment",
  keyGenerator: userKey,
});
