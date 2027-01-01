import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const base = process.env.TARGET || "http://127.0.0.1:48193";
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base))
  throw Error("Use an isolated local Daymark test instance.");
const b = await chromium.launch({ headless: true, channel: "chrome" });
const errors = [];
const url = base + "/?date=2027-01-01";
const context = await b.newContext({
  viewport: { width: 1370, height: 900 },
  timezoneId: "America/Denver",
  acceptDownloads: true,
});
const page = await context.newPage();
const $ = (s) => page.locator(s);
const btn = (name, root = page) => root.getByRole("button", { name, exact: true });
const dlg = $("dialog");
const hit = (s) => btn(s, dlg).click();
const input = (label) => dlg.getByLabel(label, { exact: true });
const nav = async (name) => {
  await page.locator('.sidebar [title="' + name + '"]').click();
};
const dialogClose = async () => {
  await page.keyboard.press("Escape");
  await dlg.waitFor({ state: "detached" });
};
page.on("pageerror", (err) => {
  console.log("Browser exception", err.message.slice(0, 300));
  errors.push(err.message);
});
page.on("console", (msg) => {
  if (msg.type() === "error" && !msg.text().includes("Failed to load resource"))
    console.log(msg.type(), msg.text().slice(0, 300));
});
page.setDefaultTimeout(5500);
const sampleVcal = [
  "BEGIN:VCALENDAR",
  "VERSION:1.0",
  "BEGIN:VEVENT",
  "UID:firstShift",
  "SUMMARY:Closing shift",
  "DTSTART:20270101T223000",
  "DTEND:20270102T061500",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");
const wait = async (ms) => page.waitForTimeout(ms);
try {
  await page.goto(url);
  await $(".shell").waitFor();
  await btn("Add new").click();
  await input("Title").fill("Studio prep tomorrow at 4pm for 45m #School !high");
  await $(".parse-tip").click();
  assert.equal(await input("Title").inputValue(), "Studio prep");
  assert.equal(await input("Time").inputValue(), "16:00");
  await hit("Add task");
  await page.getByTitle("Saturday, January 2, 2027").click();
  await page.getByText("Studio prep", { exact: true }).first().waitFor();
  await page.getByRole("checkbox", { name: "Complete Studio prep" }).click();
  await btn("Undo").click();
  await page.getByRole("checkbox", { name: "Complete Studio prep" }).waitFor();
  console.log("PASS quick add, time, priority, complete, undo");
  await page.getByTitle("Friday, January 1, 2027").last().click();
  await btn("Plan my day").click();
  assert.equal(await dlg.locator(".plan-row").count(), 3);
  await hit("Schedule 3 tasks");
  await btn("Undo").click();
  await btn("Add event").first().click();
  await input("Title").fill("A weekly event");
  await dlg.locator("select").filter({ hasText: "Weekdays" }).selectOption("weekly");
  await hit("Add event");
  await btn("Next week").click();
  await page.getByText("A weekly event", { exact: true }).click();
  await input("Title").fill("One Friday only");
  await hit("Save changes");
  await page.getByText("One Friday only", { exact: true }).waitFor();
  await btn("Previous week").click();
  await page.getByText("A weekly event", { exact: true }).waitFor();
  console.log("PASS time blocking and editing a single occurrence");
  await nav("Calendar");
  await btn("Year").click();
  assert.equal(await $(".year-month").count(), 12);
  assert.equal(await $(".mini-calendar button").count(), 365);
  await btn("Month").click();
  await $(".date-cell.selected .day-target").click();
  await dlg.waitFor();
  await dialogClose();
  await nav("Work shifts");
  await btn("Connect").click();
  await dlg.getByText(/Connect or Remove Google Calendar/).waitFor();
  await dialogClose();
  await btn("Import VCAL").click();
  await dlg.locator('input[type="file"]').setInputFiles({
    name: "sample.vcs",
    mimeType: "text/x-vcalendar",
    buffer: Buffer.from(sampleVcal),
  });
  await dlg.getByText("1 new", { exact: true }).waitFor();
  await hit("Import");
  await page.getByText("Closing shift", { exact: true }).nth(1).waitFor();
  await page.getByLabel("One-way commute").selectOption("30");
  await page.getByText("Leave by 10:00 PM", { exact: true }).waitFor();
  assert.equal(await $(".shift-stats > strong").innerText(), "7h 45m");
  await page.reload();
  await $(".shell").waitFor();
  await nav("Work shifts");
  assert.equal(await page.getByLabel("One-way commute").inputValue(), "30");
  await page.getByText("Leave by 10:00 PM", { exact: true }).waitFor();
  await nav("Today");
  await page.getByText("Closing shift", { exact: true }).waitFor();
  await page.getByTitle("Saturday, January 2, 2027").click();
  await page.getByText("Until 6:15 AM").waitFor();
  console.log("PASS annual, monthly and shift import views, next-day carry");
  await nav("Habits");
  await btn("New habit").click();
  await input("Title").fill("Take breaks");
  await hit("Add habit");
  await btn("Take breaks").click();
  await hit("Delete habit");
  await hit("Delete");
  await nav("Goals");
  await btn("New goal").click();
  await input("Title").fill("Learn a new language");
  await input("New step").fill("Finish lesson 1");
  await hit("Add goal");
  await page.getByRole("checkbox", { name: "Finish lesson 1" }).click();
  await nav("Notes");
  await btn("New note").click();
  await input("Title").fill("My note");
  await input("Note body").fill("Bring notebook");
  await hit("Add note");
  await page.keyboard.press("Control+k");
  await input("Search planner").fill("Bring notebook");
  await page.keyboard.press("Enter");
  assert.equal(await input("Title").inputValue(), "My note");
  await dialogClose();
  console.log("PASS habits, goal milestone, note data and command search");
  await nav("Focus");
  await btn("Start focus").click();
  await wait(1300);
  await btn("Pause").click();
  await page.reload();
  await $(".shell").waitFor();
  await nav("Focus");
  const remaining = await $(".dial strong").innerText();
  assert.match(remaining, /24:5\d/);
  await btn("Reset timer").click();
  await nav("Connections");
  await btn("Preview").click();
  const text = await input("Text to share").inputValue();
  assert(!text.includes("Morning walk"));
  await dialogClose();
  await nav("Settings");
  await btn("Apple Watch & Calendar").click();
  const dl = page.waitForEvent("download");
  await hit("Download .ics");
  const path = await (await dl).path();
  assert.match(fs.readFileSync(path, "utf8"), /BEGIN:VALARM/);
  await dialogClose();
  const data = page.waitForEvent("download");
  await btn("Download unencrypted JSON").click();
  await hit("Download readable file");
  const backup = JSON.parse(fs.readFileSync(await (await data).path(), "utf8"));
  assert.ok(backup.entries.some((t) => t.title === "My note"));
  assert.ok(!backup.entries.some((t) => t.sample));
  await btn("Clear sample plan").click();
  await hit("Clear samples");
  await nav("Today");
  await btn("Sample plan").waitFor({ state: "detached" });
  await btn("Undo").click();
  await btn("Sample plan").waitFor();
  console.log("PASS focus timer persistence, handoff, calendar, backup, clearing and undo");
  if (base.endsWith("48193")) {
    await nav("Settings");
    await btn("Enable offline access").click();
    await btn("Disable offline access").waitFor();
    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await $(".shell").waitFor();
    await btn("Add new").click();
    await input("Title").fill("Offline test");
    await hit("Add task");
    await page.getByText("Offline test", { exact: true }).first().waitFor();
    await context.setOffline(false);
    await page.reload();
    await page.getByText("Offline test", { exact: true }).first().waitFor();
    await nav("Settings");
    await btn("Disable offline access").click();
    await btn("Enable offline access").waitFor();
    await page.reload();
    await page.getByText("Offline test", { exact: true }).first().waitFor();
    assert.equal(
      await page.evaluate(async () =>
        (await caches.keys()).some((k) => k.startsWith("daymark-offline-")),
      ),
      false,
    );
    await page.goto(base + "/open?setup=w2w");
    await dlg.getByRole("heading", { name: "WhenToWork calendar" }).waitFor();
    await dialogClose();
    await nav("Today");
    console.log(
      "PASS online navigation, offline reopening, offline creation, opt-out and alternate launch.",
    );
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await btn("Add new").click();
  await hit("Event");
  await input("Title").fill("Mobile event");
  await hit("Add event");
  await btn("More").click();
  await nav("Connections");
  await $(".service").first().waitFor();
  await $(".service").nth(2).getByRole("button", { name: "Connect" }).click();
  await dlg
    .getByText(/WhenToWork/)
    .first()
    .waitFor();
  await dialogClose();
  assert((await page.evaluate(() => document.body.scrollWidth)) <= 375);
  console.log("PASS narrow touch layout, responsive drawer and connection dialogs");
  for (const [route, heading] of Object.entries({
    w2w: "WhenToWork calendar",
    "import-w2w": "Import calendar",
    alerts: "Reminders & check-ins",
    devices: "Add a device",
    watch: "Apple Watch & Calendar",
    canvas: "Canvas calendar",
    teams: "Microsoft Teams calendar",
  })) {
    await page.goto(base + "/?setup=" + route);
    await dlg.getByRole("heading", { name: heading, exact: true }).waitFor();
    assert((await page.evaluate(() => document.body.scrollWidth)) <= 375);
    await dialogClose();
  }
  console.log("PASS all seven setup links on mobile.");
  assert.equal(errors.length, 0);
} catch (e) {
  await page.screenshot({ path: "outputs/failure.png" });
  console.log((await $("body").innerText()).slice(-1100));
  throw e;
} finally {
  await b.close();
}
