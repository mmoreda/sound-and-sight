// Small UI helpers: escaping, toasts, confirm dialog, downloads, formatting.

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);

/**
 * Show a toast. Pass `action: { label, onClick }` for a button such as Undo;
 * toasts with an action stay up a little longer.
 */
export function toast(message, { tone = "info", timeout, action } = {}) {
  const region = document.getElementById("toasts");
  const el = document.createElement("div");
  el.className = `toast${tone === "error" ? " toast--error" : ""}`;
  el.setAttribute("role", tone === "error" ? "alert" : "status");

  const text = document.createElement("span");
  text.className = "toast__text";
  text.textContent = message;
  el.append(text);

  let gone = false;
  const leave = () => {
    if (gone) return;
    gone = true;
    el.classList.add("is-leaving");
    el.addEventListener("animationend", () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 400); // fallback if animations are off
  };

  if (action) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast__action";
    btn.textContent = action.label;
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      action.onClick();
      leave();
    });
    el.append(btn);
  } else {
    el.addEventListener("click", leave, { once: true });
  }

  region.append(el);
  setTimeout(leave, timeout ?? (action ? 7000 : 4000));
}

/** Native <dialog> confirm. Resolves true only when the confirm button is used. */
export function confirmDialog({ title, body, confirmLabel = "Confirm" }) {
  const dialog = document.getElementById("confirm-dialog");
  dialog.querySelector("#confirm-title").textContent = title;
  dialog.querySelector("#confirm-body").textContent = body;
  dialog.querySelector("#confirm-ok").textContent = confirmLabel;
  dialog.returnValue = "";
  dialog.showModal();
  dialog.querySelector('[value="cancel"]').focus();

  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), {
      once: true,
    });
  });
}

export function downloadText(filename, text, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatDate(iso, opts = { month: "short", day: "numeric", year: "numeric" }) {
  if (!iso) return "";
  const date = iso.length === 10 ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return date.toLocaleDateString("en-US", opts);
}

/** Today's date as YYYY-MM-DD in the visitor's own time zone (not UTC). */
export function localToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const stars = (n) => "★".repeat(n) + "☆".repeat(5 - n);

export const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
