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
