import test from "node:test";
import assert from "node:assert/strict";
import { allocate, computeOwed, computeItems } from "../js/core/splits.js";
import { netBalances, minimizeTransfers, pairwiseDebts, ledgerFor } from "../js/core/balances.js";
import { evalAmount } from "../js/core/calc.js";
import { suggestCategory } from "../js/core/suggest.js";
import { addMonth, dueExpenses } from "../js/core/recurring.js";
import { previousPeriod } from "../js/core/periods.js";
import { normalizeUpi, upiLink } from "../js/core/upi.js";
import { buildReminders } from "../reminders/build.mjs";

const group = (expenses, settlements = []) => ({
  members: [{ id: "a" }, { id: "b" }, { id: "c" }], expenses, settlements,
});

test("equal split never loses a cent", () => {
  const owed = allocate(1000, ["a", "b", "c"], { a: 1, b: 1, c: 1 });
  assert.equal(Object.values(owed).reduce((x, y) => x + y, 0), 1000);
});

test("percent split must total 100", () => {
  assert.ok(computeOwed(1000, "percent", ["a", "b"], { a: "60", b: "30" }).error);
  assert.deepEqual(computeOwed(1000, "percent", ["a", "b"], { a: "60", b: "40" }).owed, { a: 600, b: 400 });
});

test("exact split must match total", () => {
  assert.ok(computeOwed(1000, "exact", ["a", "b"], { a: "4", b: "5" }).error);
  assert.ok(computeOwed(1000, "exact", ["a", "b"], { a: "4", b: "6" }).owed);
});

test("balances sum to zero and settlements clear debt", () => {
  const e = { payers: { a: 900 }, owed: { a: 300, b: 300, c: 300 } };
  let net = netBalances(group([e]));
  assert.deepEqual(net, { a: 600, b: -300, c: -300 });
  net = netBalances(group([e], [{ from: "b", to: "a", amount: 300 }]));
  assert.equal(net.b, 0);
  assert.equal(Object.values(net).reduce((x, y) => x + y, 0), 0);
});

test("simplify chains: a owes b, b owes c  =>  a pays c", () => {
  const t = minimizeTransfers({ a: -100, b: 0, c: 100 });
  assert.deepEqual(t, [{ from: "a", to: "c", amount: 100 }]);
});

test("pairwise debts keep original direction and net opposite pairs", () => {
  const e1 = { payers: { a: 1000 }, owed: { a: 500, b: 500 } }; // b owes a 500
  const e2 = { payers: { b: 200 }, owed: { a: 100, b: 100 } };  // a owes b 100
  assert.deepEqual(pairwiseDebts(group([e1, e2])), [{ from: "b", to: "a", amount: 400 }]);
});

test("deleted expenses are ignored", () => {
  const e = { payers: { a: 900 }, owed: { b: 900 }, deleted: true };
  assert.deepEqual(netBalances(group([e])), { a: 0, b: 0, c: 0 });
});

test("amount box does sums and rejects nonsense", () => {
  assert.equal(evalAmount("1,250.50"), 125050);
  assert.equal(evalAmount("120+45*2"), 21000);
  assert.equal(evalAmount("(100-10)/4"), 2250);
  assert.equal(evalAmount("120+"), 12000);
  assert.equal(evalAmount("0.1+0.2"), 30);
  for (const bad of ["", "abc", "12abc", "1..2", "5/0", "(3", "alert(1)"]) assert.ok(Number.isNaN(evalAmount(bad)), bad);
});

test("categories: steady habit first, then Hinglish words, then past choice, then nothing", () => {
  const cases = { Dudh: "groceries", "Aata, katori, oil": "groceries", Snabbit: "household", "Maid salary": "household", "Gas bill": "rent",
    "Airtel wifi": "rent", "Dinner(13oct)": "food", "Chole bhature": "food", Auto: "transport", Blinkit: "groceries", "Blinkit (home cleaning)": "household", Veggies: "groceries" };
  for (const [desc, want] of Object.entries(cases)) assert.equal(suggestCategory(desc), want, desc);
  assert.equal(suggestCategory("Rishi, me, Patel"), null);
  const past = (desc, ...cats) => cats.map((category) => ({ desc, category }));
  assert.equal(suggestCategory("doodh", past("Doodh ", "rent", "general")), "groceries"); // one slip doesn't stick
  assert.equal(suggestCategory("snabbit", past("Snabbit", "rent", "rent", "rent")), "rent"); // a habit does
  assert.equal(suggestCategory("snabbit", past("Snabbit", "rent", "rent", "rent", "household", "household")), "household");
  assert.equal(suggestCategory("Cream center", past("cream center", "food")), "food");
});

test("monthly bills: due once, month ends clamp, skip and stop work", () => {
  assert.equal(addMonth("2026-01-31"), "2026-02-28");
  assert.equal(addMonth("2026-02-28", 31), "2026-03-31");
  assert.equal(addMonth("2026-12-05"), "2027-01-05");
  const rent = { id: "r", date: "2026-11-05", repeat: "monthly" };
  assert.equal(dueExpenses([rent], "2026-12-04").length, 0);
  assert.equal(dueExpenses([rent], "2026-12-05")[0].due, "2026-12-05");
  assert.equal(dueExpenses([rent, { id: "r2", series: "r", date: "2026-12-05", repeat: "monthly" }], "2026-12-20").length, 0);
  assert.equal(dueExpenses([{ ...rent, skipped: "2026-12-05" }], "2026-12-20").length, 0);
  assert.equal(dueExpenses([rent, { id: "r2", series: "r", date: "2026-12-05", repeat: null }], "2027-02-01").length, 0);
});

test("itemised split shares delivery in proportion and loses nothing", () => {
  const items = [{ name: "Milk", amount: 6000, ids: ["a", "b", "c"] }, { name: "Beer", amount: 4000, ids: ["a"] }];
  assert.deepEqual(computeItems(10000, items).owed, { a: 6000, b: 2000, c: 2000 });
  assert.deepEqual(computeItems(11000, items).owed, { a: 6600, b: 2200, c: 2200 });
  const odd = computeItems(9999, items).owed;
  assert.equal(odd.a + odd.b + odd.c, 9999);
  assert.ok(computeItems(100, [{ name: "x", amount: 100, ids: [] }]).error);
});

test("a person's ledger adds up to their balance", () => {
  const g = group([{ payers: { a: 900 }, owed: { a: 300, b: 300, c: 300 } }], [{ from: "b", to: "a", amount: 100 }]);
  for (const id of ["a", "b", "c"]) assert.equal(ledgerFor(g, id).net, netBalances(g)[id]);
});

test("current month compares with the same days of last month", () => {
  const now = new Date(2026, 11, 10);
  const p = previousPeriod({ kind: "month", offset: 0 }, null, now);
  assert.deepEqual([p.start, p.end, p.partial], ["2026-11-01", "2026-11-10", true]);
  const q = previousPeriod({ kind: "month", offset: -1 }, null, now);
  assert.deepEqual([q.start, q.end, q.partial], ["2026-10-01", "2026-10-31", false]);
  assert.equal(previousPeriod({ kind: "month", offset: 0 }, null, new Date(2026, 2, 30)).end, "2026-02-28");
});

test("UPI ids are validated and links are encoded", () => {
  assert.equal(normalizeUpi(" Asha.K@okICICI "), "asha.k@okicici");
  assert.equal(normalizeUpi(""), "");
  for (const bad of ["asha", "asha@gmail.com", "a b@ok", "x@y&am=1"]) assert.equal(normalizeUpi(bad), null, bad);
  assert.equal(upiLink({ upi: "asha@ok", name: "Asha & Co", amount: 125050, note: "Flat" }), "upi://pay?pa=asha@ok&pn=Asha%20%26%20Co&am=1250.50&cu=INR&tn=Flat");
});

test("reminder email shows the UPI id of the person being paid", () => {
  const g = { ...group([{ payers: { a: 900 }, owed: { a: 300, b: 300, c: 300 } }]), id: "g", name: "Flat", reminders: true };
  g.members = [{ id: "a", name: "Asha", upi: "asha@ok" }, { id: "b", name: "Bo", email: "bo@example.com" }, { id: "c", name: "Cy" }];
  const [mail] = buildReminders(g, "https://x.test");
  assert.ok(mail.text.includes("asha@ok"));
  assert.ok(mail.html.includes("asha@ok"));
});
