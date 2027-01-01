import { build, transform } from "esbuild";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL(".", import.meta.url));
const web = path.resolve(dir, "../daymark");
const wpaper = path.resolve(dir, "../desktop/wallpaper");
const check = process.argv[2] === "check";
const buildRoot = path.join(
  dir,
  check ? "work/account-check" : process.argv[2] === "demo" ? "work/emulator-only" : "work",
);
const app = path.join(buildRoot, "app");
const pages = path.join(buildRoot, "pages");
const manifest = JSON.parse(await fs.readFile(path.join(dir, "package.json"), "utf8"));
const mode = process.argv[2] || "all";
const accounts = path.resolve(dir, "../accounts");
if (!["all", "pages", "windows", "demo", "cloud", "release", "check"].includes(mode))
  throw Error("Unknown distribution target");
const test = mode === "demo";
const publish = ["cloud", "release"].includes(mode);
const hosted = check
  ? path.join(buildRoot, "hosted")
  : path.join(accounts, test ? "demo" : "public");
async function publicConfig() {
  // Only the four public web client identifiers are accepted. Never copy a
  // Firebase Admin key, service account JSON or arbitrary config into a build.
  const data = JSON.parse(
    await fs.readFile(path.join(accounts, "work/public-client.json"), "utf8"),
  );
  if (
    String(data.projectId).startsWith("demo-") ||
    !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(data.projectId) ||
    data.authDomain !== data.projectId + ".firebaseapp.com" ||
    !/^1:\d+:web:[0-9a-f]+$/.test(data.appId) ||
    !/^AIza[\w-]{35}$/.test(data.apiKey)
  ) {
    throw Error("Expected a public Firebase web app configuration");
  }
  const { apiKey, appId, authDomain, projectId } = data;
  return { apiKey, appId, authDomain, projectId };
}
const config = publish
  ? await publicConfig()
  : check
    ? {
        projectId: "demo-build-check",
        authDomain: "demo-build-check.firebaseapp.com",
        apiKey: "local-build-check",
        appId: "1:123456789:web:abcd",
      }
    : null;
const desktopClient = check
  ? "123456789-test.apps.googleusercontent.com"
  : mode === "release"
    ? process.env.DAYMARK_DESKTOP_CLIENT_ID || ""
    : "";
if (
  desktopClient &&
  (!/^\d+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/.test(desktopClient) ||
    !desktopClient.startsWith(config.appId.split(":")[1] + "-"))
)
  throw Error("Expected this Firebase project’s Desktop OAuth client ID");
const home = config
  ? "https://" + config.authDomain + "/"
  : test
    ? "http://127.0.0.1:18082/"
    : "";
const read = (file) => fs.readFile(path.join(dir, file), "utf8");
const common = {
  absWorkingDir: dir,
  bundle: true,
  metafile: true,
  legalComments: "inline",
  charset: "utf8",
  nodePaths: [path.join(web, "node_modules")],
  tsconfig: path.join(web, "tsconfig.json"),
};
const copy = async (from, to, names) => {
  await fs.mkdir(to, { recursive: true });
  for (const entry of names) await fs.copyFile(path.join(from, entry), path.join(to, entry));
};

// Never ship leftover output from another target or a local test profile.
async function checkFiles(dir, names, folders = []) {
  const allowed = new Set([...names, ...folders]);
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (
      !allowed.delete(entry.name) ||
      (folders.includes(entry.name) ? !entry.isDirectory() : !entry.isFile())
    )
      throw Error("Unexpected build output. Check the target directory before publishing.");
  }
  if (allowed.size) throw Error("Incomplete build output.");
}

async function notices(meta, out) {
  const packages = new Map();
  const commonLicenses = new Map();
  for (const src of meta.flatMap((result) => Object.keys(result.metafile.inputs))) {
    if (!src.includes("node_modules/")) continue;
    const root = src.slice(0, src.lastIndexOf("node_modules/") + 13);
    const name = src
      .slice(root.length)
      .split("/")
      .slice(0, src[root.length] === "@" ? 2 : 1)
      .join("/");
    const folder = path.resolve(dir, root, name);
    if (packages.has(name)) continue;
    const file = (await fs.readdir(folder)).find((f) => /^licen[cs]e(\.(md|txt))?$/i.test(f));
    const { version, license } = JSON.parse(
      await fs.readFile(path.join(folder, "package.json"), "utf8"),
    );
    const words = file
      ? await fs.readFile(path.join(folder, file), "utf8")
      : "See https://www.npmjs.com/package/" + name + "/v/" + version;
    if (!file && license === "Apache-2.0") {
      if (!commonLicenses.has(license))
        commonLicenses.set(license, await read("../accounts/apache-2.0.txt"));
    } else if (!file) console.warn("No standalone license found for", name);
    packages.set(name, name + " " + version + " (" + license + ")\n" + words.trim());
  }
  await fs.writeFile(
    path.join(out, "third-party-notices.txt"),
    Array.from(packages.keys())
      .sort()
      .map((k) => packages.get(k))
      .concat(Array.from(commonLicenses.values()))
      .join("\n\n------------------------------\n\n") + "\n",
  );
}

async function client(target, out) {
  const names = [
    "alpine.webp",
    "moonlight.webp",
    "dm-sans.woff2",
    "newsreader.woff2",
    "dm-sans-license.txt",
    "newsreader-license.txt",
    "favicon.ico",
    "favicon.svg",
    "icon-180.png",
    "icon-192.png",
    "icon-512.png",
  ];
  await copy(path.join(web, "public"), out, names);
  const privateApp = out === hosted || (target === "windows" && (test || !!desktopClient));
  let html = await read("index.html");
  if (home)
    html = html.replace(
      "Your data stays on this device.",
      "Use a separate local plan or sign in to sync a private account.",
    );
  if (privateApp) {
    const endpoints = test
      ? "http://127.0.0.1:19099 http://127.0.0.1:18081"
      : "https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com";
    html = html.replace("connect-src 'self'", "connect-src 'self' " + endpoints);
    if (!test && target !== "windows") {
      html = html
        .replace("script-src 'self'", "script-src 'self' https://apis.google.com")
        .replace("frame-src 'none'", "frame-src https://" + config.authDomain);
    }
  }
  await fs.writeFile(path.join(out, "index.html"), html);
  const raw =
    (await read("../daymark/app/globals.css")) +
    "\n" +
    (await read("app.css")) +
    (home ? "\n" + (await read("../accounts/src/account.css")) : "");
  const css = raw.replace(/url\((["']?)\//g, "url($1./");
  const style = await transform(css, {
    loader: "css",
    minify: true,
    target: ["safari16.4", "chrome112"],
  });
  await fs.writeFile(path.join(out, "planner.css"), style.code);
  const pwa = JSON.parse(await read("../daymark/public/manifest.webmanifest"));
  pwa.start_url = "./";
  pwa.scope = "./";
  pwa.id = "./";
  pwa.name = "Daymark 2027";
  for (const icon of pwa.icons) icon.src = "." + icon.src;
  for (const shortcut of pwa.shortcuts) shortcut.url = "." + shortcut.url;
  await fs.writeFile(path.join(out, "manifest.webmanifest"), JSON.stringify(pwa, null, 2) + "\n");
  if (privateApp) {
    await copy(path.join(accounts, "src"), out, ["google-sign-in.png"]);
    names.push("google-sign-in.png");
  }
  const js = await build({
    ...common,
    entryPoints: ["client.tsx"],
    platform: "browser",
    jsx: "automatic",
    format: "iife",
    target: ["chrome112", "safari16.4"],
    minify: true,
    alias: {
      "daymark-entry": privateApp
        ? path.join(accounts, "src/AccountApp.jsx")
        : path.join(dir, "local.tsx"),
      "daymark-runtime": path.join(accounts, test ? "tests/runtime.mjs" : "src/runtime.mjs"),
    },
    define: {
      __DAYMARK_TESTING__: JSON.stringify(test),
      __DAYMARK_HOME__: JSON.stringify(home),
      __DAYMARK_FIREBASE__: JSON.stringify(config),
      __DAYMARK_TARGET__: JSON.stringify(target),
      "process.env.NODE_ENV": '"production"',
    },
    outfile: path.join(out, "planner.js"),
  });
  if (!test) {
    const inputs = Object.keys(js.metafile.inputs);
    if (inputs.some((file) => /(^|\/)tests\//.test(file)))
      throw Error("Test source included in production.");
    if (!privateApp && inputs.some((file) => file.includes("@firebase/")))
      throw Error("A local-only build imported Firebase.");
    const output = await fs.readFile(path.join(out, "planner.js"), "utf8");
    if (
      /demo-person|demo-no-real-key|daymark-qa-|127\.0\.0\.1:(19099|18081|18082)|BEGIN PRIVATE KEY|private_key_id/.test(
        output + html,
      )
    ) {
      throw Error("Test or private configuration included in a distribution.");
    }
    if (!check && output.includes("demo-build-check"))
      throw Error("Wrong configuration for release.");
  }
  names.push("index.html", "planner.js", "planner.css", "manifest.webmanifest");
  return { js, names };
}

async function webVersion(out) {
  const { js, names } = await client("pages", out);
  await notices([js], out);
  const sw = await read("worker.js");
  const hash = createHash("sha256").update(sw);
  for (const name of names) hash.update(name).update(await fs.readFile(path.join(out, name)));
  const revision = hash.digest("hex").slice(0, 16);
  await fs.writeFile(
    path.join(out, "sw.js"),
    sw.replace("__REVISION__", revision).replace("__FILE_LIST__", JSON.stringify(names)),
  );
  if (out === pages) {
    await fs.writeFile(path.join(pages, ".nojekyll"), "");
    const folders = (await fs.readdir(pages)).includes(".git") ? [".git"] : [];
    await checkFiles(pages, [...names, ".nojekyll", "third-party-notices.txt", "sw.js"], folders);
  }
  if (out === hosted) {
    const info = ["privacy.html", "about.html", "info.css"];
    await copy(accounts, out, info);
    await copy(path.resolve(dir, "../docs"), out, ["today.png"]);
    await checkFiles(out, [...names, ...info, "today.png", "third-party-notices.txt", "sw.js"]);
  }
  console.log(
    "Built",
    out === pages ? "GitHub Pages" : test ? "local emulator app" : "private account app",
    revision,
    "with",
    names.length,
    "offline assets",
  );
}
if (publish || test || check) await webVersion(hosted);
if (["all", "release", "pages", "check"].includes(mode)) await webVersion(pages);
if (
  ["all", "release", "windows", "check"].includes(mode) ||
  (test && process.platform === "win32")
) {
  const { js, names } = await client("windows", path.join(app, "ui"));
  const pack = { ...manifest };
  for (const k of ["devDependencies", "scripts", "engines"]) delete pack[k];
  await fs.writeFile(path.join(app, "package.json"), JSON.stringify(pack, null, 2) + "\n");
  await copy(path.resolve(dir, "../desktop/companion"), app, ["daymark.ico"]);
  const wallpaperFiles = [
    "index.html",
    "lake.css",
    "lake.js",
    "planner.js",
    "preview.png",
    "project.json",
    "icons.js",
  ];
  const wallpaperAssets = [
    "day.png",
    "night.png",
    "dm-sans.woff2",
    "dm-sans-license.txt",
    "lucide-license.txt",
    "newsreader.woff2",
    "newsreader-license.txt",
  ];
  await copy(wpaper, path.join(app, "wallpaper"), wallpaperFiles);
  await copy(path.join(wpaper, "assets"), path.join(app, "wallpaper/assets"), wallpaperAssets);
  await fs.writeFile(
    path.join(app, "preload.cjs"),
    (await read("preload.cjs")).replace(
      "__DAYMARK_LOGIN_ENABLED__",
      JSON.stringify(!!desktopClient),
    ),
  );
  const main = await build({
    ...common,
    entryPoints: ["windows/main.mjs"],
    platform: "node",
    target: "node24",
    format: "cjs",
    external: ["electron"],
    define: { __DAYMARK_DESKTOP_CLIENT__: JSON.stringify(desktopClient) },
    outfile: path.join(app, "main.cjs"),
    alias: {
      "cloudflare:workers": path.join(dir, "windows/database.mjs"),
      "@/app/chatgpt-auth": path.join(dir, "windows/identity.mjs"),
    },
    loader: { ".sql": "text" },
  });
  await notices([js, main], app);
  await checkFiles(
    app,
    ["main.cjs", "package.json", "preload.cjs", "daymark.ico", "third-party-notices.txt"],
    ["ui", "wallpaper"],
  );
  await checkFiles(path.join(app, "ui"), names);
  await checkFiles(path.join(app, "wallpaper"), wallpaperFiles, ["assets"]);
  await checkFiles(path.join(app, "wallpaper/assets"), wallpaperAssets);
  console.log("Built Windows app", manifest.version);
}
