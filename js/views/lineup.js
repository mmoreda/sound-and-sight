// Your Lineup: everything in one place, set like a festival poster. Your
// favorites headline, the artists who sound like them are the undercard,
// the rooms near home that fit your taste are the stages, and each stage
// gets a museum for the afternoon before doors.

import { store, uid } from "../store.js";
import { esc, toast } from "../ui.js";
import { seedsFrom, seedSignature, gather, rank, fansText } from "../sound/recommend.js";
import { loadWikidataVenues, rankVenues, unlistedRooms } from "../sound/venues.js";
import { planNight, walkMinutes, milesText, directionsUrl } from "../sound/night.js";
import { findArtist } from "../api/deezer.js";
import { player } from "../sound/player.js";
import { boothHTML, syncPlayer, bindBooth } from "../components/booth.js";
import { VENUE_SIZES, label } from "../taxonomy.js";
import { KIND_LABEL } from "../sight/classify.js";

const STAGES = 4;
const UNDERCARD = 8;

// Each part loads on its own and repaints its own section.
let data = freshData(null);

function freshData(key) {
  return {
    key,
    crate: { status: "loading", items: [] }, // { name, artist }
    recs: { status: "loading", items: [] }, // ranked candidates
    stages: { status: "loading", items: [] }, // { r: ranked venue, night }
  };
}

const keyOf = (p) =>
  JSON.stringify([
    p.sound.favorites.map((f) => f.name),
    seedSignature(seedsFrom(p)),
    p.sound.skipped,
    p.sound.quiz?.takenAt,
    p.home,
    p.sight.quiz?.takenAt,
  ]);

const tourUrl = (name) => `https://www.songkick.com/search?type=artists&query=${encodeURIComponent(name)}`;

// ---------- Loading ----------

async function load(p) {
  const key = keyOf(p);
  if (data.key === key) return;
  const previous = data;
  data = freshData(key);
  // Keep showing what we had while the new answers come in.
  if (previous.key) {
    data.crate = { ...previous.crate };
    data.recs = { ...previous.recs };
    data.stages = { ...previous.stages };
  }
  const stillCurrent = () => data.key === key;

  // 1. Headliners: your crate, with Deezer photos.
  (async () => {
    const items = await Promise.all(
      p.sound.favorites.map(async (f) => {
        try {
          const artist = await findArtist(f.name);
          return { name: f.name, artist: artist ? { ...artist, picture: f.picture ?? artist.picture } : null };
        } catch {
          return { name: f.name, artist: null };
        }
      })
    );
    if (!stillCurrent()) return;
    data.crate = { status: "ready", items };
    paint("poster");
    paint("crate");
  })();

  // 2. Undercard: who sounds like them.
  (async () => {
    try {
      const seeds = seedsFrom(p);
      const { candidates } = seeds.some((s) => s.weight > 0) ? await gather(p, seeds) : { candidates: [] };
      if (!stillCurrent()) return;
      const hide = [...p.sound.skipped, ...p.sound.favorites.map((f) => f.name), ...p.sound.log.map((s) => s.artist)];
      data.recs = { status: "ready", items: rank(candidates, p.sound.quiz, hide).slice(0, UNDERCARD) };
    } catch (err) {
      if (!stillCurrent()) return;
      data.recs = { status: "error", items: [], error: err.message };
    }
    paint("poster");
    paint("recs");
  })();

  // 3. Stages: rooms near home, each paired with a museum.
  (async () => {
    if (!p.home) {
      data.stages = { status: "no-home", items: [] };
      paint("stages");
      return;
    }
    let venues = [];
    try {
      venues = await loadWikidataVenues(p.home, p.sound.quiz.radiusMi);
    } catch {
      // Rooms from the stub wall still work without the map.
    }
    if (!stillCurrent()) return;
    const mine = unlistedRooms(venues, p).map((h) => ({
      id: `log:${h.name}`, name: h.name, types: [], capacity: null, distanceKm: null,
      location: null, website: null, wikipedia: null, source: "log",
    }));
    const ranked = rankVenues([...venues, ...mine], p).slice(0, STAGES);
    data.stages = { status: ranked.length ? "ready" : "empty", items: ranked.map((r) => ({ r, night: { status: "loading" } })) };
    paint("poster");
    paint("stages");

    // One at a time: the map lookup service asks for gentle use.
    for (const stage of data.stages.items) {
      try {
        const plan = await planNight(stage.r.venue, p);
        stage.night = { status: "ready", plan };
      } catch (err) {
        stage.night = { status: "error", error: err.message };
      }
      if (!stillCurrent()) return;
      paint("poster");
      paint("stages");
    }
  })();
}

// Undercard minus anyone promoted to headliner since it was computed.
function undercard(p) {
  const favs = new Set(p.sound.favorites.map((f) => f.name.toLowerCase()));
  return data.recs.items.filter((c) => !favs.has(c.artist.name.toLowerCase()));
}

// ---------- Poster ----------

function posterHTML(p) {
  const heads = data.crate.items.length ? data.crate.items.map((c) => c.name) : p.sound.favorites.map((f) => f.name);
  const top = heads.slice(0, 3);
  const second = heads.slice(3);
  const under = undercard(p).map((c) => c.artist.name);
  const stages = data.stages.items.map((s) => s.r.venue.name);
  const museums = [
    ...new Set(data.stages.items.map((s) => (s.night.status === "ready" ? s.night.plan.stops[0]?.place.name : null)).filter(Boolean)),
  ];
  // Each name carries its trailing star, so a star never starts a line.
  const dots = (names) =>
    names
      .map((n, i) => `<span class="lineup-poster__act">${esc(n)}${i < names.length - 1 ? `<span class="lineup-poster__dot" aria-hidden="true"> ✶</span>` : ""}</span>`)
      .join(" ");
  const wait = `<span class="lineup-poster__wait">tuning up…</span>`;

  return `
    <section class="lineup-poster" aria-label="Your lineup at a glance">
      <p class="lineup-poster__top mono"><span>Sound &amp; Sight presents</span><span>${esc(p.home?.city ?? "Your town")}</span></p>
      <p class="lineup-poster__tier lineup-poster__tier--1">${dots(top)}</p>
      ${second.length ? `<p class="lineup-poster__tier lineup-poster__tier--2">${dots(second)}</p>` : ""}
      <p class="lineup-poster__label mono">and your new finds</p>
      <p class="lineup-poster__tier lineup-poster__tier--3">${under.length ? dots(under) : data.recs.status === "loading" ? wait : "Add more favorites to fill the undercard"}</p>
      <p class="lineup-poster__label mono">heard live at</p>
      <p class="lineup-poster__tier lineup-poster__tier--4">${stages.length ? dots(stages) : data.stages.status === "loading" ? wait : "Set your home city"}</p>
      ${museums.length ? `<p class="lineup-poster__label mono">and before doors</p><p class="lineup-poster__tier lineup-poster__tier--5">${dots(museums)}</p>` : ""}
    </section>`;
}

// ---------- Sections ----------

function playButton(key, label) {
  return `
    <button class="play play--small" type="button" data-play="${esc(key)}" aria-pressed="false" aria-label="${esc(label)}">
      <svg class="play__icon play__icon--play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>
      <svg class="play__icon play__icon--pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>
    </button>`;
}

function actRow({ name, artist, meta, reason, actions = "" }) {
  return `
    <li class="act">
      <span class="act__photo" aria-hidden="true">${artist?.picture ? `<img src="${esc(artist.picture)}" alt="" width="64" height="64" loading="lazy">` : `<span>${esc(name[0])}</span>`}</span>
      <div class="act__main">
        <h3 class="act__name">${esc(name)}</h3>
        <p class="act__meta mono">${meta}</p>
        ${reason ? `<p class="act__reason">${esc(reason)}</p>` : ""}
      </div>
      <div class="act__actions">
        ${artist ? playButton(String(artist.id), `Play a preview of ${name}`) : ""}
        <a class="btn btn--ghost btn--small" href="${tourUrl(name)}" target="_blank" rel="noopener">Tour dates ↗</a>
        ${actions}
      </div>
    </li>`;
}

function crateHTML(p) {
  if (!p.sound.favorites.length) {
    return `<div class="notice"><p><strong>No headliners yet.</strong> Add the artists you love on the Sound page.</p><a class="btn btn--small" href="#/sound">Fill my crate</a></div>`;
  }
  const items = data.crate.items.length ? data.crate.items : p.sound.favorites.map((f) => ({ name: f.name, artist: null }));
  const log = p.sound.log;
  return `
    <ol class="acts">
      ${items
        .map((c) => {
          const seen = log.filter((s) => s.artist.toLowerCase() === c.name.toLowerCase());
          const meta = [
            c.artist ? `${fansText(c.artist.fans)} fans` : data.crate.status === "loading" ? "Looking them up…" : "Favorite",
            seen.length ? `Seen ${seen.length}×` : "Not seen live yet",
          ].join(" · ");
          return actRow({ name: c.name, artist: c.artist, meta: esc(meta) });
        })
        .join("")}
    </ol>`;
}

function recsHTML(p) {
  if (data.recs.status === "loading" && !data.recs.items.length) {
    return `<p class="sight-note mono"><span class="pulse" aria-hidden="true"></span>Tracing who sounds like your headliners…</p>`;
  }
  if (data.recs.status === "error") {
    return `<div class="notice"><p><strong>Couldn't reach Deezer.</strong> ${esc(data.recs.error)}</p></div>`;
  }
  const items = undercard(p);
  if (!items.length) {
    return `<div class="notice"><p>Add a few more favorites to fill the undercard.</p></div>`;
  }
  return `
    <ol class="acts acts--undercard">
      ${items
        .map((c) =>
          actRow({
            name: c.artist.name,
            artist: c.artist,
            meta: `${c.score}% match · ${esc(label(VENUE_SIZES, c.tier))}-sized`,
            reason: c.reasons[0],
            actions: `<button class="btn btn--small" type="button" data-headline="${c.artist.id}">+ Headliner</button>`,
          })
        )
        .join("")}
    </ol>`;
}

function stageHTML({ r, night }, i) {
  const v = r.venue;
  let before;
  if (night.status === "loading") {
    before = `<p class="stage__before mono"><span class="pulse" aria-hidden="true"></span>Finding a museum nearby…</p>`;
  } else if (night.status === "error" || !night.plan.stops.length) {
    before = `<p class="stage__before mono">No museum close by. Just go for the music.</p>`;
  } else {
    const stop = night.plan.stops[0];
    const trip = night.plan.ride ? `short ride, ${milesText(stop.km)}` : `${walkMinutes(stop.km)}-min walk`;
    before = `
      <p class="stage__before">
        <span class="mono">Before doors</span>
        <strong>${esc(stop.place.name)}</strong>
        <span class="stage__trip">${esc(KIND_LABEL[stop.place.primary] ?? "Museum")} · ${stop.score}% match · ${trip}</span>
        ${stop.place.location ? `<a class="mono" href="${directionsUrl(stop.place.location, night.plan.location, night.plan.ride)}" target="_blank" rel="noopener">Directions ↗</a>` : ""}
      </p>`;
  }
  return `
    <li class="stage">
      <span class="stage__num" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span>
      <div class="stage__main">
        <h3>${esc(v.name)}</h3>
        <p class="act__meta mono">${esc(label(VENUE_SIZES, r.size))}${v.distanceKm != null ? ` · ${milesText(v.distanceKm)} from home` : ""} · ${r.score}% match</p>
        ${r.reasons[0] ? `<p class="act__reason">${esc(r.reasons[0])}</p>` : ""}
        ${v.website ? `<a class="mono stage__cal" href="${esc(v.website)}" target="_blank" rel="noopener">Who's playing ↗</a>` : ""}
      </div>
      ${before}
    </li>`;
}

function stagesHTML(p) {
  if (data.stages.status === "no-home") {
    return `<div class="notice"><p>Set your home city on the Sound page and the stages will appear.</p><a class="btn btn--small" href="#/sound/quiz">Retake the Sound quiz</a></div>`;
  }
  if (data.stages.status === "loading" && !data.stages.items.length) {
    return `<p class="sight-note mono"><span class="pulse" aria-hidden="true"></span>Checking which rooms near you have a stage…</p>`;
  }
  if (data.stages.status === "empty") {
    return `<div class="notice"><p>Couldn't find venues near ${esc(p.home.city)} right now. Try again in a minute.</p></div>`;
  }
  return `
    <ol class="stages">${data.stages.items.map(stageHTML).join("")}</ol>
    ${p.sight.quiz ? "" : `<p class="sight-note mono">Museum picks are generic until you <a href="#/sight/quiz">take the Sight quiz</a>.</p>`}
    <p class="lineup-more"><a class="btn btn--ghost btn--small" href="#/sound">All venues and full night plans <span class="arrow" aria-hidden="true">→</span></a></p>`;
}

const SECTIONS = { poster: posterHTML, crate: crateHTML, recs: recsHTML, stages: stagesHTML };

function paint(name) {
  const el = document.querySelector(`[data-lineup="${name}"]`);
  if (!el) return;
  const focusKey = document.activeElement?.dataset?.play;
  el.innerHTML = SECTIONS[name](store.get());
  if (focusKey) el.querySelector(`[data-play="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  syncPlayer();
}

// ---------- Actions ----------

function findArtistById(id) {
  const all = [...data.crate.items.map((c) => c.artist), ...data.recs.items.map((c) => c.artist)].filter(Boolean);
  return all.find((a) => String(a.id) === String(id)) ?? null;
}

function play(id) {
  const a = findArtistById(id);
  if (!a) return;
  const rec = data.recs.items.find((c) => String(c.artist.id) === String(id));
  const track = rec?.tracks?.[0];
  player.toggle({
    key: String(a.id),
    artistId: a.id,
    artist: a.name,
    title: track?.title ?? null,
    url: track?.preview ?? null,
    link: track?.link ?? null,
    source: "deezer",
  });
}

function promote(id) {
  const c = data.recs.items.find((x) => String(x.artist.id) === String(id));
  if (!c) return;
  const fav = { id: uid(), name: c.artist.name, deezerId: c.artist.id, picture: c.artist.picture, addedAt: new Date().toISOString() };
  store.update((d) => {
    d.sound.favorites.push(fav);
  });
  toast(`${c.artist.name} is a headliner now.`, {
    action: {
      label: "Undo",
      onClick: () =>
        store.update((d) => {
          d.sound.favorites = d.sound.favorites.filter((f) => f.id !== fav.id);
        }),
    },
  });
}

// ---------- View ----------

export default {
  title: "Your lineup",

  render({ profile: p }) {
    if (!p.sound.quiz) {
      return `
        <div data-tone="sound">
          <section class="page-head wrap">
            <p class="kicker">Sound &amp; Sight presents</p>
            <h1>Your lineup</h1>
            <p class="page-head__lede">The artists you love, the new ones who sound like them, where that sound plays near you, and a museum for the afternoon before. It fills in once you've taken the Sound quiz.</p>
            <div class="sight-intro__actions">
              <a class="btn btn--sound" href="#/sound/quiz">Take the Sound quiz <span class="arrow" aria-hidden="true">→</span></a>
              <button class="btn btn--ghost btn--small" type="button" data-action="load-demo">Or load the demo</button>
            </div>
          </section>
        </div>`;
    }
    return `
      <div data-tone="sound" data-lineup-root>
        <section class="page-head wrap lineup-head">
          <p class="kicker">Your lineup${p.home ? ` · ${esc(p.home.city)}` : ""}</p>
          <h1>Your lineup</h1>
          <p class="page-head__lede">Start from the artists you love and find the ones you haven't heard yet. Play thirty seconds of anyone, promote a find to headliner, then see where this sound plays near you, with a museum for the afternoon before.</p>
        </section>
        <div class="wrap" data-lineup="poster">${posterHTML(p)}</div>
        <div class="wrap lineup-grid">
          <section class="lineup-col" aria-labelledby="lineup-heads">
            <h2 id="lineup-heads" class="lineup-col__title"><span class="mono">Headliners</span> The ones you love</h2>
            <div data-lineup="crate">${crateHTML(p)}</div>
          </section>
          <section class="lineup-col" aria-labelledby="lineup-under">
            <h2 id="lineup-under" class="lineup-col__title"><span class="mono">New finds</span> If you like them, try these</h2>
            <div data-lineup="recs">${recsHTML(p)}</div>
          </section>
        </div>
        <section class="wrap lineup-stages" aria-labelledby="lineup-stages">
          <h2 id="lineup-stages" class="lineup-col__title"><span class="mono">Hear it live</span> Where this sound plays, and what to see first</h2>
          <div data-lineup="stages">${stagesHTML(p)}</div>
        </section>
        ${boothHTML()}
      </div>`;
  },

  mount(main) {
    const root = main.querySelector("[data-lineup-root]");
    if (!root) return;
    load(store.get());
    syncPlayer();
    bindBooth(root);
    root.addEventListener("click", (event) => {
      const playBtn = event.target.closest("[data-play]");
      if (playBtn) return play(playBtn.dataset.play);
      const head = event.target.closest("[data-headline]");
      if (head) return promote(head.dataset.headline);
    });
  },
};
