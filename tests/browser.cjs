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
  ".jpg": "image/jpeg",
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
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async options => {
      const c = await newContext(options);
      await c.route("**/*", route => {
        const url = route.request().url();
        return url.startsWith(base) || url.startsWith("blob:" + new URL(base).origin + "/")
          ? route.continue() : route.abort();
      });
      return c;
    };
    browser.newPage = async options => (await browser.newContext(options)).newPage();
    const context = await browser.newContext({
        viewport: { width: 402, height: 700 },
        hasTouch: true,
        locale: "ja-JP",
      }),
      page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => { errors.push(e.message); console.error(e); });
    page.on("console", message => {
      if (message.type() === "error" && /shader|WebGLProgram/i.test(message.text()))
        errors.push(message.text());
    });
    const act = (action) =>
      page
        .locator('[data-do="' + action + '"]')
        .first()
        .click();
    await page.addInitScript(() => {
      const NativeAudio = window.AudioContext || window.webkitAudioContext;
      window.AudioContext = class extends NativeAudio {
        constructor(...args) { super(...args); window.gameAudio = this; }
      };
    });
    await page.goto(base);
    await page.waitForFunction(() => Boolean(window.gameAudio));
    await page.locator("h1").tap();
    await page.waitForFunction(() => window.gameAudio.state === "running");
    const ranking = "https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html?game=mojisu_mahou";
    const gameUrl = "https://chameleonjp-lab.github.io/mojisu_mahou/";
    // Intercept the composer in the new tab. No test publishes a post.
    await context.route("https://x.com/intent/tweet?*", route => route.fulfill({body:"composer"}));
    async function checkShare(expected) {
      const [composer] = await Promise.all([context.waitForEvent("page"), act("share")]);
      await composer.waitForLoadState();
      const link = new URL(composer.url());
      assert.equal(link.origin + link.pathname, "https://x.com/intent/tweet");
      if (Array.isArray(expected)) {
        assert.deepEqual(link.searchParams.get("text").replace(/\r\n/g, "\n").split("\n"), expected);
        assert.equal(link.searchParams.get("url"), gameUrl);
      } else {
        assert.equal(link.searchParams.get("url"), gameUrl);
        assert(link.searchParams.get("text").includes(expected));
      }
      await composer.close();
      assert.equal(page.url(), base);
      assert.equal(await page.getByRole("link", {name:"ランキング"}).getAttribute("href"), ranking);
    }
    await checkShare("夜の塔");
    const card = await page.locator('meta[property="og:image"]').getAttribute("content");
    assert.equal(await page.locator('meta[name="twitter:image"]').getAttribute("content"), card);
    const imageSize = await page.evaluate(async path => {
      const img = new Image(); img.src = path; await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    }, new URL(card).pathname);
    assert.deepEqual(imageSize, [1200, 630]);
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
    assert.equal(await page.locator("#phrase-limit").innerText(), "薄い色の句を足すと60文字を超えます。");
    assert(!(await tooLong.innerText()).includes("60文字"));
    const dock = page.locator(".weave-dock");
    const onScreen = async locator => {
      const rect = await locator.boundingBox(), {height, width} = page.viewportSize();
      assert(rect && rect.y >= 0 && rect.y + rect.height <= height + 1 && rect.x >= 0 && rect.x + rect.width <= width + 1);
    };
    await onScreen(dock);
    for (const width of [680, 681, 690, 699, 700, 768]) {
      await page.setViewportSize({width, height:810});
      await onScreen(dock);
    }
    await page.setViewportSize({width:874, height:402});
    await onScreen(dock);
    const panes = await page.locator(".leaf").evaluateAll(els => els.map(e =>
      ({scrollable:e.scrollHeight > e.clientHeight, overflow:getComputedStyle(e).overflowY})));
    assert(panes.every(p => p.scrollable && p.overflow === "auto"));
    await page.setViewportSize({width:402, height:700});
    await act("phrase:3");
    assert(await tooLong.isEnabled());
    for (const i of [4, 9, 10, 11]) await act("phrase:" + i);
    for (const i of [2, 3, 4]) await act("phrase:" + i);
    assert((await page.locator(".stats").innerText()).includes("156"));
    const order = page.locator(".lines li .verse-text");
    const originalOrder = await order.allTextContents();
    await page.locator('[data-do="up:1"]').focus();
    await page.keyboard.press("Enter");
    assert.equal(await order.first().textContent(), originalOrder[1]);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.do), "down:0");
    await page.keyboard.press("Enter");
    assert.deepEqual(await order.allTextContents(), originalOrder);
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
    assert((await page.evaluate(() => window.flames)).includes("ink-flame"));
    assert((await page.evaluate(() => window.flames)).includes("ink-unflame"));
    await page.reload();
    await act("choose");
    assert.equal(await page.locator(".lines li").count(), 0);
    // The short chant reaches its first target before a floor warning; the longer
    // training run below covers both kinds of enemy damage.
    await act("phrase:5");
    await act("confirm");
    await act("seal");
    await act("start");
    await page.locator('.tutorial[open][data-step="move"]').waitFor();
    const atStart = await page.locator("#remaining").innerText();
    assert.equal(atStart, "1.3 s");
    await page.waitForTimeout(300);
    assert.equal(await page.locator("#remaining").innerText(), atStart);
    await read("move");
    await page.keyboard.down("ArrowRight");
    await page.locator('.tutorial[open][data-step="clock"]').waitFor();
    await page.keyboard.up("ArrowRight");
    await read("clock");
    await page.locator('.tutorial[open][data-step="cast"]').waitFor();
    const before = await page.locator(".hud").innerText();
    await page.waitForTimeout(400);
    assert.equal(await page.locator(".hud").innerText(), before);
    await page.setViewportSize({width:700, height:402});
    await read("cast");
    await page.setViewportSize({width:402, height:700});
    await page.locator("#speech-layer .spell-speech").waitFor();
    const clock = await page.locator("#clock").boundingBox();
    assert(clock.x < 40 && clock.y < 60);
    assert.equal(await page.evaluate(() => performance.getEntriesByType("resource").some(
      r => /assets\/(twilight|spellweaver)\.webp/.test(r.name)
    )), false);
    const bounds = await page.locator("#stick").boundingBox();
    // Synthesize a touch drag with the same pointer events as the pad.
    const pad = page.locator("#pad");
    await pad.evaluate(el => {
      // Synthetic contacts do not have a browser-owned capture slot.
      el.setPointerCapture = () => {};
    });
    const contact = {pointerId:11, pointerType:"touch", bubbles:true};
    await pad.dispatchEvent("pointerdown", {...contact, clientX:bounds.x + 25, clientY:bounds.y + 25});
    await pad.dispatchEvent("pointermove", {...contact, clientX:bounds.x + 65, clientY:bounds.y + 15});
    await page.locator("#speed").waitFor({state:"hidden"});
    await pad.dispatchEvent("pointerup", contact);
    await page.locator("#speed").waitFor();
    await page.locator("#remaining").getByText("発動待ち", {exact:true}).waitFor();
    await page.locator("#wave-clear").waitFor({timeout:60000});
    await page.locator("#wave").getByText("WAVE 2 / 10", {exact:true}).waitFor().catch(async error => {
      throw new Error(error.message + "\n" + (await page.locator("body").innerText()), {cause:error});
    });

    if (!(await page.locator('[data-do="resume"]').isVisible()))
      await page.locator("#pause").click();
    await act("resume");
    await page.setViewportSize({ width: 700, height: 402 });
    if (!(await page.locator('[data-do="resume"]').isVisible()))
      await page.locator("#pause").click();
    await act("retire?");
    await act("retire");
    await page.locator("#top").waitFor();
    const points = (await page.locator(".result-panel header h2").innerText()).trim();
    const honor = await page.locator(".result-honor").innerText();
    assert(honor.length > 0);
    const outcome = (await page.locator(".result-summary .outcome").innerText()).trim();
    const bestLabel = await page.locator(".result-new-best").allTextContents();
    const summary = ["文字数魔法", "WAVE 2/10 · 5文字魔法", points, honor, outcome, ...bestLabel, "#文字数魔法"];
    assert.equal(await page.locator(".pagehead h2").innerText(), summary[0]);
    assert.equal(await page.locator(".result-wave").innerText(), summary[1]);
    assert.deepEqual(await page.locator(".result-summary > h2,.result-honor").allTextContents(), summary.slice(2,4));
    assert(!(await page.locator(".result-panel").innerText()).includes("#文字数魔法"));
    assert.equal(await page.locator('.result-panel a[href="' + gameUrl + '"]').count(), 0);
    await page.locator(".result-stage canvas").waitFor();
    await page.waitForFunction(() => document.querySelector("#result-share-save").href.startsWith("blob:"));
    await page.evaluate(() => Object.defineProperty(navigator,"canShare",{value:()=>false,configurable:true}));
    const save = page.waitForEvent("download");
    await checkShare(summary);
    const download = await save;
    assert.equal(download.suggestedFilename(), "mojisu-mahou-result.png");
    const bytes = await fs.readFile(await download.path());
    assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);
    const beforeRetry = await page.locator(".result-chant").innerText();
    await act("retry");
    await act("result");
    assert.equal(await page.locator(".result-chant").innerText(), beforeRetry);
    await act("retry");
    await act("start");
    assert.equal(await page.locator(".seal").count(), 0);
    await page.locator("#wave").getByText("WAVE 1 / 10", {exact:true}).waitFor();
    await page.locator("#pause").click();
    await act("retire?"); await act("retire");
    const penaltyRow = page.locator(".result-rows > div").filter({hasText:"被弾減点"});
    assert.equal(await penaltyRow.locator("dd").innerText(), "0");
    for (let i = 0; i < 3; i++) {
      await act("choose");
      assert.equal(await page.locator("dialog[open]").count(), 0);
      await act("phrase:" + i);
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
    const second = await browser.newContext({ reducedMotion: "reduce", locale:"en-US", serviceWorkers:"block" }),
      tab = await second.newPage();
    await tab.goto(base);
    await tab.locator('[data-do="settings"]').click();
    assert.equal(await tab.locator('input[type="file"], [data-do="export"]').count(), 0);
    await tab.locator('[data-do="home"]').click();
    await tab.locator('[data-do="choose"]').click();
    await tab.locator(".skip-guide").click();
    await tab.locator('[data-do="phrase:1"]').click();
    await tab.locator('[data-do="confirm"]').click();
    await tab.locator('[data-do="seal"]').click();
    await tab.locator('.seal [data-do="start"]:enabled').waitFor();
    assert.equal(await tab.locator(".bookline").last().evaluate(line => line.getAnimations().length), 0);
    // Hide the page while the first battle renderer is still downloading.
    let requested, release;
    const loading = new Promise(resolve => { requested = resolve; });
    const ready = new Promise(resolve => { release = resolve; });
    await tab.route("**/js/world.js", async route => {
      requested();
      await ready;
      await route.continue();
    });
    await tab.locator('[data-do="start"]').click();
    await loading;
    await tab.evaluate(() => {
      Object.defineProperty(document, "hidden", {configurable:true, value:true});
      document.dispatchEvent(new Event("visibilitychange"));
    });
    release();
    await tab.getByRole("dialog", {name:"Paused", exact:true}).waitFor();
    await tab.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await tab.locator('[data-do="resume"]').click();
    await tab.locator("#speed").waitFor();
    assert.equal(await tab.locator("#stick").isVisible(), false);
    // A small floor target should start walking on hover, then allow standing
    // recovery at the destination without another pointer event or a click.
    const bubble = await tab.locator(".spell-speech").boundingBox();
    assert(bubble);
    const size = tab.viewportSize();
    await tab.mouse.move(size.width * .57, size.height * .56);
    await tab.locator("#speed").waitFor({state:"hidden"});
    await tab.locator("#speed").waitFor();
    const headX = () => {
      const el = document.querySelector(".spell-speech");
      return el.getBoundingClientRect().left + parseFloat(el.style.getPropertyValue("--tail"));
    };
    const beforeWalk = await tab.evaluate(headX);
    await tab.keyboard.down("ArrowLeft");
    await tab.mouse.move(size.width * .9, size.height * .55);
    await tab.waitForFunction(left => {
      const el = document.querySelector(".spell-speech");
      return el.getBoundingClientRect().left + parseFloat(el.style.getPropertyValue("--tail")) < left - 12;
    }, beforeWalk, {timeout:8000});
    await tab.keyboard.up("ArrowLeft");
    await tab.locator("#speed").waitFor();
    await tab.keyboard.press("Escape");
    const pauseDialog = tab.getByRole("dialog", {name:"Paused", exact:true});
    await pauseDialog.waitFor();
    assert.equal(await tab.evaluate(() => document.activeElement.dataset.do), "resume");
    await tab.keyboard.press("Shift+Tab");
    assert.equal(await tab.locator("#pause").evaluate(el => el === document.activeElement), false);
    await tab.keyboard.press("Escape");
    await pauseDialog.waitFor({state:"hidden"});
    await second.close();
    // A long chant allows an enemy attack, a full second of healing, then contact.
    // Record the border at the actual frame of each hit, even when a lesson opens.
    const training = await browser.newContext({viewport:{width:402,height:700}, locale:"ja-JP"});
    const pupil = await training.newPage();
    const tap = action => pupil.locator('[data-do="' + action + '"]').first().click();
    const advanceGuide = step => pupil.locator('.tutorial[open][data-step="' + step + '"] .read-guide').click();
    await pupil.goto(base);
    await tap("settings");
    for (const setting of ["low", "calm"]) {
      const box = pupil.locator('[data-setting="' + setting + '"]');
      await box.check();
      const quiet = await pupil.evaluate(() => {
        const bar = document.querySelector(".healthline");
        bar.classList.add("hit", "critical");
        const styles = ["#hit-edge", ".healthline", "#hpfill"].map(sel => getComputedStyle(document.querySelector(sel)).animationName);
        bar.classList.remove("hit", "critical");
        return styles;
      });
      assert.deepEqual(quiet, ["none", "none", "none"]);
      await box.uncheck();
    }
    await tap("home");
    await tap("choose"); await advanceGuide("choose");
    for (const id of [2,3,6,7,8,10]) await tap("phrase:" + id);
    await tap("confirm"); await advanceGuide("confirm"); await tap("seal");
    await pupil.evaluate(() => {
      const edge = document.querySelector("#hit-edge");
      window.hitCues = [];
      new MutationObserver(() => {
        if (!edge.hidden) window.hitCues.push({
          hp:Number(document.querySelector("#hp-number").textContent),
          effect:getComputedStyle(edge).animationName,
          bar:document.querySelector(".healthline").classList.contains("hit"),
          center:getComputedStyle(edge).backgroundColor,
        });
      }).observe(edge, {attributes:true, attributeFilter:["hidden"]});
    });
    await tap("start"); await advanceGuide("move"); await advanceGuide("danger");
    await pupil.locator('.tutorial[open][data-step="contact"]').waitFor();
    const cues = await pupil.evaluate(() => window.hitCues);
    assert.deepEqual(cues.map(cue => cue.hp), [92,89]);
    assert(cues.every(cue => cue.effect === "edge-fade" && cue.bar && cue.center === "rgba(0, 0, 0, 0)"));
    await pupil.locator("#hit-edge").waitFor({state:"hidden"});
    await advanceGuide("contact");
    await pupil.locator("#pause").click(); await tap("retire?"); await tap("retire");
    const waveLine = pupil.locator(".result-wave");
    assert.equal(await waveLine.innerText(), "WAVE 1/10 · 60文字魔法");
    assert(await waveLine.evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const text = range.getBoundingClientRect(), row = el.getBoundingClientRect();
      return text.height <= parseFloat(getComputedStyle(el).lineHeight) && text.right <= row.right + 1;
    }), "The wave and spell length should fit on one line at 402px");
    const damageRows = await pupil.locator(".result-rows").nth(1).innerText();
    const pointRows = await pupil.locator(".result-rows").first().innerText();
    assert(pointRows.includes("−120"));
    assert(!pointRows.includes("理論") && !pointRows.includes("5:07.50"));
    assert(damageRows.includes("4 HP · 33%") && damageRows.includes("8 HP · 67%"));
    await tap("retry");
    await tap("start");
    await pupil.keyboard.down("ArrowLeft");
    await pupil.locator('.tutorial[open][data-step="clock"]').waitFor({timeout:12000});
    await pupil.keyboard.up("ArrowLeft");
    await pupil.locator(".skip-guide").click();
    await training.close();
    const visual = await browser.newPage({hasTouch:true, isMobile:true, viewport:{width:402,height:700}});
    await require("./support/battle-view.cjs")(visual, base);
    await visual.close();
    // Old books can remain in the browser. Starting or confirming a spell no
    // longer accesses the book database, even if the browser rejects opening it.
    const fresh = await browser.newContext();
    await fresh.addInitScript(() => {
      window.bookOpens = 0;
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function(name, ...args) {
        if (name === "mojisu-mahou-v1") {
          window.bookOpens++;
          throw new Error("book storage unavailable");
        }
        return open.call(this, name, ...args);
      };
      localStorage.setItem("mojisu-settings-v1", JSON.stringify({ best:0, mute:true }));
    });
    const visitor = await fresh.newPage();
    await visitor.goto(base);
    await visitor.locator('[data-do="choose"]').click();
    assert.equal(await visitor.locator(".lines li").count(), 0);
    await visitor.locator('[data-do="phrase:0"]').click();
    await visitor.locator('[data-do="confirm"]').click();
    await visitor.locator('[data-do="seal"]').click();
    await visitor.locator('.seal [data-do="start"]:enabled').waitFor();
    assert.equal(await visitor.evaluate(() => window.bookOpens), 0);
    await fresh.close();

    const preferences = await browser.newContext({locale:"ja", serviceWorkers:"block"});
    const oldTab = await preferences.newPage();
    await oldTab.goto(base);
    await oldTab.evaluate(() => localStorage.setItem("mojisu-settings-v1",
      JSON.stringify({keys:"WASD", name:42, mute:true, best:1200})));
    await oldTab.reload();
    await oldTab.locator('[data-do="settings"]').click();
    assert.deepEqual(await oldTab.locator("#keys button").allTextContents(), ["↑ W", "← A", "↓ S", "→ D"]);
    assert.equal(await oldTab.locator('[data-setting="mute"]').isChecked(), false);
    await oldTab.locator('[data-do="home"]').click();
    assert.equal(await oldTab.locator("#name").inputValue(), "");
    const otherTab = await preferences.newPage();
    await otherTab.goto(base);
    await otherTab.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem("mojisu-settings-v1"));
      localStorage.setItem("mojisu-settings-v1", JSON.stringify({...saved, best:3000, calm:true}));
    });
    // Storage changes can reach another tab after the writing tab returns.
    await oldTab.waitForFunction(() => JSON.parse(localStorage.getItem("mojisu-settings-v1")).best === 3000);
    await oldTab.locator("#name").fill("星");
    await otherTab.waitForFunction(() => JSON.parse(localStorage.getItem("mojisu-settings-v1")).name === "星");
    const saved = await otherTab.evaluate(() => JSON.parse(localStorage.getItem("mojisu-settings-v1")));
    assert.equal(saved.best, 3000);
    assert.equal(saved.calm, true);
    assert.equal(saved.name, "星");
    await preferences.close();
    assert.deepEqual(errors, []);
    console.log(
      engine +
        ": normal UI, repeat plays, rotation, translation, mouse and touch movement, sharing and in-memory chants passed.",
    );
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
