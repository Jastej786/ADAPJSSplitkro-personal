import { store } from "../store/index.js";
import { uid } from "../core/id.js";
import { fmt } from "../core/money.js";
import { fmtDate } from "../core/dates.js";
import { categoryOf } from "../core/categories.js";
import { seriesOf } from "../core/recurring.js";
import { logActivity } from "./activity.js";
import { nameOf } from "./members.js";

// "amount ₹500 → ₹550, split" so everyone can see what an edit did.
function describeChanges(g, a, b) {
  const same = (x, y) => JSON.stringify(Object.entries(x ?? {}).sort()) === JSON.stringify(Object.entries(y ?? {}).sort());
  const who = (p) => Object.keys(p).map((id) => nameOf(g, id)).join(" & ");
  const payersChanged = who(a.payers) !== who(b.payers);
  return [
    a.desc !== b.desc && `was "${a.desc}"`,
    a.amount !== b.amount && `${fmt(a.amount, g.currency)} → ${fmt(b.amount, g.currency)}`,
    payersChanged && `paid by ${who(a.payers)} → ${who(b.payers)}`,
    a.date !== b.date && `date ${fmtDate(a.date)} → ${fmtDate(b.date)}`,
    a.category !== b.category && `now ${categoryOf(b.category).label}`,
    a.amount === b.amount && !same(a.owed, b.owed) && "changed the split",
  ].filter(Boolean).join(", ");
}

// data: { id?, desc, amount, category, date, payers, splitType, splitVals, items, owed, note, repeat, series } (cents)
export async function saveExpense(groupId, data, actorId) {
  await store.update(groupId, (g) => {
    const who = nameOf(g, actorId);
    const fields = {
      desc: data.desc, amount: data.amount, category: data.category, date: data.date,
      payers: data.payers, splitType: data.splitType, splitVals: data.splitVals, items: data.items ?? null, owed: data.owed,
      note: data.note || null, repeat: data.repeat || null,
    };
    const existing = data.id && g.expenses.find((e) => e.id === data.id);
    if (existing) {
      const changes = describeChanges(g, existing, fields);
      if (existing.date !== fields.date || !existing.repeatDay) fields.repeatDay = fields.repeat ? Number(fields.date.slice(8)) : null;
      Object.assign(existing, fields, { updatedAt: Date.now(), updatedBy: actorId });
      logActivity(g, `${who} edited "${data.desc}"${changes ? `: ${changes}` : ""}.`, actorId);
    } else {
      const e = { id: uid(), ...fields, createdBy: actorId, createdAt: Date.now() };
      if (e.repeat) e.repeatDay = data.repeatDay ?? Number(e.date.slice(8));
      if (data.series) e.series = data.series;
      g.expenses.push(e);
      logActivity(g, `${who} added "${data.desc}" (${fmt(data.amount, g.currency)}).`, actorId);
    }
  });
}

// Soft delete so it can be restored (and the history stays honest).
export async function setExpenseDeleted(groupId, expenseId, deleted, actorId) {
  await store.update(groupId, (g) => {
    const e = g.expenses.find((x) => x.id === expenseId);
    e.deleted = deleted;
    logActivity(g, `${nameOf(g, actorId)} ${deleted ? "deleted" : "restored"} "${e.desc}" (${fmt(e.amount, g.currency)}).`, actorId);
  });
}

// changes: { expenseId: categoryId }. Returns the previous categories, so it can be undone with the same call.
export async function setCategories(groupId, changes, actorId, undo = false) {
  let before;
  await store.update(groupId, (g) => {
    before = {};
    for (const e of g.expenses) {
      if (!(e.id in changes)) continue;
      before[e.id] = e.category;
      e.category = changes[e.id];
    }
    const n = Object.keys(before).length;
    logActivity(g, `${nameOf(g, actorId)} ${undo ? "undid sorting" : "sorted"} ${n} expense${n === 1 ? "" : "s"} into categories.`, actorId);
  });
  return before;
}

// Monthly bill not needed this time: the next one falls due a month after `due`.
export async function skipDue(groupId, expenseId, due, actorId) {
  await store.update(groupId, (g) => {
    const e = g.expenses.find((x) => x.id === expenseId);
    e.skipped = due;
    logActivity(g, `${nameOf(g, actorId)} skipped "${e.desc}" for ${fmtDate(due)}.`, actorId);
  });
}

// Fields for adding this month's copy of a monthly bill.
export const nextInSeries = (e, due) => ({ ...e, date: due, series: seriesOf(e), repeat: "monthly", note: null });
