import { uid } from "../core/id.js";

const MAX_ENTRIES = 300;
const SEEN = "splitapp:seen"; // { groupId: timestamp } when this device last opened Activity

// Call inside a store.update() mutator. `by` = member id of whoever did it.
export function logActivity(group, text, by) {
  group.activity ??= [];
  group.activity.unshift({ id: uid(), ts: Date.now(), text, ...(by && { by }) });
  group.activity.length = Math.min(group.activity.length, MAX_ENTRIES);
}

const load = () => { try { return JSON.parse(localStorage.getItem(SEEN)) ?? {}; } catch { return {}; } };
export const lastSeen = (gid) => load()[gid] ?? null;
export const markSeen = (gid) => localStorage.setItem(SEEN, JSON.stringify({ ...load(), [gid]: Date.now() }));

// Entries by other people since `since`. Older entries have no `by`, so fall back to the name they start with.
export function unseen(g, meId, since) {
  const myName = g.members.find((m) => m.id === meId)?.name;
  return (g.activity ?? []).filter((a) => a.ts > since && (a.by ? a.by !== meId : !(myName && a.text.startsWith(`${myName} `))));
}
