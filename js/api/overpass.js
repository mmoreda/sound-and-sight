// OpenStreetMap Overpass API: picks up the small galleries and art centers
// Wikidata doesn't know about, plus entry-fee tags. Public servers get busy,
// so we try a few mirrors and treat failure as "no extra places".

import { fetchJSON, DAY } from "./http.js";

const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

function buildQuery(lat, lon, meters) {
  const around = `(around:${meters},${lat},${lon})`;
  return `[out:json][timeout:20];
(
  nwr["tourism"="museum"]${around};
  nwr["tourism"="gallery"]${around};
  nwr["amenity"="arts_centre"]${around};
);
out center tags 200;`;
}

/** Run an Overpass query against each mirror in turn; returns the elements. */
export async function runOverpass(query, cacheKey) {
  let lastError;
  for (const endpoint of ENDPOINTS) {
    try {
      const json = await fetchJSON(endpoint, {
        source: "OpenStreetMap",
        timeoutMs: 12000,
        cacheKey,
        cacheMs: 3 * DAY,
        init: {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: `data=${encodeURIComponent(query)}`,
        },
      });
      return json.elements ?? [];
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

export async function galleriesNear(lat, lon, km = 25) {
  const query = buildQuery(lat.toFixed(4), lon.toFixed(4), Math.round(km * 1000));
  const elements = await runOverpass(query, `overpass:${lat.toFixed(2)},${lon.toFixed(2)},${km}`);
  return elements
    .filter((el) => el.tags?.name)
    .map((el) => {
      const t = el.tags;
      const lat2 = el.lat ?? el.center?.lat;
      const lon2 = el.lon ?? el.center?.lon;
      return {
        id: `osm:${el.type}/${el.id}`,
        osm: `${el.type}/${el.id}`,
        wikidata: t.wikidata ?? null,
        name: t.name,
        description: t.description ?? "",
        types: [t.museum ? `${t.museum} museum` : t.tourism === "gallery" ? "art gallery" : t.amenity === "arts_centre" ? "arts centre" : "museum"],
        location: lat2 != null ? { lat: lat2, lon: lon2 } : null,
        image: null,
        website: t.website ?? t["contact:website"] ?? null,
        wikipedia: t.wikipedia?.startsWith("en:") ? t.wikipedia.slice(3) : null,
        sitelinks: 0,
        fee: t.fee === "no" ? false : t.fee === "yes" ? true : null,
        hours: t.opening_hours ?? null,
        source: "osm",
      };
    });
}
