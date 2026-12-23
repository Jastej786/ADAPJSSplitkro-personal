import { h } from "./dom.js";

// Initial in a soft tint of one of the palette hues. Keyed on member id so renames keep the colour.
export function avatar(member, size = "") {
  const { id = "?", name = "?" } = member ?? {};
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const initial = ([...name.trim()][0] ?? "?").toUpperCase();
  return h("span", { class: `avatar ${size}`, style: `--tint: var(--c${(hash % 8) + 1})`, title: name, "aria-hidden": "true" }, initial);
}

export const avatarStack = (members) => h("div", { class: "avatars" }, members.slice(0, 6).map((m) => avatar(m, "sm")),
  members.length > 6 && h("span", { class: "avatar sm more" }, `+${members.length - 6}`));

// Pick-one row of people. onPick(id)
export const peoplePicker = (members, selected, onPick, meId, label) => h("div", { class: "chips", role: "group", "aria-label": label }, members.map((m) =>
  h("button", { type: "button", class: `chip person-chip ${m.id === selected ? "on" : ""}`, "aria-pressed": String(m.id === selected), "data-key": `${label}:${m.id}`, onclick: () => onPick(m.id) },
    avatar(m, "xs"), m.id === meId ? "You" : m.name)));
