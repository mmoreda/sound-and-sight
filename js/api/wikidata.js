// Wikidata Query Service: museums, galleries and science centers near a
// point, with their types, a photo, an official site, the English Wikipedia
// article, and a sitelink count (how many Wikipedias cover it = how famous).

import { fetchJSON, DAY } from "./http.js";

const ENDPOINT = "https://query.wikidata.org/sparql";

// Anything that is a kind of museum (Q33506) or art gallery (Q1007870).
// A UNION of two subclass walks with DISTINCT runs in ~3-5s uncached; a
// VALUES list of roots was 3x slower.
function buildQuery(lat, lon, km) {
  return `
SELECT DISTINCT ?place ?placeLabel ?placeDescription ?typeLabel ?dist ?image ?site ?links ?wp ?loc WHERE {
  SERVICE wikibase:around {
    ?place wdt:P625 ?loc .
    bd:serviceParam wikibase:center "Point(${lon} ${lat})"^^geo:wktLiteral .
    bd:serviceParam wikibase:radius "${km}" .
    bd:serviceParam wikibase:distance ?dist .
  }
  ?place wdt:P31 ?type .
  { ?type wdt:P279* wd:Q33506 } UNION { ?type wdt:P279* wd:Q1007870 }
  FILTER NOT EXISTS { ?place wdt:P576 ?dissolved }
  FILTER NOT EXISTS { ?place wdt:P3999 ?closed }
  OPTIONAL { ?place wdt:P18 ?image }
  OPTIONAL { ?place wdt:P856 ?site }
  OPTIONAL { ?place wikibase:sitelinks ?links }
  OPTIONAL { ?article schema:about ?place ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?wp }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" . }
}
LIMIT 1500`;
}

const parsePoint = (wkt) => {
  const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(wkt ?? "");
  return m ? { lon: Number(m[1]), lat: Number(m[2]) } : null;
};

/** Commons file URL -> a resized thumbnail via Special:FilePath. */
const commonsThumb = (fileUrl, width = 640) =>
  fileUrl
    ? `${fileUrl.replace(/^http:/, "https:")}?width=${width}`
    : null;

export async function museumsNear(lat, lon, km = 25) {
  const query = buildQuery(lat.toFixed(4), lon.toFixed(4), km);
  const url = `${ENDPOINT}?format=json&query=${encodeURIComponent(query)}`;
  const json = await fetchJSON(url, {
    source: "Wikidata",
    timeoutMs: 30000,
    cacheKey: `wikidata:museums:${lat.toFixed(2)},${lon.toFixed(2)},${km}`,
    cacheMs: 3 * DAY,
    init: { headers: { Accept: "application/sparql-results+json" } },
  });

  // One row per (place, type); fold them into one record per place.
  const places = new Map();
  for (const row of json.results.bindings) {
    const id = row.place.value.split("/").pop();
    const name = row.placeLabel?.value;
    if (!name || /^Q\d+$/.test(name)) continue; // no English label
    let place = places.get(id);
    if (!place) {
      place = {
        id: `wd:${id}`,
        wikidata: id,
        name,
        description: row.placeDescription?.value ?? "",
        types: new Set(),
        distanceKm: Number(row.dist.value),
        image: commonsThumb(row.image?.value),
        website: row.site?.value ?? null,
        wikipedia: row.wp?.value ?? null,
        sitelinks: Number(row.links?.value ?? 0),
        location: parsePoint(row.loc?.value),
        fee: null,
        source: "wikidata",
      };
      places.set(id, place);
    }
    if (row.typeLabel?.value) place.types.add(row.typeLabel.value);
  }
  return [...places.values()].map((p) => ({ ...p, types: [...p.types] }));
}
