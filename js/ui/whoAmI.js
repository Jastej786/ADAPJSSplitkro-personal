import { h, busy } from "./dom.js";
import { openModal } from "./modal.js";
import { attempt } from "./toast.js";
import { avatar } from "./avatar.js";
import { setMe } from "../features/groups.js";
import { addMember, activeMembers } from "../features/members.js";

// Asked once per device per group, so "you owe" / "you are owed" make sense.
export function openWhoAmI(group, onDone) {
  const name = h("input", { type: "text", placeholder: "Your name", "aria-label": "Your name" });
  const choose = (id) => { setMe(group.id, id); modal.close(); onDone(id); };
  const join = h("button", { type: "submit", class: "btn primary" }, "Join");

  const joinForm = h("form", { class: "row" }, name, join);
  joinForm.addEventListener("submit", (e) => {
    e.preventDefault();
    busy(join, async () => {
      let created;
      if (await attempt(async () => { created = await addMember(group.id, name.value, null); })) choose(created.id);
    });
  });

  const modal = openModal(`Welcome to ${group.name}`, h("div", { class: "form" },
    h("p", { class: "muted" }, "Which one are you? This device will remember."),
    h("div", { class: "who-list" }, activeMembers(group).map((m) =>
      h("button", { type: "button", class: "who", onclick: () => choose(m.id) }, avatar(m), m.name))),
    h("p", { class: "muted" }, "Not listed? Add yourself:"),
    joinForm));
}
