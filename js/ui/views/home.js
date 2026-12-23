import { h, option, busy } from "../dom.js";
import { attempt } from "../toast.js";
import { avatarStack } from "../avatar.js";
import { icon } from "../icons.js";
import { openModal } from "../modal.js";
import { config } from "../../config.js";
import { store } from "../../store/index.js";
import { fmtTrim } from "../../core/money.js";
import { netBalances } from "../../core/balances.js";
import { createGroup, joinGroup, getJoined, getMe } from "../../features/groups.js";
import { activeMembers } from "../../features/members.js";

function createForm(onDone) {
  const f = { name: "", currency: config.defaultCurrency, yourName: "", others: "" };
  const bind = (k) => (e) => (f[k] = e.target.value);
  const button = h("button", { type: "submit", class: "btn primary" }, "Create group");
  const form = h("form", { class: "form" },
    h("label", { class: "field" }, h("span", {}, "Group name"), h("input", { type: "text", placeholder: "Goa trip, Flat 4B…", oninput: bind("name") })),
    h("div", { class: "row two" },
      h("label", { class: "field" }, h("span", {}, "Your name"), h("input", { type: "text", autocomplete: "given-name", oninput: bind("yourName") })),
      h("label", { class: "field" }, h("span", {}, "Currency"),
        h("select", { onchange: bind("currency") }, config.currencies.map((c) => option(c, c, c === f.currency))))),
    h("label", { class: "field" }, h("span", {}, "Friends (comma separated, optional)"),
      h("input", { type: "text", placeholder: "Asha, Ravi, Meera", oninput: bind("others") })),
    button);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    busy(button, async () => {
      let g;
      const ok = await attempt(async () => { g = await createGroup({ name: f.name, currency: f.currency, yourName: f.yourName, otherNames: f.others.split(",") }); });
      if (ok) { onDone?.(); location.hash = `#/g/${g.id}`; }
    });
  });
  return form;
}

function joinForm(onDone) {
  const input = h("input", { type: "text", placeholder: "Paste a share link or code", "aria-label": "Share link or code" });
  const button = h("button", { type: "submit", class: "btn" }, "Join");
  const form = h("form", { class: "row" }, input, button);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    busy(button, async () => {
      let g;
      if (await attempt(async () => { g = await joinGroup(input.value); })) { onDone?.(); location.hash = `#/g/${g.id}`; }
    });
  });
  return form;
}

// A group in the list. The name shows at once; members and your balance fill in when the group loads.
function groupCard(joined) {
  const side = h("div", { class: "amount-col" });
  const people = h("div", {});
  const name = h("h2", {}, joined.name);
  store.get(joined.id).then((g) => {
    if (!g) { people.replaceChildren(h("span", { class: "muted small" }, "This group no longer exists.")); return; }
    name.textContent = g.name;
    people.replaceChildren(avatarStack(activeMembers(g)));
    const me = getMe(g.id);
    if (!g.members.some((m) => m.id === me)) return;
    const net = netBalances(g)[me] ?? 0;
    side.classList.add(net > 0 ? "pos" : net < 0 ? "neg" : "even");
    side.replaceChildren(h("span", { class: "small" }, net > 0 ? "you are owed" : net < 0 ? "you owe" : "all settled up"), ...(net ? [h("strong", {}, fmtTrim(Math.abs(net), g.currency))] : []));
  }).catch(() => people.replaceChildren(h("span", { class: "muted small" }, "Couldn't load the balance.")));
  return h("a", { class: "card group-card", href: `#/g/${joined.id}` }, h("div", { class: "grow" }, name, people), side, icon("chevron"));
}

export function renderHome(root) {
  const joined = getJoined();
  const banner = store.mode === "local" && h("div", { class: "banner" }, "Local mode: groups are saved only in this browser. See README to enable sharing with friends.");
  const sheet = (title, make) => () => { const m = openModal(title, make(() => m.close())); };

  root.replaceChildren(...(joined.length
    ? [banner, h("h1", {}, "Your groups"), h("div", { class: "group-list" }, joined.map(groupCard)),
      h("div", { class: "row wrap" },
        h("button", { class: "btn primary", onclick: sheet("Start a group", createForm) }, "Start a group"),
        h("button", { class: "btn", onclick: sheet("Join a group", joinForm) }, "Join with a link"))]
    : [banner,
      h("div", { class: "intro" }, h("h1", {}, "Split it, bro."), h("p", { class: "muted" }, "Add what you spend together. SplitBroo works out who owes whom.")),
      h("div", { class: "card" }, h("h2", {}, "Start a group"), createForm()),
      h("div", { class: "card" }, h("h2", {}, "Join a friend's group"), joinForm())]).filter(Boolean));
}
