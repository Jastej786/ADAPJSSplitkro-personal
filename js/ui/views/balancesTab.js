import { h, busy } from "../dom.js";
import { openSettleForm } from "../settleForm.js";
import { avatar } from "../avatar.js";
import { attempt } from "../toast.js";
import { icon } from "../icons.js";
import { fmtTrim } from "../../core/money.js";
import { netBalances, debtsFor, ledgerFor } from "../../core/balances.js";
import { nameOf } from "../../features/members.js";
import { setSimplify } from "../../features/groups.js";
import { reminderText, shareText } from "../../features/share.js";

const expanded = new Set(); // "groupId:memberId" rows left open, so a live update doesn't close them

export function balancesTab(g, { meId, withMe }) {
  const money = (c) => fmtTrim(c, g.currency);
  const net = netBalances(g);
  const debts = debtsFor(g).sort((a, b) => (b.from === meId || b.to === meId) - (a.from === meId || a.to === meId) || b.amount - a.amount);
  const members = g.members.filter((m) => !m.left || net[m.id] !== 0);
  const maxAbs = Math.max(1, ...Object.values(net).map(Math.abs));
  const byId = Object.fromEntries(g.members.map((m) => [m.id, m]));

  const debtText = (d) => (d.from === meId ? ["You owe ", nameOf(g, d.to)] : d.to === meId ? [nameOf(g, d.from), " owes you"] : [nameOf(g, d.from), " owes ", nameOf(g, d.to)]);
  const debtRows = debts.map((d) => h("li", { class: "item debt" },
    h("div", { class: "debt-pair" }, avatar(byId[d.from]), icon("arrow"), avatar(byId[d.to])),
    h("div", { class: "grow" }, h("div", {}, debtText(d)), h("strong", { class: d.from === meId ? "neg" : d.to === meId ? "pos" : "" }, money(d.amount))),
    h("div", { class: "row" },
      d.to === meId && h("button", { class: "btn small", onclick: () => attempt(() => shareText(reminderText(g, d))) }, "Remind"),
      h("button", { class: `btn small ${d.from === meId ? "primary" : ""}`, onclick: () => withMe((me) => openSettleForm(g, me, d)) }, "Settle"))));

  const line = (label, value, sign) => h("div", { class: "ledger-line" }, h("span", {}, label), h("span", {}, `${sign} ${money(value)}`));
  const balanceRows = members.map((m) => {
    const v = net[m.id] ?? 0;
    const key = `${g.id}:${m.id}`;
    const t = ledgerFor(g, m.id);
    return h("li", {}, h("details", { class: "balance", open: expanded.has(key), ontoggle: (e) => (e.target.open ? expanded.add(key) : expanded.delete(key)) },
      h("summary", { class: "item" },
        avatar(m),
        h("div", { class: "grow" },
          h("strong", {}, m.id === meId ? `${m.name} (you)` : m.name),
          h("div", { class: "bar" }, h("i", { class: v >= 0 ? "pos" : "neg", style: `width:${(Math.abs(v) / maxAbs) * 100}%` }))),
        h("div", { class: `amount-col ${v > 0 ? "pos" : v < 0 ? "neg" : ""}` },
          h("span", { class: "small" }, v > 0 ? "gets back" : v < 0 ? "owes" : "settled up"),
          v !== 0 && h("strong", {}, money(Math.abs(v)))),
        icon("chevron")),
      h("div", { class: "ledger" },
        line("Paid for expenses", t.paid, "+"),
        line("Their share of expenses", t.share, "−"),
        t.sent > 0 && line("Paid to settle up", t.sent, "+"),
        t.received > 0 && line("Received to settle up", t.received, "−"),
        h("div", { class: "ledger-line total" }, h("span", {}, v > 0 ? "Gets back" : v < 0 ? "Owes" : "Settled up"), h("span", {}, money(Math.abs(v)))))));
  });

  return h("div", {},
    h("h3", {}, "Who pays whom"),
    debts.length ? h("ul", { class: "list" }, debtRows) : h("p", { class: "muted center" }, "Everyone is settled up 🎉"),
    h("label", { class: "check simplify" },
      h("input", { type: "checkbox", checked: g.simplify !== false, "data-key": "simplify", onchange: (e) => busy(e.target, () => attempt(() => setSimplify(g.id, e.target.checked))) }),
      h("span", {}, "Simplify debts ", h("span", { class: "muted" }, "Same totals, fewer payments"))),
    h("h3", {}, "Balances"),
    h("ul", { class: "list" }, balanceRows),
    h("p", { class: "muted small" }, "Tap a person to see how their balance is worked out."));
}
