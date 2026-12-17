// The listening booth: one shared <audio> element that plays 30-second
// previews. Views subscribe to it and update their own buttons.

import { topTracks } from "../api/deezer.js";
import { previewFor } from "../api/itunes.js";

const audio = new Audio();
audio.preload = "none";

let current = null; // { key, artistId, artist, title, url, source, retried }
let queue = null; // a mixtape: tracks to play one after another
const listeners = new Set();

/** Move on to the next song in the mixtape, if there is one. */
function advance() {
  if (!queue || !current) return false;
  const i = queue.findIndex((t) => t.key === current.key);
  const next = i >= 0 ? queue[i + 1] : null;
  if (!next) return false;
  player.toggle(next, { queue });
  return true;
}

const emit = () => listeners.forEach((fn) => fn(snapshot()));

function snapshot() {
  return {
    key: current?.key ?? null,
    artist: current?.artist ?? null,
    title: current?.title ?? null,
    link: current?.link ?? null,
    playing: Boolean(current) && !audio.paused,
    loading: Boolean(current) && audio.readyState < 3 && !audio.paused,
    progress: audio.duration ? audio.currentTime / audio.duration : 0,
    error: current?.error ?? null,
    queue: queue ? queue.map((t) => t.key) : null,
  };
}

async function start() {
  audio.src = current.url;
  try {
    await audio.play();
  } catch (err) {
    if (err.name !== "AbortError") await recover();
  }
  emit();
}

// A signed Deezer link may have expired: fetch a fresh one, then try iTunes.
async function recover() {
  if (!current) return;
  const track = current;
  if (track.source === "deezer" && !track.retried && track.artistId) {
    track.retried = true;
    try {
      // A mixtape song must be that exact song; otherwise any top track will do.
      const list = await topTracks(track.artistId, track.exact ? 10 : 3, { fresh: true });
      const fresh = list.find((t) => t.title === track.title) ?? (track.exact ? null : list[0]) ?? null;
      if (fresh && current === track) {
        track.url = fresh.preview;
        track.title ??= fresh.title;
        track.link ??= fresh.link;
        return start();
      }
    } catch {
      // fall through to iTunes
    }
  }
  if (track.source !== "itunes" && !track.exact) {
    try {
      const alt = await previewFor(track.artist);
      if (alt && current === track) {
        Object.assign(track, { url: alt.preview, title: alt.title, link: alt.link, source: "itunes" });
        return start();
      }
    } catch {
      // nothing else to try
    }
  }
  if (current === track) {
    if (advance()) return;
    track.error = "No preview for this one, sorry.";
    audio.removeAttribute("src");
    emit();
  }
}

audio.addEventListener("error", () => {
  if (current && audio.getAttribute("src")) recover();
});
["play", "pause", "playing", "waiting", "ended"].forEach((type) => audio.addEventListener(type, emit));
audio.addEventListener("timeupdate", emit);
audio.addEventListener("ended", () => {
  if (advance()) return;
  audio.currentTime = 0;
});

// Leaving the Sound room stops the music.
window.addEventListener("hashchange", () => {
  // The Sound, Lineup and Artist Web pages share the player; anywhere else, stop.
  if (!/^#\/(sound|lineup|web)/.test(location.hash)) player.stop();
});

export const player = {
  /**
   * Play a track, or pause/resume if it's the one already loaded.
   * Pass { queue } (a list of tracks) to keep playing through it.
   */
  toggle({ key, artistId = null, artist, title, url, link = null, source = "deezer", exact = false }, { queue: list = null } = {}) {
    if (current?.key === key && !current.error) {
      if (audio.paused) audio.play().catch(() => {});
      else audio.pause();
      return;
    }
    queue = list;
    current = { key, artistId, artist, title, url, link, source, exact, retried: false, error: null };
    emit();
    if (url) start();
    else recover();
  },
  pauseResume() {
    if (!current || current.error) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  },
  stop() {
    if (!current) return;
    audio.pause();
    audio.removeAttribute("src");
    current = null;
    queue = null;
    emit();
  },
  state: snapshot,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
