// Gather places near home. Wikidata is the main source and answers in a few
// seconds; OpenStreetMap adds small galleries and entry fees but its public
// servers can be slow, so it's merged in afterwards instead of blocking.

import { museumsNear } from "../api/wikidata.js";
import { galleriesNear } from "../api/overpass.js";
import { classify } from "./classify.js";

export const SEARCH_KM = 25;

export function distanceKm(a, b) {
  if (!a || !b) return null;
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const normName = (s) =>
  s
    .toLowerCase()
    .replace(/^the /, "")
    .replace(/saint/g, "st")
    .replace(/[^a-z0-9]/g, "");

const withKinds = (p) => ({ ...p, ...classify(p) });

/** Merge OSM results into Wikidata places. Returns a new array. */
export function mergeOsm(places, osmPlaces, home) {
  const merged = places.map((p) => ({ ...p }));
  const byWikidata = new Map(merged.map((p) => [p.wikidata, p]));
  const byName = new Map(merged.map((p) => [normName(p.name), p]));

  for (const o of osmPlaces) {
    const match = (o.wikidata && byWikidata.get(o.wikidata)) || byName.get(normName(o.name));
    if (match) {
      match.fee ??= o.fee;
      match.hours ??= o.hours;
      match.website ??= o.website;
      match.osm = o.osm;
      continue;
    }
    const d = distanceKm(home, o.location);
    if (d != null && d <= SEARCH_KM) {
      const place = withKinds({ ...o, distanceKm: d });
      merged.push(place);
      byName.set(normName(o.name), place);
    }
  }
  return merged;
}

// Requests are remembered per location for the life of the page.
const memo = new Map();

function remember(key, make) {
  if (!memo.has(key)) {
    const job = make().catch((err) => {
      memo.delete(key); // allow a retry
      throw err;
    });
    memo.set(key, job);
  }
  return memo.get(key);
}

const keyOf = (home) => `${home.lat.toFixed(3)},${home.lon.toFixed(3)}`;

/** Museums from Wikidata, classified. Rejects if Wikidata is unreachable. */
export function loadPlaces(home) {
  return remember(`wd:${keyOf(home)}`, async () =>
    (await museumsNear(home.lat, home.lon, SEARCH_KM)).map(withKinds)
  );
}

/** Extra galleries and fees from OpenStreetMap. Rejects if all mirrors fail. */
export function loadOsm(home) {
  return remember(`osm:${keyOf(home)}`, () => galleriesNear(home.lat, home.lon, SEARCH_KM));
}
