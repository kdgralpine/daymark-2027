import { createRoot } from "react-dom/client";
import App from "daymark-entry";
import { windowsApp, pagesApp } from "../daymark/lib/platform";

const identity = windowsApp ? { id: "windows", name: "" } : null;
declare const __DAYMARK_HOME__: string;
const home = __DAYMARK_HOME__;
if (
  home &&
  location.hostname.endsWith(".web.app") &&
  location.hostname === new URL(home).hostname.replace(".firebaseapp.com", ".web.app")
) {
  location.replace(home);
} else {
  createRoot(document.getElementById("app")!).render(<App identity={identity} />);
}

if (pagesApp && "serviceWorker" in navigator) {
  void navigator.serviceWorker
    .register("./sw.js", { scope: "./", updateViaCache: "none" })
    .catch(() => {
      /* Online use and local saves remain available. */
    });
}
