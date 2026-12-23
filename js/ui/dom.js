// Tiny hyperscript helper: h("div", { class: "x", onclick: fn }, child, ...)
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "class") el.className = v;
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const option = (value, label, selected) => h("option", { value, selected: !!selected }, label);

// Runs a redraw without stealing the cursor: whatever had focus (matched by data-key) gets it back,
// with its selection. keepText also keeps half-typed text the redraw doesn't know about, for when a friend's
// change arrives while you are typing. Forms leave it off: their own state decides what each box says.
export function keepFocus(root, redraw, { keepText = false } = {}) {
  const was = root.contains(document.activeElement) ? document.activeElement : null;
  const key = was?.dataset.key;
  const typing = was?.matches("input:not([type=checkbox]), textarea");
  const { value, selectionStart, selectionEnd } = typing ? was : {};
  redraw();
  if (!key) return;
  const now = [...root.querySelectorAll("[data-key]")].find((el) => el.dataset.key === key);
  if (!now) return;
  now.focus({ preventScroll: true });
  if (typing) {
    if (keepText && now.value !== value) now.value = value;
    if (selectionStart != null) now.setSelectionRange(selectionStart, selectionEnd);
  }
}

// Runs an async click/submit with the button locked, so a double tap on a slow connection can't save twice.
export async function busy(button, fn) {
  if (button.disabled) return undefined;
  button.disabled = true;
  button.classList.add("busy");
  try { return await fn(); } finally { button.disabled = false; button.classList.remove("busy"); }
}
