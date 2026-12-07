import assert from "node:assert/strict";
import test from "node:test";
import {
  reverseGeocode,
  searchLocations,
} from "./geocodingController.js";

function createResponse() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      this.statusCode ??= 200;
      return this;
    },
  };
}

test("location search validates queries before calling the provider", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    assert.fail("Invalid search queries must not call the location provider");
  };

  try {
    const response = createResponse();
    await searchLocations({ query: { q: " " } }, response);

    assert.equal(response.statusCode, 400);
    assert.match(response.body.message, /between 2 and 200 characters/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("location search uses the server-side Nominatim endpoint and app identity", async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl;
  let requestHeaders;
  globalThis.fetch = async (url, options) => {
    requestUrl = new URL(url);
    requestHeaders = options.headers;
    return {
      ok: true,
      json: async () => [{ place_id: 1, lat: "27.7", lon: "85.3" }],
    };
  };

  try {
    const response = createResponse();
    await searchLocations(
      { query: { q: "unique proxy test place", limit: "4" } },
      response
    );

    assert.equal(response.statusCode, 200);
    assert.equal(requestUrl.hostname, "nominatim.openstreetmap.org");
    assert.equal(requestUrl.pathname, "/search");
    assert.equal(requestUrl.searchParams.get("q"), "unique proxy test place");
    assert.equal(requestUrl.searchParams.get("limit"), "4");
    assert.match(requestHeaders["User-Agent"], /^FoundryEcommerce\/1\.0/);
    assert.equal(response.body[0].place_id, 1);
    assert.equal(response.headers["Cache-Control"], "public, max-age=86400");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("reverse geocoding rejects coordinates outside valid ranges", async () => {
  const response = createResponse();
  await reverseGeocode({ query: { lat: "91", lon: "0" } }, response);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /Valid latitude and longitude/);
});
