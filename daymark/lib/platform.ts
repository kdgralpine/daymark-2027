// Build-time target. Hosted Sites and npm run dev keep their original behaviour.
declare const __DAYMARK_TARGET__: "windows" | "pages";
export const target = typeof __DAYMARK_TARGET__ === "undefined" ? "hosted" : __DAYMARK_TARGET__;
export const windowsApp = target === "windows";
export const pagesApp = target === "pages";
export const localApp = pagesApp || windowsApp;
export const webHome = "https://kdgralpine.github.io/daymark-2027/";
export const releases = "https://github.com/kdgralpine/daymark-2027/releases/latest";
export const setupUrl = releases + "/download/Daymark-2027-Setup-x64.exe";
export const asset = (name: string) => (pagesApp ? "./" : "/") + name;
export const statusLabel = (state: string) =>
  windowsApp && state === "Synced"
    ? "Saved on this PC"
    : windowsApp && state === "Syncing"
      ? "Saving…"
      : state;
