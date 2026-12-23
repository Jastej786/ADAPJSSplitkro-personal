import { h, option, busy, keepFocus } from "./dom.js";
import { openModal } from "./modal.js";
import { attempt, toast, copyText } from "./toast.js";
import { avatar } from "./avatar.js";
import { icon } from "./icons.js";
import { openMemberForm } from "./memberForm.js";
import { toInputString, fmtTrim, symbolOf } from "../core/money.js";
import { evalAmount } from "../core/calc.js";
import { today } from "../core/dates.js";
import { debtsFor } from "../core/balances.js";
import { upiLink } from "../core/upi.js";
import { recordSettlement } from "../features/settle.js";
import { activeMembers, nameOf } from "../features/members.js";

// preset = { from, to, amount } (cents) from a debt. Without one, starts with your own biggest debt.
export function openSettleForm(group, meId, preset = null) {
  const members = activeMembers(group);
  if (members.length < 2) return toast("Add someone else to the group first.", "error");
  const debts = debtsFor(group).sort((a, b) => (b.from === meId) - (a.from === meId) || (b.to === meId) - (a.to === meId) || b.amount - a.amount);
  const money = (c) => fmtTrim(c, group.currency);
  const start = preset ?? debts[0] ?? { from: meId ?? members[0].id, to: members.find((m) => m.id !== (meId ?? members[0].id)).id, amount: 0 };
  const plain = (c) => (c ? toInputString(c).replace(/\.00$/, "") : "");
  const s = { from: start.from, to: start.to, amount: plain(start.amount), date: today() };

  const form = h("form", { class: "form", novalidate: true });
  const save = h("button", { type: "submit", class: "btn primary grow" }, "Record payment");
  const hint = h("p", { class: "hint" });
  const pay = h("div", {});

  const owedNow = () => debts.find((d) => d.from === s.from && d.to === s.to)?.amount ?? 0;
  const short = (id) => (id === meId ? "You" : nameOf(group, id));

  function refresh() {
    const amount = evalAmount(s.amount);
    const owed = owedNow();
    hint.textContent = !(amount > 0) || s.from === s.to ? "" : amount > owed && owed ? `That's ${money(amount - owed)} more than is owed.` : amount < owed ? `${money(owed - amount)} will still be owed.` : "";

    const payee = group.members.find((m) => m.id === s.to);
    const canUpi = group.currency === "INR" && s.from === meId && s.to !== meId;
    pay.replaceChildren(...(!canUpi ? [] : !payee.upi
      ? [h("div", { class: "note-line" }, `Add ${payee.name}'s UPI ID to pay from here.`, h("button", { type: "button", class: "link", onclick: () => { modal.close(); openMemberForm(group, payee, meId, "upi"); } }, "Add UPI ID"))]
      : [h("div", { class: "upi" },
          h("div", { class: "row between" }, h("div", {}, h("div", { class: "muted small" }, `${payee.name}'s UPI ID`), h("strong", { class: "break" }, payee.upi)),
            h("button", { type: "button", class: "btn small", onclick: () => copyText(payee.upi, "UPI ID copied.") }, "Copy")),
          amount > 0 && h("a", { class: "btn block upi-pay", href: upiLink({ upi: payee.upi, name: payee.name, amount, note: group.name }) }, `Pay ${money(amount)} in your UPI app`),
          h("p", { class: "muted small" }, "Once it goes through, come back and tap Record payment."))]));
  }

  function draw() {
    const select = (key, label) => h("label", { class: "settle-side" },
      avatar(group.members.find((m) => m.id === s[key]), "lg"), h("span", { class: "muted small" }, label),
      h("select", { "data-key": key, onchange: (e) => {
        const other = key === "from" ? "to" : "from";
        if (e.target.value === s[other]) s[other] = s[key]; // picking the same person swaps the two
        s[key] = e.target.value;
        s.amount = plain(owedNow());
        draw();
      } }, members.map((m) => option(m.id, m.id === meId ? `${m.name} (you)` : m.name, m.id === s[key]))));

    keepFocus(form, () => form.replaceChildren(...[
      !preset && debts.length > 1 && h("div", { class: "chips scroll", role: "group", "aria-label": "Outstanding" }, debts.map((d) => h("button", {
        type: "button", class: `chip ${d.from === s.from && d.to === s.to ? "on" : ""}`, "data-key": `${d.from}>${d.to}`,
        onclick: () => { Object.assign(s, { from: d.from, to: d.to, amount: plain(d.amount) }); draw(); },
      }, `${short(d.from)} → ${short(d.to)} ${money(d.amount)}`))),
      h("div", { class: "settle-pair" }, select("from", "Paid by"), icon("arrow"), select("to", "Paid to")),
      h("div", { class: "row two" },
        h("label", { class: "field" }, h("span", {}, `Amount (${symbolOf(group.currency)})`),
          h("input", { type: "text", inputMode: "decimal", value: s.amount, "data-key": "amount", autocomplete: "off", oninput: (e) => { s.amount = e.target.value; refresh(); } })),
        h("label", { class: "field" }, h("span", {}, "Date"), h("input", { type: "date", value: s.date, "data-key": "date", onchange: (e) => (s.date = e.target.value) }))),
      hint, pay, h("div", { class: "row" }, save),
    ].filter(Boolean)));
    refresh();
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const amount = evalAmount(s.amount);
    busy(save, async () => {
      if (!await attempt(() => recordSettlement(group.id, { from: s.from, to: s.to, amount, date: s.date || today() }, meId))) return;
      toast(`Recorded: ${short(s.from)} paid ${s.to === meId ? "you" : nameOf(group, s.to)} ${money(amount)}.`);
      modal.close();
    });
  });
  draw();
  const modal = openModal("Settle up", form);
}
