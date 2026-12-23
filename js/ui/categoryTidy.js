import { h, option, busy } from "./dom.js";
import { openModal } from "./modal.js";
import { attempt, toast } from "./toast.js";
import { categories } from "../core/categories.js";
import { normalize, uncategorised } from "../core/suggest.js";
import { fmtTrim } from "../core/money.js";
import { fmtDate } from "../core/dates.js";
import { setCategories } from "../features/expenses.js";

// Files old "General" expenses in one go, one row per name ("Dudh, 7 expenses"), most frequent first.
// Nothing changes until Apply, and Undo puts it all back.
export function openCategoryTidy(group, meId) {
  const byName = new Map();
  for (const { expense, category } of uncategorised(group.expenses)) {
    const key = normalize(expense.desc);
    if (!byName.has(key)) byName.set(key, { name: expense.desc.trim(), category, expenses: [] });
    byName.get(key).expenses.push(expense);
  }
  const rows = [...byName.values()].sort((a, b) => b.expenses.length - a.expenses.length || a.name.localeCompare(b.name));
  const picked = () => rows.filter((r) => r.category !== "general");

  const apply = h("button", { type: "button", class: "btn primary grow", onclick: () => busy(apply, save) });
  const label = () => {
    const n = picked().reduce((s, r) => s + r.expenses.length, 0);
    apply.textContent = n ? `Sort ${n} expense${n === 1 ? "" : "s"}` : "Nothing to sort";
  };
  const details = ({ expenses }) => {
    const sum = fmtTrim(expenses.reduce((s, e) => s + e.amount, 0), group.currency);
    return expenses.length === 1 ? `${sum} · ${fmtDate(expenses[0].date)}` : `${expenses.length} expenses · ${sum}`;
  };

  async function save() {
    const changes = Object.fromEntries(picked().flatMap((r) => r.expenses.map((e) => [e.id, r.category])));
    if (!Object.keys(changes).length) return modal.close();
    let before;
    if (!await attempt(async () => { before = await setCategories(group.id, changes, meId); })) return;
    modal.close();
    toast(`Sorted ${Object.keys(before).length} expenses.`, "info", { label: "Undo", run: () => attempt(() => setCategories(group.id, before, meId, true)) });
  }

  label();
  const modal = openModal("Sort into categories", h("div", { class: "form" },
    h("p", { class: "muted" }, "Guessed from the names. Change any that look wrong, or pick General to leave them alone."),
    h("ul", { class: "tidy-list" }, rows.map((r) => h("li", {},
      h("div", { class: "grow" }, h("strong", {}, r.name), h("div", { class: "muted small" }, details(r))),
      h("select", { "aria-label": `Category for ${r.name}`, onchange: (e) => { r.category = e.target.value; label(); } },
        categories.map((c) => option(c.id, `${c.icon} ${c.label}`, c.id === r.category)))))),
    h("div", { class: "form-foot" }, h("div", { class: "row" }, apply))));
}
