import { h, option, busy } from "../dom.js";
import { attempt, toast, copyText } from "../toast.js";
import { avatar } from "../avatar.js";
import { icon } from "../icons.js";
import { confirmModal } from "../modal.js";
import { openMemberForm } from "../memberForm.js";
import { openCategoryTidy } from "../categoryTidy.js";
import { store } from "../../store/index.js";
import { uncategorised } from "../../core/suggest.js";
import { activeMembers, addMember, nameOf } from "../../features/members.js";
import { renameGroup, shareLink, forget, setMe, setReminders } from "../../features/groups.js";
import { inviteText, shareText } from "../../features/share.js";
import { exportCsv, exportJson, readBackup, restoreBackup } from "../../features/export.js";

export function settingsTab(g, { meId, rerender, withMe }) {
  const link = shareLink(g.id);
  const members = activeMembers(g);
  const emailCount = members.filter((m) => m.email).length;
  const sortable = uncategorised(g.expenses).length;
  const nameInput = h("input", { type: "text", value: g.name, "aria-label": "Group name", "data-key": "group-name" });
  const newMember = h("input", { type: "text", placeholder: "Add a friend by name", "aria-label": "New member's name", "data-key": "new-member" });

  const fileInput = h("input", { type: "file", accept: "application/json", hidden: true });
  fileInput.addEventListener("change", async () => {
    let backup;
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file || !await attempt(async () => { backup = await readBackup(file); })) return;
    const live = backup.expenses.filter((e) => !e.deleted).length;
    const ok = await confirmModal(`Restore "${backup.name}"?`, `The group goes back to this file's ${live} expenses for everyone. Anything added since then is lost.`, "Restore");
    if (ok && await attempt(() => restoreBackup(backup))) toast("Backup restored.");
  });

  // A form per row, so Enter works.
  const inline = (input, label, run) => {
    const button = h("button", { type: "submit", class: "btn" }, label);
    const form = h("form", { class: "row" }, input, button);
    form.addEventListener("submit", (e) => { e.preventDefault(); withMe((me) => busy(button, () => run(me))); });
    return form;
  };
  const section = (title, ...body) => h("section", { class: "setting" }, h("h3", {}, title), ...body);
  const details = (m) => [m.email ?? "No email", g.currency === "INR" && (m.upi ?? "No UPI ID")].filter(Boolean).join(" · ");

  return h("div", { class: "settings" },
    section("Invite friends",
      store.mode === "local" && h("p", { class: "muted" }, "Local mode: this link only works on this device. Enable shared mode (README) so friends can open it."),
      h("input", { type: "text", readOnly: true, value: link, "aria-label": "Share link", onclick: (e) => e.target.select() }),
      h("div", { class: "row wrap" },
        h("button", { class: "btn primary", onclick: () => attempt(() => shareText(inviteText(g))) }, "Share invite"),
        h("button", { class: "btn", onclick: () => copyText(link, "Link copied.") }, "Copy link")),
      h("p", { class: "muted small" }, "Anyone with this link can see and change the group.")),

    section("Members",
      h("ul", { class: "list" }, members.map((m) => h("li", {}, h("button", { type: "button", class: "item clickable", onclick: () => withMe((me) => openMemberForm(g, m, me)) },
        avatar(m),
        h("div", { class: "grow" }, h("strong", {}, m.id === meId ? `${m.name} (you)` : m.name), h("div", { class: "muted small break" }, details(m))),
        icon("chevron"))))),
      inline(newMember, "Add", async (me) => { if (await attempt(() => addMember(g.id, newMember.value, me))) { newMember.value = ""; toast("Added."); } })),

    section("You are",
      h("select", { "aria-label": "You are", onchange: (e) => { setMe(g.id, e.target.value); rerender(); } },
        !meId && option("", "Choose…", true), members.map((m) => option(m.id, m.name, m.id === meId))),
      h("p", { class: "muted small" }, "Only changes this device.")),

    section("Group name", inline(nameInput, "Rename", async (me) => { if (await attempt(() => renameGroup(g.id, nameInput.value, nameOf(g, me), me))) toast("Renamed."); })),

    section("Friday email",
      h("label", { class: "check" },
        h("input", { type: "checkbox", checked: !!g.reminders, "data-key": "reminders", onchange: (e) => { const on = e.target.checked; withMe((me) => busy(e.target, () => attempt(() => setReminders(g.id, on, nameOf(g, me), me)))); } }),
        "Email everyone their balance on Fridays at 9 pm (India time)"),
      h("p", { class: "muted small" }, `${emailCount} of ${members.length} members have an email. Anyone settled up isn't emailed. The reminder job has to be set up once, see the README.`)),

    section("Data",
      h("div", { class: "row wrap" },
        sortable > 0 && h("button", { class: "btn", onclick: () => withMe((me) => openCategoryTidy(g, me)) }, `Sort ${sortable} General expenses`),
        h("button", { class: "btn", onclick: () => exportCsv(g) }, "Export CSV"),
        h("button", { class: "btn", onclick: () => exportJson(g) }, "Download backup"),
        h("button", { class: "btn", onclick: () => fileInput.click() }, "Restore backup"), fileInput)),

    section("Leave",
      h("div", {}, h("button", {
        class: "btn danger",
        onclick: async () => {
          if (!await confirmModal("Remove from this device?", "The group carries on for everyone else. You can come back with the link.", "Remove")) return;
          forget(g.id);
          location.hash = "#/";
        },
      }, "Remove group from this device"))));
}
