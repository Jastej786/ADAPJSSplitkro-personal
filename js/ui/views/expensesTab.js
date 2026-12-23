import { h, option } from "../dom.js";
import { icon } from "../icons.js";
import { openExpenseForm } from "../expenseForm.js";
import { openExpenseDetail, deletePayment } from "../expenseDetail.js";
import { openCategoryTidy } from "../categoryTidy.js";
import { getFilters, periodBar, PAGE } from "../filters.js";
import { attempt } from "../toast.js";
import { categories, categoryOf } from "../../core/categories.js";
import { inPeriod, resolvePeriod, parseIso } from "../../core/periods.js";
import { dateRange } from "../../core/stats.js";
import { fmtTrim } from "../../core/money.js";
import { dayLabel, fmtDate, today } from "../../core/dates.js";
import { dueExpenses } from "../../core/recurring.js";
import { uncategorised } from "../../core/suggest.js";
import { nameOf, activeMembers } from "../../features/members.js";
import { setExpenseDeleted, skipDue, nextInSeries } from "../../features/expenses.js";
import { setSettlementDeleted } from "../../features/settle.js";

const monthTitle = (key) => parseIso(`${key}-01`).toLocaleDateString(undefined, { month: "long", year: "numeric" });
const NONE = { kind: "all", offset: 0, from: "", to: "", category: "all", member: "all", search: "", limit: PAGE };

const TIDY = "splitapp:tidy-hidden"; // groups where "sort them" was dismissed on this device
const tidyHidden = () => { try { return JSON.parse(localStorage.getItem(TIDY)) ?? []; } catch { return []; } };

export function expensesTab(g, ctx) {
  const { meId, rerender, withMe } = ctx;
  const f = getFilters(`${g.id}:expenses`, { kind: "all" });
  const money = (c) => fmtTrim(c, g.currency);
  const range = dateRange(g);
  const list = h("div", { class: "feed" });

  /* ----- filters: one search row; the rest folds away ----- */
  const activeCount = () => (f.kind !== "all") + (f.category !== "all") + (f.member !== "all");
  const isFiltering = () => activeCount() > 0 || !!f.search.trim();
  const set = (changes) => { Object.assign(f, { limit: PAGE }, changes); rerender(); };

  const search = h("input", { type: "search", placeholder: "Search", value: f.search, "aria-label": "Search expenses, notes or people", "data-key": "search", oninput: (e) => { f.search = e.target.value; f.limit = PAGE; renderList(); } });
  const filterButton = h("button", { type: "button", class: `btn filter-btn ${activeCount() ? "active" : ""}`, "aria-expanded": String(f.open), "data-key": "filters", onclick: () => set({ open: !f.open }) },
    icon("filter"), "Filters", activeCount() > 0 && h("span", { class: "count" }, activeCount()));
  const filterPanel = f.open && h("div", { class: "filter-panel" },
    h("div", { class: "row two" },
      h("select", { "aria-label": "Category", "data-key": "f-category", onchange: (e) => set({ category: e.target.value }) },
        option("all", "All categories", f.category === "all"), categories.map((c) => option(c.id, `${c.icon} ${c.label}`, f.category === c.id))),
      h("select", { "aria-label": "Person", "data-key": "f-person", onchange: (e) => set({ member: e.target.value }) },
        option("all", "Everyone", f.member === "all"), activeMembers(g).map((m) => option(m.id, m.id === meId ? `${m.name} (you)` : m.name, f.member === m.id)))),
    periodBar(f, () => { f.limit = PAGE; rerender(); }, { kinds: ["all", "week", "month", "year", "custom"], dataRange: range }));

  /* ----- things that need someone ----- */
  function dueCards() {
    return dueExpenses(g.expenses, today()).map(({ expense: e, due }) => h("div", { class: "nudge" },
      h("div", { class: "tile" }, categoryOf(e.category).icon),
      h("div", { class: "grow" }, h("strong", {}, `${e.desc} is due`), h("div", { class: "muted small" }, `${fmtDate(due)} · last time ${money(e.amount)}`)),
      h("button", { class: "link", onclick: () => withMe((me) => attempt(() => skipDue(g.id, e.id, due, me))) }, "Skip"),
      h("button", { class: "btn small primary", onclick: () => withMe((me) => openExpenseForm(g, me, { from: nextInSeries(e, due) })) }, "Add")));
  }
  function tidyCard() {
    if (tidyHidden().includes(g.id)) return null;
    const n = uncategorised(g.expenses).length;
    if (n < 5) return null;
    return h("div", { class: "nudge" },
      h("div", { class: "tile" }, "🗂️"),
      h("div", { class: "grow" }, h("strong", {}, `${n} expenses could be sorted`), h("div", { class: "muted small" }, "They're under General, so Insights can't show where the money goes.")),
      h("button", { class: "link", onclick: () => { localStorage.setItem(TIDY, JSON.stringify([...tidyHidden(), g.id])); rerender(); } }, "Hide"),
      h("button", { class: "btn small", onclick: () => withMe((me) => openCategoryTidy(g, me)) }, "Review"));
  }

  /* ----- the feed ----- */
  function matching() {
    const period = resolvePeriod(f, range);
    const q = f.search.trim().toLowerCase();
    const involves = (ids) => f.member === "all" || ids.includes(f.member);
    const inRange = (date) => f.kind === "all" || inPeriod(date, period);
    const names = (ids) => ids.map((id) => nameOf(g, id)).join(" ");
    const hit = (text) => !q || text.toLowerCase().includes(q);

    return [
      ...g.expenses
        .filter((e) => inRange(e.date) && (f.category === "all" || e.category === f.category)
          && involves([...Object.keys(e.payers), ...Object.keys(e.owed)])
          && hit(`${e.desc} ${e.note ?? ""} ${(e.items ?? []).map((i) => i.name).join(" ")} ${names(Object.keys({ ...e.payers, ...e.owed }))}`))
        .map((x) => ({ kind: "expense", date: x.date, ts: x.createdAt ?? 0, x })),
      ...(f.category !== "all" ? [] : g.settlements
        .filter((s) => inRange(s.date) && involves([s.from, s.to]) && hit(`payment settle ${names([s.from, s.to])}`))
        .map((x) => ({ kind: "payment", date: x.date, ts: x.createdAt ?? 0, x }))),
    ].sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts);
  }

  const group = (items, keyOf) => {
    const out = new Map();
    for (const it of items) { const k = keyOf(it); if (!out.has(k)) out.set(k, []); out.get(k).push(it); }
    return [...out];
  };

  function renderList() {
    const all = matching();
    const deleted = all.filter((i) => i.x.deleted).length;
    const items = f.showDeleted ? all : all.filter((i) => !i.x.deleted);
    const counted = all.filter((i) => i.kind === "expense" && !i.x.deleted);
    const total = (rows) => rows.reduce((s, i) => s + i.x.amount, 0);
    const mine = (rows) => rows.reduce((s, i) => s + (i.x.owed[meId] ?? 0), 0);
    const parts = [];

    if (isFiltering()) {
      parts.push(h("div", { class: "filter-summary" },
        h("span", {}, `${counted.length} expense${counted.length === 1 ? "" : "s"} · `, h("strong", {}, money(total(counted))), meId && ` · your share ${money(mine(counted))}`),
        h("button", { type: "button", class: "link", onclick: () => set(NONE) }, "Clear")));
    }
    if (!items.length) {
      parts.push(isFiltering()
        ? h("p", { class: "muted center" }, "Nothing matches. Try fewer filters.")
        : h("div", { class: "empty" }, h("div", { class: "empty-icon" }, "🧾"), h("strong", {}, "No expenses yet"), h("p", { class: "muted" }, "Add the first one and everyone's balance updates."),
            h("button", { class: "btn primary", onclick: () => withMe((me) => openExpenseForm(g, me)) }, "Add expense")));
    }

    for (const [key, rows] of group(items.slice(0, f.limit), (i) => i.date.slice(0, 7))) {
      const month = counted.filter((i) => i.date.startsWith(key)); // whole month, even if only part of it is on screen
      parts.push(h("section", {},
        h("div", { class: "month-head" }, h("h3", {}, monthTitle(key)),
          h("div", {}, h("strong", {}, money(total(month))), meId && h("span", { class: "muted small" }, `your share ${money(mine(month))}`))),
        group(rows, (i) => i.date).map(([day, dayRows]) => h("div", { class: "day" },
          h("h4", { class: "day-head" }, dayLabel(day)),
          h("ul", { class: "list" }, dayRows.map((it) => (it.kind === "payment" ? paymentRow(it.x) : expenseRow(it.x))))))));
    }

    if (items.length > f.limit) parts.push(h("button", { type: "button", class: "btn block", onclick: () => { f.limit += PAGE * 2; renderList(); } }, `Show older (${items.length - f.limit} more)`));
    if (deleted) parts.push(h("button", { type: "button", class: "link show-deleted", onclick: () => { f.showDeleted = !f.showDeleted; renderList(); } }, f.showDeleted ? "Hide deleted" : `Show ${deleted} deleted`));
    list.replaceChildren(...parts);
  }

  const restore = (run) => h("button", { class: "link", onclick: () => withMe((me) => attempt(() => run(me))) }, "Restore");

  function paymentRow(s) {
    const who = (id) => (id === meId ? "You" : nameOf(g, id));
    return h("li", { class: `item payment ${s.deleted ? "deleted" : ""}` },
      h("div", { class: "tile" }, "🤝"),
      h("div", { class: "grow" }, h("strong", {}, `${who(s.from)} paid ${s.to === meId ? "you" : nameOf(g, s.to)}`), h("div", { class: "muted small" }, "Settling up")),
      h("div", { class: "amount-col" }, h("strong", {}, money(s.amount))),
      s.deleted ? restore((me) => setSettlementDeleted(g.id, s.id, false, me))
        : h("button", { class: "icon-btn small-icon", "aria-label": "Delete payment", onclick: () => withMe((me) => deletePayment(g, s, me)) }, icon("close")));
  }

  function expenseRow(e) {
    const diff = (e.payers[meId] ?? 0) - (e.owed[meId] ?? 0);
    const involved = meId in e.payers || meId in e.owed;
    const payers = Object.keys(e.payers).map((id) => (id === meId ? "You" : nameOf(g, id))).join(", ");
    const sharers = Object.keys(e.owed);
    const forWhom = sharers.length === 1 ? ` for ${sharers[0] === meId ? (e.payers[meId] ? "yourself" : "you") : nameOf(g, sharers[0])}` : sharers.length < activeMembers(g).length ? `, ${sharers.length} people` : "";
    const body = [
      h("div", { class: "tile" }, categoryOf(e.category).icon),
      h("div", { class: "grow" },
        h("strong", { class: "clamp" }, e.desc, e.repeat && h("span", { class: "repeat-mark", title: "Every month" }, icon("repeat"))),
        h("div", { class: "muted small clamp" }, `${payers} paid${forWhom}${e.note ? ` · ${e.note}` : ""}`)),
      h("div", { class: "amount-col" },
        h("strong", {}, money(e.amount)),
        !e.deleted && meId && h("span", { class: `small ${diff > 0 ? "pos" : diff < 0 ? "neg" : "muted"}` }, !involved ? "not involved" : diff > 0 ? `you lent ${money(diff)}` : diff < 0 ? `you owe ${money(-diff)}` : "nothing owed")),
    ];
    if (e.deleted) return h("li", { class: "item deleted" }, body, restore((me) => setExpenseDeleted(g.id, e.id, false, me)));
    return h("li", {}, h("button", { type: "button", class: "item clickable", "data-key": `e:${e.id}`, onclick: () => withMe((me) => openExpenseDetail(g, me, e)) }, body));
  }

  renderList();
  return h("div", {},
    h("div", { class: "nudges" }, dueCards(), !isFiltering() && tidyCard()),
    h("div", { class: "filters" },
      h("div", { class: "row" }, h("label", { class: "search" }, icon("search"), search), filterButton),
      filterPanel),
    list);
}
