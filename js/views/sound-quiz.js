// The Sound diagnostic: seven short screens. It starts with the artists you
// love, because everything downstream (who to see next) grows from them.

import { store, uid } from "../store.js";
import { esc, toast } from "../ui.js";
import { GENRES } from "../sound/genres.js";
import { genreKeysFor } from "../sound/genres.js";
import { albumGenres, topTracks } from "../api/deezer.js";
import { artistSearchHTML, bindArtistSearch } from "../components/artist-search.js";
import { locationPickerHTML, bindLocationPicker } from "../components/location-picker.js";
import { VENUE_SIZES, FREQUENCY } from "../taxonomy.js";

let state = null;

function freshState() {
  const p = store.get();
  const q = p.sound.quiz;
  return {
    step: 0,
    favorites: p.sound.favorites.map((f) => ({ ...f })),
    genres: new Set(q?.genres ?? []),
    genresTouched: Boolean(q),
    suggestedGenres: new Set(),
    energy: q?.energy ?? 0.5,
    venueSizes: new Set(q?.venueSizes ?? []),
    adventurous: q?.adventurous ?? 0.5,
    frequency: q?.frequency ?? null,
    radiusMi: q?.radiusMi ?? 25,
    home: p.home,
  };
}

// ---------- Step content ----------

function favoritesBody() {
  const list = state.favorites;
  return `
    ${artistSearchHTML({ idPrefix: "quiz-artist", picked: list.map((f) => f.name) })}
    <div class="crate" aria-live="polite">
      <p class="field__label">${list.length ? `In your crate · ${list.length}` : "Your crate is empty"}</p>
      ${
        list.length
          ? `<ul class="crate__list" role="list">
              ${list
                .map(
                  (f) => `
                <li class="crate__item">
                  ${f.picture ? `<img src="${esc(f.picture)}" alt="" width="40" height="40">` : `<span class="crate__ph" aria-hidden="true">${esc(f.name[0])}</span>`}
                  <span>${esc(f.name)}</span>
                  <button type="button" class="crate__remove" data-quiz="unfav" data-id="${esc(f.id)}" aria-label="Remove ${esc(f.name)}">×</button>
                </li>`
                )
                .join("")}
            </ul>`
          : `<p class="crate__empty">Three to five artists is the sweet spot. They don't have to be cool.</p>`
      }
    </div>`;
}

function genreChips() {
  return `
    ${state.suggestedGenres.size && !state.genresTouched ? `<p class="quiz__aside mono">Pre-picked from your crate. Change anything.</p>` : ""}
    <ul class="toggle-chips" role="list">
      ${GENRES.map((g) => {
        const on = state.genres.has(g.key);
        return `<li><button class="toggle-chip${on ? " is-on" : ""}" type="button" data-quiz="genre" data-key="${g.key}" aria-pressed="${on}">${esc(g.label)}</button></li>`;
      }).join("")}
    </ul>`;
}

const SIZE_DESC = {
  basement: "Under 300 people. Low ceilings.",
  club: "A few hundred. You can see their shoes.",
  theater: "Balconies, a seat if you want one.",
  arena: "Lights, screens, twenty thousand phones.",
  festival: "Three stages and a sunburn.",
};

function sizeCards() {
  return `
    <fieldset class="choice-grid choice-grid--multi">
      <legend class="visually-hidden">Rooms you like</legend>
      ${Object.entries(VENUE_SIZES)
        .map(
          ([key, text]) => `
          <label class="choice">
            <input type="checkbox" name="venueSizes" value="${key}" ${state.venueSizes.has(key) ? "checked" : ""}>
            <span class="choice__card">
              <span class="choice__title">${esc(text)}</span>
              <span class="choice__desc">${esc(SIZE_DESC[key])}</span>
            </span>
          </label>`
        )
        .join("")}
    </fieldset>`;
}

function radios(name, map, descriptions) {
  return `
    <fieldset class="choice-grid">
      <legend class="visually-hidden">${esc(name)}</legend>
      ${Object.entries(map)
        .map(
          ([key, text]) => `
          <label class="choice">
            <input type="radio" name="${name}" value="${key}" ${String(state[name]) === key ? "checked" : ""}>
            <span class="choice__card">
              <span class="choice__title">${esc(text)}</span>
              <span class="choice__desc">${esc(descriptions[key])}</span>
            </span>
          </label>`
        )
        .join("")}
    </fieldset>`;
}

function slider(id, value, words, ends) {
  return `
    <div class="range-field">
      <input class="range" type="range" id="${id}" min="0" max="100" step="5"
             value="${Math.round(value * 100)}" data-quiz="${id}"
             aria-valuetext="${words(value)}" style="--fill:${value * 100}%">
      <div class="meter__ends" aria-hidden="true"><span>${ends[0]}</span><span>${ends[1]}</span></div>
      <p class="range-field__readout" data-readout="${id}" aria-hidden="true">${words(value)}</p>
    </div>`;
}

const energyWord = (v) =>
  v < 0.2 ? "Seated, teary, phone away" : v < 0.45 ? "Swaying" : v < 0.7 ? "Dancing a little" : v < 0.9 ? "Jumping" : "Front of the pit";
const adventureWord = (v) =>
  v < 0.3 ? "Only the sure things" : v < 0.65 ? "A few surprises" : "Dig deep";

const RADII = { 10: "10 miles", 25: "25 miles", 50: "50 miles" };

const STEPS = [
  {
    kicker: "Your crate",
    title: "Who do you love?",
    lede: "Add the artists you'd cross town for. We'll trace what's next from them.",
    body: favoritesBody,
    valid: () => state.favorites.length > 0,
    next: () => (state.favorites.length ? "Next" : "Add at least one"),
  },
  {
    kicker: "Genres",
    title: "What's on the stereo?",
    lede: "Pick everything that fits. This decides which new names make the cut.",
    body: genreChips,
    valid: () => state.genres.size > 0,
  },
  {
    kicker: "Energy",
    title: "How do you like a show?",
    lede: "Somewhere between holding your breath and losing a shoe.",
    body: () => slider("energy", state.energy, energyWord, ["Seated & teary", "Mosh pit"]),
    valid: () => true,
  },
  {
    kicker: "Rooms",
    title: "What size room?",
    lede: "Pick as many as you like. Small rooms mean newer artists.",
    body: sizeCards,
    valid: () => state.venueSizes.size > 0,
  },
  {
    kicker: "Adventurousness",
    title: "How deep should we dig?",
    lede: "Higher means more names you've never heard and fewer sure things.",
    body: () => slider("adventurous", state.adventurous, adventureWord, ["Sure things", "Deep cuts"]),
    valid: () => true,
  },
  {
    kicker: "Habit",
    title: "How often do you go out?",
    lede: "Just so we know how long a list to make.",
    body: () =>
      radios("frequency", FREQUENCY, {
        rarely: "A few big nights a year.",
        monthly: "Once a month or so.",
        weekly: "If there's a show, I'm there.",
      }),
    valid: () => Boolean(state.frequency),
  },
  {
    kicker: "Location",
    title: "Where's home base?",
    lede: "For finding the rooms near you. Saved in this browser only.",
    body: () => `
      ${locationPickerHTML(state.home, { idPrefix: "sound-loc" })}
      <div class="quiz__radius">
        <p class="field__label" id="radius-label">How far will you go?</p>
        <div class="segmented" role="radiogroup" aria-labelledby="radius-label">
          ${Object.entries(RADII)
            .map(
              ([mi, text]) => `
            <label><input type="radio" name="radiusMi" value="${mi}" ${state.radiusMi === Number(mi) ? "checked" : ""}><span>${text}</span></label>`
            )
            .join("")}
        </div>
      </div>`,
    valid: () => Boolean(state.home),
    next: () => "Print my taste card",
  },
];

// ---------- Rendering ----------

function progress() {
  return `
    <ol class="quiz__progress" aria-label="Progress">
      ${STEPS.map(
        (s, i) =>
          `<li class="${i < state.step ? "is-done" : i === state.step ? "is-current" : ""}"><span class="visually-hidden">${esc(s.kicker)}${i === state.step ? " (current)" : i < state.step ? " (done)" : ""}</span></li>`
      ).join("")}
    </ol>`;
}

function stepHTML() {
  const s = STEPS[state.step];
  const n = String(state.step + 1).padStart(2, "0");
  const total = String(STEPS.length).padStart(2, "0");
  const isLast = state.step === STEPS.length - 1;
  return `
    <div class="quiz__head">
      <p class="kicker">Sound diagnostic · ${esc(s.kicker)}</p>
      <p class="quiz__count mono"><strong>${n}</strong> / ${total}</p>
    </div>
    ${progress()}
    <div class="quiz__q">
      <h1 tabindex="-1" data-quiz-heading>${esc(s.title)}</h1>
      <p class="quiz__lede">${esc(s.lede)}</p>
    </div>
    <div class="quiz__body" data-quiz-body>${s.body()}</div>
    <div class="quiz__nav">
      ${
        state.step > 0
          ? `<button class="btn btn--ghost" type="button" data-quiz="back"><span aria-hidden="true">←</span> Back</button>`
          : `<a class="btn btn--ghost" href="#/sound">Cancel</a>`
      }
      <button class="btn ${isLast ? "btn--sound" : ""}" type="button" data-quiz="next" ${s.valid() ? "" : "disabled"}>
        ${esc(s.next?.() ?? "Next")} <span class="arrow" aria-hidden="true">→</span>
      </button>
    </div>`;
}

function paint(host, { focus = false } = {}) {
  host.innerHTML = stepHTML();
  if (focus) host.querySelector("[data-quiz-heading]")?.focus({ preventScroll: true });
}

function repaintBody(host) {
  host.querySelector("[data-quiz-body]").innerHTML = STEPS[state.step].body();
  refreshNext(host);
}

function refreshNext(host) {
  const s = STEPS[state.step];
  const btn = host.querySelector('[data-quiz="next"]');
  if (!btn) return;
  btn.disabled = !s.valid();
  btn.innerHTML = `${esc(s.next?.() ?? "Next")} <span class="arrow" aria-hidden="true">→</span>`;
}

// Guess genres from the crate: each favorite's top track's album genres.
async function suggestGenres() {
  const picks = state.favorites.filter((f) => f.deezerId).slice(0, 6);
  const found = new Set();
  await Promise.all(
    picks.map(async (f) => {
      try {
        const [track] = await topTracks(f.deezerId, 1);
        if (track?.albumId) genreKeysFor(await albumGenres(track.albumId)).forEach((k) => found.add(k));
      } catch {
        // a guess is a nicety; skip on failure
      }
    })
  );
  return found;
}

async function go(host, delta) {
  if (state.step === 0 && delta > 0 && !state.genresTouched && !state.genres.size) {
    const btn = host.querySelector('[data-quiz="next"]');
    btn.disabled = true;
    btn.textContent = "Reading your crate…";
    state.suggestedGenres = await suggestGenres();
    state.suggestedGenres.forEach((k) => state.genres.add(k));
  }
  state.step = Math.max(0, Math.min(STEPS.length - 1, state.step + delta));
  paint(host, { focus: true });
  host.scrollIntoView({ block: "start", behavior: "smooth" });
}

function finish() {
  store.update((p) => {
    p.home = state.home;
    p.sound.favorites = state.favorites;
    p.sound.quiz = {
      genres: [...state.genres],
      energy: state.energy,
      venueSizes: [...state.venueSizes],
      adventurous: state.adventurous,
      frequency: state.frequency,
      radiusMi: state.radiusMi,
      takenAt: new Date().toISOString(),
    };
  });
  state = null;
  toast("Taste card printed. Here's who to hear next.");
  location.hash = "#/sound";
}

export default {
  title: "Sound diagnostic",

  render() {
    return `<section class="quiz wrap" data-tone="sound" aria-label="Sound diagnostic"><div class="quiz__host" data-quiz-host></div></section>`;
  },

  mount(root, { navigated } = {}) {
    if (navigated || !state) state = freshState();
    const host = root.querySelector("[data-quiz-host]");
    paint(host);

    const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
    const redrawCrate = () => {
      const crate = host.querySelector(".crate");
      const fresh = document.createElement("div");
      fresh.innerHTML = favoritesBody();
      crate.replaceWith(fresh.querySelector(".crate"));
      refreshNext(host);
    };
    bindArtistSearch(host, {
      isPicked: (name) => state.favorites.some((f) => sameName(f.name, name)),
      onPick: (artist) => {
        if (!state.favorites.some((f) => sameName(f.name, artist.name))) {
          state.favorites.push({ id: uid(), name: artist.name, deezerId: artist.deezerId, picture: artist.picture, addedAt: new Date().toISOString() });
        }
        redrawCrate();
      },
      onUnpick: (name) => {
        state.favorites = state.favorites.filter((f) => !sameName(f.name, name));
        redrawCrate();
      },
    });

    bindLocationPicker(host, (home) => {
      state.home = home;
      paint(host);
      host.querySelector('[data-quiz="next"]')?.focus();
    });

    host.addEventListener("click", (event) => {
      const el = event.target.closest("[data-quiz]");
      if (!el) return;
      const action = el.dataset.quiz;

      if (action === "unfav") {
        state.favorites = state.favorites.filter((f) => f.id !== el.dataset.id);
        repaintBody(host);
        host.querySelector(".crate__remove, [data-artist-q]")?.focus();
      } else if (action === "genre") {
        const key = el.dataset.key;
        state.genresTouched = true;
        state.genres.has(key) ? state.genres.delete(key) : state.genres.add(key);
        const on = state.genres.has(key);
        el.classList.toggle("is-on", on);
        el.setAttribute("aria-pressed", String(on));
        refreshNext(host);
      } else if (action === "next") {
        if (!STEPS[state.step].valid()) return;
        if (state.step === STEPS.length - 1) finish();
        else go(host, 1);
      } else if (action === "back") {
        go(host, -1);
      }
    });

    host.addEventListener("change", (event) => {
      const input = event.target;
      if (input.name === "venueSizes") {
        input.checked ? state.venueSizes.add(input.value) : state.venueSizes.delete(input.value);
        refreshNext(host);
      } else if (input.name === "frequency") {
        state.frequency = input.value;
        refreshNext(host);
      } else if (input.name === "radiusMi") {
        state.radiusMi = Number(input.value);
      }
    });

    host.addEventListener("input", (event) => {
      const id = event.target.dataset.quiz;
      if (id !== "energy" && id !== "adventurous") return;
      const value = Number(event.target.value) / 100;
      state[id] = value;
      const word = (id === "energy" ? energyWord : adventureWord)(value);
      event.target.style.setProperty("--fill", `${event.target.value}%`);
      event.target.setAttribute("aria-valuetext", word);
      host.querySelector(`[data-readout="${id}"]`).textContent = word;
    });
  },
};
