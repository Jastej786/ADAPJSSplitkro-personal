import { h } from "../dom.js";
import { getFilters, periodBar, PAGE } from "../filters.js";
import { columnChart, categoryBars, paidVsShare } from "../charts.js";
import { openExpenseDetail } from "../expenseDetail.js";
import { categoryOf } from "../../core/categories.js";
import { resolvePeriod, previousPeriod, parseIso, iso } from "../../core/periods.js";
import { computeStats, dateRange, categoryTotals } from "../../core/stats.js";
import { fmtTrim, fmtWhole } from "../../core/money.js";
import { fmtDate } from "../../core/dates.js";

const STEPPED = ["week", "month", "year"];

// First and last day covered by a chart column.
function bucketRange(b, bucket) {
  const d = parseIso(b.date);
  if (bucket === "day") return [b.date, b.date];
  return bucket === "month" ? [b.date, iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))] : [`${d.getFullYear()}-01-01`, `${d.getFullYear()}-12-31`];
}

export function insightsTab(g, { meId, rerender, withMe }) {
  if (!g.expenses.some((e) => !e.deleted)) return h("p", { class: "muted center" }, "Add some expenses and your spending insights will appear here.");

  const f = getFilters(`${g.id}:insights`, { kind: "month" });
  if (!meId) f.scope = "group";
  const range = dateRange(g);
  const period = resolvePeriod(f, range);
  const skip = f.skipRent ? ["rent"] : [];
  const st = computeStats(g, meId, period, f.scope, skip);
  const hasRent = (categoryTotals(g, meId, period, f.scope).rent ?? 0) > 0;
  const money = (c) => fmtTrim(c, g.currency);
  const whole = (c) => fmtWhole(c, g.currency);

  // Against the previous week / month / year, or the same number of days of it while this one is still running.
  let prev = null, prevLabel = "", delta = null;
  if (STEPPED.includes(f.kind)) {
    const p = previousPeriod(f, range);
    const totals = categoryTotals(g, meId, p, f.scope, skip);
    const sum = Object.values(totals).reduce((a, b) => a + b, 0);
    if (sum > 0) {
      prev = totals;
      prevLabel = p.partial ? `this point last ${f.kind}` : `the ${f.kind} before`;
      delta = Math.round(((st.total - sum) / sum) * 100);
    }
  }

  // Jump to the matching expenses. The Expenses tab can't filter by "just me's share", so it filters to expenses I'm in.
  const drill = (changes) => {
    Object.assign(getFilters(`${g.id}:expenses`), {
      kind: "custom", from: period.start, to: period.end, offset: 0, search: "", category: "all", limit: PAGE, open: false,
      member: f.scope === "me" ? meId : "all", ...changes,
    });
    location.hash = `#/g/${g.id}/expenses`;
  };

  const scopeToggle = meId && h("div", { class: "seg" }, [["group", "Whole group"], ["me", "Just me"]].map(([id, label]) =>
    h("button", { type: "button", class: f.scope === id ? "on" : "", "aria-pressed": String(f.scope === id), "data-key": `scope:${id}`, onclick: () => { f.scope = id; rerender(); } }, label)));
  const rentToggle = (hasRent || f.skipRent) && h("label", { class: "check" },
    h("input", { type: "checkbox", checked: f.skipRent, "data-key": "skip-rent", onchange: (e) => { f.skipRent = e.target.checked; rerender(); } }), "Leave out rent and utilities");

  const kpi = (label, value, sub) => h("div", { class: "kpi" }, h("div", { class: "kpi-label" }, label), h("div", { class: "kpi-value" }, value), sub && h("div", { class: "kpi-sub" }, sub));
  const biggest = st.top[0];
  const section = (title, sub, body) => h("section", { class: "insight" }, h("h3", {}, title), sub && h("p", { class: "muted small" }, sub), body);

  return h("div", { class: "insights" },
    h("div", { class: "controls" }, scopeToggle, periodBar(f, rerender, { kinds: ["week", "month", "year", "all", "custom"], dataRange: range }), rentToggle),

    st.count === 0
      ? h("p", { class: "muted center" }, `No ${f.scope === "me" ? "spending of yours" : "expenses"} in this period.`)
      : [
        h("div", { class: "kpis" },
          kpi(f.scope === "me" ? "Your spending" : "Group spending", whole(st.total),
            delta != null && (delta === 0 ? `Same as ${prevLabel}` : `${Math.abs(delta)}% ${delta > 0 ? "more" : "less"} than ${prevLabel}`)),
          kpi("Per day", whole(st.perDay), "on average"),
          kpi("Expenses", String(st.count)),
          kpi("Biggest", whole(biggest.v), biggest.e.desc)),

        section("Spending over time", "Tap a bar to see those expenses.", columnChart({
          buckets: st.buckets, currency: g.currency,
          onPick: (b) => { const [from, to] = bucketRange(b, period.bucket); drill({ from: from < period.start ? period.start : from, to: to > period.end ? period.end : to }); },
        })),
        section("By category", null, categoryBars(st.categories.map((c) => ({ ...categoryOf(c.id), value: c.value, prev: prev && (prev[c.id] ?? 0) })), g.currency,
          { prevLabel, onPick: (r) => drill({ category: r.id }) })),
        f.scope === "group" && st.people.length > 1 && section("Who paid and whose spending it was", null, paidVsShare(st.people, g.currency)),
        section("Biggest expenses", null, h("ul", { class: "list" }, st.top.map(({ e, v }) => h("li", {}, h("button", { type: "button", class: "item clickable", onclick: () => withMe((me) => openExpenseDetail(g, me, e)) },
          h("div", { class: "tile" }, categoryOf(e.category).icon),
          h("div", { class: "grow" }, h("strong", {}, e.desc), h("div", { class: "muted small" }, fmtDate(e.date))),
          h("div", { class: "amount" }, money(v))))))),
      ]);
}
