// Site-wide actions, triggered by any element with data-action="...".

import { store, summarize } from "./store.js";
import { makeDemoProfile } from "./demo.js";
import { toast, confirmDialog, downloadText } from "./ui.js";

const actions = {
  async "load-demo"() {
    const profile = store.get();
    if (!summarize(profile).empty && !profile.meta.isDemo) {
      const ok = await confirmDialog({
        title: "Swap in the demo?",
        body: "Loading the demo replaces the shows, visits and quiz answers saved in this browser. Export first if you want to keep them.",
        confirmLabel: "Load demo",
      });
      if (!ok) return;
    }
    store.replace(makeDemoProfile());
    toast("Demo profile loaded: a St. Louis regular, ten shows deep.");
  },

  export() {
    const date = new Date().toISOString().slice(0, 10);
    downloadText(`sound-and-sight-profile-${date}.json`, store.toJSON());
    toast("Profile exported. Import it on any device to pick up where you left off.");
  },

  import() {
    document.getElementById("import-file").click();
  },

  async reset() {
    if (summarize(store.get()).empty) {
      toast("Nothing to clear. Your profile is already blank.");
      return;
    }
    const ok = await confirmDialog({
      title: "Clear everything?",
      body: "This erases your quiz answers, favorite artists, and every show and visit on your stub wall. It can't be undone unless you've exported a copy.",
      confirmLabel: "Clear profile",
    });
    if (!ok) return;
    store.reset();
    toast("Profile cleared. Fresh ticket.");
  },
};

async function handleImport(event) {
  const input = event.target;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    store.replace(data);
    toast(`Imported ${file.name}.`);
  } catch (err) {
    const message = err instanceof SyntaxError ? "That file isn't valid JSON." : err.message;
    toast(message, { tone: "error" });
  }
}

export function bindActions() {
  document.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-action]");
    const action = trigger && actions[trigger.dataset.action];
    if (!action) return;
    event.preventDefault();
    action(trigger);
  });
  document.getElementById("import-file").addEventListener("change", handleImport);
}
