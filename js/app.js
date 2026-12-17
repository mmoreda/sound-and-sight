// Entry point: hash router, nav, and wiring between the store and views.

import { store, summarize } from "./store.js";
import { bindActions } from "./actions.js";
import { plural } from "./ui.js";
import home from "./views/home.js";
import profile from "./views/profile.js";
import sight from "./views/sight.js";
import sightQuiz from "./views/sight-quiz.js";
import wall from "./views/wall.js";
import sound from "./views/sound.js";
import soundQuiz from "./views/sound-quiz.js";
import lineup from "./views/lineup.js";
import artistWeb from "./views/web.js";
import { notFound } from "./views/soon.js";

const SITE = "Sound & Sight";

const routes = {
  "/": home,
  "/sound": sound,
  "/sound/quiz": soundQuiz,
  "/lineup": lineup,
  "/web": artistWeb,
  "/sight": sight,
  "/sight/quiz": sightQuiz,
  "/wall": wall,
  "/profile": profile,
};

const main = document.getElementById("main");
const masthead = document.querySelector(".masthead");
const navToggle = document.querySelector(".nav-toggle");
const navLinks = document.querySelectorAll(".site-nav a");
const status = document.getElementById("profile-status");

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const currentPath = () => location.hash.replace(/^#/, "") || "/";

function render({ navigated = false } = {}) {
  const path = currentPath();
  const view = routes[path] ?? notFound;

  // On a data refresh, put focus back on the same control if it still exists.
  const focusedAction = navigated ? null : document.activeElement?.dataset?.action;

  const draw = () => {
    main.innerHTML = view.render({ profile: store.get() });
    view.mount?.(main, { navigated });

    if (navigated) {
      window.scrollTo(0, 0);
      const heading = main.querySelector("h1");
      heading?.setAttribute("tabindex", "-1");
      heading?.focus({ preventScroll: true });
    } else if (focusedAction) {
      main.querySelector(`[data-action="${focusedAction}"]`)?.focus({ preventScroll: true });
    }
  };

  if (navigated && document.startViewTransition && !reducedMotion.matches) {
    // A quick second click skips the first transition; that is expected, not an error.
    document.startViewTransition(draw).ready.catch(() => {});
  } else {
    draw();
  }

  document.title = path === "/" ? `${SITE} — ${view.title}` : `${view.title} — ${SITE}`;
  navLinks.forEach((link) => {
    const route = link.dataset.route;
    if (path === route || path.startsWith(`${route}/`)) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  setMenu(false);
}

function updateStatus(profile) {
  const s = summarize(profile);
  if (s.empty) {
    status.textContent = "No profile yet";
    status.dataset.state = "empty";
    return;
  }
  const prefix = profile.meta.isDemo ? "Demo · " : "";
  status.textContent = `${prefix}${plural(s.shows, "show")} · ${plural(s.visits, "visit")}`;
  status.dataset.state = "live";
}

function setMenu(open) {
  masthead.classList.toggle("is-open", open);
  navToggle.setAttribute("aria-expanded", String(open));
  navToggle.querySelector(".nav-toggle__label").textContent = open ? "Close" : "Menu";
}

navToggle.addEventListener("click", () => setMenu(!masthead.classList.contains("is-open")));

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && masthead.classList.contains("is-open")) {
    setMenu(false);
    navToggle.focus();
  }
});

// The skip link targets #main; handle it here so it doesn't change the route.
document.querySelector(".skip-link").addEventListener("click", (event) => {
  event.preventDefault();
  main.focus();
});

window.addEventListener("hashchange", () => render({ navigated: true }));

store.subscribe((p) => {
  updateStatus(p);
  render();
});

bindActions();
updateStatus(store.get());
render();
