// Sight results: museums and galleries near home, ranked against the Sight
// taste card, each with the reasons it ranked where it did.

import { store, uid } from "../store.js";
import { esc, toast, stars, localToday } from "../ui.js";
import { loadPlaces, loadOsm, mergeOsm } from "../sight/places.js";
import { rankPlaces } from "../sight/score.js";
import { KIND_LABEL, KINDS } from "../sight/classify.js";
import { summary } from "../api/wikipedia.js";
import { locationPickerHTML, bindLocationPicker } from "../components/location-picker.js";
import { SIGHT_INTERESTS, SIGHT_PACE, SIGHT_BUDGET, label } from "../taxonomy.js";

const KM_PER_MI = 1.609;

// View state survives re-renders (e.g. after rating a place).
const ui = {
  kind: "all",
  sort: "match",
  hideBeen: false,
  expanded: null,
  showPicker: false,
  shown: 12,
};
// osm: "pending" while OpenStreetMap is still answering, then "done" or "failed"
let data = { status: "idle", key: null, places: [], osm: "pending", osmAdded: 0, error: null };
const summaries = new Map(); // title -> summary | "loading" | "error"

// Batches: places already shown drop out of the next one ("New batch").
const batch = { n: 1, seen: new Set(), drawn: [], key: null };

const miles = (km) => (km == null ? "" : `${(km / KM_PER_MI).toFixed(1)} mi`);

// ---------- Small pieces ----------

function intro() {
  return `
    <section class="page-head wrap">
      <p class="kicker">Side B · Museums &amp; galleries</p>
      <h1>Sight</h1>
      <p class="page-head__lede">Start with a picture quiz built from the Art Institute of Chicago's collection. Then we'll find the museums and galleries near you that fit what you picked, and tell you why.</p>
    </section>
    <div class="wrap sight-intro">
      <ol class="soon__list">
        <li><span>01</span>Tap the artworks that stop you</li>
        <li><span>02</span>Tell us your pace, price and kind of room</li>
        <li><span>03</span>Get a ranked list of places near you, each with its reasons</li>
      </ol>
      <article class="stub stub--sight">
        <div class="stub__main">
          <p class="kicker">About two minutes</p>
          <h2>Take the Sight diagnostic</h2>
          <p>Eight short screens. You can retake it whenever your taste changes.</p>
          <div class="sight-intro__actions">
            <a class="btn btn--sight" href="#/sight/quiz">Start the quiz <span class="arrow" aria-hidden="true">→</span></a>
            <button class="btn btn--ghost btn--small" type="button" data-action="load-demo">Or load the demo</button>
          </div>
        </div>
        <div class="stub__tear" aria-hidden="true"><span>Admit one</span></div>
      </article>
    </div>`;
}

function placeholderArt(place) {
  const letter = (KIND_LABEL[place.primary] ?? "M")[0];
  return `<div class="label-card__placeholder kind--${place.primary}" aria-hidden="true"><span>${letter}</span></div>`;
}

function matchBadge(score) {
  return `
    <div class="match-badge" style="--score:${score}" role="img" aria-label="${score}% match">
      <span class="match-badge__num">${score}</span><span class="match-badge__label">match</span>
    </div>`;
}

function detail(r) {
  const p = r.place;
  const sum = p.wikipedia ? summaries.get(p.wikipedia) : null;
  let text;
  if (!p.wikipedia) text = `<p>${esc(p.description || "No wall text for this one yet. Go see for yourself.")}</p>`;
  else if (!sum || sum === "loading") text = `<p class="skeleton-lines" aria-busy="true"><span></span><span></span><span></span></p>`;
  else if (sum === "error") text = `<p>${esc(p.description || "Couldn't load the Wikipedia summary.")}</p>`;
  else text = `<p>${esc(sum.extract)}</p>`;

  const mapUrl = p.location
    ? `https://www.openstreetmap.org/?mlat=${p.location.lat}&mlon=${p.location.lon}#map=17/${p.location.lat}/${p.location.lon}`
    : null;
  const rating = r.been?.rating ?? 0;

  return `
    <div class="label-card__detail" id="detail-${esc(p.id)}">
      ${text}
      <ul class="label-card__links">
        ${p.website ? `<li><a href="${esc(p.website)}" target="_blank" rel="noopener">Website ↗</a></li>` : ""}
        ${sum && sum !== "loading" && sum !== "error" ? `<li><a href="${esc(sum.url)}" target="_blank" rel="noopener">Wikipedia ↗</a></li>` : ""}
        ${mapUrl ? `<li><a href="${mapUrl}" target="_blank" rel="noopener">Map ↗</a></li>` : ""}
        ${p.hours ? `<li class="mono">Hours: ${esc(p.hours)}</li>` : ""}
      </ul>
      <div class="rate" role="group" aria-label="${r.been ? "Your rating" : "Been here? Rate it"}">
        <span class="field__label">${r.been ? "Your rating" : "Been here? Rate it"}</span>
        <div class="rate__stars">
          ${[1, 2, 3, 4, 5]
            .map(
              (n) => `<button type="button" class="rate__star${n <= rating ? " is-on" : ""}" data-rate="${n}" data-place="${esc(p.id)}" aria-label="${n} star${n > 1 ? "s" : ""}" aria-pressed="${n === rating}">★</button>`
            )
            .join("")}
        </div>
      </div>
    </div>`;
}

function card(r, { featured = false } = {}) {
  const p = r.place;
  const open = ui.expanded === p.id;
  const facts = [
    miles(p.distanceKm),
    p.fee === false ? "Free" : p.fee === true ? "Paid entry" : null,
    r.been ? `Been · ${stars(r.been.rating)}` : null,
  ].filter(Boolean);

  return `
    <article class="label-card${featured ? " label-card--featured" : ""}${r.been ? " is-been" : ""}" data-place-card="${esc(p.id)}">
      <figure class="label-card__img">
        ${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" data-fallback="${esc(p.primary)}">` : placeholderArt(p)}
        ${matchBadge(r.score)}
      </figure>
      <div class="label-card__body">
        <p class="label-card__kind"><span class="kind-dot kind--${p.primary}"></span>${esc(KIND_LABEL[p.primary])}${p.types[0] && p.types[0] !== "museum" ? ` · ${esc(p.types[0])}` : ""}</p>
        <h3>${esc(p.name)}</h3>
        <p class="label-card__facts mono">${facts.map(esc).join(" · ")}</p>
        ${r.reasons.length ? `<ul class="reasons" aria-label="Why it's here">${r.reasons.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
        <button class="label-card__more" type="button" data-expand="${esc(p.id)}" aria-expanded="${open}" aria-controls="detail-${esc(p.id)}">
          ${open ? "Close the wall label" : "Read the wall label"} <span aria-hidden="true">${open ? "−" : "+"}</span>
        </button>
        ${open ? detail(r) : ""}
      </div>
    </article>`;
}

function osmNote() {
  if (data.osm === "pending") {
    return `<p class="sight-note mono"><span class="pulse" aria-hidden="true"></span>Checking OpenStreetMap for smaller galleries…</p>`;
  }
  if (data.osm === "failed") {
    return `<p class="sight-note mono">OpenStreetMap was busy, so some small galleries may be missing. Check back later for the full list.</p>`;
  }
  if (data.osmAdded) {
    return `<p class="sight-note mono">Includes ${data.osmAdded} smaller ${data.osmAdded === 1 ? "spot" : "spots"} from OpenStreetMap.</p>`;
  }
  return "";
}

function toolbar(ranked) {
  const counts = Object.fromEntries(KINDS.map((k) => [k, 0]));
  ranked.forEach((r) => {
    if (r.place.primary in counts) counts[r.place.primary] += 1;
  });
  const kinds = KINDS.filter((k) => counts[k]);
  const chip = (key, text, n) =>
    `<button class="filter-chip${ui.kind === key ? " is-on" : ""}" type="button" data-kind="${key}" aria-pressed="${ui.kind === key}">${esc(text)} <span>${n}</span></button>`;

  return `
    <div class="sight-toolbar" role="toolbar" aria-label="Filter and sort">
      <div class="sight-toolbar__kinds">
        ${chip("all", "All", ranked.length)}
        ${kinds.map((k) => chip(k, KIND_LABEL[k], counts[k])).join("")}
      </div>
      <div class="sight-toolbar__controls">
        <label class="switch">
          <input type="checkbox" data-hide-been ${ui.hideBeen ? "checked" : ""}>
          <span class="switch__track" aria-hidden="true"></span>
          <span>Hide places I've been</span>
        </label>
        <label class="select">
          <span class="visually-hidden">Sort by</span>
          <select data-sort>
            <option value="match" ${ui.sort === "match" ? "selected" : ""}>Best match</option>
            <option value="near" ${ui.sort === "near" ? "selected" : ""}>Nearest</option>
            <option value="hidden" ${ui.sort === "hidden" ? "selected" : ""}>Least known</option>
          </select>
        </label>
      </div>
    </div>`;
}

function results(profile) {
  const q = profile.sight.quiz;
  const ranked = rankPlaces(data.places, profile);

  let list = ranked.filter((r) => ui.kind === "all" || r.place.primary === ui.kind);
  if (ui.hideBeen) list = list.filter((r) => !r.been);
  if (ui.sort === "near") list = [...list].sort((a, b) => (a.place.distanceKm ?? 99) - (b.place.distanceKm ?? 99));
  if (ui.sort === "hidden") list = [...list].sort((a, b) => a.fame - b.fame || b.score - a.score);

  // A new home means a new pile of places.
  if (batch.key !== data.key) Object.assign(batch, { n: 1, seen: new Set(), drawn: [], key: data.key });
  const matching = list.length;
  list = list.filter((r) => !batch.seen.has(r.place.id));

  const [top, ...rest] = list;
  const visible = rest.slice(0, ui.shown);
  batch.drawn = top ? [top, ...visible].map((r) => r.place.id) : [];
  const left = list.length - batch.drawn.length;
  const newBatchButton = (text = "New batch", ghost = false) =>
    `<button class="btn ${ghost ? "btn--ghost" : "btn--sight"} btn--small batch-btn" type="button" data-new-batch><span class="batch-btn__icon" aria-hidden="true">↻</span> ${text}</button>`;

  return `
    ${toolbar(ranked)}
    ${osmNote()}
    ${
      !top
        ? matching
          ? `<div class="notice"><p><strong>You've seen every place that matches.</strong> Start the pile over?</p>${newBatchButton("Start over")}</div>`
          : `<div class="notice"><p><strong>Nothing matches those filters.</strong></p><button class="btn btn--small" type="button" data-kind="all">Show everything</button></div>`
        : `
      <div class="batch-bar">
        <p class="batch-bar__count"><span class="batch-bar__num">Batch ${batch.n}</span> <span class="mono">${left > 0 ? `${left} more ${left === 1 ? "place" : "places"} in the pile` : "Last of the pile"}</span></p>
        ${newBatchButton()}
      </div>
      <p class="kicker sight-top-label">${ui.sort === "match" && ui.kind === "all" ? "Top pick for you" : "First up"}</p>
      ${card(top, { featured: true })}
      <div class="label-grid">${visible.map((r) => card(r)).join("")}</div>
      <div class="sight-more batch-more">
        ${rest.length > ui.shown ? `<button class="btn btn--ghost" type="button" data-show-more>Show ${Math.min(12, rest.length - ui.shown)} more</button>` : ""}
        ${newBatchButton("Seen enough? New batch", rest.length > ui.shown)}
      </div>
    `
    }
    <p class="sight-credit mono">Places from Wikidata and OpenStreetMap · Summaries from Wikipedia · Scored on: ${esc(
      q.interests.map((i) => label(SIGHT_INTERESTS, i)).join(", ")
    )}</p>`;
}

function skeleton() {
  return `
    <div class="sight-loading" aria-busy="true" aria-live="polite">
      <p class="mono">Walking the neighborhood for museums…</p>
      <div class="label-card label-card--featured skeleton-card"><div class="skeleton"></div><div class="skeleton-lines"><span></span><span></span><span></span></div></div>
      <div class="label-grid">${'<div class="label-card skeleton-card"><div class="skeleton"></div><div class="skeleton-lines"><span></span><span></span></div></div>'.repeat(6)}</div>
    </div>`;
}

function body(profile) {
  if (data.status === "error") {
    return `
      <article class="stub sight-error">
        <div class="stub__main">
          <p class="kicker">Closed for installation</p>
          <h2>Couldn't load places</h2>
          <p>${esc(data.error)} These are free public services and sometimes get busy.</p>
          <button class="btn btn--sight btn--small" type="button" data-retry>Try again</button>
        </div>
        <div class="stub__tear" aria-hidden="true"><span>Back soon</span></div>
      </article>`;
  }
  if (data.status !== "ready") return skeleton();
  return results(profile);
}

// ---------- View ----------

function headerHTML(p) {
  const q = p.sight.quiz;
  return `
    <section class="page-head wrap sight-head">
      <p class="kicker">Sight · near ${esc(p.home.city)}</p>
      <h1>Rooms worth the trip</h1>
      <div class="sight-head__taste">
        <ul class="chips">
          ${q.interests.map((i) => `<li class="chip chip--fill">${esc(label(SIGHT_INTERESTS, i))}</li>`).join("")}
          <li class="chip">${esc(label(SIGHT_PACE, q.pace))}</li>
          <li class="chip">${esc(label(SIGHT_BUDGET, q.budget))}</li>
        </ul>
        <div class="sight-head__actions">
          <button class="btn btn--ghost btn--small" type="button" data-toggle-picker aria-expanded="${ui.showPicker}" aria-controls="sight-picker">Change city</button>
          <a class="btn btn--ghost btn--small" href="#/sight/quiz">Retake quiz</a>
        </div>
      </div>
      <div id="sight-picker" class="sight-head__picker" ${ui.showPicker ? "" : "hidden"}>
        ${locationPickerHTML(p.home, { idPrefix: "sight-loc" })}
      </div>
    </section>`;
}

// The results host may be swapped out by a re-render, so look it up fresh.
const currentHost = () => document.querySelector("[data-sight-host]");

async function ensureData(home) {
  const key = `${home.lat},${home.lon}`;
  if (data.key === key && data.status !== "idle") return;
  data = { status: "loading", key, places: [], osm: "pending", osmAdded: 0, error: null };
  const osmJob = loadOsm(home);

  // 1. Wikidata first: it's quick and has photos and descriptions.
  try {
    const places = await loadPlaces(home);
    if (data.key !== key) return;
    data = { ...data, status: "ready", places };
  } catch (err) {
    if (data.key !== key) return;
    // Wikidata is down: OpenStreetMap alone is better than nothing.
    try {
      const osm = await osmJob;
      if (data.key !== key) return;
      const places = mergeOsm([], osm, home);
      data = { ...data, status: "ready", places, osm: "done", osmAdded: places.length };
    } catch {
      data = { ...data, status: "error", error: err.message, osm: "failed" };
    }
    const host = currentHost();
    if (host) host.innerHTML = body(store.get());
    return;
  }
  const host = currentHost();
  if (host) host.innerHTML = body(store.get());

  // 2. Then merge OpenStreetMap's galleries and fees when they arrive.
  try {
    const osm = await osmJob;
    if (data.key !== key) return;
    const before = data.places.length;
    data.places = mergeOsm(data.places, osm, home);
    data.osm = "done";
    data.osmAdded = data.places.length - before;
  } catch {
    if (data.key !== key) return;
    data.osm = "failed";
  }
  const later = currentHost();
  if (later) repaint(later);
}

function loadSummary(place, host) {
  if (!place.wikipedia || summaries.has(place.wikipedia)) return;
  summaries.set(place.wikipedia, "loading");
  summary(place.wikipedia)
    .then((s) => summaries.set(place.wikipedia, s))
    .catch(() => summaries.set(place.wikipedia, "error"))
    .finally(() => {
      if (host.isConnected && ui.expanded === place.id) repaint(host);
    });
}

function repaint(host) {
  const focusKey = document.activeElement?.dataset?.expand ?? document.activeElement?.dataset?.kind;
  host.innerHTML = body(store.get());
  if (focusKey) {
    host.querySelector(`[data-expand="${CSS.escape(focusKey)}"], [data-kind="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  }
}

function rate(placeId, rating, host) {
  const place = data.places.find((p) => p.id === placeId);
  if (!place) return;
  const p = store.get();
  const existing = p.sight.log.find((v) => v.place === place.name);
  store.update((draft) => {
    const entry = draft.sight.log.find((v) => v.place === place.name);
    if (entry) entry.rating = rating;
    else
      draft.sight.log.unshift({
        id: uid(),
        place: place.name,
        date: localToday(),
        kind: place.primary,
        city: draft.home?.city ?? "",
        free: place.fee === false,
        rating,
        notes: "",
      });
  });
  toast(existing ? `Updated: ${place.name}, ${stars(rating)}` : `Pinned ${place.name} to your stub wall, ${stars(rating)}`);
  // The store update re-rendered the page; put focus back on the same star.
  document
    .querySelector(`[data-rate="${rating}"][data-place="${CSS.escape(placeId)}"]`)
    ?.focus({ preventScroll: true });
}

export default {
  title: "Sight",

  render({ profile: p }) {
    if (!p.sight.quiz) return `<div data-tone="sight">${intro()}</div>`;
    if (!p.home) {
      return `
        <div data-tone="sight">
          <section class="page-head wrap">
            <p class="kicker">Sight</p>
            <h1>Where are you?</h1>
            <p class="page-head__lede">Your taste card is ready. Tell us where to look.</p>
          </section>
          <section class="wrap" data-home-picker>${locationPickerHTML(null, { idPrefix: "sight-first" })}</section>
        </div>`;
    }
    return `
      <div data-tone="sight">
        ${headerHTML(p)}
        <section class="wrap sight-results" aria-labelledby="sight-results-title">
          <h2 class="visually-hidden" id="sight-results-title">Places near you</h2>
          <div data-sight-host aria-live="polite">${body(p)}</div>
        </section>
      </div>`;
  },

  mount(root) {
    const p = store.get();
    const setHome = (home) => {
      ui.showPicker = false;
      ui.expanded = null;
      store.update((d) => {
        d.home = home;
      });
      toast(`Now looking near ${home.city}.`);
    };

    const firstPicker = root.querySelector("[data-home-picker]");
    if (firstPicker) bindLocationPicker(firstPicker, setHome);

    const host = root.querySelector("[data-sight-host]");
    if (!host) return;

    const picker = root.querySelector("#sight-picker");
    bindLocationPicker(picker, setHome);
    root.querySelector("[data-toggle-picker]").addEventListener("click", (e) => {
      ui.showPicker = !ui.showPicker;
      picker.hidden = !ui.showPicker;
      e.currentTarget.setAttribute("aria-expanded", String(ui.showPicker));
      if (ui.showPicker) picker.querySelector("input")?.focus();
    });

    ensureData(p.home);
    if (ui.expanded) {
      const place = data.places.find((x) => x.id === ui.expanded);
      if (place) loadSummary(place, host);
    }

    host.addEventListener("click", (event) => {
      const t = event.target;
      const kind = t.closest("[data-kind]");
      if (kind) {
        ui.kind = kind.dataset.kind;
        ui.shown = 12;
        repaint(host);
        return;
      }
      const expand = t.closest("[data-expand]");
      if (expand) {
        const id = expand.dataset.expand;
        ui.expanded = ui.expanded === id ? null : id;
        const place = data.places.find((x) => x.id === id);
        if (ui.expanded && place) loadSummary(place, host);
        repaint(host);
        return;
      }
      const star = t.closest("[data-rate]");
      if (star) {
        rate(star.dataset.place, Number(star.dataset.rate), host);
        return;
      }
      if (t.closest("[data-show-more]")) {
        ui.shown += 12;
        repaint(host);
        return;
      }
      if (t.closest("[data-new-batch]")) {
        if (batch.drawn.length) {
          batch.drawn.forEach((id) => batch.seen.add(id));
          batch.n += 1;
        } else {
          batch.seen.clear();
          batch.n = 1;
          toast("Back to the top of the pile.");
        }
        ui.shown = 12;
        ui.expanded = null;
        repaint(host);
        host.querySelector("[data-new-batch]")?.focus({ preventScroll: true });
        const top = host.querySelector(".batch-bar, .notice");
        if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (t.closest("[data-retry]")) {
        data.status = "idle";
        host.innerHTML = skeleton();
        ensureData(store.get().home);
      }
    });

    host.addEventListener("change", (event) => {
      if (event.target.matches("[data-hide-been]")) {
        ui.hideBeen = event.target.checked;
        repaint(host);
        host.querySelector("[data-hide-been]")?.focus();
      } else if (event.target.matches("[data-sort]")) {
        ui.sort = event.target.value;
        repaint(host);
        host.querySelector("[data-sort]")?.focus();
      }
    });

    // Broken photo? Swap in the printed placeholder.
    host.addEventListener(
      "error",
      (event) => {
        const img = event.target;
        if (img.tagName !== "IMG" || !img.dataset.fallback) return;
        const div = document.createElement("div");
        div.className = `label-card__placeholder kind--${img.dataset.fallback}`;
        div.setAttribute("aria-hidden", "true");
        div.innerHTML = `<span>${(KIND_LABEL[img.dataset.fallback] ?? "M")[0]}</span>`;
        img.replaceWith(div);
      },
      true
    );
  },
};
