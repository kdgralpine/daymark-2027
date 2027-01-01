import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "../../daymark/node_modules/playwright-core/index.mjs";
import { resolve, join } from "node:path";
import { mkdtemp, readFile, stat, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";

const fixture = process.env.DAYMARK_QA_DIR || "qa";
if (!/^qa(?:-[a-z0-9-]+)?$/.test(fixture)) throw Error("Expected a QA folder name");
const qa = resolve("work", fixture);
await mkdir(qa, { recursive: true });
const selections = process.argv.slice(2);
for (const label of selections.length ? selections : ["installed", "extracted"]) {
  if (!["installed", "extracted", "unpacked"].includes(label))
    throw Error("Unknown package fixture");
  const exe = resolve(
    label === "unpacked" ? "dist/win-unpacked" : join(qa, label),
    "Daymark 2027.exe",
  );
  assert((await stat(exe)).isFile());
  const profile = await mkdtemp(join(qa, label + "-profile-"));
  const child = spawn(
    exe,
    [
      "--user-data-dir=" + profile,
      "--tray",
      "--remote-debugging-address=127.0.0.1",
      "--remote-debugging-port=0",
    ],
    { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] },
  );
  let browser, port;
  const exit = once(child, "exit");
  child.stderr.on("data", (d) => {
    const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(String(d));
    if (match) port = Number(match[1]);
  });
  try {
    for (let i = 0; i < 120 && child.exitCode === null && !port; i++) {
      await wait(100);
      const active = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => "");
      if (active) port = Number(active.split("\n")[0]);
    }
    assert(port, "No debugging port from packaged app");
    browser = await chromium.connectOverCDP("http://127.0.0.1:" + port, {
      timeout: 12000,
      noDefaults: true,
    });
    const ctx = browser.contexts()[0];
    const page = ctx.pages()[0] || (await ctx.waitForEvent("page", { timeout: 8000 }));
    page.setDefaultTimeout(9000);
    await page.locator(".shell").waitFor();
    await page.getByText("Saved on this PC", { exact: true }).first().waitFor();
    assert.equal(page.url(), "daymark://planner/");
    assert((await stat(join(profile, "Data", "planner.sqlite"))).isFile());
    assert.equal(await page.evaluate(() => typeof window.require), "undefined");
    const result = await page.evaluate(async () => {
      const state = await fetch("/api/wallpaper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: '{"action":"status"}',
      });
      return state.json();
    });
    assert.equal(result.enabled, false);
    assert.equal(result.startup, false);
    await page.getByRole("button", { name: "Add new", exact: true }).click();
    await page.locator("dialog").getByLabel("Title", { exact: true }).fill("Public release test");
    await page.locator("dialog").getByRole("button", { name: "Add task", exact: true }).click();
    await page.getByText("Saved on this PC", { exact: true }).first().waitFor();
    await page.reload();
    await page.getByText("Public release test", { exact: true }).first().waitFor();
    const bridge = await page.evaluate(() => Object.keys(window.daymarkLogin || {}).sort());
    if (process.env.DAYMARK_EXPECT_NATIVE === "1" || bridge.length) {
      assert.deepEqual(bridge, ["cancel", "google"]);
      const expected = process.env.DAYMARK_EXPECTED_HOME;
      const open = page.getByRole("button", { name: "Sign in to sync", exact: true });
      await open.click();
      const login = page.getByRole("button", { name: "Sign in with Google", exact: true });
      await login.waitFor();
      assert.ok(await login.isEnabled());
      const site = await page.getByRole("link", { name: "Open in browser" }).getAttribute("href");
      assert.match(site, /^https:\/\/[a-z][a-z0-9-]+\.firebaseapp\.com\/$/);
      if (expected) assert.equal(site, expected);
      await page.getByText(/Google opens in your default browser/).waitFor();
      await page.getByRole("button", { name: "Use this device only", exact: true }).click();
      await page.getByText("Public release test", { exact: true }).first().waitFor();
      console.log("PASS", label, "native sign-in UI, isolated bridge, browser link and guest return");
    }
    console.log(
      "PASS",
      label,
      "app launched, task saved and reopened, startup and wallpaper opt-in disabled",
    );
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (child.exitCode === null) child.kill();
    await exit;
  }
}
