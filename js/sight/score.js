// Score a place against a Sight profile. Every point comes with a reason,
// so the results page can say *why* something ranked where it did.

import { interestMatch, KIND_LABEL } from "./classify.js";
import { SIGHT_INTERESTS } from "../taxonomy.js";

const KM_PER_MI = 1.609;

// How far each pace is happy to travel, in km, before distance starts to hurt.
const COMFORT_KM = { quick: 6, afternoon: 14, day: 30 };

const MOOD_FIT = {
  quiet: { art: 1, design: 1, history: 0.75, nature: 0.5, science: 0.35, quirky: 0.3, general: 0.6 },
  hands_on: { science: 1, quirky: 1, nature: 0.9, history: 0.6, design: 0.45, art: 0.35, general: 0.6 },
  either: {},
};

const normName = (s) => s.toLowerCase().replace(/^the /, "").replace(/saint/g, "st").replace(/[^a-z0-9]/g, "");

/** Fame on a 0..1 scale from how many Wikipedias cover the place. */
export const fameOf = (place) => Math.min(1, Math.log(place.sitelinks + 1) / Math.log(25));

export function scorePlace(place, quiz, sightLog) {
  const reasons = [];
  let score = 0;

  // 1. Interests (up to 45)
  const match = interestMatch(place.tags, quiz.interests);
  let interestPts = match.value * 45;
  if (match.value >= 0.7 && match.interest) {
    reasons.push({ weight: interestPts, text: `Matches ${SIGHT_INTERESTS[match.interest].toLowerCase()}` });
  } else if (match.value < 0.5 && quiz.adventurous > 0.5) {
    const bonus = quiz.adventurous * 14;
    interestPts += bonus;
    reasons.push({ weight: bonus, text: "A curveball: you said surprise me" });
  }
  score += interestPts;

  // 2. What you've rated before (up to ±15)
  const been = sightLog.find((v) => normName(v.place) === normName(place.name));
  const sameKind = sightLog.filter((v) => v.kind === place.primary);
  if (sameKind.length) {
    const avg = sameKind.reduce((s, v) => s + v.rating, 0) / sameKind.length;
    const pts = ((avg - 3) / 2) * 15;
    score += pts;
    if (pts > 3) {
      reasons.push({
        weight: pts,
        text: `You rate ${KIND_LABEL[place.primary].toLowerCase()} spots ${avg.toFixed(1)}★ on average`,
      });
    }
  }
  if (been) {
    score -= been.rating >= 5 ? 2 : 10; // nudge new places up, keep favorites visible
  }

  // 3. Famous vs. hidden (up to 15)
  const fame = fameOf(place);
  const fameFit =
    quiz.fame === "landmark" ? fame : quiz.fame === "hidden" ? 1 - fame : 1 - Math.abs(fame - 0.5);
  score += fameFit * 15;
  if (quiz.fame === "hidden" && fame < 0.35) reasons.push({ weight: 9, text: "A hidden gem" });
  if (quiz.fame === "landmark" && fame > 0.65) reasons.push({ weight: 9, text: "A landmark" });

  // 4. Room mood (up to 10)
  const moodFit = MOOD_FIT[quiz.mood]?.[place.primary] ?? 0.7;
  score += moodFit * 10;
  if (moodFit >= 1) {
    reasons.push({ weight: 8, text: quiz.mood === "quiet" ? "Quiet rooms" : "Hands-on" });
  }

  // 5. Distance (up to 15)
  const comfort = COMFORT_KM[quiz.pace] ?? 14;
  const d = place.distanceKm ?? comfort;
  const near = Math.max(0, 1 - Math.max(0, d - comfort * 0.3) / (comfort * 1.7));
  score += near * 15;
  if (d <= comfort * 0.4) reasons.push({ weight: 7, text: `${(d / KM_PER_MI).toFixed(1)} mi away` });

  // 6. Price
  if (place.fee === false) {
    score += quiz.budget === "any" ? 2 : 6;
    reasons.push({ weight: quiz.budget === "any" ? 2 : 10, text: "Free entry" });
  } else if (place.fee === true && quiz.budget === "free") {
    score -= 25;
  } else if (place.fee === true && quiz.budget === "free-leaning") {
    score -= 6;
  }

  return {
    score: Math.round(Math.max(0, Math.min(100, score))),
    reasons: reasons.sort((a, b) => b.weight - a.weight).slice(0, 3).map((r) => r.text),
    been,
    fame,
  };
}

export function rankPlaces(places, profile) {
  const quiz = profile.sight.quiz;
  return places
    .map((place) => ({ place, ...scorePlace(place, quiz, profile.sight.log) }))
    .sort((a, b) => b.score - a.score);
}
