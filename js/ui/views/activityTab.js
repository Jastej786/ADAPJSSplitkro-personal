import { h } from "../dom.js";
import { avatar } from "../avatar.js";
import { dayLabel } from "../../core/dates.js";
import { iso } from "../../core/periods.js";
import { lastSeen, markSeen, unseen } from "../../features/activity.js";

const opened = new Map(); // groupId -> what counted as new when the tab was opened, so the marks survive a live update

export function activityTab(g, { meId, entering }) {
  if (!g.activity?.length) return h("p", { class: "muted center" }, "Nothing has happened yet.");
  if (entering || !opened.has(g.id)) opened.set(g.id, lastSeen(g.id) ?? Date.now());
  const fresh = new Set(unseen(g, meId, opened.get(g.id)).map((a) => a.id));
  markSeen(g.id);

  // Older entries have no `by`: match the name they start with.
  const actor = (a) => g.members.find((m) => m.id === a.by) ?? g.members.find((m) => a.text.startsWith(`${m.name} `));
  const days = new Map();
  for (const a of g.activity) {
    const k = iso(new Date(a.ts));
    if (!days.has(k)) days.set(k, []);
    days.get(k).push(a);
  }
  return h("div", { class: "feed" }, [...days].map(([day, rows]) => h("section", {},
    h("h3", { class: "day-head" }, dayLabel(day)),
    h("ul", { class: "list" }, rows.map((a) => h("li", { class: "item" },
      avatar(actor(a), "sm"),
      h("div", { class: "grow break" }, a.text, fresh.has(a.id) && h("span", { class: "new-tag" }, "New")),
      h("time", { class: "muted small" }, new Date(a.ts).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }))))))));
}
