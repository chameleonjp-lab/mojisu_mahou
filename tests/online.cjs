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
      catalogAvailable = true;
    let catalogGate, scoreGate;
    const scoresByName = new Map();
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
    const windowStartedAt = Date.now();
    await ctx.addInitScript(now => {
      window.fixtureRetryNow = now;
      Date.now = () => window.fixtureRetryNow;
    }, windowStartedAt);
    const p = await ctx.newPage();
    await p.goto(base);
    const receipt = await p.evaluate(async () => {
      const lab = await import("./js/lab.js");
      const named = lab.beginRun("星"),
        guest = lab.beginRun("");
      await lab.endRun(guest, 500);
      return lab.endRun(named, 100, 1, "retire");
    });
    assert.equal(receipt, "pending");
    await p.reload();
    const resultDue = await p.evaluate(async () => {
      const key = Object.keys(localStorage).find(k => k.startsWith("mojisu-lab:v1:result:"));
      const { makeReceiptBackup } = await import("./js/receipt-backup.js");
      return (await makeReceiptBackup(indexedDB,(a,b) => a === b).get(key))?.due;
    });
    assert.equal(resultDue, windowStartedAt + 30000, "reload preserves the failed result's durable cooldown");
    await p.evaluate(async due => {
      window.fixtureRetryNow = due - 1;
      await (await import("./js/lab.js")).connect();
    }, resultDue);
    await p.waitForTimeout(150);
    assert.equal(calls.filter(x => x.op === "submit_score_idempotent_v1").length,1);
    await p.evaluate(async due => {
      window.fixtureRetryNow = due;
      await (await import("./js/lab.js")).connect();
    }, resultDue);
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
    assert.equal(calls.filter((c) => c.op === "mojisu-contract").length, 0);
    assert.equal(
      new Set(
        calls
          .filter((c) => c.op === "lab_record_play_start_v1")
          .map((c) => c.data.p_play_id),
      ).size,
      2,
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

    // The external detail link is available even before the catalog responds.
    let releaseCatalog;
    catalogGate = new Promise(resolve => { releaseCatalog = resolve; });
    await page.goto(base);
    const ranking = "https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html?game=mojisu_mahou";
    const detail = page.getByRole("link", {name:"ランキング"});
    assert.equal(await detail.getAttribute("href"), ranking);
    releaseCatalog();
    await act("choose");
    await page.locator(".skip-guide").click();
    await act("phrase:4");
    await act("confirm");
    await act("seal");
    await page.locator('.seal [data-do="start"]:enabled').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem("mojisu-last-active")), "true");

    catalogAvailable = false;
    await page.reload();
    await page.locator("#name").fill("月");
    await act("choose");
    await act("phrase:4");
    await act("confirm");
    await act("seal");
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
    await act("retry");
    await act("result");
    await page.locator("#receipt").getByText(/通信が戻ったら/).waitFor();
    await act("retry");
    releaseScore();
    await page.waitForFunction(() =>
      !Object.keys(localStorage).some(key => key.startsWith("mojisu-lab:v1:result:")));
    await act("result");
    await page.locator("#receipt").getByText("✓ スコア").waitFor();
    await act("retry");
    await act("result");
    await page.locator("#receipt").getByText("✓ スコア").waitFor();
    await page
      .locator("#top tr")
      .filter({ hasText: "月" })
      .getByText("100", { exact: true })
      .waitFor();
    await mobile.route(ranking, route => route.fulfill({body:"ranking"}));
    const [rankingTab] = await Promise.all([mobile.waitForEvent("page"), detail.click()]);
    await rankingTab.waitForLoadState();
    assert.equal(rankingTab.url(), ranking);
    assert.equal(page.url(), base);
    await rankingTab.close();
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
      "In-memory chant, offline first play, score retry, and live ranking checks passed (mock).",
    );
  } finally {
    await b.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
