import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import express from "express";
import { loginAccountLimiter } from "./rateLimiters.js";

let server;

const startLoginServer = async () => {
  const app = express();
  app.use(express.json());
  app.post("/login", loginAccountLimiter, (req, res) =>
    res.status(req.body.password === "correct" ? 200 : 401).end()
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  return `http://127.0.0.1:${server.address().port}/login`;
};

afterEach(async () => {
  if (!server) return;
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  );
  server = undefined;
});

test("login account limiter blocks repeated failures but does not count successes", async () => {
  const url = await startLoginServer();
  const attempt = (password) =>
    fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "customer@example.test", password }),
    });

  for (let i = 0; i < 12; i += 1) {
    assert.equal((await attempt("wrong")).status, 401);
  }
  assert.equal((await attempt("wrong")).status, 429);

  const otherAccountUrl = url;
  for (let i = 0; i < 11; i += 1) {
    assert.equal((await fetch(otherAccountUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "another-customer@example.test",
        password: "wrong",
      }),
    })).status, 401);
  }
  assert.equal(
    (await fetch(otherAccountUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "another-customer@example.test",
        password: "correct",
      }),
    })).status,
    200
  );
  assert.equal(
    (await fetch(otherAccountUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "another-customer@example.test",
        password: "wrong",
      }),
    })).status,
    401
  );
  assert.equal(
    (await fetch(otherAccountUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "another-customer@example.test",
        password: "wrong",
      }),
    })).status,
    429
  );
});
