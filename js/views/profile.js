import { summarize } from "../store.js";
import { GENRE_LABEL } from "../sound/genres.js";
import { esc, formatDate } from "../ui.js";
import {
  VENUE_SIZES,
  FREQUENCY,
  SIGHT_INTERESTS,
  SIGHT_PACE,
  SIGHT_FAME,
  SIGHT_MOOD,
  SIGHT_BUDGET,
  label,
} from "../taxonomy.js";

const chips = (items, fill = false) =>
  `<ul class="chips">${items
    .map((item) => `<li class="chip${fill ? " chip--fill" : ""}">${esc(item)}</li>`)
    .join("")}</ul>`;

function emptyCard(kind, title, body, href) {
  return `
    <div class="taste-card__empty">
      <h3>${title}</h3>
      <p>${body}</p>
      <a class="btn btn--${kind} btn--small" href="${href}">Take the ${kind === "sound" ? "Sound" : "Sight"} diagnostic <span class="arrow" aria-hidden="true">→</span></a>
    </div>`;
}

function soundCard(p) {
  const q = p.sound.quiz;
  const band = `
    <div class="taste-card__band">
      <h2>Sound</h2>
      <span class="mono">${q ? `Taken ${formatDate(q.takenAt)}` : "Not taken"}</span>
    </div>`;

  if (!q) {
    return `<article class="taste-card taste-card--sound">${band}${emptyCard(
      "sound",
      "No Sound taste yet",
      "Fill your crate with artists you love, then tell us your genres, energy and favorite size of room.",
      "#/sound/quiz"
    )}</article>`;
  }

  const favorites = p.sound.favorites.map((f) => f.name);
  return `
    <article class="taste-card taste-card--sound">
      ${band}
      <div class="taste-card__body">
        <div>
          <span class="field__label" id="energy-label">Energy</span>
          <div class="meter" role="meter" aria-labelledby="energy-label" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(q.energy * 100)}">
            <div class="meter__fill" style="--value:${q.energy}"></div>
          </div>
          <div class="meter__ends" aria-hidden="true"><span>Seated &amp; teary</span><span>Mosh pit</span></div>
        </div>
        <div>
          <span class="field__label">Genres</span>
          ${chips(q.genres.map((g) => GENRE_LABEL[g] ?? g), true)}
        </div>
        <div>
          <span class="field__label">Rooms</span>
          ${chips(q.venueSizes.map((v) => label(VENUE_SIZES, v)))}
        </div>
        ${favorites.length ? `<div><span class="field__label">Favorites</span>${chips(favorites)}</div>` : ""}
        <dl class="spec">
          <div><dt>Radius</dt><dd>${q.radiusMi} mi</dd></div>
          <div><dt>Digs</dt><dd>${q.adventurous >= 0.65 ? "Deep" : q.adventurous >= 0.3 ? "Medium" : "Shallow"}</dd></div>
          <div><dt>Goes out</dt><dd>${label(FREQUENCY, q.frequency)}</dd></div>
        </dl>
      </div>
    </article>`;
}

function sightCard(p) {
  const q = p.sight.quiz;
  const band = `
    <div class="taste-card__band">
      <h2>Sight</h2>
      <span class="mono">${q ? `Taken ${formatDate(q.takenAt)}` : "Not taken"}</span>
    </div>`;

  if (!q) {
    return `<article class="taste-card taste-card--sight">${band}${emptyCard(
      "sight",
      "No Sight taste yet",
      "Tap the artworks and objects that pull you in, then tell us how you like to wander.",
      "#/sight/quiz"
    )}</article>`;
  }

  return `
    <article class="taste-card taste-card--sight">
      ${band}
      <div class="taste-card__body">
        <div>
          <span class="field__label">Drawn to</span>
          ${chips(q.interests.map((i) => label(SIGHT_INTERESTS, i)), true)}
        </div>
        <div>
          <span class="field__label" id="adventure-label">Adventurousness</span>
          <div class="meter" role="meter" aria-labelledby="adventure-label" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(q.adventurous * 100)}">
            <div class="meter__fill" style="--value:${q.adventurous}"></div>
          </div>
          <div class="meter__ends" aria-hidden="true"><span>Greatest hits</span><span>Surprise me</span></div>
        </div>
        <div>
          <span class="field__label">Rooms</span>
          ${chips([label(SIGHT_MOOD, q.mood), label(SIGHT_FAME, q.fame)])}
        </div>
        <dl class="spec">
          <div><dt>Pace</dt><dd>${label(SIGHT_PACE, q.pace)}</dd></div>
          <div><dt>Budget</dt><dd>${label(SIGHT_BUDGET, q.budget)}</dd></div>
          <div><dt>Home</dt><dd>${esc(p.home?.city?.split(",")[0] ?? "Not set")}</dd></div>
        </dl>
      </div>
    </article>`;
}

export default {
  title: "Your profile",

  render({ profile: p }) {
    const s = summarize(p);
    const avg = s.avgRating ? s.avgRating.toFixed(1) : "–";
    return `
      <section class="page-head wrap">
        <p class="kicker">${p.meta.isDemo ? "Your profile · Demo loaded" : "Your profile"}</p>
        <h1>Taste, on file</h1>
        <p class="page-head__lede">Everything Sound &amp; Sight knows about you is here, and only here: it's stored in this browser and never sent anywhere. Export a copy if you switch devices.</p>
        <p><a class="btn btn--ghost btn--small" href="#/wall">Log a show or visit on your stub wall <span class="arrow" aria-hidden="true">→</span></a></p>
      </section>

      <section class="wrap tally" aria-label="Totals">
        <div class="tally__item"><strong>${s.shows}</strong><span>Shows logged</span></div>
        <div class="tally__item"><strong>${s.visits}</strong><span>Visits logged</span></div>
        <div class="tally__item"><strong>${s.favorites}</strong><span>Favorite artists</span></div>
        <div class="tally__item"><strong>${avg}</strong><span>Average rating</span></div>
      </section>

      <section class="wrap taste-grid" aria-label="Taste cards">
        ${soundCard(p)}
        ${sightCard(p)}
      </section>

      <section class="wrap data-panel" aria-labelledby="data-title">
        <h2 id="data-title">Your data</h2>
        <ul class="data-list">
          <li>
            <div><h3>Export</h3><p>Download your whole profile as a small JSON file.</p></div>
            <button class="btn btn--ghost" type="button" data-action="export">Export profile</button>
          </li>
          <li>
            <div><h3>Import</h3><p>Load a profile you exported earlier. It replaces what's here.</p></div>
            <button class="btn btn--ghost" type="button" data-action="import">Import file</button>
          </li>
          <li>
            <div><h3>Demo</h3><p>Borrow a finished St. Louis profile to see every feature with real data.</p></div>
            <button class="btn btn--ghost" type="button" data-action="load-demo">Load demo profile</button>
          </li>
          <li>
            <div><h3>Start over</h3><p>Erase quiz answers, favorites and your entire stub wall.</p></div>
            <button class="btn btn--danger" type="button" data-action="reset">Clear profile</button>
          </li>
        </ul>
      </section>`;
  },
};
