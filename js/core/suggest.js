// Guesses a category from what was typed. A steady habit in the group wins (3+ times, clear majority), then the
// word list, then whatever was picked before. One slip, like milk once filed under Rent, doesn't stick.
// The list includes the Hindi/Hinglish words and Indian apps people really write ("doodh", "sabji", "Snabbit").

export const normalize = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const words = (s) => s.split(/\s+/).filter(Boolean);

// Checked top to bottom, first hit wins, so "maid salary" is help and "gas bill" is a utility.
const STRONG = [
  ["household", words("maid cook bai didi snabbit pronto jhadu pocha bartan cleaning cleaner detergent surf harpic lizol phenyl vim soap sabun tissue dustbin bucket balti mop chabi key plumber electrician carpenter repair laundry dhobi ironing gardener pest mattress bulb handwash")],
  ["rent", words("rent kiraya deposit brokerage electricity bijli light wifi broadband internet airtel jio gas cylinder lpg maintenance water paani bill recharge dth")],
  ["health", words("doctor medicine medicines dawai dawa pharmacy chemist hospital clinic apollo pharmeasy 1mg dentist gym test vaccine")],
  ["travel", words("flight train irctc hotel airbnb oyo trip bus visa luggage makemytrip goibibo hostel resort")],
  ["transport", words("auto cab uber ola rapido metro petrol diesel fuel parking toll taxi rickshaw bike blusmart fastag")],
  ["entertainment", words("movie film cinema pvr inox netflix prime hotstar spotify concert party game bowling club ticket show")],
  ["food", words("dinner lunch breakfast brunch nashta khana khaana snack snacks pizza dominos burger mcdonalds kfc momo momos roll biryani swiggy zomato restaurant cafe coffee chai tea bakery cake dessert icecream mithai sweet puchka golgappa chole bhature dosa idli samosa vada khichdi fries maggi noodles shawarma thali drink drinks beer daru alcohol wine juice")],
  ["groceries", words("grocery groceries sabji sabzi subzi vegetable vegetables veggies veggie fruit fruits kele kela banana apple aam doodh dudh milk dahi curd paneer panner cheese butter ghee makhan bread egg eggs anda ande chawal rice aata atta maida besan sooji dal daal rajma chana oil tel masala masale powder dhana dhaniya jeera haldi mirchi namak salt sugar cheeni onion pyaz pyaaz aloo potato tamatar tomato bhindi gobi palak adrak lehsun nimbu poha falli peanut sabudana chicken mutton fish mart kirana ration biscuit namkeen")],
  ["shopping", words("clothes kapde shoes shirt jeans furniture chair table cooker pan utensil gift parcel")],
];
// Shops that sell everything: only used when nothing more specific matched.
const WEAK = [
  ["groceries", words("blinkit zepto instamart bigbasket dmart bbnow jiomart")],
  ["shopping", words("meesho amazon flipkart myntra ajio ikea nykaa decathlon")],
  ["entertainment", words("puja pooja festival diwali holi")],
];

const lookup = (tokens, table) => {
  for (const [cat, list] of table) if (tokens.some((t) => list.includes(t) || (t.endsWith("s") && list.includes(t.slice(0, -1))))) return cat;
  return null;
};

// Returns a category id, or null when there is no good guess.
export function suggestCategory(desc, expenses = []) {
  const key = normalize(desc);
  if (key.length < 2) return null;
  const votes = {};
  for (const e of expenses) {
    if (e.deleted || !e.category || e.category === "general" || normalize(e.desc) !== key) continue;
    votes[e.category] = (votes[e.category] ?? 0) + 1;
  }
  const [best, count] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  const all = Object.values(votes).reduce((a, b) => a + b, 0);
  if (count >= 3 && count / all >= 0.75) return best;
  const tokens = words(key);
  return lookup(tokens, STRONG) ?? lookup(tokens, WEAK) ?? best;
}

// The things this group adds most, recent ones counting for more: one tap fills in the form.
export function frequentExpenses(expenses, limit = 6, now = Date.now()) {
  const seen = new Map();
  for (const e of expenses) {
    if (e.deleted) continue;
    const key = normalize(e.desc);
    if (!key) continue;
    const age = Math.max(0, now - new Date(`${e.date}T00:00:00`).getTime()) / 86400000;
    const it = seen.get(key) ?? { score: 0, count: 0, last: null };
    it.score += 0.5 ** (age / 30);
    it.count += 1;
    if (!it.last || e.date > it.last.date || (e.date === it.last.date && (e.createdAt ?? 0) > (it.last.createdAt ?? 0))) it.last = e;
    seen.set(key, it);
  }
  return [...seen.values()].filter((x) => x.count > 1).sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.last);
}

// General expenses we can file: [{ expense, category }]
export const uncategorised = (expenses) => expenses
  .filter((e) => !e.deleted && (e.category ?? "general") === "general")
  .map((expense) => ({ expense, category: suggestCategory(expense.desc, expenses) }))
  .filter((x) => x.category);
