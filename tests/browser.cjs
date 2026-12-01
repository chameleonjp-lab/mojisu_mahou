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
    page.on("console", message => {
      if (message.type() === "error" && /shader|WebGLProgram/i.test(message.text()))
        errors.push(message.text());
    });
    const act = (action) =>
      page
        .locator('[data-do="' + action + '"]')
        .first()
        .click();
    await page.goto(base);
    await page.locator(".home-stage canvas").waitFor();
    const read = async (step) => {
      const dialog = page.locator('.tutorial[open][data-step="' + step + '"]');
      await dialog.waitFor();
      const ring = await dialog.locator(".guide-ring").boundingBox();
      const card = await dialog.locator(".guide-page").boundingBox();
      assert(ring.width > 12 && ring.height > 12);
      assert(card.y + card.height <= ring.y || ring.y + ring.height <= card.y ||
        card.x + card.width <= ring.x || ring.x + ring.width <= card.x, "guide covers " + step);
      await dialog.locator(".read-guide").click();
    };
    await act("choose");
    await read("choose");
    await page.locator(".book-stage canvas").waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert(await page.evaluate(() => document.fonts.check('700 18px "Grimoire Mincho"','火')));
    await page.evaluate(() => {
      const shelf = document.querySelector(".shelf");
      window.flames = [];
      new MutationObserver(changes => {
        for (const change of changes) for (const node of change.addedNodes)
          if (node.classList?.contains("rune-fire")) window.flames.push(
            getComputedStyle(node.firstElementChild).animationName);
      }).observe(shelf, {subtree:true, childList:true});
    });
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
    await read("confirm");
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
    assert((await page.evaluate(() => window.flames)).includes("ink-flame"));
    assert((await page.evaluate(() => window.flames)).includes("ink-unflame"));
    await page.reload();
    await act("choose");
    assert.equal(await page.locator(".lines li").count(), 3);
    // The five-letter spell gives the first enemy time to telegraph before the cast.
    for (const i of [2,3,4,5]) await act("phrase:" + i);
    await act("confirm");
    await act("seal");
    await act("start");
    await page.locator('.tutorial[open][data-step="timer"]').waitFor();
    const atStart = await page.locator("#remaining").innerText();
    assert.equal(atStart, "2.5 s");
    await page.waitForTimeout(300);
    assert.equal(await page.locator("#remaining").innerText(), atStart);
    await read("timer"); await read("feet"); await read("move");
    await page.locator('.tutorial[open][data-step="danger"]').waitFor();
    const before = await page.locator(".hud").innerText();
    await page.waitForTimeout(400);
    assert.equal(await page.locator(".hud").innerText(), before);
    await page.setViewportSize({width:700, height:402});
    await read("danger"); await read("cast");
    await page.setViewportSize({width:402, height:700});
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
    await page.locator("#speed").waitFor({state:"hidden"});
    await page.mouse.up();
    await page.locator("#speed").waitFor();
    await page.locator("#wave-clear").waitFor({timeout:60000});
    await page.locator("#wave").getByText("WAVE 2 / 10", {exact:true}).waitFor();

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
      await act("choose");
      assert.equal(await page.locator("dialog[open]").count(), 0);
      if (i === 0) await act("phrase:1");
      await act("confirm");
      await act("seal");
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
    await tab.locator(".skip-guide").click();
    assert.equal(await tab.locator(".lines li").count(), 3);
    await tab.locator('[data-do="confirm"]').click();
    await tab.locator('[data-do="seal"]').click();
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
      if (results[0].ids[0] !== 0 || results[1].ids[0] !== 8)
        throw Error("concurrent selections interfered");
      let rejected = false;
      try {
        await c.restore(JSON.stringify({ ...record, ids: [0] }));
      } catch {
        rejected = true;
      }
      if (!rejected) throw Error("modified contract accepted");
    }, transfer);
    await second.close();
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
    assert.notEqual(winners[0], winners[1]);
    await fresh.close();
    // Both slots used by older versions may be the only book on the device.
    // An existing player gets an editable spell and skips the first-run guide.
    for (const [i, slot] of ["contract", "pending"].entries()) {
      const legacy = await browser.newContext(), oldTab = await legacy.newPage();
      await oldTab.goto(base);
      await oldTab.locator('[data-do="choose"]').waitFor();
      await oldTab.evaluate(async ({slot, transfer}) => {
        const db = await new Promise(resolve => {
          const open = indexedDB.open("mojisu-mahou-v1", 1);
          open.onsuccess = () => resolve(open.result);
        });
        await new Promise((resolve, reject) => {
          const tx = db.transaction("books","readwrite");
          tx.objectStore("books").put(JSON.parse(transfer), slot);
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
        });
        localStorage.setItem("mojisu-settings-v1", JSON.stringify({best:0}));
        db.close();
      }, {slot, transfer});
      await oldTab.reload();
      await oldTab.locator('[data-do="choose"]').click();
      assert.equal(await oldTab.locator(".tutorial[open]").count(), 0);
      assert.equal(await oldTab.locator(".lines li").count(), 3);
      await oldTab.locator('.shelf [data-do="phrase:' + i + '"]').click();
      await oldTab.locator('[data-do="confirm"]').click();
      await oldTab.locator('[data-do="seal"]').click();
      await oldTab.locator('.seal [data-do="start"]:enabled').waitFor();
      assert.equal(await oldTab.locator(".bookline").count(), 4);
      await legacy.close();
    }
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
