// "Who to see next": start from the artists you love (favorites and shows you
// rated 4★ or better), walk Deezer's related-artist graph, then score each
// newcomer against the Sound taste card. Every point comes with a reason.

import { findArtist, relatedArtists, topTracks, albumGenres } from "../api/deezer.js";
import { GENRE_LABEL, genreKeysFor, energyOf } from "./genres.js";
import { stars } from "../ui.js";

const MAX_SEEDS = 14;
const ENRICH = 24;

const key = (name) => name.trim().toLowerCase();

/** Artists to start from, strongest first. Shows rated 2★ or less become warnings. */
export function seedsFrom(profile) {
  const seeds = new Map();
  const add = (name, weight, info) => {
    const k = key(name);
    const s = seeds.get(k) ?? { name, weight: 0, favorite: false, rating: null, venue: null };
    s.weight += weight;
    Object.assign(s, info);
    seeds.set(k, s);
  };

  profile.sound.favorites.forEach((f) => add(f.name, 1, { favorite: true }));

  const byArtist = new Map();
  profile.sound.log.forEach((show) => {
    const list = byArtist.get(key(show.artist)) ?? [];
    list.push(show);
    byArtist.set(key(show.artist), list);
  });
  for (const shows of byArtist.values()) {
    const best = [...shows].sort((a, b) => b.rating - a.rating)[0];
    const avg = shows.reduce((sum, s) => sum + s.rating, 0) / shows.length;
    if (avg >= 4) add(best.artist, (avg - 3) * 0.75, { rating: best.rating, venue: best.venue });
    else if (avg <= 2) add(best.artist, -0.75, { rating: best.rating, venue: best.venue });
  }

  return [...seeds.values()]
    .filter((s) => s.weight !== 0)
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
    .slice(0, MAX_SEEDS);
}

export const seedSignature = (seeds) =>
  seeds.map((s) => `${key(s.name)}:${s.weight.toFixed(2)}`).sort().join("|");

/**
 * Network half: resolve seeds, collect related artists, then fetch a preview
 * track and genres for the most promising ones.
 * onProgress({ done, total, phase }) is called as work finishes.
 */
export async function gather(profile, seeds, onProgress = () => {}) {
  const known = new Set([
    ...profile.sound.favorites.map((f) => key(f.name)),
    ...profile.sound.log.map((s) => key(s.artist)),
    ...(profile.sound.skipped ?? []).map(key),
  ]);

  let done = 0;
  const total = seeds.length;
  onProgress({ done, total, phase: "seeds" });

  const resolved = await Promise.all(
    seeds.map(async (seed) => {
      try {
        const artist = await findArtist(seed.name);
        const related = artist ? await relatedArtists(artist.id) : [];
        return { seed, artist, related };
      } catch {
        return { seed, artist: null, related: [] };
      } finally {
        done += 1;
        onProgress({ done, total, phase: "seeds" });
      }
    })
  );

  const seedIds = new Set(resolved.map((r) => r.artist?.id).filter(Boolean));
  const pool = new Map();
  for (const { seed, related } of resolved) {
    related.forEach((artist, rank) => {
      if (seedIds.has(artist.id) || known.has(key(artist.name))) return;
      const entry = pool.get(artist.id) ?? { artist, links: [] };
      // Deezer lists the closest matches first.
      entry.links.push({ seed, closeness: 1 - rank / 30 });
      pool.set(artist.id, entry);
    });
  }

  const positive = (c) => c.links.reduce((sum, l) => sum + Math.max(0, l.seed.weight) * l.closeness, 0);
  const sorted = [...pool.values()].sort((a, b) => positive(b) - positive(a));
  const shortlist = sorted.slice(0, ENRICH);
  await enrich(shortlist, onProgress);

  return {
    candidates: shortlist,
    // Everyone else related to your crate, strongest first, not yet enriched.
    // The Sound page draws new batches from here.
    reserve: sorted.slice(ENRICH),
    resolvedSeeds: resolved.filter((r) => r.artist).length,
    missedSeeds: resolved.filter((r) => !r.artist).map((r) => r.seed.name),
  };
}

/** Fetch a preview track and genres for each candidate (in place). */
export async function enrich(list, onProgress = () => {}) {
  let enriched = 0;
  onProgress({ done: 0, total: list.length, phase: "tracks" });
  await Promise.all(
    list.map(async (c) => {
      try {
        c.tracks = await topTracks(c.artist.id, 3);
        const albumId = c.tracks[0]?.albumId;
        c.genres = albumId ? await albumGenres(albumId) : [];
      } catch {
        c.tracks = c.tracks ?? [];
        c.genres = c.genres ?? [];
      } finally {
        enriched += 1;
        onProgress({ done: enriched, total: list.length, phase: "tracks" });
      }
    })
  );
  return list;
}

// ---------- Scoring (no network, so it re-runs instantly) ----------

const SIZE_ORDER = ["basement", "club", "theater", "arena", "festival"];

/** Rough room size an artist plays, from their Deezer fan count. */
export function tierFor(fans) {
  if (fans < 15000) return "basement";
  if (fans < 120000) return "club";
  if (fans < 700000) return "theater";
  return "arena";
}

export const fansText = (n) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);

const and = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);

function seedReason(links) {
  const good = links.filter((l) => l.seed.weight > 0).sort((a, b) => b.seed.weight * b.closeness - a.seed.weight * a.closeness);
  if (!good.length) return null;
  const top = good.slice(0, 2).map((l) => l.seed);
  const rated = top.find((s) => s.rating >= 5 && s.venue);
  if (top.length === 1 && rated) return `Close to ${rated.name}, who you gave ${stars(rated.rating)} at ${rated.venue}`;
  const names = top.map((s) => s.name);
  const extra = good.length > 2 ? ` (and ${good.length - 2} more you like)` : "";
  return `Sounds like ${and(names)}${extra}`;
}

export function scoreCandidate(c, quiz) {
  const reasons = [];
  let score = 0;

  // 1. Affinity to artists you love: up to 40.
  const pull = c.links.reduce((sum, l) => sum + Math.max(0, l.seed.weight) * l.closeness, 0);
  // Diminishing returns: one strong link counts, a web of them counts more.
  score += 40 * (1 - Math.exp(-pull / 2.5));
  const why = seedReason(c.links);
  if (why) reasons.push(why);

  // 2. Genres on your card: up to 25.
  const keys = genreKeysFor(c.genres ?? []);
  const matched = keys.filter((k) => quiz.genres.includes(k));
  if (matched.length) {
    score += Math.min(25, 12 + matched.length * 5);
    reasons.push(`${matched.map((k) => GENRE_LABEL[k]).slice(0, 2).join(" and ")}, right on your card`);
  } else if (c.genres?.length && quiz.adventurous >= 0.6) {
    score += 8;
    reasons.push(`${c.genres[0]} is outside your usual genres, and you asked for surprises`);
  }

  // 3. Energy: up to 10.
  const energy = energyOf(c.genres ?? []);
  if (energy != null) score += 10 * (1 - Math.abs(energy - quiz.energy));
  else score += 5;

  // 4. Room size they play vs. rooms you like: up to 15.
  const tier = tierFor(c.artist.fans);
  const wanted = quiz.venueSizes;
  const distance = Math.min(...wanted.map((w) => Math.abs(SIZE_ORDER.indexOf(w) - SIZE_ORDER.indexOf(tier))));
  if (distance === 0) {
    score += 15;
    reasons.push(
      tier === "arena"
        ? `Arena-sized (${fansText(c.artist.fans)} fans), the big rooms you like`
        : `Still plays ${tier}-sized rooms: ${fansText(c.artist.fans)} fans on Deezer`
    );
  } else if (distance === 1) {
    score += 7;
  }

  // 5. How well-known vs. how adventurous you are: up to 10.
  const fame = Math.min(1, Math.max(0, (Math.log10(c.artist.fans + 1) - 3) / 3.5));
  score += 10 * (1 - Math.abs(1 - fame - quiz.adventurous));
  if (fame < 0.3 && quiz.adventurous >= 0.6) reasons.push("A deep cut. Hardly anyone has found them yet");

  // Warnings: close to a show you didn't enjoy.
  const bad = c.links.find((l) => l.seed.weight < 0);
  if (bad) {
    score -= 15;
    reasons.push(`Heads up: close to ${bad.seed.name}, who you rated ${stars(bad.seed.rating)}`);
  }

  return { ...c, tier, score: Math.max(1, Math.min(99, Math.round(score))), reasons };
}

export function rank(candidates, quiz, skipped = []) {
  const skip = new Set(skipped.map(key));
  return candidates
    .filter((c) => !skip.has(key(c.artist.name)))
    .map((c) => scoreCandidate(c, quiz))
    .sort((a, b) => b.score - a.score);
}
