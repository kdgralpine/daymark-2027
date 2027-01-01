import { build, transform } from "esbuild";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL(".", import.meta.url));
const web = path.resolve(dir, "../daymark");
const wpaper = path.resolve(dir, "../desktop/wallpaper");
const app = path.join(dir, "work/app");
const pages = path.join(dir, "work/pages");
const manifest = JSON.parse(await fs.readFile(path.join(dir, "package.json"), "utf8"));
const mode = process.argv[2] || "all";
if (!["all", "pages", "windows"].includes(mode)) throw Error("Expected pages or windows");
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

async function notices(meta, out) {
  const packages = new Map();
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
    if (!file) console.warn("No standalone license found for", name);
    packages.set(name, name + " " + version + " (" + license + ")\n" + words.trim());
  }
  await fs.writeFile(
    path.join(out, "third-party-notices.txt"),
    Array.from(packages.keys())
      .sort()
      .map((k) => packages.get(k))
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
  const html = await read("index.html");
  await fs.writeFile(path.join(out, "index.html"), html);
  const raw = (await read("../daymark/app/globals.css")) + "\n" + (await read("app.css"));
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
  const js = await build({
    ...common,
    entryPoints: ["client.tsx"],
    platform: "browser",
    jsx: "automatic",
    format: "iife",
    target: ["chrome112", "safari16.4"],
    minify: true,
    define: { __DAYMARK_TARGET__: JSON.stringify(target), "process.env.NODE_ENV": '"production"' },
    outfile: path.join(out, "planner.js"),
  });
  names.push("index.html", "planner.js", "planner.css", "manifest.webmanifest");
  return { js, names };
}

if (mode !== "windows") {
  const { js, names } = await client("pages", pages);
  await notices([js], pages);
  const sw = await read("worker.js");
  const hash = createHash("sha256").update(sw);
  for (const name of names) hash.update(name).update(await fs.readFile(path.join(pages, name)));
  const revision = hash.digest("hex").slice(0, 16);
  await fs.writeFile(
    path.join(pages, "sw.js"),
    sw.replace("__REVISION__", revision).replace("__FILE_LIST__", JSON.stringify(names)),
  );
  await fs.writeFile(path.join(pages, ".nojekyll"), "");
  console.log("Built GitHub Pages", revision, "with", names.length, "offline assets");
}
if (mode !== "pages") {
  const { js } = await client("windows", path.join(app, "ui"));
  const pack = { ...manifest };
  for (const k of ["devDependencies", "scripts", "engines"]) delete pack[k];
  await fs.writeFile(path.join(app, "package.json"), JSON.stringify(pack, null, 2) + "\n");
  await copy(path.resolve(dir, "../desktop/companion"), app, ["daymark.ico"]);
  await copy(wpaper, path.join(app, "wallpaper"), [
    "index.html",
    "lake.css",
    "lake.js",
    "planner.js",
    "preview.png",
    "project.json",
    "icons.js",
  ]);
  await copy(path.join(wpaper, "assets"), path.join(app, "wallpaper/assets"), [
    "day.png",
    "night.png",
    "dm-sans.woff2",
    "dm-sans-license.txt",
    "lucide-license.txt",
    "newsreader.woff2",
    "newsreader-license.txt",
  ]);
  await copy(dir, app, ["preload.cjs"]);
  const main = await build({
    ...common,
    entryPoints: ["windows/main.mjs"],
    platform: "node",
    target: "node24",
    format: "cjs",
    external: ["electron"],
    outfile: path.join(app, "main.cjs"),
    alias: {
      "cloudflare:workers": path.join(dir, "windows/database.mjs"),
      "@/app/chatgpt-auth": path.join(dir, "windows/identity.mjs"),
    },
    loader: { ".sql": "text" },
  });
  await notices([js, main], app);
  console.log("Built Windows app", manifest.version);
}
