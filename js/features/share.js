import { fmtTrim } from "../core/money.js";
import { nameOf } from "./members.js";
import { shareLink } from "./groups.js";

// Message for someone who owes me. d = { from, to, amount }
export function reminderText(g, d) {
  const upi = g.members.find((m) => m.id === d.to)?.upi;
  return [`Hi ${nameOf(g, d.from)}, you owe ${nameOf(g, d.to)} ${fmtTrim(d.amount, g.currency)} in "${g.name}".`,
    upi && `UPI: ${upi}`, shareLink(g.id)].filter(Boolean).join("\n");
}

export const inviteText = (g) => `Join "${g.name}" to split expenses:\n${shareLink(g.id)}`;

// Phone: the system share sheet. Computer: WhatsApp. Either way you choose who gets it and press send.
export async function shareText(text) {
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ text }); } catch (err) { if (err.name !== "AbortError") throw err; }
  } else {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  }
}
