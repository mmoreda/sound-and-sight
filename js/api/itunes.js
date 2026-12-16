// iTunes Search API: a backup source for 30-second previews when a Deezer
// preview won't play. No key, and it sends CORS headers.

import { fetchJSON, DAY } from "./http.js";

export async function previewFor(artist) {
  const url = `https://itunes.apple.com/search?media=music&entity=song&limit=5&term=${encodeURIComponent(artist)}`;
  const json = await fetchJSON(url, {
    source: "iTunes",
    timeoutMs: 10000,
    cacheKey: `itunes:${artist.toLowerCase()}`,
    cacheMs: DAY,
  });
  const lower = artist.toLowerCase();
  const track =
    json.results?.find((t) => t.previewUrl && t.artistName?.toLowerCase() === lower) ??
    json.results?.find((t) => t.previewUrl);
  return track ? { title: track.trackName, preview: track.previewUrl, link: track.trackViewUrl } : null;
}
