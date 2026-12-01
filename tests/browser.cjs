const { chromium, webkit } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createServer } = require("node:http");
const mime = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".webp": "image/webp",
  ".woff": "font/woff",
};
(async () => {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost"),
      base = "/mojisu_mahou/";
    if (!url.pathname.startsWith(base)) {
      res.writeHead(404).end();
      return;
    }
    const file = path.resolve(url.pathname.slice(base.length) || "index.html");
    if (!file.startsWith(process.cwd() + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const body = await fs.readFile(file);
      res.setHeader(
        "content-type",
        mime[path.extname(file)] || "application/octet-stream",
      );
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port + "/mojisu_mahou/";
  const engine = process.argv[2] || "chromium",
    browser = await { chromium, webkit }[engine].launch({
      headless: true,
      ...(process.env.BROWSER_BIN
        ? { executablePath: process.env.BROWSER_BIN }
        : {}),
      ...(engine === "chromium"
        ? {
            args: [
              "--no-sandbox",
              "--enable-unsafe-swiftshader",
              "--use-angle=swiftshader",
            ],
          }
        : {}),
    });
  try {
    const context = await browser.newContext({
        viewport: { width: 402, height: 700 },
        hasTouch: true,
        locale: "ja-JP",
      }),
      page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const act = (action) =>
      page
        .locator('[data-do="' + action + '"]')
        .first()
        .click();
    await page.goto(base);
    await page.locator(".home-stage canvas").waitFor();
    await act("edit");
    await page.locator(".book-stage canvas").waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert(await page.evaluate(() => document.fonts.check('700 18px "Grimoire Mincho"','火')));
    for (const i of [3, 4, 9, 10, 11]) await act("phrase:" + i);
    const tooLong = page.locator('.shelf [data-do="phrase:6"]');
    assert(await tooLong.isDisabled());
    assert(
      (await tooLong.innerText()).includes(
        "65文字になり、上限の60文字を超えます",
      ),
    );
    await act("phrase:3");
    assert(await tooLong.isEnabled());
    for (const i of [4, 9, 10, 11]) await act("phrase:" + i);
    for (const i of [2, 3, 4]) await act("phrase:" + i);
    assert((await page.locator(".stats").innerText()).includes("156"));
    await act("up:1");
    await act("down:0");
    await act("confirm");
    await act("edit");
    await act("confirm");
    // Capture the first rendered state, before Playwright waits for animations.
    await page.evaluate(() => {
      const observer = new MutationObserver(() => {
        const start = document.querySelector('.seal [data-do="start"]');
        if (!start) return;
        window.startLockedDuringReveal = start.disabled;
        observer.disconnect();
      });
      observer.observe(document.querySelector("#app"), {
        childList: true,
        subtree: true,
      });
    });
    await act("seal");
    await page.locator('.seal [data-do="start"]:enabled').waitFor();
    assert(await page.evaluate(() => window.startLockedDuringReveal));
    assert.equal(
      await page
        .locator(".seal .bookline")
        .last()
        .evaluate((line) => getComputedStyle(line).opacity),
      "1",
    );
    const transfer = await page.evaluate(async () =>
      JSON.stringify(await (await import("./js/contract.js")).readContract()),
    );
    await page.reload();
    await act("start");
    await page.waitForFunction(
      () =>
        Number(document.querySelector("#remaining").textContent.split(" ")[0]) <
          13 && document.querySelector("#remaining").textContent,
    );
    await page.locator("#speech-layer .spell-speech").waitFor();
    const clock = await page.locator("#clock").boundingBox();
    assert(clock.x < 40 && clock.y < 60);
    assert.equal(await page.evaluate(() => performance.getEntriesByType("resource").some(
      r => /assets\/(twilight|spellweaver)\.webp/.test(r.name)
    )), false);
    const bounds = await page.locator("#stick").boundingBox();
    await page.mouse.move(bounds.x + 25, bounds.y + 25);
    await page.mouse.down();
    await page.mouse.move(bounds.x + 65, bounds.y + 15);
    await page.mouse.up();
    if (!(await page.locator('[data-do="resume"]').isVisible()))
      await page.locator("#pause").click();
    await act("resume");
    await page.setViewportSize({ width: 700, height: 402 });
    if (!(await page.locator('[data-do="resume"]').isVisible()))
      await page.locator("#pause").click();
    await act("retire?");
    await act("retire");
    await page.locator("#top").waitFor();
    for (let i = 0; i < 4; i++) {
      await act("start");
      if (!(await page.locator('[data-do="resume"]').isVisible()))
        await page.locator("#pause").click();
      await act("retire?");
      await act("retire");
    }
    await act("home");
    await act("lang");
    await act("locale:en");
    assert((await page.locator("h1").innerText()).includes("Spellweaver"));
    const second = await browser.newContext({ reducedMotion: "reduce" }),
      tab = await second.newPage();
    await tab.goto(base);
    await tab.locator('[data-do="settings"]').click();
    await tab.locator("#import").setInputFiles({
      name: "book.json",
      mimeType: "application/json",
      buffer: Buffer.from(transfer),
    });
    await tab.locator('.seal [data-do="start"]:enabled').waitFor();
    assert.equal(
      await tab
        .locator(".bookline")
        .last()
        .evaluate((line) => line.getAnimations().length),
      0,
    );
    await tab.evaluate(async (data) => {
      const c = await import("./js/contract.js");
      const record = await c.restore(data);
      const results = await Promise.all([c.seal([0]), c.seal([8])]);
      if (results.some((v) => v.key !== record.key))
        throw Error("contract changed");
      let rejected = false;
      try {
        await c.restore(JSON.stringify({ ...record, ids: [0] }));
      } catch {
        rejected = true;
      }
      if (!rejected) throw Error("modified contract accepted");
    }, transfer);
    const fresh = await browser.newContext();
    const pair = await Promise.all([fresh.newPage(), fresh.newPage()]);
    await Promise.all(pair.map((p) => p.goto(base)));
    const winners = await Promise.all(
      pair.map((p, i) =>
        p.evaluate(
          async (n) => (await (await import("./js/contract.js")).seal([n])).key,
          i,
        ),
      ),
    );
    assert.equal(winners[0], winners[1]);
    assert.deepEqual(errors, []);
    console.log(
      engine +
        ": normal UI, 5 plays, rotation, translation, simultaneous contracts and travel copy passed.",
    );
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
