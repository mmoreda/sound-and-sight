// The listening booth bar plus play-button syncing, shared by the Sound and
// Lineup pages. Any [data-play="<key>"] button on the page reflects the
// player's state; a [data-booth] bar shows what's playing.

import { player } from "../sound/player.js";
import { toast } from "../ui.js";

export function boothHTML() {
  return `
    <div class="booth" data-booth hidden>
      <div class="booth__inner wrap">
        <span class="booth__disc" aria-hidden="true"></span>
        <p class="booth__now"><span class="mono">Now playing</span> <strong data-booth-title></strong> <span data-booth-artist></span></p>
        <div class="booth__bar" aria-hidden="true"><span data-booth-progress></span></div>
        <button class="booth__btn" type="button" data-booth-toggle aria-label="Pause">❚❚</button>
        <button class="booth__btn" type="button" data-booth-stop aria-label="Stop and close">×</button>
      </div>
    </div>`;
}

let lastKey = null;

export function syncPlayer(st = player.state()) {
  document.querySelectorAll("[data-play]").forEach((btn) => {
    const on = btn.dataset.play === st.key;
    btn.classList.toggle("is-playing", on && st.playing);
    btn.classList.toggle("is-loading", on && st.loading);
    btn.setAttribute("aria-pressed", String(on && st.playing));
    btn.style.setProperty("--progress", on ? st.progress : 0);
    btn.closest(".poster")?.classList.toggle("is-spinning", on && st.playing);
    btn.closest(".track")?.classList.toggle("is-on", on);
  });
  // The mixtape's reels turn while it plays.
  const rolling = Boolean(st.queue && st.playing);
  document.querySelectorAll("[data-tape]").forEach((tape) => tape.classList.toggle("is-rolling", rolling));
  document.querySelectorAll("[data-tape-play]").forEach((b) => {
    const text = rolling ? "❚❚ Pause the tape" : st.queue && st.key ? "▶ Resume the tape" : "▶ Play the tape";
    if (b.textContent !== text) b.textContent = text;
  });
  const booth = document.querySelector("[data-booth]");
  if (!booth) return;
  booth.hidden = !st.key;
  if (!st.key) return;
  booth.querySelector("[data-booth-title]").textContent = st.error ? "No preview" : st.title ? `“${st.title}”` : "Loading…";
  booth.querySelector("[data-booth-artist]").textContent = st.error ? st.error : `by ${st.artist}`;
  booth.querySelector("[data-booth-progress]").style.width = `${st.progress * 100}%`;
  const toggle = booth.querySelector("[data-booth-toggle]");
  toggle.textContent = st.playing ? "❚❚" : "▶";
  toggle.setAttribute("aria-label", st.playing ? "Pause" : "Play");
  booth.classList.toggle("is-playing", st.playing);
  if (st.error && st.key !== lastKey) toast(`${st.artist}: ${st.error}`, { tone: "error" });
  lastKey = st.error ? st.key : null;
}

player.subscribe(syncPlayer);

/** Handle booth buttons inside `root` (call once per root). */
export function bindBooth(root) {
  root.addEventListener("click", (event) => {
    if (event.target.closest("[data-booth-toggle]")) player.pauseResume();
    else if (event.target.closest("[data-booth-stop]")) player.stop();
  });
}
