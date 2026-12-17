// The listening booth: one shared <audio> element that plays 30-second
// previews. Views subscribe to it and update their own buttons.

import { topTracks } from "../api/deezer.js";
import { previewFor } from "../api/itunes.js";

const audio = new Audio();
audio.preload = "none";

let current = null; // { key, artistId, artist, title, url, source, retried }
const listeners = new Set();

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
      const list = await topTracks(track.artistId, 3, { fresh: true });
      const fresh = list.find((t) => t.title === track.title) ?? list[0] ?? null;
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
  if (track.source !== "itunes") {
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
  audio.currentTime = 0;
});

// Leaving the Sound room stops the music.
window.addEventListener("hashchange", () => {
  // The Sound and Lineup pages share the player; anywhere else, stop.
  if (!/^#\/(sound|lineup)/.test(location.hash)) player.stop();
});

export const player = {
  /** Play a track, or pause/resume if it's the one already loaded. */
  toggle({ key, artistId = null, artist, title, url, link = null, source = "deezer" }) {
    if (current?.key === key && !current.error) {
      if (audio.paused) audio.play().catch(() => {});
      else audio.pause();
      return;
    }
    current = { key, artistId, artist, title, url, link, source, retried: false, error: null };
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
    emit();
  },
  state: snapshot,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
