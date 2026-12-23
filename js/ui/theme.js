import { icon } from "./icons.js";

// index.html applies the saved choice before the first paint; this wires the button.
const KEY = "splitapp:theme";
const dark = matchMedia("(prefers-color-scheme: dark)");
const current = () => document.documentElement.dataset.theme ?? (dark.matches ? "dark" : "light");

export function initTheme(button) {
  const paint = () => {
    button.replaceChildren(icon(current() === "dark" ? "sun" : "moon"));
    document.querySelector("meta[name=theme-color]").content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  };
  paint();
  dark.addEventListener("change", paint);
  button.addEventListener("click", () => {
    const next = current() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(KEY, next); } catch { /* private mode */ }
    paint();
  });
}
