import { store } from "../store/index.js";
import { uid } from "../core/id.js";
import { netBalances } from "../core/balances.js";
import { normalizeEmail } from "../core/email.js";
import { normalizeUpi } from "../core/upi.js";
import { logActivity } from "./activity.js";

export const nameOf = (g, id) => g.members.find((m) => m.id === id)?.name ?? "Unknown";
export const activeMembers = (g) => g.members.filter((m) => !m.left);

export async function addMember(groupId, name, actorId) {
  name = name.trim();
  if (!name) throw new Error("Enter a name.");
  let created;
  await store.update(groupId, (g) => {
    if (g.members.some((m) => !m.left && m.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`${name} is already in this group.`);
    }
    created = { id: uid(8), name };
    g.members.push(created);
    logActivity(g, actorId ? `${nameOf(g, actorId)} added ${name} to the group.` : `${name} joined the group.`, actorId ?? created.id);
  });
  return created;
}

// Like Splitwise: you can only remove someone who is settled up.
export async function removeMember(groupId, memberId, actorId) {
  await store.update(groupId, (g) => {
    if ((netBalances(g)[memberId] ?? 0) !== 0) throw new Error("Settle up with this person before removing them.");
    const m = g.members.find((x) => x.id === memberId);
    m.left = true;
    logActivity(g, `${nameOf(g, actorId)} removed ${m.name} from the group.`, actorId);
  });
}

// Name, email (weekly reminders) and UPI id (paying from Settle up). Empty email / UPI clears it.
export async function updateMember(groupId, memberId, { name, email, upi }, actorId) {
  name = name.trim();
  if (!name) throw new Error("Enter a name.");
  const mail = normalizeEmail(email);
  if (mail === null) throw new Error("That doesn't look like a valid email address.");
  const pay = normalizeUpi(upi);
  if (pay === null) throw new Error("That doesn't look like a UPI ID. It should be like name@bank.");

  await store.update(groupId, (g) => {
    if (g.members.some((m) => m.id !== memberId && !m.left && m.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`${name} is already in this group.`);
    }
    const m = g.members.find((x) => x.id === memberId);
    const actor = nameOf(g, actorId);
    if (m.name !== name) {
      logActivity(g, `${actor} renamed ${m.name} to ${name}.`, actorId);
      m.name = name;
    }
    for (const [key, value, label] of [["email", mail, "reminder email"], ["upi", pay, "UPI ID"]]) {
      if ((m[key] ?? "") === value) continue;
      if (value) m[key] = value; else delete m[key];
      logActivity(g, `${actor} ${value ? "set" : "cleared"} the ${label} for ${m.name}.`, actorId);
    }
  });
}
