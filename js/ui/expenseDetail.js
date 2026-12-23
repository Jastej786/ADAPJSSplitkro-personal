import { h } from "./dom.js";
import { openModal, confirmModal } from "./modal.js";
import { attempt, toast } from "./toast.js";
import { avatar } from "./avatar.js";
import { openExpenseForm } from "./expenseForm.js";
import { categoryOf } from "../core/categories.js";
import { fmtTrim } from "../core/money.js";
import { fmtDate, fmtTime } from "../core/dates.js";
import { nameOf } from "../features/members.js";
import { setExpenseDeleted } from "../features/expenses.js";
import { setSettlementDeleted } from "../features/settle.js";

const personRow = (g, meId, id, cents) => h("li", {}, avatar(g.members.find((m) => m.id === id), "sm"),
  h("span", { class: "grow" }, id === meId ? `${nameOf(g, id)} (you)` : nameOf(g, id)), h("strong", {}, fmtTrim(cents, g.currency)));

const HOW = { equal: "Split equally", exact: "Split by amounts", percent: "Split by percent", shares: "Split by shares", items: "Split by items" };

export async function deleteExpense(g, e, meId) {
  if (!await attempt(() => setExpenseDeleted(g.id, e.id, true, meId))) return false;
  toast(`Deleted ${e.desc}.`, "info", { label: "Undo", run: () => attempt(() => setExpenseDeleted(g.id, e.id, false, meId)) });
  return true;
}

export function openExpenseDetail(g, meId, e) {
  const swap = (opts) => { modal.close(); openExpenseForm(g, meId, opts); };
  const stamp = [
    e.createdAt && `Added${e.createdBy ? ` by ${nameOf(g, e.createdBy)}` : ""} ${fmtTime(e.createdAt)}`,
    e.updatedAt && `Edited${e.updatedBy ? ` by ${nameOf(g, e.updatedBy)}` : ""} ${fmtTime(e.updatedAt)}`,
  ].filter(Boolean);

  const modal = openModal(e.desc, h("div", { class: "detail" },
    h("div", { class: "detail-amount" }, fmtTrim(e.amount, g.currency)),
    h("p", { class: "muted" }, `${categoryOf(e.category).icon} ${categoryOf(e.category).label} · ${fmtDate(e.date)}${e.repeat ? " · every month" : ""}`),
    e.note && h("p", { class: "detail-note" }, e.note),
    h("h3", {}, "Paid by"), h("ul", { class: "people" }, Object.entries(e.payers).map(([id, c]) => personRow(g, meId, id, c))),
    h("h3", {}, HOW[e.splitType] ?? "Split"), h("ul", { class: "people" }, Object.entries(e.owed).map(([id, c]) => personRow(g, meId, id, c))),
    e.items?.length > 0 && [h("h3", {}, "Items"), h("ul", { class: "people" }, e.items.map((i) => h("li", {},
      h("div", { class: "grow" }, i.name || "Item", h("div", { class: "muted small" }, i.ids.map((id) => nameOf(g, id)).join(", "))), h("strong", {}, fmtTrim(i.amount, g.currency)))))],
    h("p", { class: "muted small" }, stamp.map((t) => h("div", {}, t))),
    h("div", { class: "row wrap detail-actions" },
      h("button", { type: "button", class: "btn primary", onclick: () => swap({ from: e, mode: "edit" }) }, "Edit"),
      h("button", { type: "button", class: "btn", onclick: () => swap({ from: { ...e, date: undefined, repeat: null, series: null, repeatDay: null } }) }, "Add again"),
      h("button", { type: "button", class: "btn danger", onclick: async () => { if (await deleteExpense(g, e, meId)) modal.close(); } }, "Delete"))));
}

export async function deletePayment(g, s, meId) {
  const text = `${nameOf(g, s.from)} paid ${nameOf(g, s.to)} ${fmtTrim(s.amount, g.currency)} on ${fmtDate(s.date)}. Deleting it adds that back to what is owed.`;
  if (!await confirmModal("Delete this payment?", text, "Delete")) return;
  if (await attempt(() => setSettlementDeleted(g.id, s.id, true, meId))) {
    toast("Payment deleted.", "info", { label: "Undo", run: () => attempt(() => setSettlementDeleted(g.id, s.id, false, meId)) });
  }
}
