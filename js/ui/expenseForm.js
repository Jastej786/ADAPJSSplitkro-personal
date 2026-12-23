import { h, option, keepFocus, busy } from "./dom.js";
import { openModal } from "./modal.js";
import { attempt, toast } from "./toast.js";
import { avatar, peoplePicker } from "./avatar.js";
import { categories, categoryOf } from "../core/categories.js";
import { allocate, computeOwed, computeItems, validatePayers } from "../core/splits.js";
import { toCents, toInputString, fmtTrim, symbolOf } from "../core/money.js";
import { evalAmount, isSum } from "../core/calc.js";
import { suggestCategory, frequentExpenses } from "../core/suggest.js";
import { today, daysAgo, dayLabel } from "../core/dates.js";
import { saveExpense } from "../features/expenses.js";

const SPLIT_TYPES = [
  { id: "equal", label: "Equally" },
  { id: "exact", label: "Amounts" },
  { id: "percent", label: "Percent" },
  { id: "shares", label: "Shares" },
  { id: "items", label: "Items" },
];
const UNIT = { exact: "", percent: "%", shares: "×" };

const drafts = new Map(); // groupId -> state of a new expense that was closed without saving

// mode "new" (blank, or pre-filled from `from`) or "edit" (changes `from`).
export function openExpenseForm(group, meId, { from = null, mode = "new" } = {}) {
  const editing = mode === "edit";
  const money = (c) => fmtTrim(c, group.currency);
  const involved = new Set(from ? [...Object.keys(from.payers), ...Object.keys(from.owed)] : []);
  const members = group.members.filter((m) => !m.left || (editing && involved.has(m.id)));
  const known = new Set(members.map((m) => m.id));
  const nameFor = (m) => (m.id === meId ? `${m.name} (you)` : m.name);

  function stateFrom(e) {
    const payerIds = e ? Object.keys(e.payers).filter((id) => known.has(id)) : [];
    const type = e?.splitType ?? "equal";
    const owedIds = e ? Object.keys(e.owed).filter((id) => known.has(id)) : [];
    return {
      desc: e?.desc ?? "",
      amount: e?.amount ? toInputString(e.amount).replace(/\.00$/, "") : "",
      date: e?.date ?? today(),
      category: e?.category ?? "general",
      autoCategory: !e || e.category === "general", // keep guessing until they choose one
      payerMode: payerIds.length > 1 ? "multi" : "single",
      payer: payerIds[0] ?? (known.has(meId) ? meId : members[0].id),
      payerAmts: Object.fromEntries(Object.entries(e?.payers ?? {}).map(([id, c]) => [id, toInputString(c)])),
      type,
      included: new Set(owedIds.length ? owedIds : members.map((m) => m.id)),
      vals: { [type]: { ...(e?.splitVals ?? {}) } }, // typed values, kept per split type
      touched: new Set(e?.splitVals ? [type] : []),
      items: (e?.items ?? []).map((i) => ({ name: i.name, amount: toInputString(i.amount), ids: new Set(i.ids.filter((id) => known.has(id))) })),
      note: e?.note ?? "",
      repeat: e?.repeat === "monthly",
      series: e?.series ?? null,
      repeatDay: e?.repeatDay ?? null,
      more: !!(e?.note || e?.repeat),
    };
  }

  const draft = mode === "new" && !from ? drafts.get(group.id) : null;
  let s = draft ?? stateFrom(from);
  let saved = false;
  let modal;

  const form = h("form", { class: "form expense-form", novalidate: true });
  const hint = h("p", { class: "hint", "aria-live": "polite" });
  const sumLine = h("div", { class: "sum-line" });
  const save = h("button", { type: "submit", class: "btn primary grow" }, editing ? "Save changes" : "Add expense");
  const total = () => evalAmount(s.amount);
  const parsedItems = () => s.items.map((i) => ({ name: i.name.trim(), amount: i.amount === "" ? 0 : evalAmount(i.amount), ids: [...i.ids] }));

  // Sensible starting values for a split type, until someone types their own.
  function fillDefaults() {
    if (s.touched.has(s.type) || !["percent", "shares"].includes(s.type)) return;
    const ids = [...s.included];
    if (!ids.length) return;
    s.vals[s.type] = s.type === "shares" ? Object.fromEntries(ids.map((id) => [id, "1"]))
      : Object.fromEntries(Object.entries(allocate(10000, ids, Object.fromEntries(ids.map((i) => [i, 1])))).map(([id, c]) => [id, String(c / 100)]));
  }

  const split = () => (s.type === "items" ? computeItems(total(), parsedItems()) : computeOwed(total(), s.type, [...s.included], s.vals[s.type] ?? {}));

  function parsePayers() {
    if (s.payerMode === "single") return { [s.payer]: total() };
    const out = {};
    for (const m of members) {
      const c = toCents(s.payerAmts[m.id] || 0);
      if (c > 0) out[m.id] = c;
    }
    return out;
  }

  // Recompute previews without redrawing, so typing keeps focus.
  function refreshHints() {
    const t = total();
    const res = split();
    form.querySelectorAll("[data-share]").forEach((el) => {
      const c = res.owed?.[el.dataset.share];
      el.textContent = c == null ? "" : money(c);
    });
    sumLine.textContent = isSum(s.amount) && t > 0 ? `= ${money(t)}` : "";
    let bad = "";
    let info = "";
    if (t > 0) {
      bad = (s.payerMode === "multi" && validatePayers(t, parsePayers())) || res.error || "";
      if (!bad && s.type === "items" && res.itemsTotal !== t) {
        info = `Items add up to ${money(res.itemsTotal)}. The ${res.itemsTotal < t ? "extra" : "discount of"} ${money(Math.abs(t - res.itemsTotal))} is shared in proportion.`;
      }
    } else if (s.amount.trim()) bad = "That isn't a valid amount.";
    hint.textContent = bad || info;
    hint.classList.toggle("bad", !!bad);
    save.textContent = editing ? "Save changes" : t > 0 ? `Add ${money(t)}` : "Add expense";
  }

  function guessCategory() {
    if (!s.autoCategory) return;
    s.category = suggestCategory(s.desc, group.expenses) ?? "general";
    const select = form.querySelector("[data-key=category]");
    if (select) select.value = s.category;
    form.querySelector(".auto-tag").hidden = s.category === "general";
  }

  function amountSection() {
    const input = h("input", {
      type: "text", inputMode: "decimal", class: "amount-input", placeholder: "0", value: s.amount, autocomplete: "off",
      "aria-label": `Amount in ${group.currency}`, "data-key": "amount", oninput: (e) => { s.amount = e.target.value; refreshHints(); },
    });
    const insert = (op) => {
      input.setRangeText(op, input.selectionStart, input.selectionEnd, "end");
      input.dispatchEvent(new Event("input"));
      input.focus();
    };
    // Phone number pads have no + or ×, so offer them.
    const ops = h("div", { class: "ops" }, [["+", "plus"], ["−", "minus"], ["×", "times"], ["÷", "divided by"]].map(([op, name]) =>
      h("button", { type: "button", "aria-label": name, onmousedown: (e) => e.preventDefault(), onclick: () => insert(op) }, op)));
    return h("div", { class: "amount-box" }, h("label", { class: "amount-line" }, h("span", {}, symbolOf(group.currency)), input), sumLine, ops);
  }

  function quickPicks() {
    if (editing || from) return null;
    const list = frequentExpenses(group.expenses);
    if (!list.length) return null;
    return h("div", { class: "chips scroll", role: "group", "aria-label": "Added often" }, list.map((e) =>
      h("button", {
        type: "button", class: "chip", "data-key": `quick:${e.id}`,
        onclick: () => {
          // Same description, category and people as last time; you are the payer and today is the date.
          const next = stateFrom({ ...e, note: null, repeat: null, series: null });
          const simple = e.splitType === "equal" || e.splitType === "shares" || e.splitType === "percent";
          s = { ...next, amount: s.amount, date: s.date, payer: s.payer, payerMode: s.payerMode, payerAmts: s.payerAmts, ...(!simple && { type: "equal", items: [] }) };
          s.autoCategory = s.category === "general";
          draw();
          guessCategory();
          form.querySelector("[data-key=amount]").focus();
        },
      }, `${categoryOf(e.category === "general" ? suggestCategory(e.desc, group.expenses) ?? "general" : e.category).icon} ${e.desc}`)));
  }

  function dateSection() {
    const day = (label, value) => h("button", { type: "button", class: `chip ${s.date === value ? "on" : ""}`, "aria-pressed": String(s.date === value), "data-key": label, onclick: () => { s.date = value; draw(); } }, label);
    return h("div", { class: "field" }, h("span", {}, "Date"),
      h("div", { class: "row wrap" }, day("Today", today()), day("Yesterday", daysAgo(1)),
        h("input", { type: "date", class: "date-input", value: s.date, "aria-label": "Date", "data-key": "date", onchange: (e) => { s.date = e.target.value || today(); draw(); } })));
  }

  function payerSection() {
    const toggle = (label, to) => h("button", { type: "button", class: "link", "data-key": "payer-mode", onclick: () => { s.payerMode = to; draw(); } }, label);
    if (s.payerMode === "single") {
      return h("div", { class: "field" },
        h("div", { class: "row between" }, h("span", {}, "Paid by"), members.length > 1 && toggle("Several people", "multi")),
        peoplePicker(members, s.payer, (id) => { s.payer = id; draw(); }, meId, "Paid by"));
    }
    return h("div", { class: "field" },
      h("div", { class: "row between" }, h("span", {}, "Paid by, amount each"), toggle("One person", "single")),
      members.map((m) => h("label", { class: "row person" }, avatar(m, "sm"), h("span", { class: "grow" }, nameFor(m)),
        h("input", {
          type: "number", step: "0.01", min: "0", inputMode: "decimal", placeholder: "0", class: "narrow", "data-key": `payer:${m.id}`,
          value: s.payerAmts[m.id] ?? "", oninput: (e) => { s.payerAmts[m.id] = e.target.value; refreshHints(); },
        }))));
  }

  function itemsSection() {
    const blank = () => ({ name: "", amount: "", ids: new Set(members.filter((m) => !m.left).map((m) => m.id)) });
    if (!s.items.length) s.items.push(blank());
    return h("div", { class: "items" },
      s.items.map((it, i) => h("div", { class: "bill-item" },
        h("div", { class: "row" },
          h("input", { type: "text", class: "grow", placeholder: "Item", value: it.name, "aria-label": `Item ${i + 1} name`, "data-key": `item:${i}`, oninput: (e) => { it.name = e.target.value; refreshHints(); } }),
          h("input", { type: "text", inputMode: "decimal", class: "narrow", placeholder: "0", value: it.amount, "aria-label": `Item ${i + 1} amount`, "data-key": `item-amt:${i}`, oninput: (e) => { it.amount = e.target.value; refreshHints(); } }),
          h("button", { type: "button", class: "link danger-link", "aria-label": `Remove item ${i + 1}`, onclick: () => { s.items.splice(i, 1); draw(); } }, "Remove")),
        h("div", { class: "chips" }, members.map((m) => h("button", {
          type: "button", class: `chip person-chip ${it.ids.has(m.id) ? "on" : ""}`, "aria-pressed": String(it.ids.has(m.id)), "data-key": `item:${i}:${m.id}`,
          onclick: () => { it.ids.has(m.id) ? it.ids.delete(m.id) : it.ids.add(m.id); draw(); },
        }, avatar(m, "xs"), m.id === meId ? "You" : m.name))))),
      h("div", { class: "row between" },
        h("button", { type: "button", class: "link", "data-key": "add-item", onclick: () => { s.items.push(blank()); draw(); form.querySelector(`[data-key="item:${s.items.length - 1}"]`).focus(); } }, "+ Add item"),
        h("button", { type: "button", class: "link", "data-key": "use-items", onclick: () => {
          const sum = parsedItems().reduce((t, x) => t + (x.amount || 0), 0);
          if (sum > 0) { s.amount = toInputString(sum).replace(/\.00$/, ""); draw(); }
        } }, "Use items total as amount")),
      members.map((m) => h("div", { class: "row person" }, avatar(m, "sm"), h("span", { class: "grow" }, nameFor(m)), h("span", { class: "share", "data-share": m.id }))));
  }

  function splitSection() {
    fillDefaults();
    const vals = (s.vals[s.type] ??= {});
    return h("div", { class: "field" }, h("span", {}, "Split"),
      h("div", { class: "seg", role: "group", "aria-label": "How to split" }, SPLIT_TYPES.map((t) => h("button", {
        type: "button", class: t.id === s.type ? "on" : "", "aria-pressed": String(t.id === s.type), "data-key": `split:${t.id}`, onclick: () => { s.type = t.id; draw(); },
      }, t.label))),
      s.type === "items" ? itemsSection() : members.map((m) => {
        const on = s.included.has(m.id);
        return h("div", { class: `row person ${on ? "" : "off"}` },
          h("label", { class: "row grow" },
            h("input", { type: "checkbox", checked: on, "data-key": `in:${m.id}`, onchange: (e) => { e.target.checked ? s.included.add(m.id) : s.included.delete(m.id); draw(); } }),
            avatar(m, "sm"), h("span", { class: "grow" }, nameFor(m))),
          s.type !== "equal" && on && h("input", {
            type: "number", step: "any", min: "0", inputMode: "decimal", class: "narrow", placeholder: "0", value: vals[m.id] ?? "", "aria-label": `${m.name}'s ${s.type}`, "data-key": `val:${m.id}`,
            oninput: (e) => { vals[m.id] = e.target.value; s.touched.add(s.type); refreshHints(); },
          }),
          s.type !== "equal" && on && UNIT[s.type] && h("span", { class: "unit" }, UNIT[s.type]),
          s.type !== "exact" && h("span", { class: "share", "data-share": m.id }));
      }));
  }

  function draw() {
    keepFocus(form, () => form.replaceChildren(...[
      draft && s === draft && h("div", { class: "note-line" }, "Picked up where you left off.",
        h("button", { type: "button", class: "link", onclick: () => { drafts.delete(group.id); s = stateFrom(null); draw(); } }, "Start over")),
      amountSection(),
      h("label", { class: "field" }, h("span", {}, "What for"),
        h("input", { type: "text", value: s.desc, placeholder: "Doodh, dinner, rent…", "data-key": "desc", autocomplete: "off", oninput: (e) => { s.desc = e.target.value; guessCategory(); } })),
      quickPicks(),
      h("label", { class: "field" },
        h("span", {}, "Category ", h("em", { class: "auto-tag", hidden: !(s.autoCategory && s.category !== "general") }, "suggested")),
        h("select", { "data-key": "category", onchange: (e) => { s.category = e.target.value; s.autoCategory = false; form.querySelector(".auto-tag").hidden = true; } },
          categories.map((c) => option(c.id, `${c.icon} ${c.label}`, c.id === s.category)))),
      dateSection(),
      payerSection(),
      splitSection(),
      h("details", { class: "more", open: s.more, ontoggle: (e) => (s.more = e.target.open) },
        h("summary", {}, "Note and monthly repeat"),
        h("div", { class: "form" },
          h("textarea", { rows: 2, placeholder: "Anything worth remembering", "aria-label": "Note", "data-key": "note", value: s.note, oninput: (e) => (s.note = e.target.value) }),
          h("label", { class: "check" }, h("input", { type: "checkbox", checked: s.repeat, "data-key": "repeat", onchange: (e) => (s.repeat = e.target.checked) }),
            "Remind us to add this every month"))),
      h("div", { class: "form-foot" }, hint, h("div", { class: "row" }, save)),
    ].filter(Boolean)));
    refreshHints();
  }

  const problem = (message, key) => { toast(message, "error"); form.querySelector(`[data-key="${key}"]`)?.focus(); };

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const t = total();
    const desc = s.desc.trim();
    if (!(t > 0)) return problem("Enter an amount greater than zero.", "amount");
    if (!desc) return problem("Say what it was for.", "desc");
    const payers = parsePayers();
    const payerErr = validatePayers(t, payers);
    if (payerErr) return problem(payerErr, "payer-mode");
    const res = split();
    if (res.error) return problem(res.error, `split:${s.type}`);

    const byValue = !["equal", "items"].includes(s.type);
    busy(save, async () => {
      const ok = await attempt(() => saveExpense(group.id, {
        id: editing ? from.id : undefined, desc, amount: t, category: s.category, date: s.date || today(),
        payers, splitType: s.type,
        splitVals: byValue ? Object.fromEntries([...s.included].map((id) => [id, s.vals[s.type][id] ?? ""])) : null,
        items: s.type === "items" ? parsedItems().filter((i) => i.amount > 0) : null,
        owed: res.owed, note: s.note.trim(), repeat: s.repeat ? "monthly" : null, series: s.series, repeatDay: s.repeatDay,
      }, meId));
      if (!ok) return;
      saved = true;
      toast(editing ? "Changes saved." : `Added ${desc}, ${money(t)}${s.date === today() ? "" : ` on ${dayLabel(s.date)}`}.`);
      modal.close();
    });
  });

  draw();
  modal = openModal(editing ? "Edit expense" : "Add expense", form, {
    onClose: () => {
      if (mode !== "new" || from) return;
      if (!saved && (s.desc.trim() || s.amount.trim())) drafts.set(group.id, s); else drafts.delete(group.id);
    },
  });
  if (!editing) form.querySelector("[data-key=amount]").focus();
}
