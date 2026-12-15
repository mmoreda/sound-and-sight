// The Sight diagnostic: eight short screens, starting with a picture quiz of
// real artworks from the Art Institute of Chicago.

import { store } from "../store.js";
import { esc, toast } from "../ui.js";
import { getArtworks } from "../api/artic.js";
import { QUIZ_ARTWORKS } from "../sight/artworks.js";
import { locationPickerHTML, bindLocationPicker } from "../components/location-picker.js";
import {
  SIGHT_INTERESTS,
  SIGHT_PACE,
  SIGHT_FAME,
  SIGHT_MOOD,
  SIGHT_BUDGET,
} from "../taxonomy.js";

let state = null;
let artworks = { status: "idle", items: [], error: null };

function freshState() {
  const p = store.get();
  const q = p.sight.quiz;
  return {
    step: 0,
    picks: new Set(q?.pickedArtworks ?? []),
    interests: new Set(q?.interests ?? []),
    interestsTouched: Boolean(q),
    pace: q?.pace ?? null,
    fame: q?.fame ?? null,
    mood: q?.mood ?? null,
    budget: q?.budget ?? null,
    adventurous: q?.adventurous ?? 0.5,
    home: p.home,
  };
}

// ---------- Step content ----------

function artGrid() {
  if (artworks.status === "loading" || artworks.status === "idle") {
    return `<div class="art-grid" aria-busy="true">${'<div class="art-tile art-tile--skeleton"></div>'.repeat(12)}</div>`;
  }
  if (artworks.status === "error") {
    return `
      <div class="notice">
        <p><strong>The museum's image server didn't answer.</strong> ${esc(artworks.error)}</p>
        <p>You can skip the pictures and pick your interests on the next screen.</p>
        <button class="btn btn--small" type="button" data-quiz="retry-art">Try again</button>
      </div>`;
  }
  return `
    <ul class="art-grid" role="list">
      ${artworks.items
        .map((a) => {
          const meta = QUIZ_ARTWORKS.find((m) => m.id === a.id);
          const on = state.picks.has(a.id);
          return `
          <li>
            <button class="art-tile${on ? " is-on" : ""}" type="button" data-quiz="pick" data-id="${a.id}" aria-pressed="${on}">
              <img src="${esc(a.image)}" alt="${esc(a.alt)}" width="600" height="750" data-backup="${esc(a.fallbackImage)}">
              <span class="art-tile__check" aria-hidden="true">✓</span>
              <span class="art-tile__caption">
                <span class="art-tile__hint">${esc(meta?.hint ?? a.title)}</span>
                <span class="art-tile__credit">${esc(a.artist)} · ${esc(a.date)}</span>
              </span>
            </button>
          </li>`;
        })
        .join("")}
    </ul>
    <p class="quiz__aside mono">All twelve hang at the Art Institute of Chicago. <a href="https://www.artic.edu/collection" target="_blank" rel="noopener">Browse the collection</a></p>`;
}

function chips() {
  return `
    <ul class="toggle-chips" role="list">
      ${Object.entries(SIGHT_INTERESTS)
        .map(([key, text]) => {
          const on = state.interests.has(key);
          return `<li><button class="toggle-chip${on ? " is-on" : ""}" type="button" data-quiz="interest" data-key="${key}" aria-pressed="${on}">${esc(text)}</button></li>`;
        })
        .join("")}
    </ul>`;
}

function choices(name, map, descriptions) {
  return `
    <fieldset class="choice-grid">
      <legend class="visually-hidden">${esc(name)}</legend>
      ${Object.entries(map)
        .map(
          ([key, text]) => `
          <label class="choice">
            <input type="radio" name="${name}" value="${key}" ${state[name] === key ? "checked" : ""}>
            <span class="choice__card">
              <span class="choice__title">${esc(text)}</span>
              <span class="choice__desc">${esc(descriptions[key])}</span>
            </span>
          </label>`
        )
        .join("")}
    </fieldset>`;
}

const adventureWord = (v) =>
  v < 0.3 ? "Greatest hits only" : v < 0.65 ? "A few surprises" : "Surprise me";

const STEPS = [
  {
    kicker: "The picture test",
    title: "Which of these stop you?",
    lede: "Tap every piece you'd walk across a room to see. Don't think too hard about it.",
    body: artGrid,
    valid: () => true,
    next: () => (state.picks.size ? "Next" : "Skip the pictures"),
  },
  {
    kicker: "Interests",
    title: "What else pulls you in?",
    lede: "We've pre-picked a few from your choices. Add or remove anything.",
    body: chips,
    valid: () => state.interests.size > 0,
  },
  {
    kicker: "Pace",
    title: "How long do you like to stay?",
    lede: "This decides how far a place can be and still be worth it.",
    body: () =>
      choices("pace", SIGHT_PACE, {
        quick: "In and out. One great room is enough.",
        afternoon: "A few hours and a coffee.",
        day: "Pack a lunch. Read every label.",
      }),
    valid: () => Boolean(state.pace),
  },
  {
    kicker: "Fame",
    title: "Famous or hidden?",
    lede: "Some people want the postcard. Some people want the place nobody mentions.",
    body: () =>
      choices("fame", SIGHT_FAME, {
        landmark: "The one in every guidebook.",
        mix: "Some of each.",
        hidden: "Small, odd, and mine.",
      }),
    valid: () => Boolean(state.fame),
  },
  {
    kicker: "The room",
    title: "What kind of room?",
    lede: "Hushed gallery or buttons to press?",
    body: () =>
      choices("mood", SIGHT_MOOD, {
        quiet: "White walls, low voices, long looks.",
        hands_on: "Touch it, try it, climb it.",
        either: "Depends on the day.",
      }),
    valid: () => Boolean(state.mood),
  },
  {
    kicker: "Price",
    title: "What will you pay at the door?",
    lede: "Plenty of great museums are free. We'll lean that way if you want.",
    body: () =>
      choices("budget", SIGHT_BUDGET, {
        free: "Free or nothing.",
        "free-leaning": "Free first, but I'll pay for a good one.",
        any: "Price isn't the point.",
      }),
    valid: () => Boolean(state.budget),
  },
  {
    kicker: "Adventurousness",
    title: "How far off your list should we go?",
    lede: "Higher means more curveballs: places outside your interests that we think you'd like anyway.",
    body: () => `
      <div class="range-field">
        <input class="range" type="range" id="adventure" min="0" max="100" step="5"
               value="${Math.round(state.adventurous * 100)}" data-quiz="adventure"
               aria-valuetext="${adventureWord(state.adventurous)}" style="--fill:${state.adventurous * 100}%">
        <div class="meter__ends" aria-hidden="true"><span>Greatest hits</span><span>Surprise me</span></div>
        <p class="range-field__readout" data-adventure-readout aria-hidden="true">${adventureWord(state.adventurous)}</p>
      </div>`,
    valid: () => true,
  },
  {
    kicker: "Location",
    title: "Where are you wandering?",
    lede: "We'll look within about 15 miles. Your location is saved in this browser only.",
    body: () => locationPickerHTML(state.home, { idPrefix: "quiz-loc" }),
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
      <p class="kicker">Sight diagnostic · ${esc(s.kicker)}</p>
      <p class="quiz__count mono"><strong>${n}</strong> / ${total}</p>
    </div>
    ${progress()}
    <div class="quiz__q">
      <h1 tabindex="-1" data-quiz-heading>${esc(s.title)}</h1>
      <p class="quiz__lede">${esc(s.lede)}</p>
    </div>
    <div class="quiz__body">${s.body()}</div>
    <div class="quiz__nav">
      ${
        state.step > 0
          ? `<button class="btn btn--ghost" type="button" data-quiz="back"><span aria-hidden="true">←</span> Back</button>`
          : `<a class="btn btn--ghost" href="#/sight">Cancel</a>`
      }
      <button class="btn ${isLast ? "btn--sight" : ""}" type="button" data-quiz="next" ${s.valid() ? "" : "disabled"}>
        ${esc(s.next?.() ?? "Next")} <span class="arrow" aria-hidden="true">→</span>
      </button>
    </div>`;
}

function paint(host, { focus = false } = {}) {
  host.innerHTML = stepHTML();
  if (focus) host.querySelector("[data-quiz-heading]")?.focus({ preventScroll: true });
  if (state.step === 0 && artworks.status === "idle") loadArt(host);
}

function refreshNext(host) {
  const s = STEPS[state.step];
  const btn = host.querySelector('[data-quiz="next"]');
  if (!btn) return;
  btn.disabled = !s.valid();
  btn.innerHTML = `${esc(s.next?.() ?? "Next")} <span class="arrow" aria-hidden="true">→</span>`;
}

async function loadArt(host) {
  artworks = { status: "loading", items: [], error: null };
  try {
    const { items } = await getArtworks(QUIZ_ARTWORKS.map((a) => a.id));
    artworks = { status: "ready", items, error: null };
  } catch (err) {
    artworks = { status: "error", items: [], error: err.message };
  }
  if (host.isConnected && state.step === 0) paint(host);
}

function go(host, delta) {
  // Moving from the pictures to interests: seed interests from the picks once.
  if (state.step === 0 && delta > 0 && !state.interestsTouched && state.picks.size) {
    for (const id of state.picks) {
      QUIZ_ARTWORKS.find((a) => a.id === id)?.interests.forEach((i) => state.interests.add(i));
    }
  }
  state.step = Math.max(0, Math.min(STEPS.length - 1, state.step + delta));
  paint(host, { focus: true });
  host.scrollIntoView({ block: "start", behavior: "smooth" });
}

function finish() {
  store.update((p) => {
    p.home = state.home;
    p.sight.quiz = {
      interests: [...state.interests],
      pace: state.pace,
      fame: state.fame,
      mood: state.mood,
      budget: state.budget,
      adventurous: state.adventurous,
      pickedArtworks: [...state.picks],
      takenAt: new Date().toISOString(),
    };
  });
  state = null;
  toast("Taste card printed. Here's where to go.");
  location.hash = "#/sight";
}

export default {
  title: "Sight diagnostic",

  render() {
    return `<section class="quiz wrap" data-tone="sight" aria-label="Sight diagnostic"><div class="quiz__host" data-quiz-host></div></section>`;
  },

  mount(root, { navigated } = {}) {
    if (navigated || !state) state = freshState();
    const host = root.querySelector("[data-quiz-host]");
    paint(host);

    bindLocationPicker(host, (home) => {
      state.home = home;
      paint(host);
      host.querySelector('[data-quiz="next"]')?.focus();
    });

    host.addEventListener("click", (event) => {
      const el = event.target.closest("[data-quiz]");
      if (!el) return;
      const action = el.dataset.quiz;

      if (action === "pick") {
        const id = Number(el.dataset.id);
        state.picks.has(id) ? state.picks.delete(id) : state.picks.add(id);
        const on = state.picks.has(id);
        el.classList.toggle("is-on", on);
        el.setAttribute("aria-pressed", String(on));
        refreshNext(host);
      } else if (action === "interest") {
        const key = el.dataset.key;
        state.interestsTouched = true;
        state.interests.has(key) ? state.interests.delete(key) : state.interests.add(key);
        const on = state.interests.has(key);
        el.classList.toggle("is-on", on);
        el.setAttribute("aria-pressed", String(on));
        refreshNext(host);
      } else if (action === "next") {
        if (!STEPS[state.step].valid()) return;
        if (state.step === STEPS.length - 1) finish();
        else go(host, 1);
      } else if (action === "back") {
        go(host, -1);
      } else if (action === "retry-art") {
        artworks.status = "idle";
        paint(host);
      }
    });

    // If the museum's image server refuses a picture, use our bundled copy.
    host.addEventListener(
      "error",
      (event) => {
        const img = event.target;
        if (img.tagName === "IMG" && img.dataset.backup && img.src !== new URL(img.dataset.backup, location.href).href) {
          img.src = img.dataset.backup;
        }
      },
      true
    );

    host.addEventListener("change", (event) => {
      const input = event.target;
      if (input.type === "radio" && input.name in state) {
        state[input.name] = input.value;
        refreshNext(host);
      }
    });

    host.addEventListener("input", (event) => {
      if (event.target.dataset.quiz !== "adventure") return;
      state.adventurous = Number(event.target.value) / 100;
      const word = adventureWord(state.adventurous);
      event.target.style.setProperty("--fill", `${event.target.value}%`);
      event.target.setAttribute("aria-valuetext", word);
      host.querySelector("[data-adventure-readout]").textContent = word;
    });
  },
};
