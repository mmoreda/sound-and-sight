// The "log a show / log a visit" dialog. One <dialog> lives on <body> and is
// reused; openStubForm() resolves with the saved entry, or null on cancel.

import { esc, localToday } from "../ui.js";
import { VENUE_SIZES } from "../taxonomy.js";
import { KIND_LABEL, KINDS } from "../sight/classify.js";

let dialog = null;

const today = localToday;

function ensureDialog() {
  if (dialog) return dialog;
  dialog = document.createElement("dialog");
  dialog.className = "dialog dialog--form";
  dialog.setAttribute("aria-labelledby", "stub-form-title");
  document.body.append(dialog);
  return dialog;
}

function starsField(rating) {
  return `
    <fieldset class="star-field">
      <legend class="field__label">Rating <span aria-hidden="true">*</span></legend>
      <div class="star-field__stars">
        ${[5, 4, 3, 2, 1]
          .map(
            (n) => `
          <input type="radio" id="star-${n}" name="rating" value="${n}" ${rating === n ? "checked" : ""}>
          <label for="star-${n}" title="${n} star${n > 1 ? "s" : ""}"><span class="visually-hidden">${n} star${n > 1 ? "s" : ""}</span>★</label>`
          )
          .join("")}
      </div>
      <p class="field__error" id="err-rating" hidden></p>
    </fieldset>`;
}

function field({ name, label, value = "", type = "text", required = false, attrs = "", hint = "" }) {
  return `
    <div class="field">
      <label class="field__label" for="f-${name}">${label}${required ? ' <span aria-hidden="true">*</span>' : ""}</label>
      <input class="input" id="f-${name}" name="${name}" type="${type}" value="${esc(value)}" ${required ? "required" : ""} ${attrs} aria-describedby="err-${name}">
      ${hint ? `<p class="field__hint">${hint}</p>` : ""}
      <p class="field__error" id="err-${name}" hidden></p>
    </div>`;
}

function showFields(e, { venues }) {
  return `
    ${field({ name: "artist", label: "Artist", value: e.artist, required: true, attrs: 'autocomplete="off" maxlength="80"' })}
    <div class="field-row">
      ${field({ name: "date", label: "Date", value: e.date, type: "date", required: true, attrs: `max="${today()}"` })}
      <div class="field">
        <label class="field__label" for="f-venueSize">Room size</label>
        <select class="input" id="f-venueSize" name="venueSize">
          ${Object.entries(VENUE_SIZES)
            .map(([k, v]) => `<option value="${k}" ${e.venueSize === k ? "selected" : ""}>${v}</option>`)
            .join("")}
        </select>
      </div>
    </div>
    <div class="field-row">
      ${field({ name: "venue", label: "Venue", value: e.venue, attrs: 'list="venue-list" maxlength="80"' })}
      ${field({ name: "city", label: "City", value: e.city, attrs: 'maxlength="60"' })}
    </div>
    <datalist id="venue-list">${venues.map((v) => `<option value="${esc(v)}"></option>`).join("")}</datalist>
    ${starsField(e.rating)}
    <div class="field">
      <label class="field__label" for="f-notes">Notes</label>
      <textarea class="input" id="f-notes" name="notes" rows="3" maxlength="400" placeholder="The song you'll remember, the crowd, the sound…">${esc(e.notes)}</textarea>
    </div>
    ${field({ name: "tags", label: "Tags", value: (e.tags ?? []).join(", "), attrs: 'maxlength="120" placeholder="loud, singalong, cried"', hint: "Separate with commas." })}`;
}

function visitFields(e) {
  return `
    ${field({ name: "place", label: "Museum or gallery", value: e.place, required: true, attrs: 'autocomplete="off" maxlength="100"' })}
    <div class="field-row">
      ${field({ name: "date", label: "Date", value: e.date, type: "date", required: true, attrs: `max="${today()}"` })}
      <div class="field">
        <label class="field__label" for="f-kind">Kind</label>
        <select class="input" id="f-kind" name="kind">
          ${[...KINDS, "general"]
            .map((k) => `<option value="${k}" ${e.kind === k ? "selected" : ""}>${KIND_LABEL[k]}</option>`)
            .join("")}
        </select>
      </div>
    </div>
    <div class="field-row field-row--end">
      ${field({ name: "city", label: "City", value: e.city, attrs: 'maxlength="60"' })}
      <label class="check">
        <input type="checkbox" name="free" ${e.free ? "checked" : ""}>
        <span>Free entry</span>
      </label>
    </div>
    ${starsField(e.rating)}
    <div class="field">
      <label class="field__label" for="f-notes">Notes</label>
      <textarea class="input" id="f-notes" name="notes" rows="3" maxlength="400" placeholder="The room you stood in longest…">${esc(e.notes)}</textarea>
    </div>`;
}

function formHTML(kind, entry, ctx) {
  const editing = Boolean(entry.id);
  const title = editing ? "Edit stub" : kind === "show" ? "Log a show" : "Log a visit";
  return `
    <form class="stub-form" novalidate data-kind="${kind}">
      <div class="stub-form__head stub-form__head--${kind}">
        <h2 id="stub-form-title">${title}</h2>
        <button class="stub-form__close" type="button" data-close aria-label="Close">×</button>
      </div>
      ${
        editing
          ? ""
          : `
        <div class="segmented" role="radiogroup" aria-label="What are you logging?">
          <label><input type="radio" name="__kind" value="show" ${kind === "show" ? "checked" : ""}><span>A show</span></label>
          <label><input type="radio" name="__kind" value="visit" ${kind === "visit" ? "checked" : ""}><span>A museum visit</span></label>
        </div>`
      }
      <div class="stub-form__fields">
        ${kind === "show" ? showFields(entry, ctx) : visitFields(entry)}
      </div>
      <div class="dialog__actions">
        <button class="btn btn--ghost" type="button" data-close>Cancel</button>
        <button class="btn ${kind === "show" ? "btn--sound" : "btn--sight"}" type="submit">${editing ? "Save changes" : "Pin it to the wall"}</button>
      </div>
    </form>`;
}

function setError(form, name, message) {
  const err = form.querySelector(`#err-${name}`);
  const input = form.elements[name];
  if (err) {
    err.textContent = message ?? "";
    err.hidden = !message;
  }
  if (input && input.setAttribute) {
    if (message) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute?.("aria-invalid");
  }
}

function readForm(form, kind) {
  const f = form.elements;
  const errors = {};
  const val = (n) => (f[n]?.value ?? "").trim();
  const rating = Number(form.querySelector('input[name="rating"]:checked')?.value ?? 0);
  const date = val("date");

  if (kind === "show" && !val("artist")) errors.artist = "Who did you see?";
  if (kind === "visit" && !val("place")) errors.place = "Where did you go?";
  if (!date) errors.date = "When was it?";
  else if (date > today()) errors.date = "That hasn't happened yet. Log it after you go.";
  if (!rating) errors.rating = "Give it at least one star.";

  const base = { date, city: val("city"), rating, notes: val("notes") };
  const data =
    kind === "show"
      ? {
          ...base,
          artist: val("artist"),
          venue: val("venue"),
          venueSize: val("venueSize") || "club",
          tags: val("tags")
            .split(",")
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean)
            .slice(0, 8),
        }
      : { ...base, place: val("place"), kind: val("kind") || "general", free: f.free.checked };
  return { data, errors };
}

/**
 * Open the dialog.
 * @param {{ kind: "show"|"visit", entry?: object, venues?: string[], defaultCity?: string }} opts
 * @returns {Promise<{ kind: string, data: object } | null>}
 */
export function openStubForm({ kind = "show", entry = {}, venues = [], defaultCity = "" }) {
  const dlg = ensureDialog();
  let currentKind = kind;
  const draft = { city: defaultCity, date: today(), venueSize: "club", kind: "art", ...entry };
  const ctx = { venues };

  const paint = () => {
    dlg.innerHTML = formHTML(currentKind, draft, ctx);
  };
  paint();
  dlg.showModal();
  dlg.querySelector(currentKind === "show" ? "#f-artist" : "#f-place")?.focus();

  return new Promise((resolve) => {
    let result = null;

    const onChange = (event) => {
      if (event.target.name === "__kind") {
        // Keep what's typed in shared fields when switching type.
        const form = dlg.querySelector("form");
        draft.date = form.elements.date?.value || draft.date;
        draft.city = form.elements.city?.value ?? draft.city;
        draft.notes = form.elements.notes?.value ?? draft.notes;
        currentKind = event.target.value;
        paint();
        dlg.querySelector(`input[name="__kind"][value="${currentKind}"]`)?.focus();
      } else if (event.target.name) {
        setError(dlg.querySelector("form"), event.target.name, null);
      }
    };

    const onClick = (event) => {
      if (event.target.closest("[data-close]")) dlg.close();
    };

    const onSubmit = (event) => {
      event.preventDefault();
      const form = event.target;
      const { data, errors } = readForm(form, currentKind);
      ["artist", "place", "date", "rating"].forEach((n) => setError(form, n, errors[n]));
      const first = Object.keys(errors)[0];
      if (first) {
        (form.elements[first]?.focus ? form.elements[first] : form.querySelector("#star-5"))?.focus();
        return;
      }
      result = { kind: currentKind, data };
      dlg.close();
    };

    const cleanup = () => {
      dlg.removeEventListener("change", onChange);
      dlg.removeEventListener("click", onClick);
      dlg.removeEventListener("submit", onSubmit);
      resolve(result);
    };

    dlg.addEventListener("change", onChange);
    dlg.addEventListener("click", onClick);
    dlg.addEventListener("submit", onSubmit);
    dlg.addEventListener("close", cleanup, { once: true });
  });
}
