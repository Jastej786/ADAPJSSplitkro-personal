// SHARED MODE: one Firestore document per group (collection "groups").
// Firebase SDK is loaded from Google's CDN only when a config is provided.
import { config } from "../config.js";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2";
let ready;

function init() {
  ready ??= (async () => {
    const [{ initializeApp }, fs] = await Promise.all([
      import(`${SDK}/firebase-app.js`),
      import(`${SDK}/firebase-firestore.js`),
    ]);
    return { fs, db: fs.getFirestore(initializeApp(config.firebase)) };
  })().catch((err) => { ready = undefined; throw err; }); // let a retry start afresh
  return ready;
}

// Firestore rejects `undefined`; a JSON round-trip strips it.
const clean = (g) => JSON.parse(JSON.stringify(g));

// The last copy of each group seen on this device, so it opens at once and can be read with no signal.
// Ours rather than Firestore's own persistence: that makes tabs share one connection, and a tab the phone has
// suspended then leaves the others waiting forever.
const copyKey = (id) => `splitapp:copy:${id}`;
const readCopy = (id) => { try { return localStorage.getItem(copyKey(id)); } catch { return null; } };
const saveCopy = (id, text) => { try { localStorage.setItem(copyKey(id), text); } catch { /* storage full: just no copy */ } };

const OFFLINE = "You're offline, so this wasn't saved. Try again when you're connected.";
const explain = (err) => {
  if (err?.code === "unavailable" || /offline|failed to fetch/i.test(err?.message ?? "")) return new Error(OFFLINE);
  if (err?.code === "permission-denied") return new Error("The database refused this change.");
  return err;
};

export const firebaseStore = {
  mode: "shared",

  async get(id) {
    try {
      const { fs, db } = await init();
      const snap = await fs.getDoc(fs.doc(db, "groups", id));
      return snap.exists() ? snap.data() : null;
    } catch (err) {
      const copy = readCopy(id);
      if (copy) return JSON.parse(copy);
      throw /offline|unavailable|fetch/i.test(`${err?.code} ${err?.message}`) ? new Error("Couldn't reach the database. Check your connection.") : err;
    }
  },

  async create(group) {
    if (!navigator.onLine) throw new Error(OFFLINE);
    const { fs, db } = await init();
    await fs.setDoc(fs.doc(db, "groups", group.id), clean(group));
  },

  // Transaction => two friends adding expenses at once never overwrite each other.
  // Transactions need the server, so say so at once instead of hanging when there is no signal.
  async update(id, mutate) {
    if (!navigator.onLine) throw new Error(OFFLINE);
    try {
      const { fs, db } = await init();
      const ref = fs.doc(db, "groups", id);
      let saved;
      await fs.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error("Group not found.");
        const g = snap.data();
        mutate(g);
        g.updatedAt = Date.now();
        tx.set(ref, clean(g));
        saved = g;
      });
      return saved;
    } catch (err) {
      throw explain(err);
    }
  },

  forget(id) {
    localStorage.removeItem(copyKey(id));
  },

  // cb(group | null): first this device's copy if there is one, then every live change.
  // onError(err) when the live version can't be reached.
  subscribe(id, cb, onError = () => {}) {
    let off = () => {};
    let cancelled = false;
    let last = readCopy(id);
    if (last) cb(JSON.parse(last));
    init().then(({ fs, db }) => {
      if (cancelled) return;
      off = fs.onSnapshot(fs.doc(db, "groups", id), { includeMetadataChanges: true }, (snap) => {
        // No answer from the server yet is not the same as "doesn't exist".
        if (!snap.exists() && snap.metadata.fromCache) { if (!navigator.onLine) onError(new Error("offline")); return; }
        const g = snap.exists() ? snap.data() : null;
        const text = JSON.stringify(g);
        if (text === last) return; // only the metadata changed
        last = text;
        if (g) saveCopy(id, text); else localStorage.removeItem(copyKey(id));
        cb(g);
      }, onError);
    }).catch((err) => { if (!cancelled) onError(err); });
    return () => { cancelled = true; off(); };
  },
};
