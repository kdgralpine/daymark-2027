import { createRoot } from "react-dom/client";
import Planner from "../daymark/app/Planner";
import { windowsApp, pagesApp } from "../daymark/lib/platform";

const identity = windowsApp ? { id: "windows", name: "" } : null;
createRoot(document.getElementById("app")!).render(<Planner person={identity} />);

if (pagesApp && "serviceWorker" in navigator) {
  void navigator.serviceWorker
    .register("./sw.js", { scope: "./", updateViaCache: "none" })
    .catch(() => {
      /* Online use and local saves remain available. */
    });
}
