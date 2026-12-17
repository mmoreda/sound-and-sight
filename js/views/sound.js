// Sound: who to hear next (artists traced from the ones you love, each with a
// 30-second preview) and where to go (live-music rooms near home).

import { store, uid } from "../store.js";
import { esc, toast, stars, plural } from "../ui.js";
import { seedsFrom, seedSignature, gather, enrich, rank, fansText } from "../sound/recommend.js";
import { loadWikidataVenues, loadOsmVenues, mergeVenues, rankVenues, unlistedRooms } from "../sound/venues.js";
import { GENRE_LABEL } from "../sound/genres.js";
import { planNight, directionsUrl, walkMinutes, milesText } from "../sound/night.js";
import { KIND_LABEL } from "../sight/classify.js";
import { player } from "../sound/player.js";
import { findArtist } from "../api/deezer.js";
import { boothHTML, syncPlayer } from "../components/booth.js";
import { artistSearchHTML, bindArtistSearch } from "../components/artist-search.js";
import { locationPickerHTML, bindLocationPicker } from "../components/location-picker.js";
import { VENUE_SIZES, label } from "../taxonomy.js";

const KM_PER_MI = 1.609;

const ui = { tab: "artists", crateOpen: false, shelves: 4, size: "all", night: null };

// Night-out plans per venue id: { status, plan, error, pick }.
const nights = new Map();
let lastRanked = [];

// Recommendations: "loading" (first time), "refreshing" (old list still shown), "ready", "empty", "error".
let recs = { status: "idle", sig: null, candidates: [], reserve: [], progress: null, missed: [], error: null };

// Batches: artists already shown on each tab this visit drop out, so every
// "New batch" brings faces you haven't seen. More come from recs.reserve.
const seen = { artists: new Set(), songs: new Set() };
const batch = { artists: 1, songs: 1 };
const digging = { artists: false, songs: false };
// Exactly who was last drawn on each tab (the list can re-rank underneath
// while the next batch loads in the background).
const drawn = { artists: [], songs: [] };
let rooms = { status: "idle", key: null, venues: [], osm: "pending", error: null };

const host = (name) => document.querySelector(`[data-sound-host="${name}"]`);

// ---------- Intro (no quiz yet) ----------

function intro() {
  return `
    <section class="page-head wrap">
      <p class="kicker">Side A · New music</p>
      <h1>Sound</h1>
      <p class="page-head__lede">Tell us who you love. We'll find who you haven't heard yet: if you like one artist, here's who else to check out, thirty seconds of each, and where that sound plays near you.</p>
    </section>
    <div class="wrap sight-intro">
      <ol class="soon__list">
        <li><span>01</span>Fill your crate with artists you love</li>
        <li><span>02</span>Tell us your genres, energy and favorite size of room</li>
        <li><span>03</span>Discover who sounds like them, then where to hear it live</li>
      </ol>
      <article class="stub">
        <div class="stub__main">
          <p class="kicker">About two minutes</p>
          <h2>Take the Sound diagnostic</h2>
          <p>Seven short screens. Shows you rate on your stub wall sharpen it over time.</p>
          <div class="sight-intro__actions">
            <a class="btn btn--sound" href="#/sound/quiz">Start the quiz <span class="arrow" aria-hidden="true">→</span></a>
            <button class="btn btn--ghost btn--small" type="button" data-action="load-demo">Or load the demo</button>
          </div>
        </div>
        <div class="stub__tear" aria-hidden="true"><span>Admit one</span></div>
      </article>
    </div>`;
}

// ---------- Header, crate and tabs ----------

function crateHTML(p) {
  const list = p.sound.favorites;
  return `
    <div id="sound-crate" class="sound-crate" ${ui.crateOpen ? "" : "hidden"}>
      ${artistSearchHTML({ idPrefix: "crate-artist", picked: list.map((f) => f.name) })}
      <div class="crate">
        <p class="field__label">In your crate · ${list.length}</p>
        <ul class="crate__list" role="list">
          ${list
            .map(
              (f) => `
            <li class="crate__item">
              ${f.picture ? `<img src="${esc(f.picture)}" alt="" width="40" height="40">` : `<span class="crate__ph" aria-hidden="true">${esc(f.name[0])}</span>`}
              <span>${esc(f.name)}</span>
              <button type="button" class="crate__remove" data-unfav="${esc(f.id)}" aria-label="Remove ${esc(f.name)}">×</button>
            </li>`
            )
            .join("")}
        </ul>
      </div>
    </div>`;
}

function headerHTML(p) {
  const q = p.sound.quiz;
  return `
    <section class="page-head wrap sight-head">
      <p class="kicker">Sound · traced from your crate</p>
      <h1>Who to hear next</h1>
      <div class="sight-head__taste">
        <ul class="chips">
          ${q.genres.map((g) => `<li class="chip chip--fill">${esc(GENRE_LABEL[g] ?? g)}</li>`).join("")}
          ${q.venueSizes.map((s) => `<li class="chip">${esc(label(VENUE_SIZES, s))}</li>`).join("")}
        </ul>
        <div class="sight-head__actions">
          <button class="btn btn--ghost btn--small" type="button" data-toggle-crate aria-expanded="${ui.crateOpen}" aria-controls="sound-crate">Edit my crate (${p.sound.favorites.length})</button>
          <a class="btn btn--ghost btn--small" href="#/sound/quiz">Retake quiz</a>
        </div>
      </div>
      ${crateHTML(p)}
    </section>`;
}

function tabsHTML() {
  const tab = (key, text) => `
    <button class="sound-tab" type="button" role="tab" id="tab-${key}" aria-controls="panel-${key}"
            aria-selected="${ui.tab === key}" tabindex="${ui.tab === key ? 0 : -1}" data-tab="${key}">${text}</button>`;
  return `
    <div class="wrap">
      <div class="sound-tabs" role="tablist" aria-label="Sound results">
        ${tab("artists", "New to you")}
        ${tab("songs", "Songs to try")}
        ${tab("venues", "Where to go")}
      </div>
    </div>`;
}

// ---------- Artist cards ----------

function matchBadge(score) {
  return `
    <div class="match-badge" style="--score:${score}" role="img" aria-label="${score}% match">
      <span class="match-badge__num">${score}</span><span class="match-badge__label">match</span>
    </div>`;
}

function playButton(c) {
  const st = player.state();
  const on = st.key === String(c.artist.id);
  const track = c.tracks?.[0];
  const title = track?.title ?? "a preview";
  return `
    <button class="play${on && st.playing ? " is-playing" : ""}" type="button" data-play="${c.artist.id}"
            aria-pressed="${on && st.playing}" aria-label="Play ${esc(title)} by ${esc(c.artist.name)}"
            style="--progress:${on ? st.progress : 0}">
      <svg class="play__icon play__icon--play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>
      <svg class="play__icon play__icon--pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>
    </button>`;
}

const tourUrl = (name) => `https://www.songkick.com/search?type=artists&query=${encodeURIComponent(name)}`;

function artistCard(c, { featured = false, h = "h3" } = {}) {
  const a = c.artist;
  const track = c.tracks?.[0];
  const st = player.state();
  const spinning = st.key === String(a.id) && st.playing;
  return `
    <article class="poster${featured ? " poster--featured" : ""}${spinning ? " is-spinning" : ""}" data-artist-card="${a.id}">
      <div class="poster__art">
        <span class="poster__vinyl" aria-hidden="true"><span style="background-image:url('${esc(track?.cover ?? a.picture ?? "")}')"></span></span>
        <figure class="poster__photo">
          ${a.pictureBig || a.picture ? `<img src="${esc(featured ? a.pictureBig ?? a.picture : a.picture)}" alt="" loading="lazy" width="250" height="250">` : ""}
        </figure>
        ${matchBadge(c.score)}
        ${playButton(c)}
      </div>
      <div class="poster__body">
        <p class="poster__tier mono">${esc(label(VENUE_SIZES, c.tier))}-sized · ${fansText(a.fans)} fans</p>
        <${h} class="poster__name">${esc(a.name)}</${h}>
        ${track ? `<p class="poster__track"><span class="mono">Side A</span> “${esc(track.title)}”${track.album ? ` <span class="poster__album">from ${esc(track.album)}</span>` : ""}</p>` : ""}
        ${c.reasons.length ? `<ul class="reasons" aria-label="Why it's here">${c.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
        <div class="poster__actions">
          <button class="btn btn--small" type="button" data-fav="${a.id}">+ Add to crate</button>
          <button class="btn btn--ghost btn--small" type="button" data-skip="${a.id}">Not for me</button>
        </div>
        <ul class="poster__links">
          <li><a href="${tourUrl(a.name)}" target="_blank" rel="noopener">Tour dates ↗</a></li>
          <li><a href="${esc(a.link)}" target="_blank" rel="noopener">Full songs on Deezer ↗</a></li>
        </ul>
      </div>
    </article>`;
}

function loadingHTML() {
  const pr = recs.progress;
  const text = !pr
    ? "Pulling records…"
    : pr.phase === "seeds"
      ? `Tracing your crate: ${pr.done} of ${pr.total} artists`
      : `Cueing up previews: ${pr.done} of ${pr.total}`;
  const pct = pr?.total ? Math.round(((pr.phase === "seeds" ? 0 : 50) + (pr.done / pr.total) * 50)) : 5;
  return `
    <div class="sound-loading" aria-busy="true">
      <div class="sound-loading__record" aria-hidden="true"></div>
      <div>
        <p class="mono" data-progress-text role="status">${esc(text)}</p>
        <div class="sound-loading__bar" aria-hidden="true"><span data-progress-bar style="width:${pct}%"></span></div>
      </div>
    </div>`;
}

function artistsBody(p) {
  if (recs.status === "empty") {
    return `
      <div class="notice">
        <p><strong>Your crate is empty.</strong> Add a few artists you love and we'll find who else to check out.</p>
        <button class="btn btn--small" type="button" data-toggle-crate>Fill my crate</button>
      </div>`;
  }
  if (recs.status === "error") {
    return `
      <article class="stub sight-error">
        <div class="stub__main">
          <p class="kicker">Needle skipped</p>
          <h2>Couldn't trace your crate</h2>
          <p>${esc(recs.error)} Check the spelling of the artists in your crate, or try again in a minute: Deezer is a free public service and sometimes gets busy.</p>
          <button class="btn btn--sound btn--small" type="button" data-retry>Try again</button>
        </div>
        <div class="stub__tear" aria-hidden="true"><span>Back soon</span></div>
      </article>`;
  }
  if (recs.status === "loading" || recs.status === "idle") return loadingHTML();

  // Anyone you've since added, logged or skipped drops out right away, and
  // so does anyone from an earlier batch.
  const { top, shelves: shown, all: shelves, shown: onScreen } = artistBatch(p);
  drawn.artists = onScreen.map((c) => c.artist.name.toLowerCase());
  if (!top) {
    return recs.reserve.length || seen.artists.size
      ? `<div class="notice"><p><strong>You've been through this batch.</strong> Dig up the next one.</p>${batchButton("artists")}</div>`
      : `<div class="notice"><p><strong>We've run out of new names.</strong> Add more artists to your crate to widen the search.</p></div>`;
  }
  return `
    ${batchBarHTML(p)}
    ${recs.status === "refreshing" ? `<p class="sight-note mono"><span class="pulse" aria-hidden="true"></span>Re-tracing your crate…</p>` : ""}
    ${recs.missed.length ? `<p class="sight-note mono">Couldn't find ${esc(recs.missed.join(", "))} on Deezer.</p>` : ""}
    <p class="kicker sight-top-label">Your best new find</p>
    ${artistCard(top, { featured: true })}
    ${shown.map((s, i) => shelfHTML(s, i, p)).join("")}
    <div class="sight-more batch-more">
      ${shelves.length > ui.shelves ? `<button class="btn btn--ghost" type="button" data-show-more>More of your artists (${shelves.length - ui.shelves})</button>` : ""}
      ${batchButton("artists", { label: "Not feeling these? New batch", ghost: shelves.length > ui.shelves })}
    </div>
    <p class="sight-credit mono">Related artists, photos and previews from Deezer · Backup previews from iTunes · Traced from ${plural(seedsFrom(p).filter((s) => s.weight > 0).length, "artist")} you love</p>`;
}

// ---------- Batches ----------

/** Ranked picks that haven't been shown on this tab yet. */
function freshRanked(p, kind) {
  const hide = [...p.sound.skipped, ...p.sound.favorites.map((f) => f.name), ...p.sound.log.map((s) => s.artist)];
  return rank(recs.candidates, p.sound.quiz, hide).filter(
    (c) => !seen[kind].has(c.artist.name.toLowerCase()) && (kind === "artists" || c.tracks?.length)
  );
}

/** Who's on screen in the New to you tab right now. */
function artistBatch(p) {
  const [top, ...rest] = freshRanked(p, "artists");
  if (!top) return { top: null, shelves: [], all: [], shown: [] };
  // Rotate which of your artists lead, so each batch opens somewhere new.
  const grouped = shelvesFrom(rest, p);
  const start = grouped.length ? ((batch.artists - 1) * 4) % grouped.length : 0;
  const all = [...grouped.slice(start), ...grouped.slice(0, start)];
  const shelves = all.slice(0, ui.shelves);
  return { top, shelves, all, shown: [top, ...shelves.flatMap((s) => s.items)] };
}

function pileSize(p, kind) {
  const fresh = freshRanked(p, kind);
  const onScreen = kind === "artists" ? artistBatch(p).shown.length : new Set(mixtape(p).map((s) => s.artistId)).size;
  return Math.max(0, fresh.length - onScreen) + recs.reserve.length;
}

function batchButton(kind, { label = kind === "songs" ? "New tape" : "New batch", ghost = false } = {}) {
  const busy = digging[kind];
  return `<button class="btn ${ghost ? "btn--ghost" : "btn--sound"} btn--small batch-btn${busy ? " is-busy" : ""}" type="button" data-new-batch="${kind}" ${busy ? 'aria-disabled="true"' : ""}>
      <span class="batch-btn__icon" aria-hidden="true">↻</span> ${busy ? "Digging…" : label}
    </button>`;
}

function batchBarHTML(p) {
  const left = pileSize(p, "artists");
  return `
    <div class="batch-bar">
      <p class="batch-bar__count"><span class="batch-bar__num">Batch ${batch.artists}</span> <span class="mono">${left ? `${left} more artists in the pile` : "Last of the pile"}</span></p>
      ${batchButton("artists")}
    </div>`;
}

/**
 * Keep this batch plus the next one's worth of unseen picks ready, digging
 * into the reserve. `quiet` is the background prefetch: it never resets.
 */
async function topUp(p, kind, { quiet = false } = {}) {
  const need = kind === "artists" ? 36 : 22;
  const sig = recs.sig;
  while (freshRanked(p, kind).length < need && recs.reserve.length) {
    const next = recs.reserve.splice(0, 16);
    await enrich(next);
    if (recs.sig !== sig) return;
    recs.candidates.push(...next);
  }
  if (!quiet && !freshRanked(p, kind).length) {
    seen[kind].clear();
    batch[kind] = 0;
    toast("That's everyone we found. Back to the top of the pile.");
  }
}

async function newBatch(kind) {
  if (digging[kind] || (recs.status !== "ready" && recs.status !== "refreshing")) return;
  const p = store.get();
  drawn[kind].forEach((id) => seen[kind].add(id));
  if (kind === "songs" && player.state().key?.startsWith("song:")) player.stop();
  digging[kind] = true;
  paintArtists();
  try {
    await topUp(p, kind);
  } finally {
    digging[kind] = false;
  }
  batch[kind] += 1;
  if (kind === "artists") ui.shelves = 4;
  paintArtists();
  prefetch();
  const panel = document.getElementById(`panel-${kind}`);
  if (panel && panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** Load the next batch in the background so the button feels instant. */
let prefetching = false;
async function prefetch() {
  if (prefetching || !recs.reserve.length) return;
  prefetching = true;
  try {
    const p = store.get();
    await topUp(p, "artists", { quiet: true });
    await topUp(p, "songs", { quiet: true });
  } catch {
    // It'll dig on demand instead.
  } finally {
    prefetching = false;
  }
}

// ---------- "If you like…" shelves ----------

const SHELF_SIZE = 3;

/** Group picks under the artist of yours that led to them most strongly. */
function shelvesFrom(picks, p) {
  const shelves = new Map();
  for (const s of seedsFrom(p)) if (s.weight > 0) shelves.set(s.name.toLowerCase(), { seed: s, items: [] });
  for (const c of picks) {
    const links = c.links
      .filter((l) => l.seed.weight > 0)
      .sort((a, b) => b.seed.weight * b.closeness - a.seed.weight * a.closeness);
    for (const l of links) {
      const shelf = shelves.get(l.seed.name.toLowerCase());
      if (shelf && shelf.items.length < SHELF_SIZE) {
        shelf.items.push(c);
        break;
      }
    }
  }
  return [...shelves.values()].filter((s) => s.items.length);
}


/** The room size most of a shelf's artists play. */
function shelfTier(items) {
  const counts = {};
  items.forEach((c) => (counts[c.tier] = (counts[c.tier] ?? 0) + 1));
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

/** Rooms near home, ranked for you (null until they've loaded). */
function rankedRooms(p) {
  if (!p.home || rooms.status !== "ready") return null;
  // Rooms on your stub wall that the map sources don't list still count.
  const mine = unlistedRooms(rooms.venues, p).map((h) => ({
    id: `log:${h.name}`,
    name: h.name,
    types: [],
    capacity: null,
    distanceKm: null,
    location: null,
    website: null,
    wikipedia: null,
    source: "log",
  }));
  lastRanked = rankVenues([...rooms.venues, ...mine], p);
  return lastRanked;
}

/** "Where this sound plays near you": rooms the size these artists play. */
function shelfRoomsHTML(tier, p) {
  const where = p.home ? ` near ${esc(p.home.city)}` : "";
  const head = `<p class="shelf__live-label mono">Hear this sound live${where}</p>`;
  if (!p.home) {
    return `${head}<p class="shelf__live-note">Set your home city in <button class="link-button" type="button" data-tab="venues">Where to go</button> to see rooms.</p>`;
  }
  if (rooms.status === "error") return `${head}<p class="shelf__live-note">Venue maps are busy right now. Try <button class="link-button" type="button" data-tab="venues">Where to go</button> in a minute.</p>`;
  const ranked = rankedRooms(p);
  if (!ranked) return `${head}<p class="shelf__live-note mono"><span class="pulse" aria-hidden="true"></span>Finding rooms…</p>`;
  const fit = ranked.filter((r) => r.size === tier);
  const picks = (fit.length ? fit : ranked).slice(0, 2);
  if (!picks.length) return "";
  return `
    ${head}
    <ul class="shelf__rooms">
      ${picks
        .map(
          (r) => `
        <li><button class="shelf__room" type="button" data-goto-room="${esc(r.venue.id)}">
          <strong>${esc(r.venue.name)}</strong>
          <span class="mono">${esc(label(VENUE_SIZES, r.size))}${r.venue.distanceKm != null ? ` · ${(r.venue.distanceKm / KM_PER_MI).toFixed(1)} mi` : ""}</span>
          <span class="shelf__room-cta">Plan a night <span aria-hidden="true">→</span></span>
        </button></li>`
        )
        .join("")}
    </ul>
    <p class="shelf__live-note">${fit.length ? `${esc(label(VENUE_SIZES, tier))}-sized rooms, where acts like these usually play.` : "The rooms near you that fit your taste best."} Tap <em>Tour dates</em> on any artist to see when they're next in town.</p>`;
}

function shelfHTML({ seed, items }, i, p) {
  const fav = p.sound.favorites.find((f) => f.name.toLowerCase() === seed.name.toLowerCase());
  const lead = seed.favorite
    ? "If you like"
    : `You gave them ${stars(Math.round(seed.rating ?? 4))} live${seed.venue ? ` at ${esc(seed.venue)}` : ""}`;
  const tier = shelfTier(items);
  return `
    <section class="shelf" aria-labelledby="shelf-${i}">
      <header class="shelf__head">
        ${seedPhotoHTML(seed.name, fav?.picture)}
        <h3 class="shelf__title" id="shelf-${i}"><span class="mono">${lead}</span> ${esc(seed.name)}</h3>
        <p class="shelf__then">check out <span aria-hidden="true">↓</span></p>
      </header>
      <div class="poster-grid poster-grid--shelf">${items.map((c) => artistCard(c, { h: "h4" })).join("")}</div>
      <div class="shelf__live" data-shelf-rooms="${esc(tier)}">${shelfRoomsHTML(tier, p)}</div>
    </section>`;
}

// Photos for the artists of yours that head each shelf (looked up once).
const seedPhotos = new Map();

function seedPhotoHTML(name, saved) {
  const src = saved ?? seedPhotos.get(name.toLowerCase());
  return `<span class="shelf__seed" aria-hidden="true" data-seed="${esc(name)}">${src ? `<img src="${esc(src)}" alt="" width="56" height="56" loading="lazy">` : `<span>${esc(name[0])}</span>`}</span>`;
}

function fillSeedPhotos() {
  document.querySelectorAll(".shelf__seed[data-seed]:not(:has(img))").forEach(async (el) => {
    const name = el.dataset.seed;
    try {
      const artist = await findArtist(name);
      if (!artist?.picture) return;
      seedPhotos.set(name.toLowerCase(), artist.picture);
      document.querySelectorAll(`.shelf__seed[data-seed="${CSS.escape(name)}"]`).forEach((s) => (s.outerHTML = seedPhotoHTML(name)));
    } catch {
      // The initial stays.
    }
  });
}

/** Refresh just the room strips (rooms load separately from artists). */
function paintShelfRooms() {
  const p = store.get();
  document.querySelectorAll("[data-shelf-rooms]").forEach((el) => {
    el.innerHTML = shelfRoomsHTML(el.dataset.shelfRooms, p);
  });
}

async function gotoRoom(root, id) {
  selectTab(root, "venues");
  ui.size = "all";
  const done = toggleNight(id, { open: true });
  const scroll = () => document.getElementById(nightId({ id }))?.closest(".room")?.scrollIntoView({ behavior: "smooth", block: "start" });
  requestAnimationFrame(scroll);
  await done;
  scroll();
}

// ---------- Songs to try (the mixtape) ----------

const TAPE_ARTISTS = 10;
const TAPE_SECOND_SONGS = 6;

/** A tracklist from the artists who sound like your crate: one song from
 *  each of the top ten, then a second song from the top six. */
function mixtape(p) {
  if (recs.status !== "ready" && recs.status !== "refreshing") return [];
  const ranked = freshRanked(p, "songs");
  const song = (c, t) => ({
    key: `song:${t.id}`,
    artistId: c.artist.id,
    artist: c.artist.name,
    title: t.title,
    url: t.preview,
    link: t.link,
    source: "deezer",
    exact: true,
    album: t.album,
    cover: t.cover,
    why: c.reasons[0] ?? null,
  });
  return [
    ...ranked.slice(0, TAPE_ARTISTS).map((c) => song(c, c.tracks[0])),
    ...ranked.slice(0, TAPE_SECOND_SONGS).filter((c) => c.tracks[1]).map((c) => song(c, c.tracks[1])),
  ];
}

function trackRow(s, i) {
  return `
    <li class="track">
      <span class="track__num mono" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span>
      <button class="play play--small" type="button" data-play="${esc(s.key)}" aria-pressed="false" aria-label="Play ${esc(s.title)} by ${esc(s.artist)}">
        <svg class="play__icon play__icon--play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>
        <svg class="play__icon play__icon--pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>
      </button>
      ${s.cover ? `<img class="track__cover" src="${esc(s.cover)}" alt="" width="56" height="56" loading="lazy">` : `<span class="track__cover" aria-hidden="true"></span>`}
      <div class="track__main">
        <h3 class="track__title">${esc(s.title)}</h3>
        <p class="track__by">${esc(s.artist)}${s.album ? ` · <em>${esc(s.album)}</em>` : ""}</p>
        ${s.why ? `<p class="track__why">${esc(s.why)}</p>` : ""}
      </div>
      <div class="track__actions">
        <button class="btn btn--ghost btn--small" type="button" data-fav="${s.artistId}" aria-label="Add ${esc(s.artist)} to your crate">+ Crate</button>
        ${s.link ? `<a class="mono track__link" href="${esc(s.link)}" target="_blank" rel="noopener">Full song ↗</a>` : ""}
      </div>
    </li>`;
}

function songsBody(p) {
  if (recs.status !== "ready" && recs.status !== "refreshing") return artistsBody(p);
  const songs = mixtape(p);
  if (!songs.length) {
    return recs.reserve.length || seen.songs.size
      ? `<div class="notice"><p><strong>That tape's played out.</strong> Dub the next one.</p>${batchButton("songs")}</div>`
      : `<div class="notice"><p><strong>No songs to suggest yet.</strong> Add more artists to your crate to widen the search.</p></div>`;
  }
  const artists = new Set(songs.map((s) => s.artist)).size;
  drawn.songs = songs.map((s) => s.artist.toLowerCase());
  const st = player.state();
  const rolling = Boolean(st.queue && st.playing);
  return `
    <section class="tape${rolling ? " is-rolling" : ""}" data-tape aria-label="Mixtape">
      <div class="tape__label">
        <div class="tape__shell" aria-hidden="true">
          <span class="tape__reel"></span><span class="tape__window"></span><span class="tape__reel"></span>
        </div>
        <div class="tape__text">
          <p class="kicker">Tape ${batch.songs} · mixed from your crate</p>
          <p class="tape__title">Songs to try</p>
          <p class="tape__meta mono">${songs.length} songs · ${artists} artists who sound like yours · about ${Math.round((songs.length * 30) / 60)} minutes of previews</p>
        </div>
        <div class="tape__buttons">
          <button class="btn btn--sound tape__play" type="button" data-tape-play>${rolling ? "❚❚ Pause the tape" : "▶ Play the tape"}</button>
          ${batchButton("songs", { ghost: true })}
          <p class="tape__pile mono">${pileSize(p, "songs")} more artists in the pile</p>
        </div>
      </div>
      <ol class="tracklist">${songs.map(trackRow).join("")}</ol>
    </section>
    <p class="sight-credit mono">30-second previews from Deezer. The tape plays straight through; tap any song to start from there.</p>`;
}

function playSong(key) {
  const songs = mixtape(store.get());
  const song = songs.find((s) => s.key === key);
  if (song) player.toggle(song, { queue: songs });
}

function playTape() {
  const st = player.state();
  if (st.queue && st.key) return player.pauseResume();
  const songs = mixtape(store.get());
  if (songs.length) player.toggle(songs[0], { queue: songs });
}

// ---------- Venues ----------

const nightId = (v) => `night-${v.id.replace(/[^a-z0-9]+/gi, "-")}`;

function nightHTML(v) {
  const n = nights.get(v.id);
  const wrap = (inner) => `<div class="night-plan" id="${nightId(v)}" aria-live="polite">${inner}</div>`;

  if (!n || n.status === "loading") {
    return wrap(`<p class="night-plan__loading mono"><span class="pulse" aria-hidden="true"></span>Walking the blocks around ${esc(v.name)}…</p>`);
  }
  if (n.status === "error") {
    return wrap(`<p>${esc(n.error)}</p><button class="btn btn--small" type="button" data-night-retry>Try again</button>`);
  }
  const { plan } = n;
  if (!plan.stops.length) {
    return wrap(`<p class="night-plan__empty">No museums or galleries within a short ride of ${esc(v.name)}. Just go for the music.</p>`);
  }

  const stop = plan.stops[n.pick] ?? plan.stops[0];
  const p = stop.place;
  const trip = plan.ride ? `A short ride (${milesText(stop.km)})` : `A ${walkMinutes(stop.km)}-minute walk (${milesText(stop.km)})`;
  const others = plan.stops.map((s, i) => ({ s, i })).filter(({ i }) => i !== (plan.stops[n.pick] ? n.pick : 0));

  return wrap(`
    <p class="night-plan__head"><span class="mono">Make a night of it</span>
      ${plan.personal ? "Picked with your Sight taste card." : `Generic picks for now. <a href="#/sight/quiz">Take the Sight quiz</a> to make them yours.`}</p>
    <ol class="night-plan__plan">
      <li class="night-plan__step">
        <span class="night-plan__when mono">Afternoon</span>
        <div>
          <p class="night-plan__name">${esc(p.name)}</p>
          <p class="night-plan__meta mono">${esc(KIND_LABEL[p.primary] ?? "Museum")} · ${stop.score}% match${p.fee === false ? " · Free" : ""}</p>
          ${stop.reasons.length ? `<ul class="reasons">${stop.reasons.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
        </div>
      </li>
      <li class="night-plan__step night-plan__step--walk">
        <span class="night-plan__when mono">Then</span>
        <div>
          <p>${trip} to ${esc(v.name)}.</p>
          ${p.location ? `<a class="night-plan__dir mono" href="${directionsUrl(p.location, plan.location, plan.ride)}" target="_blank" rel="noopener">${plan.ride ? "Directions" : "Walking directions"} ↗</a>` : ""}
        </div>
      </li>
      <li class="night-plan__step night-plan__step--show">
        <span class="night-plan__when mono">Doors</span>
        <div>
          <p class="night-plan__name">${esc(v.name)}</p>
          <p class="night-plan__meta mono">${v.website ? `<a href="${esc(v.website)}" target="_blank" rel="noopener">See who's playing ↗</a>` : "Check tonight's lineup"}</p>
        </div>
      </li>
    </ol>
    ${
      others.length
        ? `<div class="night-plan__swap"><span class="mono">Or swap in</span>${others
            .map(({ s, i }) => `<button class="filter-chip" type="button" data-night-pick="${i}">${esc(s.place.name)} <span>${milesText(s.km)}</span></button>`)
            .join("")}</div>`
        : ""
    }
    <p class="night-plan__note">Most museums close around 5, so go in the afternoon and eat on the way.</p>`);
}

async function toggleNight(id, { open } = {}) {
  const opening = open ?? ui.night !== id;
  ui.night = opening ? id : null;
  if (ui.night && !nights.has(id)) {
    const r = lastRanked.find((x) => x.venue.id === id);
    if (!r) return;
    nights.set(id, { status: "loading", pick: 0 });
    paintRooms();
    try {
      const plan = await planNight(r.venue, store.get());
      if (plan.location && !r.venue.location) r.venue.location = plan.location;
      nights.set(id, { status: "ready", plan, pick: 0 });
    } catch (err) {
      nights.set(id, { status: "error", error: err.message, pick: 0 });
    }
  }
  paintRooms();
}

function roomRow(r) {
  const v = r.venue;
  const mapUrl = v.location
    ? `https://www.openstreetmap.org/?mlat=${v.location.lat}&mlon=${v.location.lon}#map=17/${v.location.lat}/${v.location.lon}`
    : null;
  const facts = [
    label(VENUE_SIZES, r.size),
    v.distanceKm != null ? `${(v.distanceKm / KM_PER_MI).toFixed(1)} mi` : null,
    v.types[0] && !/^(theater|music venue)$/.test(v.types[0]) ? v.types[0] : null,
    v.source === "log" ? "From your stub wall" : null,
  ].filter(Boolean);
  return `
    <li class="room${r.history ? " is-been" : ""}">
      <span class="room__score" role="img" aria-label="${r.score}% match">${r.score}</span>
      <div class="room__main">
        <h3>${esc(v.name)}</h3>
        <p class="room__facts mono">${facts.map(esc).join(" · ")}</p>
        ${r.reasons.length ? `<ul class="reasons">${r.reasons.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
      </div>
      <ul class="room__links">
        ${v.website ? `<li><a href="${esc(v.website)}" target="_blank" rel="noopener">Calendar ↗</a></li>` : ""}
        ${v.wikipedia ? `<li><a href="https://en.wikipedia.org/wiki/${encodeURIComponent(v.wikipedia.replace(/ /g, "_"))}" target="_blank" rel="noopener">Wikipedia ↗</a></li>` : ""}
        ${mapUrl ? `<li><a href="${mapUrl}" target="_blank" rel="noopener">Map ↗</a></li>` : ""}
      </ul>
      <div class="room__night">
        <button class="btn btn--ghost btn--small" type="button" data-night="${esc(v.id)}"
                aria-expanded="${ui.night === v.id}" aria-controls="${nightId(v)}">
          ${ui.night === v.id ? "Hide the plan" : "Make a night of it"} <span aria-hidden="true">${ui.night === v.id ? "−" : "+"}</span>
        </button>
        ${ui.night === v.id ? nightHTML(v) : ""}
      </div>
    </li>`;
}

function venuesBody(p) {
  if (!p.home) {
    return `
      <div class="sound-home-picker" data-home-picker>
        <p>Tell us where home is and we'll find the rooms.</p>
        ${locationPickerHTML(null, { idPrefix: "sound-home" })}
      </div>`;
  }
  if (rooms.status === "error") {
    return `<div class="notice"><p><strong>Couldn't load venues.</strong> ${esc(rooms.error)}</p><button class="btn btn--small" type="button" data-retry-rooms>Try again</button></div>`;
  }
  if (rooms.status !== "ready") {
    return `<div class="sound-loading" aria-busy="true"><div class="sound-loading__record" aria-hidden="true"></div><p class="mono" role="status">Checking which rooms have a stage…</p></div>`;
  }

  const ranked = rankedRooms(p);
  const counts = {};
  ranked.forEach((r) => (counts[r.size] = (counts[r.size] ?? 0) + 1));
  const list = ranked.filter((r) => ui.size === "all" || r.size === ui.size);
  const chip = (key, text, n) =>
    `<button class="filter-chip${ui.size === key ? " is-on" : ""}" type="button" data-size="${key}" aria-pressed="${ui.size === key}">${esc(text)} <span>${n}</span></button>`;

  return `
    <div class="sight-toolbar" role="toolbar" aria-label="Filter rooms by size">
      <div class="sight-toolbar__kinds">
        ${chip("all", "All rooms", ranked.length)}
        ${Object.keys(VENUE_SIZES).filter((k) => counts[k]).map((k) => chip(k, VENUE_SIZES[k], counts[k])).join("")}
      </div>
    </div>
    ${
      rooms.osm === "down"
        ? `<p class="sight-note mono">Wikidata and OpenStreetMap are both busy, so these are just the rooms from your stub wall. <button class="link-button" type="button" data-retry-rooms>Try the map again</button></p>`
        : rooms.osm === "pending"
        ? `<p class="sight-note mono"><span class="pulse" aria-hidden="true"></span>Checking OpenStreetMap for smaller clubs…</p>`
        : rooms.osm === "failed"
          ? `<p class="sight-note mono">OpenStreetMap was busy, so some small clubs may be missing. Check back later.</p>`
          : ""
    }
    <ol class="rooms">${list.map(roomRow).join("")}</ol>
    <p class="sight-credit mono">Venues from Wikidata and OpenStreetMap · Within ${p.sound.quiz.radiusMi} miles of ${esc(p.home.city)}</p>`;
}

// ---------- Data ----------

async function ensureRecs(p) {
  const seeds = seedsFrom(p);
  const sig = seedSignature(seeds);
  if (recs.sig === sig && recs.status !== "idle") return;
  if (!seeds.some((s) => s.weight > 0)) {
    recs = { ...recs, status: "empty", sig, candidates: [], reserve: [] };
    paintArtists();
    return;
  }
  // Keep the old list on screen only when the crate grew (e.g. "Add to crate");
  // a different profile or a smaller crate gets a clean loading state.
  const names = seeds.map((s) => s.name.toLowerCase());
  const hadList = recs.candidates.length > 0 && (recs.seedNames ?? []).every((n) => names.includes(n));
  if (!hadList) {
    seen.artists.clear();
    seen.songs.clear();
    batch.artists = 1;
    batch.songs = 1;
  }
  recs = {
    ...recs,
    status: hadList ? "refreshing" : "loading",
    candidates: hadList ? recs.candidates : [],
    sig,
    seedNames: names,
    progress: null,
    error: null,
  };
  paintArtists();

  const onProgress = (progress) => {
    if (recs.sig !== sig) return;
    recs.progress = progress;
    const text = document.querySelector("[data-progress-text]");
    const bar = document.querySelector("[data-progress-bar]");
    if (!text || !bar) return;
    text.textContent =
      progress.phase === "seeds"
        ? `Tracing your crate: ${progress.done} of ${progress.total} artists`
        : `Cueing up previews: ${progress.done} of ${progress.total}`;
    bar.style.width = `${(progress.phase === "seeds" ? 0 : 50) + (progress.total ? (progress.done / progress.total) * 50 : 0)}%`;
  };

  try {
    const result = await gather(p, seeds, onProgress);
    if (recs.sig !== sig) return;
    if (!result.resolvedSeeds) throw new Error("Deezer didn't recognize any of your artists, or didn't answer.");
    recs = { ...recs, status: "ready", candidates: result.candidates, reserve: result.reserve, missed: result.missedSeeds };
    paintArtists();
    prefetch();
    return;
  } catch (err) {
    if (recs.sig !== sig) return;
    recs = hadList ? { ...recs, status: "ready" } : { ...recs, status: "error", error: err.message };
  }
  paintArtists();
}

async function ensureRooms(p) {
  if (!p.home) return;
  const key = `${p.home.lat},${p.home.lon},${p.sound.quiz.radiusMi}`;
  if (rooms.key === key && rooms.status !== "idle") return;
  rooms = { status: "loading", key, venues: [], osm: "pending", error: null };
  const osmJob = loadOsmVenues(p.home, p.sound.quiz.radiusMi);
  osmJob.catch(() => {});

  try {
    rooms.venues = await loadWikidataVenues(p.home, p.sound.quiz.radiusMi);
    rooms.status = "ready";
  } catch (err) {
    try {
      rooms.venues = mergeVenues([], await osmJob, p.home);
      rooms = { ...rooms, status: "ready", osm: "done" };
    } catch {
      // Both map sources are down. Rooms from the stub wall still work.
      rooms = p.sound.log.some((s) => s.venue)
        ? { ...rooms, status: "ready", venues: [], osm: "down", error: err.message }
        : { ...rooms, status: "error", error: err.message, osm: "failed" };
    }
    if (rooms.key === key) paintRooms();
    return;
  }
  if (rooms.key !== key) return;
  paintRooms();

  try {
    const extra = await osmJob;
    if (rooms.key !== key) return;
    rooms.venues = mergeVenues(rooms.venues, extra, p.home);
    rooms.osm = "done";
  } catch {
    if (rooms.key !== key) return;
    rooms.osm = "failed";
  }
  paintRooms();
}

function keepFocus(el, fn) {
  const active = document.activeElement;
  const sel = ["data-play", "data-tape-play", "data-new-batch", "data-size", "data-show-more", "data-night", "data-night-pick"].find((a) => active?.hasAttribute?.(a));
  const value = sel ? active.getAttribute(sel) : null;
  fn();
  if (sel) el.querySelector(`[${sel}${value ? `="${CSS.escape(value)}"` : ""}]`)?.focus({ preventScroll: true });
}

function paintArtists() {
  const el = host("artists");
  if (el) keepFocus(el, () => (el.innerHTML = artistsBody(store.get())));
  fillSeedPhotos();
  const songs = host("songs");
  if (songs) keepFocus(songs, () => (songs.innerHTML = songsBody(store.get())));
}

function paintRooms() {
  const el = host("venues");
  if (el) keepFocus(el, () => (el.innerHTML = venuesBody(store.get())));
  paintShelfRooms();
}

// ---------- Actions ----------

function findCandidate(id) {
  return recs.candidates.find((c) => String(c.artist.id) === String(id));
}

function addFavorite(id) {
  const c = findCandidate(id);
  if (!c) return;
  const fav = { id: uid(), name: c.artist.name, deezerId: c.artist.id, picture: c.artist.picture, addedAt: new Date().toISOString() };
  store.update((d) => {
    d.sound.favorites.push(fav);
  });
  toast(`${c.artist.name} is in your crate. Re-tracing your picks.`, {
    action: {
      label: "Undo",
      onClick: () =>
        store.update((d) => {
          d.sound.favorites = d.sound.favorites.filter((f) => f.id !== fav.id);
        }),
    },
  });
}

function skip(id) {
  const c = findCandidate(id);
  if (!c) return;
  if (player.state().key === String(id)) player.stop();
  store.update((d) => {
    d.sound.skipped.push(c.artist.name);
  });
  toast(`Got it. No more ${c.artist.name}.`, {
    action: {
      label: "Undo",
      onClick: () =>
        store.update((d) => {
          d.sound.skipped = d.sound.skipped.filter((n) => n !== c.artist.name);
        }),
    },
  });
}

function play(id) {
  if (id.startsWith("song:")) return playSong(id);
  const c = findCandidate(id);
  if (!c) return;
  const track = c.tracks?.[0];
  player.toggle({
    key: String(c.artist.id),
    artistId: c.artist.id,
    artist: c.artist.name,
    title: track?.title ?? null,
    url: track?.preview ?? null,
    link: track?.link ?? null,
    source: track ? "deezer" : "itunes",
  });
}

function selectTab(root, key, { focus = false } = {}) {
  ui.tab = key;
  root.querySelectorAll('[role="tab"][data-tab]').forEach((t) => {
    const on = t.dataset.tab === key;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
    if (on && focus) t.focus();
  });
  root.querySelectorAll("[role=tabpanel]").forEach((panel) => {
    panel.hidden = panel.id !== `panel-${key}`;
  });
  if (key === "venues") ensureRooms(store.get());
}

export default {
  title: "Sound",

  render({ profile: p }) {
    if (!p.sound.quiz) return `<div data-tone="sound">${intro()}</div>`;
    return `
      <div data-tone="sound" data-sound-root>
        ${headerHTML(p)}
        ${tabsHTML()}
        <div class="wrap sight-results" role="tabpanel" id="panel-artists" aria-labelledby="tab-artists" ${ui.tab === "artists" ? "" : "hidden"}>
          <h2 class="visually-hidden">Artists new to you</h2>
          <div data-sound-host="artists">${artistsBody(p)}</div>
        </div>
        <div class="wrap sight-results" role="tabpanel" id="panel-songs" aria-labelledby="tab-songs" ${ui.tab === "songs" ? "" : "hidden"}>
          <h2 class="visually-hidden">Songs to try</h2>
          <div data-sound-host="songs">${songsBody(p)}</div>
        </div>
        <div class="wrap sight-results" role="tabpanel" id="panel-venues" aria-labelledby="tab-venues" ${ui.tab === "venues" ? "" : "hidden"}>
          <h2 class="visually-hidden">Live-music rooms near you</h2>
          <div data-sound-host="venues">${venuesBody(p)}</div>
        </div>
        ${boothHTML()}
      </div>`;
  },

  mount(main) {
    const root = main.querySelector("[data-sound-root]");
    if (!root) return;
    const p = store.get();
    ensureRecs(p);
    fillSeedPhotos();
    // Rooms feed the "hear this sound live" strips too, so load them now.
    ensureRooms(p);
    syncPlayer(player.state());

    const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
    bindArtistSearch(root, {
      isPicked: (name) => store.get().sound.favorites.some((f) => sameName(f.name, name)),
      onPick: (artist) => {
        ui.crateOpen = true;
        store.update((d) => {
          d.sound.favorites.push({ id: uid(), name: artist.name, deezerId: artist.deezerId, picture: artist.picture, addedAt: new Date().toISOString() });
          d.sound.skipped = d.sound.skipped.filter((n) => !sameName(n, artist.name));
        });
      },
      onUnpick: (name) => {
        ui.crateOpen = true;
        store.update((d) => {
          d.sound.favorites = d.sound.favorites.filter((f) => !sameName(f.name, name));
        });
      },
    });

    const homePicker = root.querySelector("[data-home-picker]");
    if (homePicker) {
      bindLocationPicker(homePicker, (home) => {
        store.update((d) => {
          d.home = home;
        });
      });
    }

    root.addEventListener("click", (event) => {
      const t = event.target;
      const find = (sel) => t.closest(sel);
      let el;

      if ((el = find("[data-tab]"))) return selectTab(root, el.dataset.tab);
      if ((el = find("[data-play]"))) return play(el.dataset.play);
      if (find("[data-tape-play]")) return playTape();
      if ((el = find("[data-fav]"))) return addFavorite(el.dataset.fav);
      if ((el = find("[data-skip]"))) return skip(el.dataset.skip);
      if ((el = find("[data-night-pick]"))) {
        const n = nights.get(ui.night);
        if (n) n.pick = Number(el.dataset.nightPick);
        return paintRooms();
      }
      if ((el = find("[data-night]"))) return toggleNight(el.dataset.night);
      if (find("[data-night-retry]")) {
        nights.delete(ui.night);
        return toggleNight(ui.night, { open: true });
      }
      if ((el = find("[data-size]"))) {
        ui.size = el.dataset.size;
        return paintRooms();
      }
      if (find("[data-show-more]")) {
        ui.shelves += 3;
        return paintArtists();
      }
      if ((el = find("[data-goto-room]"))) return gotoRoom(root, el.dataset.gotoRoom);
      if ((el = find("[data-new-batch]"))) return newBatch(el.dataset.newBatch);
      if (find("[data-retry]")) {
        recs.status = "idle";
        return ensureRecs(store.get());
      }
      if (find("[data-retry-rooms]")) {
        rooms.status = "idle";
        return ensureRooms(store.get());
      }
      if ((el = find("[data-unfav]"))) {
        const id = el.dataset.unfav;
        return store.update((d) => {
          d.sound.favorites = d.sound.favorites.filter((f) => f.id !== id);
        });
      }
      if (find("[data-toggle-crate]")) {
        ui.crateOpen = !ui.crateOpen;
        const crate = root.querySelector("#sound-crate");
        crate.hidden = !ui.crateOpen;
        root.querySelectorAll("[data-toggle-crate][aria-expanded]").forEach((b) => b.setAttribute("aria-expanded", String(ui.crateOpen)));
        if (ui.crateOpen) {
          crate.querySelector("input")?.focus();
          crate.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
        return;
      }
      if (find("[data-booth-toggle]")) return player.pauseResume();
      if (find("[data-booth-stop]")) player.stop();
    });

    // Arrow keys move between tabs, as the ARIA tabs pattern expects.
    root.querySelector('[role="tablist"]').addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const keys = ["artists", "songs", "venues"];
      const i = keys.indexOf(ui.tab);
      const next =
        event.key === "Home" ? 0 : event.key === "End" ? keys.length - 1 : (i + (event.key === "ArrowRight" ? 1 : -1) + keys.length) % keys.length;
      selectTab(root, keys[next], { focus: true });
    });

    // Broken photo? Leave the halftone background showing.
    root.addEventListener(
      "error",
      (event) => {
        if (event.target.tagName === "IMG") event.target.remove();
      },
      true
    );
  },
};
