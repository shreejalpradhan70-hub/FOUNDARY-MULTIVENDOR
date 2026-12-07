const NOMINATIM_BASE_URL = "https://nominatim.openstreetmap.org";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const MIN_REQUEST_INTERVAL_MS = 1000;
const UPSTREAM_BLOCK_MS = 60 * 1000;

const responseCache = new Map();
let nextUpstreamRequestAt = 0;
let upstreamBlockedUntil = 0;
let upstreamQueue = Promise.resolve();

function getCachedResponse(url) {
  const cached = responseCache.get(url);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    responseCache.delete(url);
    return null;
  }
  return cached.data;
}

function cacheResponse(url, data) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(url, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

async function fetchNominatim(url) {
  const cached = getCachedResponse(url);
  if (cached !== null) return cached;

  const request = upstreamQueue.then(async () => {
    const queuedCache = getCachedResponse(url);
    if (queuedCache !== null) return queuedCache;

    if (upstreamBlockedUntil > Date.now()) {
      const error = new Error("Location service is temporarily unavailable");
      error.statusCode = 503;
      error.retryAfter = Math.ceil((upstreamBlockedUntil - Date.now()) / 1000);
      throw error;
    }

    const waitMs = Math.max(0, nextUpstreamRequestAt - Date.now());
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    nextUpstreamRequestAt = Date.now() + MIN_REQUEST_INTERVAL_MS;

    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent":
          "FoundryEcommerce/1.0 (+https://github.com/shreejalpradhan70-hub/FOUNDARY-MULTIVENDOR)",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const error = new Error("Location service request failed");
      error.statusCode =
        response.status === 429 || response.status === 629 ? 503 : 502;
      if (error.statusCode === 503) {
        upstreamBlockedUntil = Date.now() + UPSTREAM_BLOCK_MS;
        error.retryAfter = Math.ceil(UPSTREAM_BLOCK_MS / 1000);
      }
      throw error;
    }

    const data = await response.json();
    cacheResponse(url, data);
    return data;
  });

  upstreamQueue = request.then(
    () => undefined,
    () => undefined
  );
  return request;
}

function respondWithGeocodingError(res, error) {
  if (error.retryAfter) res.set("Retry-After", String(error.retryAfter));
  res.status(error.statusCode || 502).json({
    message: error.message || "Location lookup failed",
  });
}

export const lookupAddress = async (query, limit = 1) => {
  const normalizedQuery = typeof query === "string" ? query.trim() : "";
  if (normalizedQuery.length < 2 || normalizedQuery.length > 200) {
    const error = new Error("Address must be between 2 and 200 characters");
    error.statusCode = 400;
    throw error;
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) {
    const error = new Error("Location lookup limit must be between 1 and 10");
    error.statusCode = 400;
    throw error;
  }

  const url = new URL("/search", NOMINATIM_BASE_URL);
  url.search = new URLSearchParams({
    q: normalizedQuery,
    format: "json",
    addressdetails: "1",
    limit: String(limit),
    countrycodes: "np",
  }).toString();
  return fetchNominatim(url);
};

export const searchLocations = async (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const requestedLimit = Number(req.query.limit ?? 6);

  if (query.length < 2 || query.length > 200) {
    return res.status(400).json({
      message: "Search query must be between 2 and 200 characters",
    });
  }
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 10) {
    return res.status(400).json({ message: "Search limit must be between 1 and 10" });
  }

  try {
    const data = await lookupAddress(query, requestedLimit);
    res.set("Cache-Control", "public, max-age=86400");
    res.json(data);
  } catch (error) {
    respondWithGeocodingError(res, error);
  }
};

export const reverseGeocode = async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);

  if (
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    !Number.isFinite(lon) ||
    lon < -180 ||
    lon > 180
  ) {
    return res.status(400).json({ message: "Valid latitude and longitude are required" });
  }

  const url = new URL("/reverse", NOMINATIM_BASE_URL);
  url.search = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    format: "json",
    addressdetails: "1",
  }).toString();

  try {
    const data = await fetchNominatim(url);
    res.set("Cache-Control", "public, max-age=86400");
    res.json(data);
  } catch (error) {
    respondWithGeocodingError(res, error);
  }
};
