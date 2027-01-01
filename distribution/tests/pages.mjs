import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { chromium } from "../../daymark/node_modules/playwright-core/index.mjs";
import { fileURLToPath } from "node:url";

const publicTest = process.argv.includes("--public");
const root = new URL("../work/pages/", import.meta.url);
const prefix = "/daymark-2027/";
const media = {
  html: "text/html; charset=utf-8",
  js: "text/javascript",
  css: "text/css",
  webmanifest: "application/manifest+json",
  png: "image/png",
  ico: "image/x-icon",
  webp: "image/webp",
  woff2: "font/woff2",
  svg: "image/svg+xml",
  txt: "text/plain",
};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    if (!url.pathname.startsWith(prefix)) throw Error();
    const file = url.pathname.slice(prefix.length) || "index.html";
    if (!/^[a-zA-Z0-9._-]+$/.test(file)) throw Error();
    const payload = await fs.readFile(new URL(file, root));
    res.writeHead(200, {
      "Content-Type": media[file.split(".").at(-1)] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(payload);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
});
if (!publicTest) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
}
const base = publicTest
  ? "https://kdgralpine.github.io/daymark-2027/"
  : "http://127.0.0.1:" + server.address().port + prefix;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const regular = await chromium.launchPersistentContext("", {
  channel: "chrome",
  headless: true,
  viewport: { width: 1440, height: 930 },
  locale: "en-US",
});
const report = new URL("../work/qa/", import.meta.url);
await fs.mkdir(report, { recursive: true });
const errors = [];
const outgoing = new Set();
const assetUrl = new URL(base);
const btn = (root, name) => root.getByRole("button", { name, exact: true });
async function tab(opts = {}) {
  const ctx = !opts.viewport
    ? regular
    : await browser.newContext({
        viewport: { width: 1440, height: 930 },
        locale: "en-US",
        ...opts,
      });
  ctx.setDefaultTimeout(11000);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 150)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 170));
  });
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (
      (u.protocol === "https:" || u.protocol === "http:") &&
      (!u.href.startsWith(base) || r.method() !== "GET")
    )
      outgoing.add(u.pathname);
  });
  await page.goto(base + "?date=2027-01-01");
  await page.locator(".shell").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => navigator.serviceWorker?.controller);
  assert.equal(new URL(page.url()).pathname, assetUrl.pathname);
  assert.equal(new URL(page.url()).search, "");
  return page;
}
const shot = async (page, name) =>
  page.screenshot({ path: fileURLToPath(new URL(name + ".png", report)) });
let page;
try {
  page = await tab();
  await shot(page, "home");
  await btn(page, "Install Daymark").click();
  await page.getByRole("heading", { name: "Install Daymark" }).waitFor();
  await page.locator("dialog .qr-block img").waitFor();
  await shot(page, "install");
  await btn(page.locator("dialog"), "Done").click();
  const session = await page.context().newCDPSession(page);
  const { installabilityErrors: installErrors } = await session.send(
    "Page.getInstallabilityErrors",
  );
  console.log(
    "Installability",
    installErrors.map((e) => e.errorId),
  );
  assert.deepEqual(installErrors, []);
  const manifest = await page.evaluate(
    async () => await (await fetch(document.querySelector('link[rel="manifest"]').href)).json(),
  );
  for (const item of [
    ...manifest.icons.map((i) => i.src),
    ...manifest.shortcuts.map((i) => i.url),
    manifest.start_url,
    manifest.scope,
    manifest.id,
  ]) {
    assert(new URL(item, base).href.startsWith(base));
  }
  assert(
    await page.evaluate(
      () => document.fonts.check("16px Newsreader") && document.fonts.check("16px DM Sans"),
    ),
  );
  console.log("PASS manifest, scoped shortcuts, install dialog, fonts and service worker");
  const peer = await regular.newPage();
  await peer.goto(base + "?date=2027-01-01");
  await peer.locator(".shell").waitFor();
  await btn(page, "Add new").click();
  await page
    .locator("dialog")
    .getByLabel("Title", { exact: true })
    .fill("Sample travel checklist");
  await btn(page.locator("dialog"), "Add task").click();
  await page.getByText("Sample travel checklist", { exact: true }).first().waitFor();
  await peer.getByText("Sample travel checklist", { exact: true }).first().waitFor();
  await peer.close();
  console.log("PASS shared local plan across open tabs");
  await page.context().setOffline(true);
  await page.reload();
  await page.getByText("Sample travel checklist", { exact: true }).first().waitFor();
  await page.goto(base + "?view=Settings");
  await page.getByText("Ready to open offline", { exact: true }).waitFor();
  const download = page.waitForEvent("download");
  await btn(page, "Download unencrypted JSON").click();
  await btn(page, "Download readable file").click();
  const file = await download;
  const saved = JSON.parse(await fs.readFile(await file.path(), "utf8"));
  assert(saved.entries.some((e) => e.title === "Sample travel checklist"));
  assert(!saved.entries.some((e) => e.sample));
  await btn(page, "Encrypt backup").click();
  await btn(page, "Show key").click();
  const code = await page.locator(".backup-secret").textContent();
  assert.ok(/^DMB1-[a-zA-Z0-9_-]{43}$/.test(code));
  await btn(page, "Hide key").click();
  await page.getByLabel("Last 6 characters of the saved backup key").fill(code.slice(-6));
  const transfer = page.waitForEvent("download");
  await btn(page, "Save encrypted file").click();
  const sealed = await fs.readFile(await (await transfer).path(), "utf8");
  assert.equal(JSON.parse(sealed).format, "daymark-backup-encrypted-v1");
  assert(!sealed.includes("Sample travel checklist") && !sealed.includes(code));
  await page.getByLabel("Daymark backup", { exact: true }).setInputFiles({
    name: "transfer.json",
    mimeType: "application/json",
    buffer: Buffer.from(sealed),
  });
  await page.getByLabel("Backup key", { exact: true }).fill("DMB1-" + "A".repeat(43));
  await btn(page, "Preview backup").click();
  await page.locator("dialog [role=alert]").waitFor();
  await page.getByLabel("Backup key", { exact: true }).fill(code);
  await btn(page, "Preview backup").click();
  await btn(page, "Restore entries").waitFor();
  await btn(page, "Cancel").click();
  console.log("PASS encrypted portable backup, key enforcement, preview and cancel");
  await page.goto(base + "?setup=desktop");
  await page.locator("dialog").getByText("Get the Windows app", { exact: true }).waitFor();
  await page.goto(base + "?view=Connections");
  assert.equal(await btn(page, "Import").count(), 4);
  await page.context().setOffline(false);
  console.log("PASS offline launch, navigation, task persistence, backup and import choices");
  for (const [width, height, agent] of [
    [390, 844, "iPhone"],
    [320, 740, "iPhone"],
    [768, 1024, "iPad"],
    [1280, 900, "Macintosh"],
  ]) {
    page = await tab({
      viewport: { width, height },
      hasTouch: agent !== "Macintosh",
      userAgent:
        "Mozilla/5.0 (" +
        agent +
        "; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
    });
    assert.equal(await page.getByText("Sample travel checklist").count(), 0);
    if (width === 390) await shot(page, "phone");
    await btn(page, "Install Daymark").click();
    if (agent !== "Macintosh")
      await page.getByText("Add to your Home Screen", { exact: true }).waitFor();
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector("dialog").scrollWidth <=
            document.querySelector("dialog").clientWidth + 1,
      ),
    );
    if (width === 390) {
      await page.waitForTimeout(320);
      await shot(page, "phone-install");
    }
    await page.context().close();
  }
  assert.deepEqual([...outgoing], []);
  assert.deepEqual(errors, []);
  console.log("PASS narrow, tablet and laptop layouts, isolated storage, no outside requests");
  if (process.argv.includes("--layouts")) {
    const cwd = new URL("../../daymark/", import.meta.url);
    await fs.mkdir(new URL("outputs/", cwd), { recursive: true });
    const run = spawn(process.execPath, ["tests/layout.mjs"], {
      cwd,
      stdio: "inherit",
      env: { ...process.env, TARGET: base.slice(0, -1) },
    });
    const [exit] = await once(run, "exit");
    assert.equal(exit, 0);
    const rows = JSON.parse(await fs.readFile(new URL("outputs/layout.json", cwd), "utf8"));
    assert.equal(rows.length, 66);
    assert.deepEqual(
      rows.filter((x) => x.violations.length || x.body > x.width || x.over.length),
      [],
    );
  }
} catch (e) {
  if (page && !page.isClosed()) await shot(page, "failed").catch(() => {});
  console.error(errors.slice(0, 5));
  throw e;
} finally {
  await regular.close();
  await browser.close();
  if (server.listening) server.close();
}
