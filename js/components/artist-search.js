// Type an artist, pick from Deezer's matches (with photos), and they join
// your favorites. Used by the Sound quiz and the Sound page.

import { searchArtists } from "../api/deezer.js";
import { esc } from "../ui.js";
import { fansText } from "../sound/recommend.js";

export function artistSearchHTML({ idPrefix = "artist", label = "Add an artist you love" } = {}) {
  return `
    <div class="artist-search" data-artist-search>
      <label class="field__label" for="${idPrefix}-q">${esc(label)}</label>
      <div class="artist-search__row">
        <input class="input" id="${idPrefix}-q" type="search" autocomplete="off" spellcheck="false"
               placeholder="e.g. Big Thief, Kendrick Lamar, Slowdive" data-artist-q
               aria-describedby="${idPrefix}-status" aria-controls="${idPrefix}-results">
      </div>
      <p class="artist-search__status mono" id="${idPrefix}-status" data-artist-status aria-live="polite"></p>
      <ul class="artist-search__results" id="${idPrefix}-results" data-artist-results></ul>
    </div>`;
}

/**
 * Wire up every artist search inside `root`. onPick({ name, deezerId, picture }).
 * Results come in as you type (debounced); arrow keys move between them.
 */
export function bindArtistSearch(root, onPick) {
  let timer;
  let latest = 0;
  let results = [];

  const parts = (el) => {
    const box = el.closest("[data-artist-search]");
    return {
      box,
      input: box.querySelector("[data-artist-q]"),
      status: box.querySelector("[data-artist-status]"),
      list: box.querySelector("[data-artist-results]"),
    };
  };

  async function run(el) {
    const { input, status, list } = parts(el);
    const q = input.value.trim();
    if (q.length < 2) {
      list.innerHTML = "";
      status.textContent = "";
      return;
    }
    const ticket = (latest += 1);
    status.textContent = "Flipping through the crates…";
    try {
      const found = await searchArtists(q, 6);
      if (ticket !== latest) return;
      results = found;
      status.textContent = found.length ? `${found.length} match${found.length === 1 ? "" : "es"}. Pick one to add it.` : `Nobody called "${q}" on Deezer.`;
      list.innerHTML = found
        .map(
          (a, i) => `
          <li><button class="artist-search__option" type="button" data-artist-pick="${i}">
            ${a.picture ? `<img src="${esc(a.picture)}" alt="" width="44" height="44" loading="lazy">` : `<span class="artist-search__ph" aria-hidden="true">♪</span>`}
            <strong>${esc(a.name)}</strong>
            <span class="mono">${fansText(a.fans)} fans</span>
          </button></li>`
        )
        .join("");
    } catch (err) {
      if (ticket === latest) status.textContent = err.message;
    }
  }

  root.addEventListener("input", (event) => {
    if (!event.target.matches("[data-artist-q]")) return;
    clearTimeout(timer);
    const el = event.target;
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
    const a = results[Number(pick.dataset.artistPick)];
    if (!a) return;
    const { input, status, list } = parts(pick);
    input.value = "";
    list.innerHTML = "";
    status.textContent = `Added ${a.name}.`;
    onPick({ name: a.name, deezerId: a.id, picture: a.picture });
    // The caller may have re-rendered; refocus whichever search box is there now.
    (root.querySelector("[data-artist-q]") ?? input).focus();
  });
}
