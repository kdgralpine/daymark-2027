import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import {
  _electron as electron,
  chromium,
} from "../../daymark/node_modules/playwright-core/index.mjs";

if (process.platform !== "win32") throw Error("Use a Windows checkout.");
const work = path.resolve("work/qa");
await fs.mkdir(work, { recursive: true });
const profile = await fs.mkdtemp(path.join(work, "fixture-"));
const btn = (root, name) => root.getByRole("button", { name, exact: true });
const errors = [];
const title = "Release test · local task";
let app, page;
async function launch() {
  app = await electron.launch({
    executablePath: path.resolve("node_modules/electron/dist/electron.exe"),
    args: [path.resolve("work/app"), "--user-data-dir=" + profile, "--tray"],
    timeout: 18000,
  });
  assert.equal(await app.evaluate(({ app }) => app.getPath("userData")), profile);
  page = await app.firstWindow({ timeout: 12000 });
  page.setDefaultTimeout(8500);
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 150)));
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("Failed to load resource"))
      errors.push(m.text().slice(0, 140));
  });
  await page.locator(".shell").waitFor();
  await page.getByText("Saved on this PC", { exact: true }).first().waitFor();
  const state = await page.evaluate(async () => {
    const r = await fetch("/api/feeds", { headers: { "X-Daymark-Account": "windows" } });
    return { data: await r.json(), node: typeof window.require };
  });
  assert.equal(state.node, "undefined");
  assert(state.data.available);
  assert.deepEqual(state.data.feeds, []);
}
async function close() {
  if (app) await app.close();
  app = null;
}
async function openWallpaper() {
  await page.locator('.sidebar [title="Connections"]').click();
  await page
    .locator(".service")
    .filter({ hasText: "Wallpaper Engine" })
    .getByRole("button", { name: "Manage" })
    .click();
  await page
    .locator("dialog")
    .getByRole("heading", { name: "Wallpaper Engine", exact: true })
    .waitFor();
}
const project = path.join(profile, "Wallpaper", "project.json");
async function wallpaperTest() {
  const chrome = await chromium.launch({ headless: true, channel: "chrome" });
  try {
    const scene = await chrome.newPage({ viewport: { width: 1920, height: 1080 } });
    scene.setDefaultTimeout(11000);
    const views = [];
    scene.on("response", async (r) => {
      if (r.url().endsWith("/desktop") && r.request().method() === "POST") {
        const result = await r.json().catch(() => null);
        if (result?.state === "linked") views.push(result);
      }
    });
    await scene.goto(pathToFileURL(path.join(profile, "Wallpaper", "index.html")).href);
    await scene.locator('#status[data-state="linked"]').waitFor();
    await scene.waitForTimeout(400);
    assert(views.length);
    const hidden = views[0];
    for (const group of ["schedule", "tasks", "habits"])
      for (const item of hidden[group]) {
        for (const key of ["title", "location", "notes", "url", "link"]) assert(!(key in item));
      }
    const runtime = await fs.readFile(path.join(profile, "Wallpaper", "session.js"), "utf8");
    const session = JSON.parse(runtime.slice(runtime.indexOf("{"), runtime.lastIndexOf("}") + 1));
    assert.match(session.endpoint, /^http:\/\/127\.0\.0\.1:\d+\/desktop$/);
    const request = (data, proof = session.proof, origin = "null") =>
      fetch(session.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Daymark-Session": proof, Origin: origin },
        body: JSON.stringify(data),
      });
    assert.equal((await request({ action: "view" }, "invalid")).status, 403);
    assert.equal(
      (await request({ action: "view" }, session.proof, "https://example.org")).status,
      403,
    );
    assert.equal((await request({ action: "refreshFeeds" })).status, 403);
    const result = await (await request({ action: "view", reveal: true })).json();
    const task = result.tasks.find((e) => e.title === title);
    assert(task);
    const edit = { action: "check", rev: task.rev, date: result.date, done: true };
    assert.equal((await request(edit)).status, 200);
    assert.equal((await request(edit)).status, 409);
    return session.endpoint;
  } finally {
    await chrome.close();
  }
}
try {
  await launch();
  const sync = btn(page, "Sign in to sync");
  if ((await sync.count()) && !(await page.evaluate(() => !!window.daymarkLogin))) {
    // Capture only test-app shell requests. No real browser or Google user is involved.
    await app.evaluate(({ shell }) => {
      globalThis.openedLinks = [];
      shell.openExternal = async (address) => { globalThis.openedLinks.push(address); };
    });
    await sync.click();
    const opened = await app.evaluate(async () => {
      for (let i = 0; !globalThis.openedLinks.length && i < 30; i++)
        await new Promise((done) => setTimeout(done, 50));
      return globalThis.openedLinks;
    });
    const accountSite = process.env.DAYMARK_EXPECTED_HOME;
    assert.equal(opened.length, 1);
    assert.match(opened[0], /^https:\/\/[a-z][a-z0-9-]+\.firebaseapp\.com\/$/);
    if (accountSite) assert.equal(opened[0], accountSite);
    assert.equal(page.url(), "daymark://planner/");
    assert.equal(app.windows().length, 1);
    console.log("PASS system browser handoff sends only the isolated account site URL");
  } else if (process.env.DAYMARK_EXPECTED_HOME) {
    assert.fail("Expected a browser-only account link");
  }
  await btn(page, "Add new").click();
  await page.locator("dialog").getByLabel("Title", { exact: true }).fill(title);
  await btn(page.locator("dialog"), "Add task").click();
  await page.getByText(title, { exact: true }).first().waitFor();
  await page.getByText("Saved on this PC", { exact: true }).first().waitFor();
  await openWallpaper();
  await btn(page, "Enable wallpaper").click();
  await page.getByText("Connected to this PC", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("Wallpaper project path").inputValue(), project);
  assert(!(await page.locator("dialog input[type=checkbox]").isChecked()));
  await close();
  assert(
    !(await fs.readFile(path.join(profile, "Wallpaper/session.js"), "utf8")).includes("proof"),
  );
  console.log(
    "PASS isolated install, local feeds, task creation, wallpaper opt-in and session shutdown",
  );
  await launch();
  await page.getByText(title, { exact: true }).first().waitFor();
  const endpoint = await wallpaperTest();
  await page.waitForFunction((t) => {
    const data = JSON.parse(localStorage.getItem("daymark.v3.windows"));
    return Object.values(data.records).some((r) => r.value?.title === t && r.value.done?.length);
  }, title);
  await openWallpaper();
  await btn(page, "Disconnect").click();
  await btn(page, "Enable wallpaper").waitFor();
  await assert.rejects(fetch(endpoint, { method: "POST" }));
  await btn(page.locator("dialog"), "Done").click();
  console.log(
    "PASS restart, real wallpaper page, redaction, origin and token checks, task update, stale edit rejection and disconnect",
  );
  await page.evaluate(() => localStorage.clear());
  await close();
  await launch();
  await page.getByText(title, { exact: true }).first().waitFor();
  await openWallpaper();
  await btn(page, "Enable wallpaper").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS SQLite recovery after clearing browser storage and persistent wallpaper opt-out",
  );
} catch (e) {
  console.error(errors.slice(0, 3));
  if (page && !page.isClosed())
    console.log(
      (
        await page
          .locator("body")
          .innerText()
          .catch(() => "")
      ).slice(-380),
    );
  throw e;
} finally {
  await close();
}
