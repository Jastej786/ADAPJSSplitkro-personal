// Lets the app open with no signal. The last copy of each group is kept by js/store/firebase.js.
//
// Our own files: network first and always revalidated, so a deploy shows up on the next load and old and new
// modules never mix. The saved copy is used only when the network fails or takes too long.
// Firebase SDK and fonts: versioned URLs that never change, so the saved copy is used first.
const CACHE = "splitbroo-v1";
const CDN = ["https://www.gstatic.com", "https://fonts.googleapis.com", "https://fonts.gstatic.com"];
const SLOW = 5000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith("splitbroo-") && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

async function save(req, res) {
  if (res.ok || res.type === "opaque") await (await caches.open(CACHE)).put(req, res.clone());
  return res;
}

async function own(e) {
  const saved = () => caches.match(e.request, { ignoreSearch: e.request.mode === "navigate" });
  const net = fetch(e.request.url, { cache: "no-cache" }).then((res) => save(e.request, res));
  e.waitUntil(net.catch(() => {}));
  const slow = new Promise((ok) => setTimeout(ok, SLOW)).then(saved);
  try { return (await Promise.race([net, slow])) ?? await net; } catch { return (await saved()) ?? Response.error(); }
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const { origin } = new URL(e.request.url);
  if (origin === location.origin) e.respondWith(own(e));
  else if (CDN.includes(origin)) e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request).then((res) => save(e.request, res))));
});
