import { h } from "./dom.js";
import { icon } from "./icons.js";

// Sheets: centred on a computer, from the bottom on a phone. Esc, the backdrop and the phone's Back button close them.
const open = [];
let historyUrl = null; // set while we hold one extra history entry for Back to use up
let releasing = false; // we called history.back() ourselves

const background = () => document.querySelectorAll(".topbar, #app");
const syncPage = () => {
  document.body.classList.toggle("modal-open", open.length > 0);
  background().forEach((el) => (el.inert = open.length > 0));
  open.forEach((m, i) => (m.overlay.inert = i < open.length - 1));
};

export const modalOpen = () => open.length > 0;
export function closeAllModals() { while (open.length) open[open.length - 1].close(); }

window.addEventListener("popstate", () => {
  if (historyUrl === null) return;
  historyUrl = null;
  if (releasing) releasing = false; else open[open.length - 1]?.close();
  if (open.length) hold();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") open[open.length - 1]?.close(); });

function hold() {
  if (historyUrl !== null) return;
  history.pushState({ modal: true }, "");
  historyUrl = location.href;
}
// Waits a tick, so closing one sheet to open another doesn't touch history.
function release() {
  setTimeout(() => {
    if (open.length || historyUrl === null || releasing) return;
    const stay = location.href === historyUrl;
    if (stay) { releasing = true; history.back(); } else historyUrl = null;
  });
}

export function openModal(title, body, { onClose, className = "" } = {}) {
  const returnTo = document.activeElement;
  const titleId = `modal-title-${Date.now()}-${open.length}`;
  const sheet = h("div", { class: `modal ${className}`, role: "dialog", "aria-modal": "true", "aria-labelledby": titleId, tabIndex: -1 },
    h("header", {}, h("h2", { id: titleId }, title), h("button", { class: "icon-btn", type: "button", onclick: () => close(), "aria-label": "Close" }, icon("close"))),
    body);
  const overlay = h("div", { class: "overlay" }, sheet);
  const me = { overlay, close };

  function close() {
    const i = open.indexOf(me);
    if (i < 0) return;
    open.splice(i, 1);
    overlay.remove();
    syncPage();
    release();
    if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
    onClose?.();
  }

  overlay.addEventListener("mousedown", (e) => e.target === overlay && close());
  open.push(me);
  document.body.append(overlay);
  syncPage();
  hold();
  sheet.focus({ preventScroll: true });
  return { close };
}

// Resolves true only if they press the confirm button.
export function confirmModal(title, text, label, { danger = true } = {}) {
  return new Promise((resolve) => {
    let answer = false;
    const m = openModal(title, h("div", { class: "form" },
      h("p", { class: "muted" }, text),
      h("div", { class: "row end" },
        h("button", { type: "button", class: "btn", onclick: () => m.close() }, "Cancel"),
        h("button", { type: "button", class: `btn ${danger ? "danger solid" : "primary"}`, onclick: () => { answer = true; m.close(); } }, label))),
      { className: "small", onClose: () => resolve(answer) });
  });
}
