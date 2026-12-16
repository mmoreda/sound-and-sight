// "Where to go": live-music rooms near home, sized up and scored against the
// rooms you said you like and the rooms on your stub wall.

import { venuesFromWikidata, venuesFromOsm } from "../api/venues.js";
import { VENUE_SIZES } from "../taxonomy.js";
import { stars, plural } from "../ui.js";

const KM_PER_MI = 1.609;

const norm = (s) =>
  s.toLowerCase().normalize("NFKD").replace(/^the\s+/, "").replace(/[^\p{L}\p{N}]+/gu, "");

export function distanceKm(a, b) {
  if (!a || !b) return null;
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** basement / club / theater / arena, from capacity if known, else from the kind of building. */
export function sizeOf(venue) {
  const cap = venue.capacity;
  if (cap) {
    if (cap < 350) return "basement";
    if (cap < 1500) return "club";
    if (cap < 6000) return "theater";
    return "arena";
  }
  const t = venue.types.join(" ");
  if (/arena/.test(t)) return "arena";
  if (/bar with live music/.test(t)) return "basement";
  if (/nightclub|music venue/.test(t)) return "club";
  return "theater";
}

export const loadWikidataVenues = (home, radiusMi) =>
  venuesFromWikidata(home.lat, home.lon, Math.round(radiusMi * KM_PER_MI));

export const loadOsmVenues = (home, radiusMi) =>
  venuesFromOsm(home.lat, home.lon, Math.round(radiusMi * KM_PER_MI));

/** Merge OSM rooms into the Wikidata list, skipping names we already have. */
export function mergeVenues(base, extra, home) {
  const seen = new Map(base.map((v) => [norm(v.name), v]));
  const out = [...base];
  for (const v of extra) {
    const match = seen.get(norm(v.name));
    if (match) {
      match.website ??= v.website;
      match.capacity ??= v.capacity;
      continue;
    }
    const withDistance = { ...v, distanceKm: distanceKm(home, v.location) };
    seen.set(norm(v.name), withDistance);
    out.push(withDistance);
  }
  return out;
}

/** Your own history, per venue name. */
export function venueHistory(log) {
  const map = new Map();
  for (const show of log) {
    if (!show.venue) continue;
    const k = norm(show.venue);
    const h = map.get(k) ?? { name: show.venue, shows: [], size: show.venueSize };
    h.shows.push(show);
    map.set(k, h);
  }
  for (const h of map.values()) {
    h.avg = h.shows.reduce((sum, s) => sum + s.rating, 0) / h.shows.length;
    h.last = h.shows.map((s) => s.date).sort().at(-1);
  }
  return map;
}

export function rankVenues(venues, profile) {
  const q = profile.sound.quiz;
  const history = venueHistory(profile.sound.log);
  const radiusKm = q.radiusMi * KM_PER_MI;

  const scored = venues.map((v) => {
    const h = history.get(norm(v.name)) ?? null;
    const size = h?.size ?? sizeOf(v);
    const reasons = [];
    let score = 0;

    if (q.venueSizes.includes(size)) {
      score += 40;
      reasons.push(`${VENUE_SIZES[size]}-sized, the kind of room you asked for`);
    } else {
      score += 10;
    }

    if (h) {
      if (h.avg >= 4) {
        // Loved rooms rise, more so the more often you go back.
        score += 25 + Math.min(10, (h.shows.length - 1) * 5);
        reasons.push(`You've been ${plural(h.shows.length, "time")}, averaging ${stars(Math.round(h.avg))}`);
      } else if (h.avg <= 2.5) {
        score -= 15;
        reasons.push(`Your shows here averaged ${stars(Math.round(h.avg))}`);
      } else {
        score += 10;
        reasons.push(`You've been ${plural(h.shows.length, "time")}`);
      }
    } else {
      // Adventurous people get a bigger nudge toward rooms they haven't tried.
      score += 8 + q.adventurous * 10;
    }

    if (v.distanceKm != null) {
      score += 20 * Math.max(0, 1 - v.distanceKm / radiusKm);
      if (v.distanceKm < 3) reasons.push("Close to home");
    } else {
      score += 12; // a room on your own stub wall is local enough
    }

    if (v.capacity) reasons.push(`Holds about ${v.capacity.toLocaleString("en-US")}`);

    return { venue: v, size, history: h, reasons, score: Math.max(1, Math.min(99, Math.round(score))) };
  });

  return scored.sort((a, b) => b.score - a.score);
}

/** Rooms from your log that the map sources don't know about. */
export function unlistedRooms(venues, profile) {
  const known = new Set(venues.map((v) => norm(v.name)));
  return [...venueHistory(profile.sound.log).values()].filter((h) => !known.has(norm(h.name)));
}
