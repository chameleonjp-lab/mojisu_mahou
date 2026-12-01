// Exercise the normal production-origin adapter with all traffic fulfilled locally.
const { chromium } = require("playwright-core");
const fs = require("node:fs/promises");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    headless: true,
    ...(process.env.BROWSER_BIN
      ? { executablePath: process.env.BROWSER_BIN }
      : {}),
    args: ["--no-sandbox"],
  });
  try {
    const ctx = await b.newContext({ serviceWorkers: "block" });
    const calls = [],
      catalog = [{ game_slug: "mojisu_mahou" }];
    let lost = true,
      stored;
    await ctx.route("**/*", async (route) => {
      const u = new URL(route.request().url()),
        data =
          route.request().method() === "POST"
            ? route.request().postDataJSON()
            : null;
      if (u.host === "chameleonjp-lab.github.io") {
        const file = u.pathname.split("/mojisu_mahou/")[1];
        if (!file)
          return route.fulfill({
            contentType: "text/html",
            body: "<!doctype html><title>Integration test</title>",
          });
        return route.fulfill({
          contentType: "text/javascript",
          body: await fs.readFile(file),
        });
      }
      assert.equal(u.host, "mlpnjgezrnhdxsxolyzj.supabase.co");
      const op = u.pathname.split("/").at(-1);
      calls.push({ op, data });
      let reply;
      if (op === "games") reply = catalog;
      else if (op === "mojisu-contract") reply = stored ??= data;
      else if (op === "lab_record_play_start_v1") reply = true;
      else if (op === "start_game_play_v1")
        reply = { accepted: true, play_id: data.p_start_id };
      else if (op === "finish_game_play_v1") reply = { accepted: true };
      else if (op === "submit_score_idempotent_v1") {
        if (lost) {
          lost = false;
          return route.abort();
        }
        reply = [{ accepted: true }];
      } else if (op === "lab_ranking_page_v1")
        reply = [{ rank_no: 1, best_score: 100, display_name: "星" }];
      else throw Error(op);
      await route.fulfill({
        json: reply,
        headers: { "access-control-allow-origin": "*" },
      });
    });
    const p = await ctx.newPage();
    await p.goto("https://chameleonjp-lab.github.io/mojisu_mahou/");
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
    await p.evaluate(async () => {
      const l = await import("./js/lab.js");
      await l.connect();
      if ((await l.rankings(500, 500))[0].rank_no !== 1) throw Error("rank");
    });
    await p.waitForFunction(
      () =>
        !Object.keys(localStorage).some((k) => k.startsWith("mojisu-lab:v1:")),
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
    console.log(
      "Cloud contract, counted named/guest starts, idempotent score retry, and paged ranking passed (mock).",
    );
  } finally {
    await b.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
