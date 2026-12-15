// Turn a place's Wikidata/OSM types, name and description into the small
// vocabulary the scorer understands: broad kinds plus a few finer facets.

const RULES = [
  // [tag, pattern]
  ["nature", /natural history|zoolog|botanic|geolog|paleont|aquarium|nature cent|arboret/],
  ["art", /\bart\b|art museum|arts? (cent|foundation|council)|gallery|galleries|sculpture|fine arts|artist/],
  ["contemporary", /contemporary|modern art|new media|avant/],
  ["photo", /photograph|camera/],
  ["design", /design|architect|decorative|craft|historic house|house museum|furniture|glass/],
  ["ancient", /archaeolog|ancient|egypt|antiquit|classical|prehistor/],
  ["history", /histor|heritage|memorial|military|war\b|african-american|ethnograph|archive|presidential|pioneer|local museum|house museum|historic site/],
  ["science", /science|technolog|planetarium|space|aviation|aerospace|air museum|railway|railroad|automobile|transport|computer|discovery|engineering|observatory/],
  ["quirky", /\btoy|city museum|oddit|puppet|children|sports|hall of fame|magic|candy|cementland|miniature|circus|novelty|pinball|neon/],
];

export const KIND_LABEL = {
  art: "Art",
  history: "History",
  science: "Science",
  nature: "Nature",
  design: "Design",
  quirky: "Odd & quirky",
  general: "Museum",
};

// Order matters: the first kind a place has becomes its headline kind.
export const KINDS = ["art", "nature", "science", "design", "history", "quirky"];

export function classify(place) {
  const text = [place.name, place.description, ...place.types].join(" | ").toLowerCase();
  const tags = new Set(RULES.filter(([, re]) => re.test(text)).map(([tag]) => tag));

  // A sculpture garden is art, not a garden.
  if (/sculpture garden|sculpture park/.test(text)) tags.delete("nature");

  const kinds = KINDS.filter((k) => tags.has(k));
  const primary = kinds[0] ?? "general";
  return { tags, kinds, primary };
}

// How strongly each quiz interest matches a classified place (0 to 1).
const MATCHERS = {
  "modern-art": (t) => (t.has("contemporary") ? 1 : t.has("art") ? 0.7 : 0),
  "old-masters": (t) => (t.has("art") ? (t.has("contemporary") ? 0.3 : 0.85) : 0),
  photography: (t) => (t.has("photo") ? 1 : t.has("art") ? 0.45 : 0),
  design: (t) => (t.has("design") ? 1 : t.has("art") ? 0.4 : 0),
  ancient: (t) => (t.has("ancient") ? 1 : t.has("history") ? 0.5 : 0),
  "local-history": (t) => (t.has("history") ? 1 : t.has("design") ? 0.35 : 0),
  "natural-history": (t) => (t.has("nature") ? 1 : t.has("science") ? 0.4 : 0),
  science: (t) => (t.has("science") ? 1 : t.has("nature") ? 0.5 : 0),
  quirky: (t) => (t.has("quirky") ? 1 : 0),
};

/** Best match across the user's interests: { value, interest }. */
export function interestMatch(tags, interests) {
  if (!tags.size || ![...tags].some((t) => KINDS.includes(t))) {
    return { value: 0.35, interest: null }; // a general museum: a bit of everything
  }
  let best = { value: 0, interest: null };
  for (const interest of interests) {
    const value = MATCHERS[interest]?.(tags) ?? 0;
    if (value > best.value) best = { value, interest };
  }
  return best;
}
