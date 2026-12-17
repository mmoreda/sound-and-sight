// Artist Web: a force-directed map of every artist you know, strung to the
// ones who sound like them. Yours are in color; undiscovered ones are grey
// until you add them, and then the web grows from them too. Drag to untangle,
// hover to trace a thread, tap to listen.

import { store, uid } from "../store.js";
import { esc, toast, plural } from "../ui.js";
import { buildWeb, webKey } from "../sound/web.js";
import { fansText } from "../sound/recommend.js";
import { player } from "../sound/player.js";
import { boothHTML, syncPlayer, bindBooth } from "../components/booth.js";

// Data survives re-renders; so do node positions, so the web never jumps.
let web = { key: null, status: "idle", data: null, error: null, progress: null };
const positions = new Map(); // id -> { x, y }
let selected = null;
let stopSim = () => {};

const R_KNOWN = 26;
const R_BRIDGE = 15;
const R_NEW = 11;
const radius = (n) => (n.known ? R_KNOWN : n.bridge ? R_BRIDGE : R_NEW);

// ---------- Loading ----------

async function load(p) {
  const key = webKey(p);
  if (web.key === key) return;
  const had = web.data;
  web = { key, status: had ? "refreshing" : "loading", data: had, error: null, progress: null };
  try {
    const data = await buildWeb(p, (progress) => {
      if (web.key !== key) return;
      web.progress = progress;
      if (!had) paintCanvas();
    });
    if (web.key !== key) return;
    web = { ...web, status: data.nodes.length ? "ready" : "empty", data };
  } catch (err) {
    if (web.key !== key) return;
    web = { ...web, status: had ? "ready" : "error", error: err.message };
  }
  paintCanvas();
  paintPanel();
  paintStats();
}

// ---------- Graph helpers ----------

function neighbors(data) {
  const map = new Map(data.nodes.map((n) => [n.id, new Set()]));
  for (const e of data.edges) {
    map.get(e.a)?.add(e.b);
    map.get(e.b)?.add(e.a);
  }
  return map;
}

const byId = (id) => web.data?.nodes.find((n) => n.id === id) ?? null;

// ---------- Rendering ----------

function statsHTML() {
  if (!web.data) return "";
  const nodes = web.data.nodes;
  const known = nodes.filter((n) => n.known).length;
  const unknown = nodes.length - known;
  const bridges = nodes.filter((n) => n.bridge).length;
  return `
    <ul class="web-stats" role="list">
      <li><strong>${known}</strong> <span class="mono">${known === 1 ? "artist" : "artists"} you know</span></li>
      <li><strong>${unknown}</strong> <span class="mono">one step away</span></li>
      <li><strong>${bridges}</strong> <span class="mono">${bridges === 1 ? "bridge" : "bridges"} between yours</span></li>
    </ul>`;
}

function loadingHTML() {
  const pr = web.progress;
  const text = pr ? `Spinning the web: ${pr.done} of ${pr.total} artists` : "Spinning the web…";
  return `
    <div class="sound-loading web-loading" aria-busy="true">
      <div class="sound-loading__record" aria-hidden="true"></div>
      <p class="mono" role="status">${esc(text)}</p>
    </div>`;
}

function svgHTML(data, vb) {
  const nodeHTML = (n) => {
    const r = radius(n);
    const cls = n.known ? "is-known" : n.bridge ? "is-bridge" : "is-new";
    const state = n.known ? "you know them" : n.bridge ? `undiscovered, close to ${plural(n.via.length, "artist")} you know` : "undiscovered";
    return `
      <g class="web-node ${cls}" data-node="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(n.name)}, ${state}">
        <circle class="web-node__halo" r="${r + 7}"></circle>
        <circle class="web-node__ring" r="${r + 2.5}"></circle>
        ${
          n.picture
            ? `<image href="${esc(n.picture)}" x="${-r}" y="${-r}" width="${r * 2}" height="${r * 2}" clip-path="url(#web-clip)" preserveAspectRatio="xMidYMid slice"${n.known ? "" : ` filter="url(#web-grey)"`}></image>`
            : `<circle class="web-node__blank" r="${r}"></circle><text class="web-node__initial" dy="0.35em">${esc(n.name[0])}</text>`
        }
        <text class="web-node__label" y="${r + (n.known ? 17 : 13)}">${esc(n.name)}</text>
      </g>`;
  };
  // Draw known artists last so they sit on top.
  const order = [...data.nodes].sort((a, b) => radius(a) - radius(b));
  return `
    <svg class="web-svg" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" role="group" aria-label="Artist web: ${plural(data.nodes.length, "artist")}. Use Tab to move between artists and Enter to open one.">
      <defs>
        <clipPath id="web-clip" clipPathUnits="objectBoundingBox"><circle cx="0.5" cy="0.5" r="0.5"></circle></clipPath>
        <filter id="web-grey"><feColorMatrix type="saturate" values="0"></feColorMatrix><feComponentTransfer><feFuncA type="linear" slope="0.55"></feFuncA></feComponentTransfer></filter>
      </defs>
      <g class="web-edges">
        ${data.edges.map((e) => `<line class="web-edge${e.strong ? " is-strong" : ""}" data-a="${esc(e.a)}" data-b="${esc(e.b)}"></line>`).join("")}
      </g>
      <g class="web-nodes">${order.map(nodeHTML).join("")}</g>
    </svg>`;
}

function panelHTML() {
  if (!web.data) return "";
  const n = selected ? byId(selected) : null;
  if (!n) {
    const bridges = web.data.nodes
      .filter((x) => x.bridge)
      .sort((a, b) => b.via.length - a.via.length || a.fans - b.fans)
      .slice(0, 5);
    return `
      <p class="kicker">How to read it</p>
      <h2 class="web-panel__title">Your sound, mapped</h2>
      <ul class="web-legend" role="list">
        <li><span class="web-key web-key--known" aria-hidden="true"></span> In color: artists you know (your crate and shows you've been to)</li>
        <li><span class="web-key web-key--bridge" aria-hidden="true"></span> Grey with a red ring: a bridge, close to two or more of yours</li>
        <li><span class="web-key web-key--new" aria-hidden="true"></span> Grey: undiscovered, one step from someone you love</li>
      </ul>
      <p class="web-panel__hint">Drag artists to untangle the web. Hover to trace a thread. Tap anyone to listen.</p>
      ${
        bridges.length
          ? `<p class="kicker web-panel__sub">Start with a bridge</p>
             <ul class="web-picks" role="list">${bridges
               .map((b) => `<li><button class="web-pick" type="button" data-web-select="${esc(b.id)}"><strong>${esc(b.name)}</strong> <span class="mono">links ${b.via.length} of yours</span></button></li>`)
               .join("")}</ul>`
          : ""
      }`;
  }

  const names = (ids) => ids.map((id) => byId(id)).filter(Boolean);
  const linked = names([...(neighbors(web.data).get(n.id) ?? [])]);
  const knownLinks = linked.filter((x) => x.known);
  const otherLinks = linked.filter((x) => !x.known);
  const st = player.state();
  const playing = st.key === n.id && st.playing;
  const chip = (x) => `<li><button class="web-chip${x.known ? " is-known" : ""}" type="button" data-web-select="${esc(x.id)}">${esc(x.name)}</button></li>`;

  let status;
  if (n.known) {
    const bits = [];
    if (n.info?.favorite) bits.push("In your crate");
    if (n.info?.shows) bits.push(`seen live ${n.info.shows}×`);
    status = bits.join(", ");
  } else {
    status = n.bridge ? `Undiscovered · a bridge between ${plural(knownLinks.length, "artist")} you know` : "Undiscovered";
  }

  return `
    <div class="web-detail${n.known ? " is-known" : ""}">
      <div class="web-detail__top">
        <span class="web-detail__photo" aria-hidden="true">${n.picture ? `<img src="${esc(n.picture)}" alt="" width="88" height="88">` : `<span>${esc(n.name[0])}</span>`}</span>
        <div>
          <p class="kicker">${esc(status)}</p>
          <h2 class="web-panel__title">${esc(n.name)}</h2>
          <p class="mono web-detail__fans">${fansText(n.fans)} fans on Deezer</p>
        </div>
      </div>
      <div class="web-detail__actions">
        <button class="play play--small${playing ? " is-playing" : ""}" type="button" data-play="${esc(n.id)}" aria-pressed="${playing}" aria-label="Play a preview of ${esc(n.name)}">
          <svg class="play__icon play__icon--play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>
          <svg class="play__icon play__icon--pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>
        </button>
        ${
          n.known
            ? n.info?.favorite
              ? ""
              : `<button class="btn btn--small" type="button" data-web-discover="${esc(n.id)}">+ Add to crate</button>`
            : `<button class="btn btn--sound btn--small" type="button" data-web-discover="${esc(n.id)}">+ Discovered: add to crate</button>
               <button class="btn btn--ghost btn--small" type="button" data-web-skip="${esc(n.id)}">Not for me</button>`
        }
        ${n.link ? `<a class="mono web-detail__link" href="${esc(n.link)}" target="_blank" rel="noopener">Deezer ↗</a>` : ""}
      </div>
      ${knownLinks.length ? `<p class="kicker web-panel__sub">${n.known ? "Connected to others you know" : "You'd get here from"}</p><ul class="web-chips" role="list">${knownLinks.map(chip).join("")}</ul>` : ""}
      ${otherLinks.length ? `<p class="kicker web-panel__sub">${n.known ? "Undiscovered, one step away" : "Also nearby"}</p><ul class="web-chips" role="list">${otherLinks.slice(0, 12).map(chip).join("")}</ul>` : ""}
      <p class="web-panel__back"><button class="link-button" type="button" data-web-select="">← Back to the key</button></p>
    </div>`;
}

function paintStats() {
  const el = document.querySelector("[data-web-stats]");
  if (el) el.innerHTML = statsHTML();
}

function paintPanel() {
  const el = document.querySelector("[data-web-panel]");
  if (!el) return;
  el.innerHTML = panelHTML();
  syncPlayer();
}

function paintCanvas() {
  const el = document.querySelector("[data-web-canvas]");
  if (!el) return;
  if (web.status === "error") {
    el.innerHTML = `<div class="notice"><p><strong>Couldn't reach Deezer.</strong> ${esc(web.error)}</p><button class="btn btn--small" type="button" data-web-retry>Try again</button></div>`;
    return;
  }
  if (web.status === "empty") {
    el.innerHTML = `<div class="notice"><p>None of your artists turned up on Deezer. Check the spelling in your crate on the Sound page.</p></div>`;
    return;
  }
  if (!web.data) {
    el.innerHTML = loadingHTML();
    return;
  }
  startWeb(el, web.data);
}

// ---------- The simulation ----------

function viewBoxFor(el) {
  const w = el.clientWidth || 800;
  const h = el.clientHeight || 600;
  const W = Math.max(560, Math.min(1100, w * 1.25));
  const H = W * (h / w);
  return { x: -W / 2, y: -H / 2, w: W, h: H };
}

function startWeb(el, data) {
  stopSim();
  const vb = viewBoxFor(el);
  el.innerHTML = svgHTML(data, vb);
  const svg = el.querySelector("svg");
  const adj = neighbors(data);

  // How settled is this web already? Fresh webs start hot; a web that only
  // gained an artist or two just shuffles over to make room.
  const placed = data.nodes.filter((n) => positions.has(n.id)).length;
  let alpha = placed === 0 ? 1 : placed < data.nodes.length ? 0.6 : 0.15;

  // Seed positions: keep old ones; new artists start beside who they hang off.
  const knownNodes = data.nodes.filter((n) => n.known);
  knownNodes.forEach((n, i) => {
    if (positions.has(n.id)) return;
    const a = (i / knownNodes.length) * Math.PI * 2;
    positions.set(n.id, { x: Math.cos(a) * vb.w * 0.25, y: Math.sin(a) * vb.h * 0.25 });
  });
  const nodes = data.nodes.map((n) => {
    let pos = positions.get(n.id);
    if (!pos) {
      const anchors = (n.via ?? []).map((id) => positions.get(id)).filter(Boolean);
      const cx = anchors.length ? anchors.reduce((s, p) => s + p.x, 0) / anchors.length : 0;
      const cy = anchors.length ? anchors.reduce((s, p) => s + p.y, 0) / anchors.length : 0;
      pos = { x: cx + (Math.random() - 0.5) * 60, y: cy + (Math.random() - 0.5) * 60 };
      positions.set(n.id, pos);
    }
    return { n, id: n.id, r: radius(n), x: pos.x, y: pos.y, vx: 0, vy: 0, fixed: false };
  });
  const index = new Map(nodes.map((s, i) => [s.id, i]));
  const links = data.edges.map((e) => ({ a: index.get(e.a), b: index.get(e.b), strong: e.strong })).filter((l) => l.a != null && l.b != null);

  const nodeEls = new Map([...svg.querySelectorAll("[data-node]")].map((g) => [g.dataset.node, g]));
  const edgeEls = [...svg.querySelectorAll(".web-edge")];

  const bounds = { x: vb.w / 2 - 30, y: vb.h / 2 - 30 };
  // Pull harder along the short side so the web fills a wide or tall canvas.
  const gx = 0.005 * Math.sqrt(vb.h / vb.w);
  const gy = 0.005 * Math.sqrt(vb.w / vb.h);

  function tick() {
    const k = alpha;
    // Repulsion (and collision) between every pair.
    for (let i = 0; i < nodes.length; i += 1) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j += 1) {
        const b = nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) {
          dx = Math.random() - 0.5;
          dy = Math.random() - 0.5;
          d2 = 0.5;
        }
        const d = Math.sqrt(d2);
        // Push apart (stronger up close), plus a hard shove if they overlap.
        const overlap = Math.max(0, a.r + b.r + 6 - d) * 0.25;
        const f = (3600 * k) / d2 + overlap;
        const fx = (dx / d) * f;
        const fy = (dy / d) * f;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }
    // Springs along each thread.
    for (const l of links) {
      const a = nodes[l.a];
      const b = nodes[l.b];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const rest = l.strong ? 170 : 80 + (a.r + b.r);
      const f = ((d - rest) / d) * 0.045 * k;
      a.vx += dx * f;
      a.vy += dy * f;
      b.vx -= dx * f;
      b.vy -= dy * f;
    }
    // A gentle pull to the middle, then move.
    for (const s of nodes) {
      s.vx -= s.x * gx * k;
      s.vy -= s.y * gy * k;
      if (s.fixed) {
        s.vx = 0;
        s.vy = 0;
        continue;
      }
      s.vx *= 0.82;
      s.vy *= 0.82;
      s.x = Math.max(-bounds.x, Math.min(bounds.x, s.x + s.vx));
      s.y = Math.max(-bounds.y, Math.min(bounds.y, s.y + s.vy));
    }
  }

  function draw() {
    for (const s of nodes) {
      nodeEls.get(s.id)?.setAttribute("transform", `translate(${s.x.toFixed(1)} ${s.y.toFixed(1)})`);
      positions.set(s.id, { x: s.x, y: s.y });
    }
    edgeEls.forEach((line, i) => {
      const l = links[i];
      if (!l) return;
      const a = nodes[l.a];
      const b = nodes[l.b];
      line.setAttribute("x1", a.x.toFixed(1));
      line.setAttribute("y1", a.y.toFixed(1));
      line.setAttribute("x2", b.x.toFixed(1));
      line.setAttribute("y2", b.y.toFixed(1));
    });
  }

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let frame = 0;
  let dragging = null;
  let running = true;

  function loop() {
    if (!running) return;
    tick();
    draw();
    alpha = Math.max(dragging ? 0.25 : 0, alpha * 0.985);
    if (alpha > 0.004 || dragging) frame = requestAnimationFrame(loop);
    else frame = 0;
  }
  function wake(to = 0.3) {
    alpha = Math.max(alpha, to);
    if (!frame && running) frame = requestAnimationFrame(loop);
  }

  if (still) {
    for (let i = 0; i < 300; i += 1) {
      tick();
      alpha *= 0.985;
    }
    draw();
  } else {
    draw();
    frame = requestAnimationFrame(loop);
  }

  // ----- Highlighting -----
  function light(id) {
    svg.classList.toggle("has-light", Boolean(id));
    const near = id ? adj.get(id) ?? new Set() : new Set();
    nodeEls.forEach((g, nid) => g.classList.toggle("is-lit", Boolean(id) && (nid === id || near.has(nid))));
    edgeEls.forEach((line) => line.classList.toggle("is-lit", Boolean(id) && (line.dataset.a === id || line.dataset.b === id)));
  }
  const lightSelected = () => light(selected && nodeEls.has(selected) ? selected : null);
  nodeEls.forEach((g, id) => g.classList.toggle("is-selected", id === selected));
  lightSelected();

  // ----- Dragging and tapping -----
  const toSvg = (event) => {
    const pt = svg.createSVGPoint();
    pt.x = event.clientX;
    pt.y = event.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  };
  let press = null;

  svg.addEventListener("pointerdown", (event) => {
    const g = event.target.closest("[data-node]");
    if (!g) return;
    const s = nodes[index.get(g.dataset.node)];
    press = { s, x: event.clientX, y: event.clientY, moved: false };
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener("pointermove", (event) => {
    if (!press) {
      const g = event.target.closest?.("[data-node]");
      light(g ? g.dataset.node : selected);
      return;
    }
    if (!press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 5) return;
    press.moved = true;
    dragging = press.s;
    const p = toSvg(event);
    press.s.fixed = true;
    press.s.x = p.x;
    press.s.y = p.y;
    svg.classList.add("is-dragging");
    wake(0.3);
  });
  const release = () => {
    if (!press) return;
    const { s, moved } = press;
    press = null;
    s.fixed = false;
    dragging = null;
    svg.classList.remove("is-dragging");
    if (!moved) select(s.id);
  };
  svg.addEventListener("pointerup", release);
  svg.addEventListener("pointercancel", release);
  svg.addEventListener("pointerleave", () => {
    if (!press) lightSelected();
  });
  svg.addEventListener("click", (event) => {
    if (!event.target.closest("[data-node]") && event.target === svg) select(null);
  });

  // ----- Keyboard -----
  svg.addEventListener("focusin", (event) => {
    const g = event.target.closest("[data-node]");
    if (g) light(g.dataset.node);
  });
  svg.addEventListener("focusout", lightSelected);
  svg.addEventListener("keydown", (event) => {
    const g = event.target.closest("[data-node]");
    if (g && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      select(g.dataset.node);
      document.querySelector("[data-web-panel]")?.focus({ preventScroll: true });
    }
  });

  function select(id) {
    selected = id || null;
    nodeEls.forEach((g, nid) => g.classList.toggle("is-selected", nid === selected));
    lightSelected();
    paintPanel();
  }
  webApi.select = select;

  stopSim = () => {
    running = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };
}

// Leaving the page stops the animation.
window.addEventListener("hashchange", () => {
  if (!location.hash.startsWith("#/web")) stopSim();
});

// Lets the panel's buttons select a node on the live graph.
const webApi = { select: (id) => ((selected = id || null), paintPanel()) };

// ---------- Actions ----------

function discover(id) {
  const n = byId(id);
  if (!n) return;
  const sameName = (x) => x.toLowerCase() === n.name.toLowerCase();
  if (store.get().sound.favorites.some((f) => sameName(f.name))) return;
  const fav = { id: uid(), name: n.name, deezerId: Number(n.id), picture: n.picture, addedAt: new Date().toISOString() };
  store.update((d) => {
    d.sound.favorites.push(fav);
    d.sound.skipped = d.sound.skipped.filter((s) => !sameName(s));
  });
  toast(`${n.name} is in your crate. Watch the web grow from them.`, {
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
  const n = byId(id);
  if (!n) return;
  if (player.state().key === id) player.stop();
  selected = null;
  store.update((d) => {
    d.sound.skipped.push(n.name);
  });
  toast(`Cut ${n.name} from your web.`, {
    action: {
      label: "Undo",
      onClick: () =>
        store.update((d) => {
          d.sound.skipped = d.sound.skipped.filter((s) => s !== n.name);
        }),
    },
  });
}

function play(id) {
  const n = byId(id);
  if (!n) return;
  // No track yet: the player fetches this artist's top song from Deezer.
  player.toggle({ key: id, artistId: Number(id), artist: n.name, title: null, url: null, link: n.link, source: "deezer" });
}

// ---------- View ----------

export default {
  title: "Artist Web",

  render({ profile: p }) {
    const head = `
      <section class="page-head wrap">
        <p class="kicker">Sound · your artist web</p>
        <h1>Artist Web</h1>
        <p class="page-head__lede">Every artist you know, in color, strung to the ones who sound like them. The grey ones you haven't found yet. Tap one to listen, and when you add it, the web grows from there.</p>
      </section>`;
    if (!p.sound.favorites.length && !p.sound.log.length) {
      return `
        <div data-tone="sound">
          ${head}
          <div class="wrap">
            <div class="notice">
              <p><strong>Your web is empty.</strong> Add a few artists you love and they'll show up here, strung to everyone who sounds like them.</p>
              <div class="sight-intro__actions">
                <a class="btn btn--sound btn--small" href="#/sound/quiz">Take the Sound quiz</a>
                <button class="btn btn--ghost btn--small" type="button" data-action="load-demo">Or load the demo</button>
              </div>
            </div>
          </div>
        </div>`;
    }
    return `
      <div data-tone="sound" data-web-root>
        ${head}
        <div class="wrap" data-web-stats>${statsHTML()}</div>
        <div class="wrap web-stage">
          <div class="web-canvas" data-web-canvas>${web.data ? "" : loadingHTML()}</div>
          <aside class="web-panel" data-web-panel tabindex="-1" aria-live="polite" aria-label="Artist details">${panelHTML()}</aside>
        </div>
        ${boothHTML()}
      </div>`;
  },

  mount(main) {
    const root = main.querySelector("[data-web-root]");
    if (!root) {
      stopSim();
      return;
    }
    const p = store.get();
    if (selected && !byId(selected)) selected = null;
    if (web.data) paintCanvas();
    load(p);
    syncPlayer();
    bindBooth(root);

    root.addEventListener("click", (event) => {
      const t = event.target;
      let el;
      if ((el = t.closest("[data-web-select]"))) return webApi.select(el.dataset.webSelect);
      if ((el = t.closest("[data-play]"))) return play(el.dataset.play);
      if ((el = t.closest("[data-web-discover]"))) return discover(el.dataset.webDiscover);
      if ((el = t.closest("[data-web-skip]"))) return skip(el.dataset.webSkip);
      if (t.closest("[data-web-retry]")) {
        web.key = null;
        return load(store.get());
      }
    });
  },
};
