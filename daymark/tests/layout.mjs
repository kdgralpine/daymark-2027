import { chromium } from "playwright-core";
import { AxeBuilder } from "@axe-core/playwright";
import fs from "node:fs/promises";
const b = await chromium.launch({ headless: true, channel: "chrome" });
const host = process.env.TARGET || "http://127.0.0.1:5173";
const report = [];
const exceptions = [];
const pages = [
  "Today",
  "Calendar",
  "Tasks",
  "Inbox",
  "Work shifts",
  "Habits",
  "Goals",
  "Notes",
  "Focus",
  "Connections",
  "Settings",
];
const audit = async (view, width, mode, page, check) => {
  await page.goto(host + "/?date=2027-01-01&view=" + encodeURIComponent(view));
  await page.waitForSelector(".shell");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(70);
  const layout = await page.evaluate(() => {
    const over = [
      ...document.querySelectorAll("button,input,label,aside,nav,main,section,h1,h2,.day-grid"),
    ]
      .filter(
        (el) =>
          el.offsetWidth &&
          el.clientWidth &&
          el.scrollWidth > el.clientWidth + 3 &&
          getComputedStyle(el).overflowX === "visible",
      )
      .map((el) => [el.className, el.innerText?.slice(0, 30), el.clientWidth, el.scrollWidth]);
    return { body: document.body.scrollWidth, over };
  });
  const snapshot = { view, width, mode, violations: [], ...layout };
  if ((view === "Today" || view === "Settings" || view === "Work shifts") && mode === "dark")
    await page.screenshot({ path: "outputs/night" + width + view + ".png" });
  if (check) {
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    snapshot.violations = result.violations.map((v) => [
      v.id,
      v.nodes.map((node) => [node.target.join(" "), node.failureSummary]),
    ]);
  }
  if (snapshot.violations.length || layout.body > width || layout.over.length)
    console.log(
      view,
      width,
      mode,
      layout.body,
      layout.over.length,
      snapshot.violations.map((v) => [v[0], v[1].length]),
    );
  report.push(snapshot);
};
try {
  await Promise.all(
    [
      [1366, "light", true],
      [1280, "dark", true],
      [390, "dark", false],
      [320, "light", false],
      [768, "light", false],
      [1024, "light", false],
    ].map(async ([width, mode, check]) => {
      const context = await b.newContext({ viewport: { width, height: 850 }, locale: "en-US" });
      const page = await context.newPage();
      page.on("pageerror", (e) => {
        exceptions.push([width, e.message.slice(0, 130)]);
      });
      await page.addInitScript((m) => localStorage.setItem("daymark.color", m), mode);
      for (const view of pages) await audit(view, width, mode, page, check);
      await context.close();
    }),
  );
  console.log("Audited layouts", report.length, "errors", exceptions.slice(0, 5));
  await fs.writeFile("outputs/layout.json", JSON.stringify(report, null, 2));
} finally {
  await b.close();
}
