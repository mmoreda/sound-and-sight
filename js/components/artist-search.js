// Type an artist, pick from Deezer's matches (with photos), and they join
// your favorites. Used by the Sound quiz and the Sound page.
//
// The results stay open after a pick so you can add several in a row: each
// result is a toggle ("+ Add" / "✓ In crate"). The query and results are
// remembered per search box, so they survive the page redrawing around them.

import { searchArtists } from "../api/deezer.js";
import { esc } from "../ui.js";
import { fansText } from "../sound/recommend.js";

// idPrefix -> { q, results, status }
const memory = new Map();

const norm = (s) => s.toLowerCase().trim();

function optionsHTML(results, picked) {
  const have = new Set(picked.map(norm));
  return results
    .map((a, i) => {
      const on = have.has(norm(a.name));
      return `
        <li><button class="artist-search__option${on ? " is-picked" : ""}" type="button" data-artist-pick="${i}" aria-pressed="${on}">
          ${a.picture ? `<img src="${esc(a.picture)}" alt="" width="44" height="44" loading="lazy">` : `<span class="artist-search__ph" aria-hidden="true">♪</span>`}
          <span class="artist-search__name"><strong>${esc(a.name)}</strong> <span class="mono">${fansText(a.fans)} fans</span></span>
          <span class="artist-search__tag mono" aria-hidden="true">${on ? "✓ In crate" : "+ Add"}</span>
        </button></li>`;
    })
    .join("");
}

/** `picked`: names already in the crate, so their results show as added. */
export function artistSearchHTML({ idPrefix = "artist", label = "Add artists you love", picked = [] } = {}) {
  const saved = memory.get(idPrefix);
  return `
    <div class="artist-search" data-artist-search="${esc(idPrefix)}">
      <label class="field__label" for="${idPrefix}-q">${esc(label)}</label>
      <div class="artist-search__row">
        <input class="input" id="${idPrefix}-q" type="search" autocomplete="off" spellcheck="false"
               placeholder="e.g. Big Thief, Kendrick Lamar, Slowdive" data-artist-q value="${esc(saved?.q ?? "")}"
               aria-describedby="${idPrefix}-status" aria-controls="${idPrefix}-results">
      </div>
      <p class="artist-search__status mono" id="${idPrefix}-status" data-artist-status aria-live="polite">${esc(saved?.status ?? "")}</p>
      <ul class="artist-search__results" id="${idPrefix}-results" data-artist-results>${saved ? optionsHTML(saved.results, picked) : ""}</ul>
    </div>`;
}

/**
 * Wire up every artist search inside `root`.
 *   isPicked(name)  -> is this artist in the crate already?
 *   onPick({ name, deezerId, picture }), onUnpick(name)
 * Results come in as you type (debounced); arrow keys move between them.
 */
export function bindArtistSearch(root, { isPicked, onPick, onUnpick }) {
  let timer;
  let latest = 0;

  const parts = (el) => {
    const box = el.closest("[data-artist-search]");
    return {
      box,
      key: box.dataset.artistSearch,
      input: box.querySelector("[data-artist-q]"),
      status: box.querySelector("[data-artist-status]"),
      list: box.querySelector("[data-artist-results]"),
    };
  };

  const pickedNames = (results) => results.filter((a) => isPicked(a.name)).map((a) => a.name);

  function setStatus(key, status, text) {
    status.textContent = text;
    const saved = memory.get(key);
    if (saved) saved.status = text;
  }

  async function run(el) {
    const { key, input, status, list } = parts(el);
    const q = input.value.trim();
    if (q.length < 2) {
      list.innerHTML = "";
      status.textContent = "";
      memory.delete(key);
      return;
    }
    const ticket = (latest += 1);
    status.textContent = "Flipping through the crates…";
    try {
      const found = await searchArtists(q, 6);
      if (ticket !== latest) return;
      const text = found.length
        ? `${found.length} match${found.length === 1 ? "" : "es"}. Tap as many as you like.`
        : `Nobody called "${q}" on Deezer.`;
      memory.set(key, { q, results: found, status: text });
      // The box may have been redrawn while we waited.
      const live = document.querySelector(`[data-artist-search="${CSS.escape(key)}"]`) ?? parts(el).box;
      live.querySelector("[data-artist-status]").textContent = text;
      live.querySelector("[data-artist-results]").innerHTML = optionsHTML(found, pickedNames(found));
    } catch (err) {
      if (ticket === latest) status.textContent = err.message;
    }
  }

  root.addEventListener("input", (event) => {
    if (!event.target.matches("[data-artist-q]")) return;
    clearTimeout(timer);
    const el = event.target;
    const key = parts(el).key;
    const saved = memory.get(key);
    if (saved) saved.q = el.value;
    else memory.set(key, { q: el.value, results: [], status: "" });
    timer = setTimeout(() => run(el), 300);
  });

  root.addEventListener("keydown", (event) => {
    const t = event.target;
    if (t.matches("[data-artist-q]")) {
      if (event.key === "Enter") {
        event.preventDefault();
        clearTimeout(timer);
        run(t);
      } else if (event.key === "ArrowDown") {
        const first = parts(t).list.querySelector("button");
        if (first) {
          event.preventDefault();
          first.focus();
        }
      }
      return;
    }
    if (t.matches("[data-artist-pick]") && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const buttons = [...parts(t).list.querySelectorAll("button")];
      const i = buttons.indexOf(t) + (event.key === "ArrowDown" ? 1 : -1);
      if (i < 0) parts(t).input.focus();
      else buttons[Math.min(i, buttons.length - 1)].focus();
    }
  });

  root.addEventListener("click", (event) => {
    const pick = event.target.closest("[data-artist-pick]");
    if (!pick) return;
    const { key, status } = parts(pick);
    const index = pick.dataset.artistPick;
    const a = memory.get(key)?.results[Number(index)];
    if (!a) return;

    const wasPicked = isPicked(a.name);
    setStatus(key, status, wasPicked ? `Took ${a.name} out.` : `Added ${a.name}. Keep going, or search for someone else.`);
    if (wasPicked) onUnpick(a.name);
    else onPick({ name: a.name, deezerId: a.id, picture: a.picture });

    // The caller may have redrawn the page; update whichever box is there now
    // and put focus back on the same result.
    const live = document.querySelector(`[data-artist-search="${CSS.escape(key)}"]`);
    if (!live) return;
    const results = memory.get(key).results;
    live.querySelector("[data-artist-results]").innerHTML = optionsHTML(results, pickedNames(results));
    live.querySelector("[data-artist-status]").textContent = memory.get(key).status;
    live.querySelector(`[data-artist-pick="${index}"]`)?.focus({ preventScroll: true });
  });
}
