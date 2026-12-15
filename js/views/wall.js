// The Stub Wall: every show and museum visit pinned up as a ticket stub.
// Tap a stub to flip it for notes; edit or remove it from the back.

import { store, uid } from "../store.js";
import { esc, toast, confirmDialog, formatDate, stars, plural } from "../ui.js";
import { openStubForm } from "../components/stub-form.js";
import { VENUE_SIZES, label } from "../taxonomy.js";
import { KIND_LABEL } from "../sight/classify.js";

const ui = {
  type: "all", // all | show | visit
  sort: "newest", // newest | oldest | rating
  query: "",
  flipped: new Set(),
  fresh: null, // id of a just-pinned stub, for the stamp-in animation
};

// ---------- Data ----------

function entries(p) {
  const shows = p.sound.log.map((e) => ({ ...e, type: "show", name: e.artist, where: e.venue }));
  const visits = p.sight.log.map((e) => ({ ...e, type: "visit", name: e.place, where: e.city }));
  return [...shows, ...visits];
}

function filtered(all) {
  const q = ui.query.trim().toLowerCase();
  let list = all.filter((e) => ui.type === "all" || e.type === ui.type);
  if (q) {
    list = list.filter((e) =>
      [e.name, e.where, e.city, e.notes, ...(e.tags ?? [])].join(" ").toLowerCase().includes(q)
    );
  }
  const byDate = (a, b) => b.date.localeCompare(a.date);
  if (ui.sort === "newest") list.sort(byDate);
  if (ui.sort === "oldest") list.sort((a, b) => -byDate(a, b));
  if (ui.sort === "rating") list.sort((a, b) => b.rating - a.rating || byDate(a, b));
  return list;
}

// A stable little tilt per stub, so the wall looks hand-pinned.
function tilt(id) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 7) - 3) * 0.6;
}

function serial(all, entry) {
  const ordered = [...all].sort((a, b) => a.date.localeCompare(b.date));
  return String(ordered.findIndex((e) => e.id === entry.id) + 1).padStart(4, "0");
}

// ---------- Pieces ----------

function front(e, all) {
  const no = serial(all, e);
  const date = formatDate(e.date);
  const ratingLabel = `${e.rating} out of 5 stars`;

  if (e.type === "show") {
    return `
      <button class="ticket ticket--show" type="button" data-flip="${esc(e.id)}"
              aria-label="${esc(`${e.name}, ${e.where || "venue unknown"}, ${date}, ${ratingLabel}. Show notes`)}">
        <span class="ticket__main">
          <span class="ticket__top mono"><span>Live</span><span>${esc(label(VENUE_SIZES, e.venueSize ?? "club"))}</span></span>
          <span class="ticket__title">${esc(e.name)}</span>
          <span class="ticket__where">${esc(e.where || "Somewhere loud")}</span>
          <span class="ticket__meta mono">${esc(date)}${e.city ? ` · ${esc(e.city.split(",")[0])}` : ""}</span>
          <span class="ticket__stars" aria-hidden="true">${stars(e.rating)}</span>
        </span>
        <span class="ticket__tear mono" aria-hidden="true"><span>Admit one</span><span>No. ${no}</span></span>
      </button>`;
  }

  return `
    <button class="ticket ticket--visit" type="button" data-flip="${esc(e.id)}"
            aria-label="${esc(`${e.name}, ${date}, ${ratingLabel}. Show notes`)}">
      <span class="ticket__band mono"><span>Admission</span><span>${e.free ? "Free" : "Paid"}</span></span>
      <span class="ticket__main">
        <span class="ticket__kind mono"><span class="kind-dot kind--${esc(e.kind ?? "general")}"></span>${esc(KIND_LABEL[e.kind] ?? "Museum")}</span>
        <span class="ticket__title">${esc(e.name)}</span>
        <span class="ticket__meta mono">${esc(date)}${e.city ? ` · ${esc(e.city.split(",")[0])}` : ""}</span>
        <span class="ticket__stars" aria-hidden="true">${stars(e.rating)}</span>
      </span>
      <span class="ticket__foot mono" aria-hidden="true">Valid for one visit · No. ${no}</span>
    </button>`;
}

function back(e) {
  return `
    <div class="ticket ticket--back ticket--back-${e.type}">
      <p class="ticket__top mono"><span>${e.type === "show" ? "Notes from the show" : "Notes from the visit"}</span></p>
      <p class="ticket__notes">${e.notes ? esc(e.notes) : '<span class="ticket__empty">No notes yet. Add what you want to remember.</span>'}</p>
      ${e.tags?.length ? `<ul class="chips">${e.tags.map((t) => `<li class="chip">${esc(t)}</li>`).join("")}</ul>` : ""}
      <div class="ticket__actions">
        <button class="btn btn--small btn--ghost" type="button" data-edit="${esc(e.id)}">Edit</button>
        <button class="btn btn--small btn--danger" type="button" data-remove="${esc(e.id)}">Remove</button>
        <button class="ticket__flipback" type="button" data-flip="${esc(e.id)}" aria-label="Flip back">↺</button>
      </div>
    </div>`;
}

function stubCard(e, all) {
  const flipped = ui.flipped.has(e.id);
  return `
    <li class="stub-card${flipped ? " is-flipped" : ""}${ui.fresh === e.id ? " is-fresh" : ""}" style="--tilt:${tilt(e.id)}deg" data-card="${esc(e.id)}">
      <div class="stub-card__inner">
        <div class="stub-card__face stub-card__face--front" ${flipped ? "inert" : ""}>${front(e, all)}</div>
        <div class="stub-card__face stub-card__face--back" ${flipped ? "" : "inert"}>${back(e)}</div>
      </div>
    </li>`;
}

function wallHTML(all) {
  const list = filtered(all);
  if (!all.length) {
    return `
      <div class="wall-empty">
        <article class="stub">
          <div class="stub__main">
            <p class="kicker">Nothing pinned yet</p>
            <h2>A bare wall</h2>
            <p>Log the last show you saw or the last museum you wandered. Every stub you pin sharpens your recommendations.</p>
            <div class="wall-empty__actions">
              <button class="btn btn--sound" type="button" data-new="show">Log a show</button>
              <button class="btn btn--sight" type="button" data-new="visit">Log a visit</button>
              <button class="btn btn--ghost btn--small" type="button" data-action="load-demo">Or load the demo</button>
            </div>
          </div>
          <div class="stub__tear" aria-hidden="true"><span>Admit one</span><span class="stub__serial">No. 0001</span></div>
        </article>
      </div>`;
  }
  if (!list.length) {
    return `<div class="notice"><p><strong>No stubs match${ui.query ? ` "${esc(ui.query)}"` : ""}.</strong></p><button class="btn btn--small" type="button" data-clear-filters>Clear filters</button></div>`;
  }

  // Group by year unless sorting by rating.
  if (ui.sort === "rating") {
    return `<ul class="stub-grid" role="list">${list.map((e) => stubCard(e, all)).join("")}</ul>`;
  }
  const years = new Map();
  for (const e of list) {
    const y = e.date.slice(0, 4);
    if (!years.has(y)) years.set(y, []);
    years.get(y).push(e);
  }
  return [...years]
    .map(
      ([year, items]) => `
      <section class="wall-year" aria-labelledby="year-${year}">
        <h2 class="wall-year__label" id="year-${year}"><span>${year}</span><small class="mono">${plural(items.length, "stub")}</small></h2>
        <ul class="stub-grid" role="list">${items.map((e) => stubCard(e, all)).join("")}</ul>
      </section>`
    )
    .join("");
}

function statsHTML(p, all) {
  if (!all.length) return "";
  const avg = all.reduce((s, e) => s + e.rating, 0) / all.length;
  const venueCounts = new Map();
  p.sound.log.forEach((e) => e.venue && venueCounts.set(e.venue, (venueCounts.get(e.venue) ?? 0) + 1));
  const [topVenue, topCount] = [...venueCounts].sort((a, b) => b[1] - a[1])[0] ?? [];
  const first = [...all].sort((a, b) => a.date.localeCompare(b.date))[0];
  return `
    <dl class="wall-stats">
      <div><dt>Stubs</dt><dd>${all.length}</dd></div>
      <div><dt>Average</dt><dd>${avg.toFixed(1)}★</dd></div>
      <div><dt>Home venue</dt><dd>${topVenue ? `${esc(topVenue)} <small>×${topCount}</small>` : "–"}</dd></div>
      <div><dt>Since</dt><dd>${first.date.slice(0, 4)}</dd></div>
    </dl>`;
}

function toolbarHTML(all) {
  const count = (t) => all.filter((e) => t === "all" || e.type === t).length;
  const seg = (value, text) => `
    <label><input type="radio" name="wall-type" value="${value}" ${ui.type === value ? "checked" : ""}><span>${text} <small>${count(value)}</small></span></label>`;
  return `
    <div class="wall-toolbar" role="toolbar" aria-label="Filter the wall">
      <div class="segmented segmented--small" role="radiogroup" aria-label="Show">
        ${seg("all", "All")}${seg("show", "Shows")}${seg("visit", "Visits")}
      </div>
      <label class="wall-search">
        <span class="visually-hidden">Search stubs</span>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="15" height="15"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M11 11l4 4" stroke="currentColor" stroke-width="2"/></svg>
        <input class="input" type="search" placeholder="Search artists, venues, notes…" value="${esc(ui.query)}" data-wall-search>
      </label>
      <label class="select">
        <span class="visually-hidden">Sort</span>
        <select data-wall-sort>
          <option value="newest" ${ui.sort === "newest" ? "selected" : ""}>Newest first</option>
          <option value="oldest" ${ui.sort === "oldest" ? "selected" : ""}>Oldest first</option>
          <option value="rating" ${ui.sort === "rating" ? "selected" : ""}>Highest rated</option>
        </select>
      </label>
    </div>`;
}

// ---------- Actions ----------

function findEntry(id) {
  const p = store.get();
  const show = p.sound.log.find((e) => e.id === id);
  if (show) return { type: "show", entry: show };
  const visit = p.sight.log.find((e) => e.id === id);
  if (visit) return { type: "visit", entry: visit };
  return null;
}

async function newStub(kind) {
  const p = store.get();
  const venues = [...new Set(p.sound.log.map((e) => e.venue).filter(Boolean))].sort();
  const result = await openStubForm({ kind, venues, defaultCity: p.home?.city ?? "" });
  if (!result) return;
  const id = uid();
  store.update((d) => {
    const list = result.kind === "show" ? d.sound.log : d.sight.log;
    list.unshift({ id, ...result.data });
  });
  ui.fresh = id;
  ui.type = "all";
  ui.query = "";
  const name = result.data.artist ?? result.data.place;
  toast(`Pinned ${name} to the wall.`);
  requestAnimationFrame(() => {
    const card = document.querySelector(`[data-card="${CSS.escape(id)}"]`);
    card?.scrollIntoView({ block: "center", behavior: "smooth" });
    card?.querySelector("[data-flip]")?.focus({ preventScroll: true });
    ui.fresh = null;
  });
}

async function editStub(id) {
  const found = findEntry(id);
  if (!found) return;
  const p = store.get();
  const venues = [...new Set(p.sound.log.map((e) => e.venue).filter(Boolean))].sort();
  const result = await openStubForm({ kind: found.type, entry: found.entry, venues });
  if (!result) {
    document.querySelector(`[data-edit="${CSS.escape(id)}"]`)?.focus();
    return;
  }
  store.update((d) => {
    const list = found.type === "show" ? d.sound.log : d.sight.log;
    const i = list.findIndex((e) => e.id === id);
    if (i >= 0) list[i] = { ...list[i], ...result.data };
  });
  toast("Stub updated.");
  document.querySelector(`[data-edit="${CSS.escape(id)}"]`)?.focus();
}

async function removeStub(id) {
  const found = findEntry(id);
  if (!found) return;
  const name = found.entry.artist ?? found.entry.place;
  const ok = await confirmDialog({
    title: "Take it down?",
    body: `Remove ${name} (${formatDate(found.entry.date)}) from your wall? It also stops counting toward your recommendations.`,
    confirmLabel: "Remove stub",
  });
  if (!ok) return;

  const key = found.type === "show" ? "sound" : "sight";
  const index = store.get()[key].log.findIndex((e) => e.id === id);
  store.update((d) => {
    d[key].log = d[key].log.filter((e) => e.id !== id);
  });
  ui.flipped.delete(id);
  toast(`Removed ${name}.`, {
    action: {
      label: "Undo",
      onClick: () => {
        store.update((d) => {
          d[key].log.splice(Math.max(0, index), 0, found.entry);
        });
        toast(`${name} is back on the wall.`);
      },
    },
  });
}

function flip(id, host) {
  const card = host.querySelector(`[data-card="${CSS.escape(id)}"]`);
  if (!card) return;
  const on = !ui.flipped.has(id);
  on ? ui.flipped.add(id) : ui.flipped.delete(id);
  card.classList.toggle("is-flipped", on);
  const frontFace = card.querySelector(".stub-card__face--front");
  const backFace = card.querySelector(".stub-card__face--back");
  frontFace.inert = on;
  backFace.inert = !on;
  // Move focus to the face that's now showing.
  const target = on ? backFace.querySelector("[data-edit]") : frontFace.querySelector("[data-flip]");
  setTimeout(() => target?.focus({ preventScroll: true }), on ? 250 : 0);
}

// ---------- View ----------

export default {
  title: "Stub wall",

  render({ profile: p }) {
    const all = entries(p);
    return `<div data-wall-root>
      <section class="page-head wrap wall-head">
        <p class="kicker">Your history</p>
        <div class="wall-head__row">
          <h1>Stub wall</h1>
          <div class="wall-head__actions">
            <button class="btn btn--sound" type="button" data-new="show">+ Log a show</button>
            <button class="btn btn--sight" type="button" data-new="visit">+ Log a visit</button>
          </div>
        </div>
        <p class="page-head__lede">Every show and every museum you've been to, pinned up. Tap a stub to flip it over. Your ratings tune both sets of recommendations.</p>
        ${statsHTML(p, all)}
      </section>
      <section class="wrap wall" aria-label="Your stubs">
        ${all.length ? toolbarHTML(all) : ""}
        <div data-wall-host>${wallHTML(all)}</div>
      </section>
    </div>`;
  },

  mount(main) {
    // Listen on the view's own wrapper (re-created every render), not <main>,
    // so handlers never pile up across renders.
    const root = main.querySelector("[data-wall-root]");
    const host = root.querySelector("[data-wall-host]");
    const repaint = () => {
      host.innerHTML = wallHTML(entries(store.get()));
    };

    root.addEventListener("click", (event) => {
      const t = event.target;
      const create = t.closest("[data-new]");
      if (create) return void newStub(create.dataset.new);
      const flipBtn = t.closest("[data-flip]");
      if (flipBtn) return void flip(flipBtn.dataset.flip, host);
      const edit = t.closest("[data-edit]");
      if (edit) return void editStub(edit.dataset.edit);
      const remove = t.closest("[data-remove]");
      if (remove) return void removeStub(remove.dataset.remove);
      if (t.closest("[data-clear-filters]")) {
        ui.type = "all";
        ui.query = "";
        root.querySelector("[data-wall-search]").value = "";
        root.querySelector('input[name="wall-type"][value="all"]').checked = true;
        repaint();
      }
    });

    root.addEventListener("change", (event) => {
      const t = event.target;
      if (t.name === "wall-type") {
        ui.type = t.value;
        repaint();
      } else if (t.matches("[data-wall-sort]")) {
        ui.sort = t.value;
        repaint();
      }
    });

    root.addEventListener("input", (event) => {
      if (!event.target.matches("[data-wall-search]")) return;
      ui.query = event.target.value;
      repaint();
    });

    // Escape flips any open stub back.
    root.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      const card = event.target.closest?.(".stub-card.is-flipped");
      if (card) flip(card.dataset.card, host);
    });
  },
};
