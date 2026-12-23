// Lets the amount box take sums like "120+45*2". A tiny parser, never eval().
// Returns integer cents, or NaN when the text isn't a valid sum. A trailing operator is ignored
// so the running total stays visible while typing.
export function evalAmount(text) {
  const s = String(text ?? "").replace(/[,\s₹$€£]/g, "").replace(/[×x]/gi, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/[+\-*/]+$/, "");
  if (!s || !/^[\d.+\-*/()]+$/.test(s)) return NaN;
  let i = 0;

  const factor = () => {
    if (s[i] === "-") { i += 1; return -factor(); }
    if (s[i] === "(") {
      i += 1;
      const v = expr();
      if (s[i] !== ")") return NaN;
      i += 1;
      return v;
    }
    const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (!m) return NaN;
    i += m[0].length;
    return Number(m[0]);
  };
  const term = () => {
    let v = factor();
    while (s[i] === "*" || s[i] === "/") { const op = s[i]; i += 1; const r = factor(); v = op === "*" ? v * r : v / r; }
    return v;
  };
  const expr = () => {
    let v = term();
    while (s[i] === "+" || s[i] === "-") { const op = s[i]; i += 1; const r = term(); v = op === "+" ? v + r : v - r; }
    return v;
  };

  const v = expr();
  return i === s.length && Number.isFinite(v) ? Math.round(v * 100) : NaN;
}

export const isSum = (text) => /\d\s*[+\-*/×÷−x]/i.test(String(text ?? ""));
