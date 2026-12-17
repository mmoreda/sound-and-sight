// OpenStreetMap Nominatim: turn a typed city into coordinates, or browser
// coordinates into a city name. Light use only, per their usage policy.

import { fetchJSON, DAY } from "./http.js";

const BASE = "https://nominatim.openstreetmap.org";

function cityName(address = {}, fallback = "") {
  const city =
    address.city ?? address.town ?? address.village ?? address.hamlet ?? address.county;
  const region = address.state ?? address.country;
  return [city, region].filter(Boolean).join(", ") || fallback;
}

export async function searchCity(text) {
  const url = `${BASE}/search?format=jsonv2&addressdetails=1&limit=5&featureType=settlement&q=${encodeURIComponent(text)}`;
  const results = await fetchJSON(url, {
    source: "the place search",
    cacheKey: `geocode:${text.toLowerCase()}`,
    cacheMs: 30 * DAY,
  });
  return results.map((r) => ({
    city: cityName(r.address, r.display_name.split(",").slice(0, 2).join(",")),
    label: r.display_name,
    lat: Number(r.lat),
    lon: Number(r.lon),
  }));
}

/** A named place (e.g. a venue) within about 50 km of `near`, or null. */
export async function findPlace(name, near) {
  const box = [near.lon - 0.5, near.lat + 0.5, near.lon + 0.5, near.lat - 0.5].map((n) => n.toFixed(3)).join(",");
  const url = `${BASE}/search?format=jsonv2&limit=1&bounded=1&viewbox=${box}&q=${encodeURIComponent(name)}`;
  const [hit] = await fetchJSON(url, {
    source: "the place search",
    cacheKey: `place:${name.toLowerCase()}@${near.lat.toFixed(2)},${near.lon.toFixed(2)}`,
    cacheMs: 30 * DAY,
  });
  return hit ? { lat: Number(hit.lat), lon: Number(hit.lon) } : null;
}

export async function reverse(lat, lon) {
  const url = `${BASE}/reverse?format=jsonv2&zoom=10&lat=${lat}&lon=${lon}`;
  const r = await fetchJSON(url, { source: "the place search" });
  return { city: cityName(r.address, "Your location"), lat, lon };
}

/** Browser geolocation as a promise, with friendly errors. */
export function locateMe() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("This browser can't share its location. Type a city instead."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) =>
        reject(
          new Error(
            err.code === err.PERMISSION_DENIED
              ? "Location is blocked. Type a city instead."
              : "Couldn't find your location. Type a city instead."
          )
        ),
      { timeout: 10000, maximumAge: 10 * 60 * 1000 }
    );
  });
}
