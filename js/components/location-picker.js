// "Where are you?" Type a city or share your location. Used by the Sight
// quiz and the results page; it will be reused by Sound.

import { searchCity, reverse, locateMe } from "../api/geocode.js";
import { esc } from "../ui.js";

export function locationPickerHTML(current, { idPrefix = "loc" } = {}) {
  return `
    <div class="loc-picker" data-loc-picker>
      ${
        current
          ? `<p class="loc-picker__current"><span class="mono">Searching near</span> <strong>${esc(current.city)}</strong></p>`
          : ""
      }
      <form class="loc-picker__form" data-loc-form role="search">
        <label class="field__label" for="${idPrefix}-city">${current ? "Somewhere else?" : "Your city"}</label>
        <div class="loc-picker__row">
          <input class="input" id="${idPrefix}-city" name="city" type="search" autocomplete="address-level2"
                 placeholder="e.g. St. Louis, Chicago, Austin" required minlength="2">
          <button class="btn btn--small" type="submit">Find</button>
        </div>
      </form>
      <button class="btn btn--ghost btn--small loc-picker__geo" type="button" data-loc-geo>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="3" fill="currentColor"/><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
        Use my location
      </button>
      <p class="loc-picker__status" data-loc-status aria-live="polite"></p>
      <ul class="loc-picker__results" data-loc-results></ul>
    </div>`;
}

/**
 * Wire up a picker inside `root`. Calls onPick({ city, lat, lon }).
 * Listeners live on `root`, so call this once per root element.
 */
export function bindLocationPicker(root, onPick) {
  const status = (msg) => {
    const el = root.querySelector("[data-loc-status]");
    if (el) el.textContent = msg;
  };
  const list = () => root.querySelector("[data-loc-results]");
  let results = [];

  root.addEventListener("submit", async (event) => {
    const form = event.target.closest("[data-loc-form]");
    if (!form) return;
    event.preventDefault();
    const text = form.city.value.trim();
    if (text.length < 2) return;
    status("Looking…");
    list().innerHTML = "";
    try {
      results = await searchCity(text);
      if (!results.length) {
        status(`No towns called "${text}". Try adding a state or country.`);
        return;
      }
      status(results.length === 1 ? "Found it:" : "Which one?");
      list().innerHTML = results
        .map(
          (r, i) => `
          <li><button class="loc-picker__option" type="button" data-loc-pick="${i}">
            <strong>${esc(r.city)}</strong><span>${esc(r.label)}</span>
          </button></li>`
        )
        .join("");
      list().querySelector("button")?.focus();
    } catch (err) {
      status(err.message);
    }
  });

  root.addEventListener("click", async (event) => {
    const pick = event.target.closest("[data-loc-pick]");
    if (pick) {
      const r = results[Number(pick.dataset.locPick)];
      if (r) onPick({ city: r.city, lat: r.lat, lon: r.lon });
      return;
    }
    if (event.target.closest("[data-loc-geo]")) {
      status("Asking your browser…");
      try {
        const { lat, lon } = await locateMe();
        status("Got it. Finding the nearest town…");
        let place;
        try {
          place = await reverse(lat, lon);
        } catch {
          place = { city: "Your location", lat, lon };
        }
        onPick(place);
      } catch (err) {
        status(err.message);
      }
    }
  });
}
