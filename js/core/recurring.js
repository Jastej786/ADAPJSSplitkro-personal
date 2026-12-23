// Monthly bills. Nothing is ever added automatically (three phones would add it three times):
// the app works out what is due and someone taps Add or Skip.
import { iso, parseIso } from "./periods.js";

// Same day next month, clamped: 31 Jan -> 28 Feb. `day` keeps the original day, so March is the 31st again.
export function addMonth(date, day) {
  const d = parseIso(date);
  const last = new Date(d.getFullYear(), d.getMonth() + 2, 0).getDate();
  return iso(new Date(d.getFullYear(), d.getMonth() + 1, Math.min(day ?? d.getDate(), last)));
}

export const seriesOf = (e) => e.series ?? e.id;

// [{ expense, due }] with due <= today, oldest first. The newest expense of a series speaks for it.
export function dueExpenses(expenses, today) {
  const latest = new Map();
  for (const e of expenses) {
    if (e.deleted || !(e.repeat || e.series)) continue;
    const k = seriesOf(e);
    if (!latest.has(k) || e.date > latest.get(k).date) latest.set(k, e);
  }
  return [...latest.values()]
    .filter((e) => e.repeat === "monthly")
    .map((expense) => ({ expense, due: addMonth(expense.skipped > expense.date ? expense.skipped : expense.date, expense.repeatDay) }))
    .filter((x) => x.due <= today)
    .sort((a, b) => a.due.localeCompare(b.due));
}
