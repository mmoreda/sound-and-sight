// Deezer's public API: artist search, related artists, top tracks with
// 30-second previews, and album genres. No key needed. Deezer doesn't send
// CORS headers, so we use its JSONP mode (output=jsonp) through a <script> tag.
// Requests go through a small queue because Deezer allows ~50 per 5 seconds.

import { ApiError, readCache, writeCache, DAY, HOUR } from "./http.js";

const BASE = "https://api.deezer.com";
const SOURCE = "Deezer";
let counter = 0;

function jsonp(path, { timeoutMs = 10000 } = {}) {
  return new Promise((resolve, reject) => {
    const name = `__deezer${Date.now().toString(36)}${(counter += 1)}`;
    const script = document.createElement("script");
    const sep = path.includes("?") ? "&" : "?";
    let done = false;

    const cleanup = () => {
      done = true;
      clearTimeout(timer);
      delete window[name];
      script.remove();
    };
    const timer = setTimeout(() => {
      if (done) return;
      cleanup();
      // Late answers still call the callback; give them somewhere harmless to land.
      window[name] = () => delete window[name];
      reject(new ApiError(`${SOURCE} took too long to answer.`, { source: SOURCE }));
    }, timeoutMs);

    window[name] = (data) => {
      if (done) return;
      cleanup();
      if (data?.error) {
        reject(new ApiError(`${SOURCE}: ${data.error.message ?? "request refused"}.`, { source: SOURCE, status: data.error.code ?? 0 }));
      } else {
        resolve(data);
      }
    };
    script.src = `${BASE}${path}${sep}output=jsonp&callback=${name}`;
    script.onerror = () => {
      if (done) return;
      cleanup();
      reject(new ApiError(`Couldn't reach ${SOURCE}.`, { source: SOURCE }));
    };
    document.head.append(script);
  });
}

// ---- Rate-limited queue ----
const MAX_ACTIVE = 4;
const GAP_MS = 120;
const queue = [];
let active = 0;
let lastStart = 0;

function pump() {
  if (!queue.length || active >= MAX_ACTIVE) return;
  const wait = Math.max(0, lastStart + GAP_MS - Date.now());
  if (wait) {
    setTimeout(pump, wait);
    return;
  }
  const job = queue.shift();
  active += 1;
  lastStart = Date.now();
  jsonp(job.path)
    .then(job.resolve, job.reject)
    .finally(() => {
      active -= 1;
      pump();
    });
  pump();
}

/** Queued, cached Deezer request. Quota errors (code 4) are retried once. */
async function call(path, { cacheMs = 0, retry = true } = {}) {
  const cacheKey = `deezer:${path}`;
  if (cacheMs) {
    const cached = readCache(cacheKey, cacheMs);
    if (cached) return cached;
  }
  try {
    const data = await new Promise((resolve, reject) => {
      queue.push({ path, resolve, reject });
      pump();
    });
    if (cacheMs) writeCache(cacheKey, data);
    return data;
  } catch (err) {
    if (retry && err.status === 4) {
      await new Promise((r) => setTimeout(r, 1500));
      return call(path, { cacheMs, retry: false });
    }
    throw err;
  }
}

const slim = (a) => ({
  id: a.id,
  name: a.name,
  picture: a.picture_medium ?? a.picture ?? null,
  pictureBig: a.picture_big ?? a.picture_medium ?? null,
  fans: a.nb_fan ?? 0,
  link: a.link ?? `https://www.deezer.com/artist/${a.id}`,
});

const norm = (s) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "");

/** Up to `limit` artists matching a name, best first. */
export async function searchArtists(q, limit = 6) {
  const data = await call(`/search/artist?q=${encodeURIComponent(q)}&limit=${limit}`, { cacheMs: DAY });
  return (data.data ?? []).map(slim);
}

/** The Deezer artist for a name we already have, or null. */
export async function findArtist(name) {
  const results = await call(`/search/artist?q=${encodeURIComponent(name)}&limit=5`, { cacheMs: 30 * DAY });
  const list = results.data ?? [];
  const exact = list.find((a) => norm(a.name) === norm(name));
  const pick = exact ?? list[0];
  return pick ? slim(pick) : null;
}

export async function relatedArtists(id, limit = 25) {
  const data = await call(`/artist/${id}/related?limit=${limit}`, { cacheMs: 7 * DAY });
  return (data.data ?? []).map(slim);
}

/** Top tracks with preview URLs. Preview links are signed and expire, so keep the cache short. */
export async function topTracks(id, limit = 3, { fresh = false } = {}) {
  const data = await call(`/artist/${id}/top?limit=${limit}`, { cacheMs: fresh ? 0 : 30 * 60 * 1000 });
  return (data.data ?? [])
    .filter((t) => t.preview)
    .map((t) => ({
      id: t.id,
      title: t.title_short ?? t.title,
      preview: t.preview,
      albumId: t.album?.id ?? null,
      album: t.album?.title ?? "",
      cover: t.album?.cover_medium ?? null,
      link: t.link,
    }));
}

/** Genre names for an album, e.g. ["Alternative", "Indie Rock"]. */
export async function albumGenres(albumId) {
  const data = await call(`/album/${albumId}`, { cacheMs: 30 * DAY });
  return (data.genres?.data ?? []).map((g) => g.name);
}

export { HOUR };
