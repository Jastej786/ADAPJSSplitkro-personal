import { h, busy } from "./dom.js";
import { openModal, confirmModal } from "./modal.js";
import { attempt, toast } from "./toast.js";
import { updateMember, removeMember } from "../features/members.js";

// One place for everything about a person. focus = "upi" | "email" | "name"
export function openMemberForm(group, member, meId, focus = "name") {
  const s = { name: member.name, email: member.email ?? "", upi: member.upi ?? "" };
  const input = (key, attrs) => h("input", { value: s[key], autocomplete: "off", oninput: (e) => (s[key] = e.target.value), ...attrs });
  const fields = {
    name: input("name", { type: "text" }),
    upi: input("upi", { type: "text", placeholder: "name@okhdfcbank", autocapitalize: "none" }),
    email: input("email", { type: "email", placeholder: "name@example.com" }),
  };
  const save = h("button", { type: "submit", class: "btn primary" }, "Save");
  const form = h("form", { class: "form", novalidate: true },
    h("label", { class: "field" }, h("span", {}, "Name"), fields.name),
    group.currency === "INR" && h("label", { class: "field" }, h("span", {}, "UPI ID"), fields.upi,
      h("small", { class: "muted" }, "Lets others pay from Settle up with one tap.")),
    h("label", { class: "field" }, h("span", {}, "Email"), fields.email, h("small", { class: "muted" }, "For the Friday balance email.")),
    h("p", { class: "muted small" }, "Anyone with the group link can see these."),
    h("div", { class: "row between" },
      h("button", {
        type: "button", class: "btn danger",
        onclick: async () => {
          if (!await confirmModal(`Remove ${member.name}?`, "Their past expenses stay. They need to be settled up first.", "Remove")) return;
          if (await attempt(() => removeMember(group.id, member.id, meId))) { toast(`${member.name} was removed.`); modal.close(); }
        },
      }, "Remove"),
      save));

  const modal = openModal(member.id === meId ? "Your details" : member.name, form);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    busy(save, async () => {
      if (await attempt(() => updateMember(group.id, member.id, s, meId))) { toast("Saved."); modal.close(); }
    });
  });
  if (focus !== "name") fields[focus].focus();
}
