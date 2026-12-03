import assert from "node:assert/strict";
import test from "node:test";
import {
  getAllowedOrigins,
  isTrustedVercelPreviewOrigin,
} from "./trustedOrigins.js";

test("configured origins include normalized client and additional origins", () => {
  const originalClientUrl = process.env.CLIENT_URL;
  const originalAdditionalOrigins = process.env.ADDITIONAL_ALLOWED_ORIGINS;
  process.env.CLIENT_URL = " https://shop.example.com/ ";
  process.env.ADDITIONAL_ALLOWED_ORIGINS =
    "https://admin.example.com/, https://preview.example.com";

  try {
    const allowedOrigins = getAllowedOrigins();
    assert.ok(allowedOrigins.includes("https://shop.example.com"));
    assert.ok(allowedOrigins.includes("https://admin.example.com"));
    assert.ok(allowedOrigins.includes("https://preview.example.com"));
  } finally {
    if (originalClientUrl === undefined) delete process.env.CLIENT_URL;
    else process.env.CLIENT_URL = originalClientUrl;
    if (originalAdditionalOrigins === undefined) {
      delete process.env.ADDITIONAL_ALLOWED_ORIGINS;
    } else {
      process.env.ADDITIONAL_ALLOWED_ORIGINS = originalAdditionalOrigins;
    }
  }
});

test("Vercel preview origin matching remains limited to configured project names", () => {
  assert.equal(
    isTrustedVercelPreviewOrigin("https://foundry-ruby-git-main.vercel.app"),
    true
  );
  assert.equal(
    isTrustedVercelPreviewOrigin("https://unrelated-project.vercel.app"),
    false
  );
});
