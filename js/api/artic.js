// Art Institute of Chicago public API: https://api.artic.edu/docs/
// No key needed. Images come from their IIIF image server. Their CDN
// occasionally blocks a browser, so the quiz works from a bundled copy too.

import { fetchJSON, DAY } from "./http.js";

const FIELDS = "id,title,artist_title,date_display,image_id,thumbnail,medium_display";

export const articImage = (imageId, width = 600) =>
  `https://www.artic.edu/iiif/2/${imageId}/full/${width},/0/default.jpg`;

export const articPage = (id) => `https://www.artic.edu/artworks/${id}`;

const localImage = (id) => `assets/quiz/${id}.jpg`;

function normalize(json, ids, { offline }) {
  const byId = new Map(json.data.map((a) => [a.id, a]));
  return ids
    .map((id) => byId.get(id))
    .filter((a) => a?.image_id)
    .map((a) => ({
      id: a.id,
      title: a.title,
      artist: a.artist_title ?? "Unknown maker",
      date: a.date_display ?? "",
      medium: a.medium_display ?? "",
      alt: a.thumbnail?.alt_text || a.title,
      image: offline ? localImage(a.id) : articImage(a.image_id),
      fallbackImage: localImage(a.id),
      url: articPage(a.id),
    }));
}

/**
 * Fetch the quiz artworks by id, in the order given. Falls back to the
 * bundled snapshot if the live API can't be reached.
 */
export async function getArtworks(ids) {
  const url = `https://api.artic.edu/api/v1/artworks?ids=${ids.join(",")}&fields=${FIELDS}`;
  try {
    const json = await fetchJSON(url, {
      source: "the Art Institute of Chicago",
      timeoutMs: 8000,
      cacheKey: `artic:${ids.join(",")}`,
      cacheMs: 7 * DAY,
    });
    return { items: normalize(json, ids, { offline: false }), offline: false };
  } catch (liveError) {
    try {
      const json = await fetchJSON("data/quiz-artworks.json", { source: "the saved collection" });
      return { items: normalize(json, ids, { offline: true }), offline: true };
    } catch {
      throw liveError;
    }
  }
}
