// "Make a night of it": pair a music venue with a museum or gallery close
// enough to walk from, ranked by the Sight taste card. This is where the two
// halves of the site meet.

import { loadPlaces, distanceKm } from "../sight/places.js";
import { scorePlace, fameOf } from "../sight/score.js";
import { KIND_LABEL } from "../sight/classify.js";
import { findPlace } from "../api/geocode.js";

const KM_PER_MI = 1.609;
const WALK_KM = 2.4; // about a 30-minute walk
const RIDE_KM = 7;

/** Walking minutes, allowing for streets not being straight lines. */
export const walkMinutes = (km) => Math.max(1, Math.round(((km * 1.3) / 4.8) * 60));
export const milesText = (km) => `${(km / KM_PER_MI).toFixed(1)} mi`;

/**
 * Plan a night around `venue`. Resolves to { location, stops, ride } where
 * stops are ranked { place, km, score, reasons } and ride is true when
 * nothing is walkable and the stops need a short ride.
 */
export async function planNight(venue, profile) {
  const location = venue.location ?? (await findPlace(venue.name, profile.home));
  if (!location) {
    throw new Error(`Couldn't find ${venue.name} on the map.`);
  }

  const places = await loadPlaces(profile.home);
  const quiz = profile.sight.quiz;

  const nearby = places
    .filter((p) => p.location)
    .map((p) => ({ place: p, km: distanceKm(location, p.location) }))
    .filter((x) => x.km <= RIDE_KM);

  let pool = nearby.filter((x) => x.km <= WALK_KM);
  const ride = pool.length === 0;
  if (ride) pool = nearby;

  const stops = pool.map(({ place, km }) => {
    // Score on taste, but measure distance from the venue rather than home.
    let score;
    let reasons;
    if (quiz) {
      const s = scorePlace({ ...place, distanceKm: 0 }, quiz, profile.sight.log);
      score = s.score;
      reasons = s.reasons.filter((r) => !/mi away/.test(r));
    } else {
      // No Sight quiz yet: lean on well-known places.
      score = Math.round(40 + fameOf(place) * 45);
      reasons = [fameOf(place) > 0.6 ? "One of the city's landmarks" : `A ${KIND_LABEL[place.primary].toLowerCase()} spot nearby`];
    }
    const closeness = Math.max(0, 1 - km / (ride ? RIDE_KM : WALK_KM));
    return { place, km, score, reasons, rank: score * 0.75 + closeness * 25 };
  });

  stops.sort((a, b) => b.rank - a.rank);
  return { location, stops: stops.slice(0, 4), ride, personal: Boolean(quiz) };
}

/** OpenStreetMap walking (or driving) directions between two points. */
export function directionsUrl(from, to, ride = false) {
  const engine = ride ? "fossgis_osrm_car" : "fossgis_osrm_foot";
  return `https://www.openstreetmap.org/directions?engine=${engine}&route=${from.lat}%2C${from.lon}%3B${to.lat}%2C${to.lon}`;
}
