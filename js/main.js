import { config } from "./config.js";
import { startRouter } from "./router.js";
import { initTheme } from "./ui/theme.js";

document.title = config.appName;
document.querySelector("#app-name").textContent = config.appName;
initTheme(document.querySelector("#theme-toggle"));
startRouter(document.querySelector("#app"));

const offline = document.querySelector("#offline");
const showConnection = () => (offline.hidden = navigator.onLine);
addEventListener("online", showConnection);
addEventListener("offline", showConnection);
showConnection();

// Off on localhost so edits always show; add ?sw to try it there.
if ("serviceWorker" in navigator && (location.protocol === "https:" || new URLSearchParams(location.search).has("sw"))) {
  navigator.serviceWorker.register("sw.js").catch(() => { /* the app works without it */ });
}
