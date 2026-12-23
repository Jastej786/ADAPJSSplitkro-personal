import { h, keepFocus } from "../dom.js";
import { icon } from "../icons.js";
import { modalOpen } from "../modal.js";
import { openExpenseForm } from "../expenseForm.js";
import { openSettleForm } from "../settleForm.js";
import { openWhoAmI } from "../whoAmI.js";
import { avatarStack } from "../avatar.js";
import { expensesTab } from "./expensesTab.js";
import { balancesTab } from "./balancesTab.js";
import { insightsTab } from "./insightsTab.js";
import { activityTab } from "./activityTab.js";
import { settingsTab } from "./settingsTab.js";
import { fmtTrim } from "../../core/money.js";
import { netBalances, debtsFor } from "../../core/balances.js";
import { store } from "../../store/index.js";
import { getMe, remember } from "../../features/groups.js";
import { activeMembers, nameOf } from "../../features/members.js";
import { lastSeen, markSeen, unseen } from "../../features/activity.js";

const TABS = [
  { id: "expenses", label: "Expenses", icon: "list", render: expensesTab },
  { id: "balances", label: "Balances", icon: "scale", render: balancesTab },
  { id: "insights", label: "Insights", icon: "chart", render: insightsTab },
  { id: "activity", label: "Activity", icon: "bell", render: activityTab },
  { id: "settings", label: "Settings", icon: "gear", render: settingsTab },
];

const cache = new Map(); // last copy of each group, so switching tabs is instant
const asked = new Set(); // groups where we already asked "who are you?" since the page opened

// Renders a live group page; returns a cleanup function for the router.
export function renderGroup(root, id, tabId = "expenses") {
  const tab = TABS.find((t) => t.id === tabId) ?? TABS[0];
  let group = cache.get(id) ?? null;
  let entering = true; // first draw since this tab was opened

  const meIn = (g) => { const me = getMe(g.id); return g.members.some((m) => m.id === me && !m.left) ? me : null; };
  const rerender = () => group && draw(group);
  // Runs fn(myId), asking who I am first if this device doesn't know: otherwise changes are logged as "Unknown".
  const withMe = (fn) => { const me = meIn(group); if (me) fn(me); else openWhoAmI(group, (chosen) => { rerender(); fn(chosen); }); };
  const add = () => withMe((me) => openExpenseForm(group, me));
  const settle = () => withMe((me) => openSettleForm(group, me));

  function heroBalance(g, meId) {
    if (!meId) return h("div", { class: "hero-balance" }, h("button", { class: "btn small", onclick: () => withMe(() => {}) }, "Choose who you are"));
    const mine = netBalances(g)[meId] ?? 0;
    const lines = debtsFor(g).filter((d) => d.from === meId || d.to === meId)
      .map((d) => (d.from === meId ? `${fmtTrim(d.amount, g.currency)} to ${nameOf(g, d.to)}` : `${fmtTrim(d.amount, g.currency)} from ${nameOf(g, d.from)}`));
    return h("a", { class: `hero-balance ${mine > 0 ? "pos" : mine < 0 ? "neg" : ""}`, href: `#/g/${g.id}/balances` },
      h("div", { class: "hero-label" }, mine > 0 ? "You are owed" : mine < 0 ? "You owe" : "You are all settled up"),
      mine !== 0 && h("div", { class: "hero-num" }, fmtTrim(Math.abs(mine), g.currency)),
      mine !== 0 && lines.length <= 3 && h("div", { class: "hero-lines" }, lines.map((l) => h("div", {}, l))));
  }

  function draw(g) {
    remember(g);
    const meId = meIn(g);
    if (lastSeen(g.id) === null) markSeen(g.id); // nothing is "new" on the first visit
    const news = tab.id === "activity" ? 0 : unseen(g, meId, lastSeen(g.id)).length;
    const members = activeMembers(g);

    keepFocus(root, () => root.replaceChildren(
      h("a", { href: "#/", class: "back" }, icon("back"), "All groups"),
      h("div", { class: "card hero" },
        h("div", { class: "hero-main" }, h("h1", {}, g.name),
          h("div", { class: "row" }, avatarStack(members), h("span", { class: "muted small" }, `${members.length} ${members.length === 1 ? "person" : "people"}`))),
        heroBalance(g, meId),
        h("div", { class: "hero-actions" },
          h("button", { class: `btn primary hero-add ${tab.id === "expenses" ? "has-fab" : ""}`, onclick: add, "data-key": "add" }, icon("plus"), "Add expense"),
          h("button", { class: "btn", onclick: settle, "data-key": "settle" }, "Settle up"))),
      h("nav", { class: "tabs", "aria-label": "Group sections" }, TABS.map((t) =>
        h("a", { href: `#/g/${g.id}/${t.id}`, class: t.id === tab.id ? "on" : "", "aria-current": t.id === tab.id ? "page" : null, "data-key": `tab:${t.id}` },
          h("span", { class: "tab-icon" }, icon(t.icon), t.id === "activity" && news > 0 && h("b", { class: "badge", "aria-label": `${news} new` }, news > 9 ? "9+" : news)), t.label))),
      h("div", { class: "card panel" }, tab.render(g, { meId, rerender, withMe, entering })),
      ...(tab.id !== "expenses" ? [] : [h("button", { class: "fab", "aria-label": "Add expense", "data-key": "fab", onclick: add }, icon("plus"))]),
    ), { keepText: true });
    entering = false;

    if (!meId && !asked.has(g.id)) {
      asked.add(g.id);
      openWhoAmI(g, rerender);
    }
  }

  const message = (title, text, ...actions) => root.replaceChildren(h("div", { class: "card empty" }, h("strong", {}, title), h("p", { class: "muted" }, text), h("div", { class: "row" }, actions)));
  const home = () => h("a", { href: "#/", class: "btn" }, "All groups");

  if (group) draw(group);
  else root.replaceChildren(h("div", { class: "card skeleton hero-skeleton", "aria-label": "Loading" }), h("div", { class: "card skeleton list-skeleton" }));

  const unsub = store.subscribe(id, (g) => {
    group = g;
    if (g) { cache.set(id, g); draw(g); } else { cache.delete(id); message("Group not found", "Check the link, or ask a friend to send it again.", home()); }
  }, () => {
    if (group) return; // keep showing what we have
    message("Couldn't load this group", navigator.onLine ? "Something went wrong reaching the database." : "You're offline and this device has no saved copy yet.",
      h("button", { class: "btn primary", onclick: () => location.reload() }, "Try again"), home());
  });

  // N = new expense, / = search
  const onKey = (e) => {
    if (!group || modalOpen() || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, select, textarea")) return;
    if (e.key === "n") { e.preventDefault(); add(); }
    if (e.key === "/") { const s = root.querySelector("[data-key=search]"); if (s) { e.preventDefault(); s.focus(); } }
  };
  document.addEventListener("keydown", onKey);
  return () => { unsub(); document.removeEventListener("keydown", onKey); };
}
