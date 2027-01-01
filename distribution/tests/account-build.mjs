// No real provider, site, sign-in or personal profile. Serve exactly the check
// build through a disposable browser and refuse every external network request.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {
  chromium,
  _electron,
  devices,
} from "../../daymark/node_modules/playwright-core/index.mjs";

const root = path.resolve("work/account-check");
const accountOrigin = "https://demo-build-check.firebaseapp.com";
const publicOrigin = "https://pages.example";
const home = accountOrigin + "/";
const btn = (p, name) => p.getByRole("button", { name, exact: true });
const bound = async (p) =>
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    "page overflow",
  );
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
const other = [];
const contentTypes = {
  js: "text/javascript",
  html: "text/html",
  css: "text/css",
  woff2: "font/woff2",
  webp: "image/webp",
  png: "image/png",
  svg: "image/svg+xml",
  webmanifest: "application/manifest+json",
};
try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const serve = async (route) => {
    const url = new URL(route.request().url());
    if (![accountOrigin, publicOrigin].includes(url.origin)) {
      other.push(url.hostname);
      await route.abort();
      return;
    }
    const file = url.pathname.slice(1) || "index.html";
    if (!/^[\w.-]+\.\w+$/.test(file)) {
      await route.abort();
      return;
    }
    const folder = url.origin === accountOrigin ? "hosted" : "pages";
    const contentType = contentTypes[file.split(".").at(-1)] || "application/octet-stream";
    await route.fulfill({ path: path.join(root, folder, file), contentType });
  };
  await context.route("**/*", serve);
  context.on("page", (page) => {
    page.setDefaultTimeout(9000);
    page.on("pageerror", (e) => errors.push(e.name));
  });
  const local = await context.newPage();
  await local.goto(publicOrigin);
  await btn(local, "Sign in to sync").waitFor();
  for (const width of [320, 360, 375, 390, 412, 768, 1024, 1100, 1260, 1366, 1536]) {
    await local.setViewportSize({ width, height: 860 });
    await bound(local);
    assert.ok(await btn(local, "Sign in to sync").isVisible());
    assert.ok(await btn(local, "Install Daymark").isVisible());
    assert.ok(
      await local.evaluate(() => {
        const bar = document.querySelector(".toolbar");
        const left = bar.querySelector(".tools-left").getBoundingClientRect();
        const right = bar.querySelector(".tools-right").getBoundingClientRect();
        return left.right <= right.left && right.right <= innerWidth;
      }),
      "Toolbar collision at " + width,
    );
  }
  await local.evaluate(() => localStorage.setItem("private-fixture", "guest canary"));
  const popup = context.waitForEvent("page");
  await btn(local, "Sign in to sync").click();
  const login = await popup;
  await btn(login, "Sign in with Google").waitFor();
  assert.equal(login.url(), home);
  assert.deepEqual(
    await login.evaluate(() => [
      window.opener === null,
      document.referrer,
      localStorage.getItem("private-fixture"),
    ]),
    [true, "", null],
  );
  assert.ok(await btn(login, "Sign in with Google").isEnabled());
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1440, 900],
  ]) {
    await login.setViewportSize({ width, height });
    await bound(login);
  }
  await btn(login, "Use this device only").click();
  await btn(login, "Sign in to sync").waitFor();
  await btn(login, "Sign in to sync").click();
  await btn(login, "Sign in with Google").waitFor();
  const policy = context.waitForEvent("page");
  await login.getByRole("link", { name: "How Daymark handles your data" }).click();
  const privacy = await policy;
  await privacy.getByRole("heading", { name: "Privacy at Daymark" }).waitFor();
  assert.equal(privacy.url(), home + "privacy.html");
  const learn = context.waitForEvent("page");
  await login.getByRole("link", { name: "About", exact: true }).click();
  const about = await learn;
  await about.getByRole("heading", { name: "Your 2027 planner" }).waitFor();
  assert.equal(about.url(), home + "about.html");
  for (const p of [about, privacy]) {
    assert.deepEqual(await p.evaluate(() => [window.opener === null, document.referrer]), [true, ""]);
    for (const width of [320, 390, 768, 1080, 1440]) {
      await p.setViewportSize({ width, height: 860 });
      await bound(p);
    }
    assert.ok(await p.evaluate(() => Array.from(document.images).every((img) => img.naturalWidth > 0)));
    assert.equal(await p.getByRole("link", { name: "Open Daymark" }).getAttribute("href"), "./");
  }
  await about.getByRole("link", { name: "Get it for Windows" }).click();
  assert.equal(about.url(), home + "about.html#windows");
  await about.getByRole("link", { name: "Open Daymark" }).click();
  await btn(about, "Sign in with Google").waitFor();
  const phone = await browser.newContext({ ...devices["iPhone 15"], serviceWorkers: "block" });
  await phone.route("**/*", serve);
  const mobile = await phone.newPage();
  mobile.setDefaultTimeout(10000);
  mobile.on("pageerror", (e) => errors.push(e.name));
  await mobile.goto(home, { waitUntil: "networkidle" });
  await btn(mobile, "Use this device only").click();
  await btn(mobile, "Sign in to sync").waitFor();
  await mobile.waitForLoadState("networkidle");
  await phone.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(other, [], "Unexpected third-party request before sign-in");
  console.log(
    "PASS production web bundle, isolated sign-in origin, privacy page, link isolation and responsive screens",
  );
} finally {
  await browser.close();
}

if (process.platform === "win32") {
  const profile = await fs.mkdtemp(path.join(root, "desktop-profile-"));
  let app;
  try {
    app = await _electron.launch({
      executablePath: path.resolve("node_modules/electron/dist/electron.exe"),
      args: [path.join(root, "app"), "--user-data-dir=" + profile, "--tray"],
      timeout: 20000,
    });
    assert.equal(await app.evaluate(({ app }) => app.getPath("userData")), profile);
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await btn(page, "Sign in to sync").click();
    assert.deepEqual(
      await page.evaluate(() => ({
        host: location.host,
        secure: isSecureContext,
        node: typeof window.require,
        bridge: Object.keys(window.daymarkLogin || {}).sort(),
      })),
      { host: "planner", secure: true, node: "undefined", bridge: ["cancel", "google"] },
    );
    assert.ok(await btn(page, "Sign in with Google").isEnabled());
    assert.equal(
      await page.getByRole("link", { name: "Open in browser" }).getAttribute("href"),
      home,
    );
    await btn(page, "Use this device only").click();
    await page.getByText("Saved on this PC", { exact: true }).first().waitFor();
    console.log(
      "PASS account-enabled desktop bundle, private app origin, minimal isolated bridge and local return",
    );
  } finally {
    await app?.close();
  }
}
