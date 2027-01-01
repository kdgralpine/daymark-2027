import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { AxeBuilder } from "../../daymark/node_modules/@axe-core/playwright/dist/index.mjs";
import {
  chromium,
  _electron,
  webkit,
  firefox,
  devices,
} from "../../daymark/node_modules/playwright-core/index.mjs";

let desktop, pc;
const root = new URL("../demo/", import.meta.url);
const out = new URL("../work/screens/", import.meta.url);
const origin = "http://127.0.0.1:18082/";
const btn = (p, name) => p.getByRole("button", { name, exact: true });
const media = {
  html: "text/html; charset=utf-8",
  js: "text/javascript",
  css: "text/css",
  txt: "text/plain",
  webmanifest: "application/manifest+json",
  png: "image/png",
  ico: "image/x-icon",
  webp: "image/webp",
  woff2: "font/woff2",
  svg: "image/svg+xml",
};
const server = createServer(async (req, res) => {
  try {
    if (req.headers.host !== "127.0.0.1:18082") throw Error("test host");
    const file = new URL(req.url, origin).pathname.slice(1) || "index.html";
    if (process.env.DAYMARK_QA_TRACE) console.log(file);
    if (!/^[a-zA-Z0-9._-]+$/.test(file)) throw Error("test route");
    const content = await readFile(new URL(file, root));
    res.writeHead(200, {
      "Content-Type": media[file.split(".").at(-1)],
      "Cache-Control": "no-cache",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(content);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await mkdir(out, { recursive: true });
server.listen(18082, "127.0.0.1");
await once(server, "listening");
const engine = process.env.DAYMARK_BROWSER || "chrome";
assert.ok(["chrome", "webkit", "firefox"].includes(engine), "Invalid browser engine");
const browser =
  engine === "webkit"
    ? await webkit.launch({ headless: true })
    : engine === "firefox"
      ? await firefox.launch({ headless: true })
      : await chromium.launch({ channel: "chrome", headless: true });
console.log("Browser engine", engine);
const sample = "daymark-qa-" + crypto.randomUUID().slice(0, 9);
const errors = [];
const pages = [];
const log = (text) => console.log("PASS", text);
const screenshot = (page, file) =>
  page.screenshot({ path: fileURLToPath(new URL(file + ".png", out)), animations: "disabled" });
async function device(person = sample, width = 1360, height = 850, shared = null) {
  const context =
    shared ??
    (await browser.newContext({
      ...(engine === "webkit" && width <= 768
        ? devices[width < 600 ? "iPhone 15" : "iPad Pro 11"]
        : {}),
      viewport: { width, height },
      locale: "en-US",
      timezoneId: "America/Chicago",
    }));
  const page = await context.newPage();
  pages.push(page);
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(45000);
  page.on("pageerror", (err) => errors.push(err.name + ": " + err.message.slice(0, 135)));
  page.on("console", (event) => {
    if (event.text().startsWith("daymark-qa-")) console.log(event.text().slice(0, 90));
    if (event.type() === "error" && /security policy|uncaught|error #/i.test(event.text()))
      errors.push(event.text().slice(0, 110));
  });
  const outside = new Set();
  page.on("request", (req) => {
    const uri = new URL(req.url());
    if (/^https?:$/.test(uri.protocol) && !["127.0.0.1"].includes(uri.hostname))
      outside.add(uri.hostname);
  });
  await page.addInitScript((person) => sessionStorage.setItem("demo-person", person), person);
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await btn(page, "Sign in with Google").waitFor();
  assert.equal(outside.size, 0);
  return page;
}
async function fits(page) {
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    "horizontal overflow",
  );
}
async function checkAccess(page, stage) {
  if (engine !== "chrome") return;
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const problems = audit.violations.map((issue) => [
    issue.id,
    issue.nodes.map((node) => node.target.join(" ")).slice(0, 4),
  ]);
  if (problems.length) errors.push("Accessibility " + stage + " " + JSON.stringify(problems));
}
const waitPlan = (p) => btn(p, "Manage private account").waitFor();
async function enter(page, key) {
  await page.getByLabel("Recovery key", { exact: true }).fill(key);
  await btn(page, "Unlock planner").click();
}
async function create(page, remember = false) {
  await btn(page, "Sign in with Google").click();
  await btn(page, "Show").waitFor();
  await checkAccess(page, "create");
  await fits(page);
  await btn(page, "Show").click();
  const code = await page.locator(".dm-key code").textContent();
  assert.ok(/^DM1-[a-zA-Z0-9_-]{43}$/.test(code), "invalid recovery key");
  await btn(page, "Hide").click();
  assert.equal(await page.getByText(code, { exact: true }).count(), 0);
  if (remember) await page.getByLabel(/Remember my key/).check();
  await page.getByLabel(/last 6/).fill(code.slice(-6));
  await btn(page, "Create private planner").click();
  await waitPlan(page);
  return code;
}
async function task(page, title) {
  await btn(page, "Add new").click();
  await page.locator("dialog").getByLabel("Title", { exact: true }).fill(title);
  await btn(page.locator("dialog"), "Add task").click();
  await page.getByText(title, { exact: true }).first().waitFor();
}
async function manage(page) {
  await btn(page, "Manage private account").click();
  await btn(page, "Delete account").waitFor();
}
async function cleanup(page) {
  await manage(page);
  await btn(page, "Delete account").click();
  await checkAccess(page, "delete");
  await page.getByLabel(/Type DELETE/).fill("DELETE");
  await btn(page, "Verify with Google and delete").click();
  await page.getByRole("heading", { name: "Account deleted" }).waitFor();
}
const safe = (text) =>
  String(text)
    .replace(/DMB?1-[\w-]+/g, "[test key]")
    .replace(/daymark-qa-[\w.-]+@gmail\.com/g, "[demo address]");
try {
  let desk = await device();
  const phone = await device(sample, 390, 844);
  await fits(desk);
  await fits(phone);
  await checkAccess(desk, "welcome");
  await screenshot(desk, "welcome");
  await screenshot(phone, "welcome-phone");
  log("desktop and iPhone welcome screens");
  const recovery = await create(desk, true);
  await fits(desk);
  await screenshot(desk, "planner");
  log("new account creates a separate, sample-free plan");
  await btn(phone, "Sign in with Google").click();
  await phone.getByLabel("Recovery key", { exact: true }).waitFor();
  await fits(phone);
  await checkAccess(phone, "unlock");
  await screenshot(phone, "unlock-phone");
  await enter(phone, "DM1-" + "A".repeat(43));
  await phone.getByRole("alert").filter({ hasText: "didn’t open" }).waitFor();
  await enter(phone, recovery);
  await waitPlan(phone);
  await fits(phone);
  await phone.locator(".sync-warning").waitFor({ state: "hidden" });
  await screenshot(phone, "phone");
  log("second device rejects wrong key and opens correct key");
  const title = "A synthetic cross-device task";
  await task(desk, title);
  await phone.getByText(title, { exact: true }).first().waitFor();
  log("realtime encrypted task transfer");
  const secondTitle = "Second test-device task";
  const thirdTitle = "Concurrent desktop task";
  await Promise.all([task(phone, secondTitle), task(desk, thirdTitle)]);
  await Promise.all([
    desk.getByText(secondTitle, { exact: true }).first().waitFor(),
    phone.getByText(thirdTitle, { exact: true }).first().waitFor(),
  ]);
  log("simultaneous independent edits converge on both devices");
  const interrupted = "Synthetic interrupted offline task";
  await desk.context().setOffline(true);
  await task(desk, interrupted);
  await desk.getByText(/Unsynced edits are encrypted/).waitFor();
  const draft = await desk.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("daymark-protected-v1");
      req.onsuccess = () => resolve(req.result);
      req.onerror = reject;
    });
    const result = await new Promise((resolve, reject) => {
      const request = db.transaction("drafts").objectStore("drafts").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = reject;
    });
    db.close();
    return result.map((row) => ({
      fields: Object.keys(row).sort(),
      binary: row.sealed instanceof Uint8Array,
    }));
  });
  assert.deepEqual(draft, [
    { fields: ["nonce", "revision", "sealed", "vault", "version"], binary: true },
  ]);
  await manage(desk);
  await btn(desk, "Sign out and forget key").click();
  await btn(desk, "Return to planner").click();
  assert.ok(await desk.getByText(interrupted, { exact: true }).first().isVisible());
  const ctx = desk.context();
  await desk.close({ runBeforeUnload: false });
  await ctx.setOffline(false);
  desk = await device(sample, 1360, 850, ctx);
  await btn(desk, "Sign in with Google").click();
  await btn(desk, "Decide later and sign out").click();
  await btn(desk, "Sign in with Google").click();
  await desk.getByLabel("Recovery key", { exact: true }).waitFor();
  await desk.getByLabel(/Remember my key/).check();
  await enter(desk, recovery);
  log("leaving draft recovery forgets the device key without erasing the draft");
  await btn(desk, "Recover edits").click();
  await waitPlan(desk);
  await phone.getByText(interrupted, { exact: true }).first().waitFor();
  log("encrypted offline outbox, sign-out warning and recovery after a tab closes");
  const unwanted = await desk.evaluate(
    ({ recovery, title }) => {
      const raw = JSON.stringify([localStorage, sessionStorage]);
      return [title, recovery].some((v) => raw.includes(v));
    },
    { recovery, title },
  );
  assert.equal(unwanted, false);
  log("no planner text or recovery string in web storage");
  const other = await device(sample + "other", 768, 1024);
  await create(other);
  assert.equal(await other.getByText(title).count(), 0);
  await fits(other);
  await manage(other);
  await btn(other, "Sign out").click();
  await other.evaluate(() => sessionStorage.setItem("demo-blocked", "1"));
  await btn(other, "Sign in with Google").click();
  await btn(other, "Continue in this tab").click();
  await other.getByLabel("Recovery key", { exact: true }).waitFor();
  await btn(other, "Lost your key? Delete your account").click();
  await other.getByLabel(/Type DELETE/).fill("DELETE");
  await btn(other, "Verify with Google and delete").click();
  await btn(other, "Verify with Google in this tab").click();
  const confirm = btn(other, "Permanently delete my account");
  await confirm.waitFor();
  assert.equal(await confirm.isDisabled(), true);
  assert.equal(await other.getByLabel(/Type DELETE/).inputValue(), "");
  assert.equal(
    await other.evaluate(() =>
      Object.keys(sessionStorage).some(
        (k) => k === "daymark.google.return" || /authUser|redirectUser/.test(k),
      ),
    ),
    false,
  );
  await other.getByLabel(/Type DELETE/).fill("DELETE");
  await confirm.click();
  await other.getByRole("heading", { name: "Account deleted" }).waitFor();
  log(
    "same-tab sign-in and lost-key deletion require new confirmation after Google verification",
  );
  const denied = await device("workspace");
  await btn(denied, "Sign in with Google").click();
  await denied.getByRole("alert").filter({ hasText: "personal @gmail.com" }).waitFor();
  log("non-Gmail Google identity rejected");
  await desk.reload();
  await btn(desk, "Sign in with Google").click();
  await waitPlan(desk);
  await desk.getByText(title, { exact: true }).first().waitFor();
  log("remembered device still requires Google sign-in");
  const sibling = await device(sample, 1360, 850, ctx);
  await btn(sibling, "Sign in with Google").click();
  await waitPlan(sibling);
  await sibling.getByText(title, { exact: true }).first().waitFor();
  const coworker = await device(sample + "shared", 1360, 850, ctx);
  await create(coworker);
  assert.equal(await coworker.getByText(title).count(), 0);
  const independent = "Second user private task";
  await task(coworker, independent);
  await coworker.locator(".account .s-Synced").first().waitFor({ state: "attached" });
  await manage(desk);
  await btn(desk, "Sign out and forget key").click();
  await btn(sibling, "Sign in with Google").waitFor();
  assert.equal(await sibling.getByText(title).count(), 0);
  await sibling.close();
  await coworker.getByText(independent, { exact: true }).first().waitFor();
  await waitPlan(phone);
  assert.equal(await phone.getByText(independent).count(), 0);
  log("sign-out closes the same account in other tabs and leaves a different account open");
  await cleanup(coworker);
  await coworker.close();
  await btn(desk, "Sign in with Google").click();
  await desk.getByLabel("Recovery key", { exact: true }).waitFor();
  await enter(desk, recovery);
  await waitPlan(desk);
  log("explicit sign-out removes device key");
  const afterLogin = "Edit after switching accounts";
  await phone.locator(".task-stack").getByText(secondTitle, { exact: true }).click();
  const editor = phone.locator("dialog");
  await editor.getByLabel("Title", { exact: true }).fill(afterLogin);
  await btn(editor, "Save changes").click();
  await phone.getByText(afterLogin, { exact: true }).first().waitFor();
  await desk.getByText(afterLogin, { exact: true }).first().waitFor();
  assert.equal(await desk.getByText(independent).count(), 0);
  log("resuming after sign-out only receives updates for the original account");
  await manage(desk);
  await btn(desk, "Sign out").click();
  await btn(desk, "Use this device only").click();
  await btn(desk, "Sign in to sync").waitFor();
  assert.equal(await desk.getByText(title).count(), 0);
  await task(desk, "Guest-only demo task");
  await btn(desk, "Sign in to sync").click();
  await btn(desk, "Sign in with Google").click();
  await enter(desk, recovery);
  await waitPlan(desk);
  assert.equal(await desk.getByText("Guest-only demo task").count(), 0);
  await desk.getByText(title, { exact: true }).first().waitFor();
  log("guest items remain separate on the same browser");
  await manage(phone);
  await btn(phone, "Replace recovery key").click();
  await fits(phone);
  await checkAccess(phone, "rekey");
  if (engine === "webkit")
    await phone.evaluate(() => sessionStorage.setItem("demo-blocked", "1"));
  await btn(phone, "Verify with Google").click();
  if (engine === "webkit") {
    await btn(phone, "Verify with Google in this tab").click();
    await btn(phone, "Show").waitFor();
    await phone.evaluate(() => sessionStorage.removeItem("demo-blocked"));
  }
  await btn(phone, "Show").waitFor();
  await fits(phone);
  await checkAccess(phone, "replace");
  await btn(phone, "Show").click();
  const replacement = await phone.locator(".dm-key code").textContent();
  assert.ok(
    /^DM1-[a-zA-Z0-9_-]{43}$/.test(replacement) && replacement !== recovery,
    "invalid replacement",
  );
  await btn(phone, "Hide").click();
  await phone.getByLabel(/last 6/).fill(replacement.slice(-6));
  const currentSecret = phone.getByLabel("Current recovery key", { exact: true });
  await currentSecret.fill("DM1-" + "A".repeat(43));
  await btn(phone, "Replace key and sign out").click();
  await phone.getByRole("alert").filter({ hasText: "didn’t open" }).waitFor();
  await waitPlan(desk);
  const finalEdit = "An edit made just before replacement";
  await desk.locator(".task-stack").getByText(afterLogin, { exact: true }).click();
  await desk.locator("dialog").getByLabel("Title", { exact: true }).fill(finalEdit);
  await btn(desk.locator("dialog"), "Save changes").click();
  await desk.getByText(finalEdit, { exact: true }).first().waitFor();
  await desk.locator(".account .s-Synced").first().waitFor({ state: "attached" });
  await currentSecret.fill(recovery);
  await btn(phone, "Replace key and sign out").click();
  await phone.getByText(/Recovery key replaced/).waitFor();
  await btn(desk, "Sign in with Google").waitFor();
  assert.equal(await desk.getByText(title).count(), 0);
  log("wrong current key blocked, correct replacement closes connected clients");
  for (const screen of [desk, phone]) {
    await btn(screen, "Sign in with Google").click();
    await enter(screen, recovery);
    await screen.getByRole("alert").filter({ hasText: "didn’t open" }).waitFor();
    await enter(screen, replacement);
    await waitPlan(screen);
    await screen.getByText(finalEdit, { exact: true }).first().waitFor();
    await screen.getByText(title, { exact: true }).first().waitFor();
  }
  await phone.locator(".task-stack").getByText(finalEdit, { exact: true }).click();
  await editor.getByLabel("Title", { exact: true }).fill("First edit under a new key");
  await btn(editor, "Save changes").click();
  await desk.getByText("First edit under a new key", { exact: true }).first().waitFor();
  log("old key rejected, latest edit preserved and subsequent updates synced with new key");
  if (process.platform === "win32" && engine === "chrome") {
    const folder = new URL("../../distribution/work/emulator-only/", import.meta.url);
    const profile = await mkdtemp(fileURLToPath(new URL("qa-", folder)));
    const openDesktop = async () => {
      desktop = await _electron.launch({
        executablePath: fileURLToPath(
          new URL("../../distribution/node_modules/electron/dist/electron.exe", import.meta.url),
        ),
        args: [fileURLToPath(new URL("app", folder)), "--user-data-dir=" + profile, "--tray"],
        timeout: 18000,
      });
      assert.equal(await desktop.evaluate(({ app }) => app.getPath("userData")), profile);
      pc = await desktop.firstWindow();
      pages.push(pc);
      pc.setDefaultTimeout(13000);
      pc.on("pageerror", (error) => errors.push(error.name));
      pc.on("console", (event) => {
        if (event.type() === "error" && /security policy|CORS/i.test(event.text()))
          errors.push(event.text().slice(0, 90));
      });
      await pc.getByText("Saved on this PC", { exact: true }).first().waitFor();
      await pc.evaluate((person) => sessionStorage.setItem("demo-person", person), sample);
      await btn(pc, "Sign in to sync").click();
      await btn(pc, "Sign in with Google").waitFor();
      assert.equal(await pc.getByText(title, { exact: true }).count(), 0);
      await btn(pc, "Sign in with Google").click();
    };
    await openDesktop();
    assert.equal(await pc.getByLabel(/Remember my key/).isChecked(), false);
    await pc.getByLabel(/Remember my key/).check();
    await enter(pc, replacement);
    await waitPlan(pc);
    await pc.getByText(title, { exact: true }).first().waitFor();
    const nativeTitle = "Windows cross-device item";
    await task(pc, nativeTitle);
    await phone.getByText(nativeTitle, { exact: true }).first().waitFor();
    assert.equal(
      await pc.evaluate((text) => JSON.stringify(localStorage).includes(text), nativeTitle),
      false,
    );
    const guestDb = await readFile(profile + "/Data/planner.sqlite");
    assert.equal(guestDb.includes(Buffer.from(nativeTitle)), false);
    log("native Windows and mobile sync in both directions, isolated from guest data");
    await desktop.close();
    await openDesktop();
    await waitPlan(pc);
    await pc.getByText(nativeTitle, { exact: true }).first().waitFor();
    await manage(pc);
    await pc.getByText(/Closing this window leaves Daymark in the tray/).waitFor();
    await btn(pc, "Sign out and forget key").click();
    await btn(pc, "Sign in with Google").waitFor();
    await desktop.close();
    await openDesktop();
    await pc.getByLabel("Recovery key", { exact: true }).waitFor();
    assert.equal(await pc.getByText(nativeTitle, { exact: true }).count(), 0);
    await enter(pc, replacement);
    await waitPlan(pc);
    log("a trusted Windows profile reopens after sign-in and forgets the key across restarts after sign-out");
  }
  await manage(desk);
  await btn(desk, "Delete account").click();
  await desk.getByLabel(/Type DELETE/).fill("DELETE");
  await desk.evaluate(
    (person) => sessionStorage.setItem("demo-person", person),
    sample + "wrong",
  );
  await btn(desk, "Verify with Google and delete").click();
  await desk.getByRole("alert").filter({ hasText: "same Gmail account" }).waitFor();
  await btn(desk, "Cancel").click();
  await btn(desk, "Back to planner").first().click();
  await desk.getByText(title, { exact: true }).first().waitFor();
  await desk.evaluate((person) => sessionStorage.setItem("demo-person", person), sample);
  log("wrong Google account cannot confirm deletion");
  await cleanup(desk);
  await btn(phone, "Sign in with Google").waitFor();
  assert.equal(await phone.getByText(title).count(), 0);
  if (pc) await btn(pc, "Sign in with Google").waitFor();
  log("account deletion closes the other online device");

  const migration = sample + "move";
  const source = await device(migration);
  const localTitle = "Sample guest transfer item";
  await btn(source, "Use this device only").click();
  await task(source, localTitle);
  await source.locator('.sidebar [title="Settings"]').click();
  await btn(source, "Encrypt backup").click();
  await btn(source, "Show key").click();
  const fileKey = await source.locator(".backup-secret").textContent();
  assert.ok(/^DMB1-[a-zA-Z0-9_-]{43}$/.test(fileKey));
  await btn(source, "Hide key").click();
  await source.getByLabel("Last 6 characters of the saved backup key").fill(fileKey.slice(-6));
  const transfer = source.waitForEvent("download");
  await btn(source, "Save encrypted file").click();
  const data = await readFile(await (await transfer).path());
  assert.ok(!data.includes(localTitle) && !data.includes(fileKey));
  await btn(source, "Sign in to sync").click();
  const accountKey = await create(source);
  assert.equal(await source.getByText(localTitle).count(), 0);
  const destination = await device(migration, 390, 844);
  await btn(destination, "Sign in with Google").click();
  await enter(destination, accountKey);
  await waitPlan(destination);
  assert.equal(await destination.getByText(localTitle).count(), 0);
  await source.locator('.sidebar [title="Settings"]').click();
  await source.getByLabel("Daymark backup", { exact: true }).setInputFiles({
    name: "migration.json",
    mimeType: "application/json",
    buffer: data,
  });
  await source.getByLabel("Backup key", { exact: true }).fill(accountKey);
  await btn(source, "Preview backup").click();
  await source.locator("dialog [role=alert]").waitFor();
  await source.getByLabel("Backup key", { exact: true }).fill(fileKey);
  await btn(source, "Preview backup").click();
  await btn(source, "Restore entries").waitFor();
  assert.equal(await destination.getByText(localTitle).count(), 0);
  assert.equal(await source.getByLabel("Replace matching entries").isChecked(), false);
  await btn(source, "Restore entries").click();
  await destination.getByText(localTitle, { exact: true }).first().waitFor();
  assert.equal(await destination.evaluate((v) => JSON.stringify(localStorage).includes(v), localTitle), false);
  await cleanup(source);
  await btn(destination, "Sign in with Google").waitFor();
  await source.reload();
  await btn(source, "Use this device only").click();
  await source.getByText(localTitle, { exact: true }).first().waitFor();
  log("encrypted guest import requires its file key and confirmation, syncs to phone and leaves the original intact");
  if (errors.length) throw Error(safe(errors.join(" · ")).slice(0, 400));
} catch (error) {
  for (const [i, page] of pages.entries()) {
    if (page.isClosed()) continue;
    const body = await page
      .locator("body")
      .innerText()
      .catch(() => "unavailable");
    console.error("Device", i, safe(body).slice(0, 220), safe(body).slice(-125));
  }
  console.error("Browser errors", safe(errors.slice(0, 4)));
  console.error(safe(error.stack).slice(0, 700));
  process.exitCode = 1;
} finally {
  await desktop?.close();
  await browser.close();
  server.close();
  server.closeAllConnections();
}
