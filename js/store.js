// Profile storage. Everything lives in localStorage under one key, so there
// is no account and nothing leaves the browser. Export/import moves it.

const KEY = "sound-and-sight:profile";
const VERSION = 1;

const subscribers = new Set();

export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2, 12);

export function blankProfile() {
  return {
    version: VERSION,
    meta: { isDemo: false, createdAt: new Date().toISOString(), updatedAt: null },
    home: null, // { city, lat, lon }
    sound: { quiz: null, favorites: [], log: [], skipped: [] },
    sight: { quiz: null, log: [] },
  };
}

const asArray = (v) => (Array.isArray(v) ? v : []);

// Accepts anything that looks like a profile and fills in missing pieces.
// Throws if it clearly isn't one, so imports can report a useful error.
export function normalize(raw) {
  if (!raw || typeof raw !== "object" || !raw.sound || !raw.sight) {
    throw new Error("That file doesn't look like a Sound & Sight profile.");
  }
  const base = blankProfile();
  return {
    ...base,
    home: raw.home ?? null,
    meta: { ...base.meta, ...raw.meta },
    sound: {
      // Early versions stored free-text tags instead of genre keys; retake.
      quiz: Array.isArray(raw.sound.quiz?.genres) ? raw.sound.quiz : null,
      favorites: asArray(raw.sound.favorites),
      log: asArray(raw.sound.log),
      skipped: asArray(raw.sound.skipped),
    },
    sight: {
      quiz: raw.sight.quiz ?? null,
      log: asArray(raw.sight.log),
    },
  };
}

function load() {
  try {
    const text = localStorage.getItem(KEY);
    return text ? normalize(JSON.parse(text)) : blankProfile();
  } catch {
    return blankProfile();
  }
}

let state = load();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (err) {
    console.warn("Could not save profile:", err);
  }
}

function emit() {
  subscribers.forEach((fn) => fn(state));
}

export const store = {
  get: () => state,

  /** Mutate a copy of the profile; the copy becomes the new state. */
  update(mutator) {
    const draft = structuredClone(state);
    const next = mutator(draft) ?? draft;
    next.meta.updatedAt = new Date().toISOString();
    state = next;
    persist();
    emit();
  },

  replace(profile) {
    state = normalize(profile);
    persist();
    emit();
  },

  reset() {
    state = blankProfile();
    persist();
    emit();
  },

  subscribe(fn) {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  },

  toJSON: () => JSON.stringify(state, null, 2),
};

// Keep multiple open tabs in sync.
window.addEventListener("storage", (event) => {
  if (event.key === KEY) {
    state = load();
    emit();
  }
});

export function summarize(p) {
  const shows = p.sound.log.length;
  const visits = p.sight.log.length;
  const favorites = p.sound.favorites.length;
  const quizzes = Number(Boolean(p.sound.quiz)) + Number(Boolean(p.sight.quiz));
  const rated = [...p.sound.log, ...p.sight.log].filter((e) => e.rating);
  const avgRating = rated.length
    ? rated.reduce((sum, e) => sum + e.rating, 0) / rated.length
    : null;
  const byBest = (a, b) => b.rating - a.rating || b.date.localeCompare(a.date);
  return {
    shows,
    visits,
    favorites,
    quizzes,
    avgRating,
    bestShow: [...p.sound.log].sort(byBest)[0] ?? null,
    bestVisit: [...p.sight.log].sort(byBest)[0] ?? null,
    empty: !shows && !visits && !favorites && !quizzes,
  };
}
