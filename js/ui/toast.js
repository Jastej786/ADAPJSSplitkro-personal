import { h } from "./dom.js";

// Toasts live in one fixed stack so several at once don't overlap.
function stack() {
  let el = document.querySelector("#toasts");
  if (!el) {
    el = h("div", { id: "toasts", "aria-live": "polite" });
    document.body.append(el);
  }
  return el;
}

// action = { label, run } adds a button, e.g. Undo.
export function toast(message, kind = "info", action = null) {
  const el = h("div", { class: `toast ${kind}` }, h("span", {}, message),
    action && h("button", { type: "button", onclick: () => { el.remove(); action.run(); } }, action.label));
  stack().append(el);
  setTimeout(() => el.remove(), action ? 7000 : 3500);
}

// Runs an async action, showing any error as a toast. Returns true on success.
export async function attempt(fn) {
  try {
    await fn();
    return true;
  } catch (err) {
    toast(err.message || String(err), "error");
    return false;
  }
}

export async function copyText(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast("Couldn't copy. Select the text and copy it by hand.", "error");
  }
}
