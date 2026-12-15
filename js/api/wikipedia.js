// Wikipedia REST API: a short summary for a place's expanded "wall label".

import { fetchJSON, DAY } from "./http.js";

export async function summary(title) {
  const slug = encodeURIComponent(title.replace(/ /g, "_"));
  const json = await fetchJSON(`https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`, {
    source: "Wikipedia",
    cacheKey: `wikipedia:${title}`,
    cacheMs: 7 * DAY,
  });
  return {
    extract: json.extract ?? "",
    url: json.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${slug}`,
    image: json.thumbnail?.source ?? null,
  };
}
