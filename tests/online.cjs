// Exercise the normal production-origin adapter with all traffic fulfilled locally.
const { chromium } = require("playwright-core");
const fs = require("node:fs/promises");
const path = require("node:path");
const base = "https://chameleonjp-lab.github.io/mojisu_mahou/";
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".webp": "image/webp",
};
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    headless: true,
    ...(process.env.BROWSER_BIN
      ? { executablePath: process.env.BROWSER_BIN }
      : {}),
    args: [
      "--no-sandbox",
      "--enable-unsafe-swiftshader",
      "--use-angle=swiftshader",
    ],
  });
  try {
    const ctx = await b.newContext({ serviceWorkers: "block" });
    const calls = [],
      catalog = [{ game_slug: "mojisu_mahou" }];
    let lost = true,
      contractAvailable = true,
      catalogAvailable = true;
    let catalogGate, scoreGate;
    const books = new Map(),
      scoresByName = new Map();
    async function mock(route) {
      const u = new URL(route.request().url()),
        data =
          route.request().method() === "POST"
            ? route.request().postDataJSON()
            : null;
      if (u.host === "chameleonjp-lab.github.io") {
        const file = u.pathname.split("/mojisu_mahou/")[1] || "index.html";
        return route.fulfill({
          contentType: mime[path.extname(file)],
          body: await fs.readFile(file),
        });
      }
      assert.equal(u.host, "mlpnjgezrnhdxsxolyzj.supabase.co");
      const op = u.pathname.split("/").at(-1);
      calls.push({ op, data });
      let reply;
      if (op === "games") {
        await catalogGate;
        if (!catalogAvailable) return route.abort();
        reply = catalog;
      } else if (op === "mojisu-contract") {
        if (!contractAvailable)
          return route.fulfill({
            status: 503,
            headers: { "access-control-allow-origin": "*" },
          });
        if (!books.has(data.key)) books.set(data.key, data);
        reply = books.get(data.key);
      } else if (op === "lab_record_play_start_v1") reply = true;
      else if (op === "start_game_play_v1")
        reply = { accepted: true, play_id: data.p_start_id };
      else if (op === "finish_game_play_v1") reply = { accepted: true };
      else if (op === "submit_score_idempotent_v1") {
        if (lost) {
          lost = false;
          return route.abort();
        }
        await scoreGate;
        scoresByName.set(data.p_display_name, data.p_score);
        reply = [{ accepted: true }];
      } else if (op === "lab_ranking_page_v1")
        reply = Array.from(scoresByName, ([display_name, best_score], i) => ({
          rank_no: i + 1,
          best_score,
          display_name,
        }));
      else throw Error(op);
      await route.fulfill({
        json: reply,
        headers: { "access-control-allow-origin": "*" },
      });
    }
    await ctx.route("**/*", mock);
    const p = await ctx.newPage();
    await p.goto(base);
    const receipt = await p.evaluate(async () => {
      const lab = await import("./js/lab.js"),
        contract = await import("./js/contract.js");
      await contract.seal([0]);
      const named = lab.beginRun("星"),
        guest = lab.beginRun("");
      await lab.endRun(guest, 500);
      return lab.endRun(named, 100, 1, "retire");
    });
    assert.equal(receipt, "pending");
    await p.reload();
    await p.waitForFunction(
      () =>
        !Object.keys(localStorage).some((k) => k.startsWith("mojisu-lab:v1:")),
    );
    assert.equal(
      await p.evaluate(
        async () =>
          (await (await import("./js/lab.js")).rankings(0, 500))[0].rank_no,
      ),
      1,
    );
    const scores = calls.filter((c) => c.op === "submit_score_idempotent_v1");
    assert.equal(scores.length, 2);
    assert.deepEqual(scores[0].data, scores[1].data);
    assert.equal(calls.filter((c) => c.op === "mojisu-contract").length, 1);
    assert.equal(
      new Set(
        calls
          .filter((c) => c.op === "lab_record_play_start_v1")
          .map((c) => c.data.p_play_id),
      ).size,
      2,
    );
    const backup = await p.evaluate(async () =>
      JSON.stringify(await (await import("./js/contract.js")).readContract()),
    );
    await ctx.close();
    const mobile = await b.newContext({
      viewport: { width: 402, height: 700 },
      hasTouch: true,
      locale: "ja-JP",
      serviceWorkers: "block",
    });
    await mobile.route("**/*", mock);
    const page = await mobile.newPage();
    const act = (action) =>
      page
        .locator('[data-do="' + action + '"]')
        .first()
        .click();

    // Opening the ranking before the first catalog reply should recover in place.
    let releaseCatalog;
    catalogGate = new Promise((resolve) => {
      releaseCatalog = resolve;
    });
    await page.goto(base);
    await act("rank");
    assert.equal(await page.locator("#ranklist").innerText(), "…");
    releaseCatalog();
    await page.locator("#ranklist").getByText("星", { exact: true }).waitFor();
    await act("home");

    // A failed seal reserves the original book. Importing another one must
    // cause no write, even if the catalog later returns a standalone game.
    contractAvailable = false;
    await act("edit");
    await act("phrase:4");
    await act("confirm");
    await act("seal");
    await page.getByText("魔法書を保存・読込できませんでした").waitFor();
    const beforeImport = calls.filter(
      ({ op }) => op === "mojisu-contract",
    ).length;
    contractAvailable = true;
    for (const active of [true, false]) {
      catalog.length = 0;
      if (active) catalog.push({ game_slug: "mojisu_mahou" });
      await page.reload();
      await act("settings");
      await page.locator("#import").setInputFiles({
        name: "book.json",
        mimeType: "application/json",
        buffer: Buffer.from(backup),
      });
      await page
        .getByText(
          "この端末には確定済み、または保存待ちの別の魔法書があります。",
        )
        .waitFor();
      const state = await page.evaluate(async () => {
        const c = await import("./js/contract.js");
        return [await c.readContract(), (await c.pendingContract()).ids];
      });
      assert.deepEqual(state, [null, [4]]);
    }
    assert.equal(
      calls.filter(({ op }) => op === "mojisu-contract").length,
      beforeImport,
    );
    catalog.push({ game_slug: "mojisu_mahou" });
    await page.reload();
    await act("edit");
    await act("seal");
    await page.locator('.seal [data-do="start"]:enabled').waitFor();
    assert.equal(
      await page.evaluate(() => localStorage.getItem("mojisu-last-active")),
      "true",
    );

    // First play after an online contract, now offline. Reconnect on the same
    // result screen and hold the score receipt behind the initial ranking read.
    catalogAvailable = false;
    await page.reload();
    await page.locator("#name").fill("月");
    await act("start");
    await page.locator("#health").filter({ hasText: "残敵 5" }).waitFor();
    await page.locator("#pause").click();
    await act("retire?");
    await act("retire");
    await page
      .locator("#receipt")
      .getByText(/通信が戻ったら/)
      .waitFor();
    const pending = await page.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith("mojisu-lab:v1:"))
        .map((k) => JSON.parse(localStorage[k])),
    );
    assert.deepEqual(pending.map((item) => item.kind).sort(), [
      "result",
      "start",
    ]);
    assert.equal(pending[0].id, pending[1].id);
    assert.equal(pending.find((item) => item.kind === "result").score, 100);
    let releaseScore;
    scoreGate = new Promise((resolve) => {
      releaseScore = resolve;
    });
    catalogAvailable = true;
    await page.evaluate(() => dispatchEvent(new Event("online")));
    await page.locator("#top").getByText("星", { exact: true }).waitFor();
    assert.equal(
      await page.locator("#top").getByText("月", { exact: true }).count(),
      0,
    );
    releaseScore();
    await page.locator("#receipt").getByText("✓ スコア").waitFor();
    await page
      .locator("#top tr")
      .filter({ hasText: "月" })
      .getByText("100", { exact: true })
      .waitFor();
    await page.reload();
    await act("rank");
    await page.locator("#ranklist").getByText("月", { exact: true }).waitFor();
    assert.equal(
      calls.filter(
        ({ op, data }) =>
          op === "lab_record_play_start_v1" && data.p_play_id === pending[0].id,
      ).length,
      1,
    );
    assert.equal(
      calls.filter(
        ({ op, data }) =>
          op === "submit_score_idempotent_v1" && data.p_display_name === "月",
      ).length,
      1,
    );
    console.log(
      "Contract conflict, offline first play, score retry, and live ranking checks passed (mock).",
    );
  } finally {
    await b.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
