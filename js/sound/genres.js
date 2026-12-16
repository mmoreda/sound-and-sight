// Genres in the Sound quiz, matched against Deezer's album genres by name.
// `energy` (0 = seated and teary, 1 = mosh pit) feeds the energy fit score.

export const GENRES = [
  { key: "indie-rock", label: "Indie rock", match: /indie rock/i, energy: 0.6 },
  { key: "indie-pop", label: "Indie pop", match: /indie pop/i, energy: 0.45 },
  { key: "alternative", label: "Alternative", match: /alternative|indie/i, energy: 0.55 },
  { key: "rock", label: "Rock", match: /\brock\b/i, energy: 0.7 },
  { key: "punk-metal", label: "Punk & metal", match: /metal|punk|hard ?core/i, energy: 0.95 },
  { key: "pop", label: "Pop", match: /^pop$|pop internationale|k-pop/i, energy: 0.55 },
  { key: "hip-hop", label: "Hip-hop", match: /rap|hip ?hop/i, energy: 0.75 },
  { key: "rnb-soul", label: "R&B & soul", match: /r&b|soul|funk/i, energy: 0.45 },
  { key: "electronic", label: "Electronic", match: /electro|techno|house|dance|ambient/i, energy: 0.8 },
  { key: "folk-country", label: "Folk & country", match: /folk|country|singer|americana|bluegrass/i, energy: 0.3 },
  { key: "jazz-blues", label: "Jazz & blues", match: /jazz|blues/i, energy: 0.35 },
  { key: "latin", label: "Latin", match: /latin|reggaeton|salsa|cumbia|brazil/i, energy: 0.7 },
  { key: "classical", label: "Classical", match: /classical|opera|film/i, energy: 0.15 },
];

export const GENRE_LABEL = Object.fromEntries(GENRES.map((g) => [g.key, g.label]));

/** Quiz genre keys that a list of Deezer genre names belongs to. */
export function genreKeysFor(names) {
  return GENRES.filter((g) => names.some((n) => g.match.test(n))).map((g) => g.key);
}

/** Average energy of the genres a list of Deezer genre names falls into, or null. */
export function energyOf(names) {
  const hits = GENRES.filter((g) => names.some((n) => g.match.test(n)));
  if (!hits.length) return null;
  return hits.reduce((sum, g) => sum + g.energy, 0) / hits.length;
}
