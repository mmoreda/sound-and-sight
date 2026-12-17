// The artist web: every artist you know (your crate and the shows on your
// wall), strung to the artists Deezer says sound like them. Ones you know are
// in color; the rest are undiscovered. An undiscovered artist close to two or
// more of yours is a "bridge", the likeliest next favorite.

import { findArtist, relatedArtists } from "../api/deezer.js";

const PER_ARTIST = 7; // closest undiscovered neighbors drawn for each artist you know
const BRIDGE_RANK = 20; // how far down a related list still counts toward a bridge

const key = (s) => s.toLowerCase().trim();

/** Everyone you've found: favorites plus artists you've seen live. */
export function knownArtists(p) {
  const map = new Map();
  for (const f of p.sound.favorites) {
    map.set(key(f.name), { name: f.name, picture: f.picture ?? null, favorite: true, shows: 0, ratings: [] });
  }
  for (const s of p.sound.log) {
    const k = key(s.artist);
    const entry = map.get(k) ?? { name: s.artist, picture: null, favorite: false, shows: 0, ratings: [] };
    entry.shows += 1;
    if (s.rating) entry.ratings.push(s.rating);
    map.set(k, entry);
  }
  return [...map.values()];
}

export const webKey = (p) =>
  JSON.stringify([knownArtists(p).map((k) => k.name).sort(), [...p.sound.skipped].sort()]);

/**
 * Resolve each artist you know on Deezer and fetch who's related.
 * Returns { nodes, edges, missed }.
 *   node: { id, name, picture, fans, link, known, bridge, info?, via: [ids] }
 *   edge: { a, b, strong } (strong = both ends are artists you know)
 */
export async function buildWeb(p, onProgress = () => {}) {
  const known = knownArtists(p);
  const skipped = new Set(p.sound.skipped.map(key));
  let done = 0;
  onProgress({ done, total: known.length });

  const resolved = await Promise.all(
    known.map(async (info) => {
      try {
        const artist = await findArtist(info.name);
        const related = artist ? await relatedArtists(artist.id) : [];
        return { info, artist, related };
      } catch {
        return { info, artist: null, related: [] };
      } finally {
        done += 1;
        onProgress({ done, total: known.length });
      }
    })
  );

  const nodes = new Map();
  const knownByName = new Map();
  for (const { info, artist } of resolved) {
    if (!artist || nodes.has(String(artist.id))) continue;
    const id = String(artist.id);
    nodes.set(id, {
      id,
      name: info.name,
      picture: info.picture ?? artist.picture,
      fans: artist.fans,
      link: artist.link,
      known: true,
      bridge: false,
      info,
      via: [],
    });
    knownByName.set(key(info.name), id);
    knownByName.set(key(artist.name), id);
  }

  const edges = new Map(); // "a|b" -> edge
  const addEdge = (a, b, strong) => {
    if (a === b) return;
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (!edges.has(k)) edges.set(k, { a, b, strong });
  };

  // Undiscovered candidates and how close each is to the artists you know.
  const candidates = new Map(); // id -> { artist, links: [{ from, rank }] }
  for (const { artist, related } of resolved) {
    if (!artist) continue;
    const from = String(artist.id);
    related.forEach((rel, rank) => {
      const relKnown = nodes.has(String(rel.id)) ? String(rel.id) : knownByName.get(key(rel.name));
      if (relKnown) return addEdge(from, relKnown, true);
      if (skipped.has(key(rel.name))) return;
      const c = candidates.get(String(rel.id)) ?? { artist: rel, links: [] };
      c.links.push({ from, rank });
      candidates.set(String(rel.id), c);
    });
  }

  for (const [id, c] of candidates) {
    const near = c.links.filter((l) => l.rank < PER_ARTIST);
    const bridging = c.links.filter((l) => l.rank < BRIDGE_RANK);
    const bridge = new Set(bridging.map((l) => l.from)).size >= 2;
    if (!near.length && !bridge) continue;
    const via = [...new Set((bridge ? bridging : near).map((l) => l.from))];
    nodes.set(id, {
      id,
      name: c.artist.name,
      picture: c.artist.picture,
      fans: c.artist.fans,
      link: c.artist.link,
      known: false,
      bridge,
      via,
    });
    via.forEach((from) => addEdge(from, id, false));
  }

  return {
    nodes: [...nodes.values()],
    edges: [...edges.values()],
    missed: resolved.filter((r) => !r.artist).map((r) => r.info.name),
  };
}
