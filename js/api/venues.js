// Live-music rooms near a point. Wikidata answers reliably and knows the big
// halls (with capacities); OpenStreetMap knows the clubs and bars but its
// public servers are often busy, so it's merged in when it shows up.

import { fetchJSON, DAY } from "./http.js";
import { runOverpass } from "./overpass.js";

const WIKIDATA = "https://query.wikidata.org/sparql";

// Direct instance-of types. A subclass walk here drags in every sports field.
const TYPES = {
  Q8719053: "music venue",
  Q1060829: "concert hall",
  Q622425: "nightclub",
  Q24354: "theater",
  Q153562: "opera house",
  Q641226: "arena",
  Q57660343: "performing arts building",
};

function wikidataQuery(lat, lon, km) {
  return `
SELECT DISTINCT ?v ?vLabel ?type ?dist ?cap ?image ?site ?wp ?loc WHERE {
  SERVICE wikibase:around {
    ?v wdt:P625 ?loc .
    bd:serviceParam wikibase:center "Point(${lon} ${lat})"^^geo:wktLiteral .
    bd:serviceParam wikibase:radius "${km}" .
    bd:serviceParam wikibase:distance ?dist .
  }
  VALUES ?type { ${Object.keys(TYPES).map((q) => `wd:${q}`).join(" ")} }
  ?v wdt:P31 ?type .
  FILTER NOT EXISTS { ?v wdt:P576 [] }
  FILTER NOT EXISTS { ?v wdt:P3999 [] }
  OPTIONAL { ?v wdt:P1083 ?cap }
  OPTIONAL { ?v wdt:P18 ?image }
  OPTIONAL { ?v wdt:P856 ?site }
  OPTIONAL { ?article schema:about ?v ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?wp }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" . }
}
LIMIT 400`;
}

const parsePoint = (wkt) => {
  const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(wkt ?? "");
  return m ? { lon: Number(m[1]), lat: Number(m[2]) } : null;
};

export async function venuesFromWikidata(lat, lon, km) {
  const query = wikidataQuery(lat.toFixed(4), lon.toFixed(4), km);
  const json = await fetchJSON(`${WIKIDATA}?format=json&query=${encodeURIComponent(query)}`, {
    source: "Wikidata",
    timeoutMs: 25000,
    cacheKey: `wikidata:venues:${lat.toFixed(2)},${lon.toFixed(2)},${km}`,
    cacheMs: 3 * DAY,
    init: { headers: { Accept: "application/sparql-results+json" } },
  });

  const venues = new Map();
  for (const row of json.results.bindings) {
    const qid = row.v.value.split("/").pop();
    const name = row.vLabel?.value;
    if (!name || /^Q\d+$/.test(name)) continue;
    let v = venues.get(qid);
    if (!v) {
      v = {
        id: `wd:${qid}`,
        name,
        types: new Set(),
        capacity: null,
        distanceKm: Number(row.dist.value),
        location: parsePoint(row.loc?.value),
        image: row.image ? `${row.image.value.replace(/^http:/, "https:")}?width=480` : null,
        website: row.site?.value ?? null,
        wikipedia: row.wp?.value ?? null,
        source: "wikidata",
      };
      venues.set(qid, v);
    }
    v.types.add(TYPES[row.type.value.split("/").pop()]);
    const cap = Number(row.cap?.value);
    if (cap && (!v.capacity || cap > v.capacity)) v.capacity = cap;
  }
  return [...venues.values()].map((v) => ({ ...v, types: [...v.types] }));
}

export async function venuesFromOsm(lat, lon, km) {
  const around = `(around:${Math.round(km * 1000)},${lat.toFixed(4)},${lon.toFixed(4)})`;
  const query = `[out:json][timeout:20];
(
  nwr["amenity"~"^(music_venue|nightclub|concert_hall)$"]["name"]${around};
  nwr["amenity"="theatre"]["name"]${around};
  nwr["live_music"="yes"]["name"]${around};
);
out center tags 300;`;
  const elements = await runOverpass(query, `overpass:venues:${lat.toFixed(2)},${lon.toFixed(2)},${km}`);
  return elements
    .filter((el) => el.tags?.name)
    .map((el) => {
      const t = el.tags;
      const type =
        t.amenity === "music_venue" ? "music venue"
        : t.amenity === "nightclub" ? "nightclub"
        : t.amenity === "concert_hall" || t["theatre:type"] === "concert_hall" ? "concert hall"
        : t.amenity === "theatre" ? "theater"
        : "bar with live music";
      return {
        id: `osm:${el.type}/${el.id}`,
        name: t.name,
        types: [type],
        capacity: Number(t.capacity) || null,
        distanceKm: null,
        location: { lat: el.lat ?? el.center?.lat, lon: el.lon ?? el.center?.lon },
        image: null,
        website: t.website ?? t["contact:website"] ?? null,
        wikipedia: t.wikipedia?.startsWith("en:") ? t.wikipedia.slice(3) : null,
        source: "osm",
      };
    });
}
