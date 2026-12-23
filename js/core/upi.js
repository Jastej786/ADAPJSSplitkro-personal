// UPI ids look like name@bank (no dot after the @, unlike email).
const SHAPE = /^[a-z0-9][a-z0-9._-]{1,255}@[a-z][a-z0-9]{1,63}$/;

// Returns a clean id, "" for empty, or null when it isn't one.
export function normalizeUpi(value) {
  const s = String(value ?? "").trim().toLowerCase();
  if (!s) return "";
  return SHAPE.test(s) ? s : null;
}

// Opens the phone's UPI app with everything filled in; the person still confirms and enters their PIN there.
export function upiLink({ upi, name, amount, note }) {
  const q = { pa: upi, pn: name, am: (amount / 100).toFixed(2), cu: "INR", tn: String(note ?? "").slice(0, 50) };
  return `upi://pay?${Object.entries(q).map(([k, v]) => `${k}=${k === "pa" ? v : encodeURIComponent(v)}`).join("&")}`;
}
