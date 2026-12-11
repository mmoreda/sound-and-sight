// Small UI helpers: escaping, toasts, confirm dialog, downloads, formatting.

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);

export function toast(message, { tone = "info", timeout = 4000 } = {}) {
  const region = document.getElementById("toasts");
  const el = document.createElement("div");
  el.className = `toast${tone === "error" ? " toast--error" : ""}`;
  el.setAttribute("role", tone === "error" ? "alert" : "status");
  el.textContent = message;
  region.append(el);

  const leave = () => {
    el.classList.add("is-leaving");
    el.addEventListener("animationend", () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 400); // fallback if animations are off
  };
  setTimeout(leave, timeout);
  el.addEventListener("click", leave, { once: true });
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

export const stars = (n) => "★".repeat(n) + "☆".repeat(5 - n);

export const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
