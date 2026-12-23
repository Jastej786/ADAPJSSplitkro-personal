import { store } from "../store/index.js";
import { nameOf } from "./members.js";
import { remember } from "./groups.js";

// A leading = + - @ would run as a formula in a spreadsheet; a quote mark keeps typed text as text.
const csvCell = (v) => `"${String(v ?? "").replace(/^(?=[=+\-@\t\r])(?!-?[\d.]+$)/, "'").replace(/"/g, '""')}"`;

export function expensesToCsv(g) {
  const rows = [["Date", "Description", "Category", "Total", "Paid by", "Split", "Note", ...g.members.map((m) => `${m.name} net`)]];
  const cents = (c) => (c / 100).toFixed(2);
  for (const e of g.expenses.filter((x) => !x.deleted).sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([
      e.date, e.desc, e.category, (e.amount / 100).toFixed(2),
      Object.entries(e.payers).map(([id, c]) => `${nameOf(g, id)} ${(c / 100).toFixed(2)}`).join("; "),
      Object.entries(e.owed).map(([id, c]) => `${nameOf(g, id)} ${(c / 100).toFixed(2)}`).join("; "),
      e.note, ...g.members.map((m) => cents((e.payers[m.id] ?? 0) - (e.owed[m.id] ?? 0))),
    ]);
  }
  // Payments too, so each "net" column adds up to that person's balance in the app.
  for (const s of g.settlements.filter((x) => !x.deleted)) {
    rows.push([s.date, "Payment", "", cents(s.amount), nameOf(g, s.from), nameOf(g, s.to), "",
      ...g.members.map((m) => cents((s.from === m.id ? s.amount : 0) - (s.to === m.id ? s.amount : 0)))]);
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}

export function download(filename, text, mime = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export const exportCsv = (g) => download(`${g.name}.csv`, `\ufeff${expensesToCsv(g)}`, "text/csv");
export const exportJson = (g) => download(`${g.name}.backup.json`, JSON.stringify(g, null, 2), "application/json");

// Reads a backup made by exportJson. Restoring is a separate step because it overwrites the group for everyone.
export async function readBackup(file) {
  let g;
  try { g = JSON.parse(await file.text()); } catch { /* handled below */ }
  if (!g?.id || !Array.isArray(g.members) || !Array.isArray(g.expenses)) throw new Error("That doesn't look like a backup file.");
  return { settlements: [], activity: [], ...g };
}

export async function restoreBackup(g) {
  await store.create(g);
  remember(g);
  return g;
}
