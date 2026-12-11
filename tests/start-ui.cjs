const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { extname, resolve } = require("node:path");
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || "playwright-core");

const engine = process.argv[2] || "chromium";
const official = "https://chameleonjp-lab.github.io/mojisu_mahou/";
const prefix = "mojisu-lab:v1:";
const mime = {".html":"text/html",".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".webp":"image/webp",".woff":"font/woff",".json":"application/json"};
const delay = () => new Promise(resolve => setTimeout(resolve, 50));
async function until(check, message) {
  for (let i = 0; i < 200; i++) {
    const v = await check();
    if (v) return v;
    await delay();
  }
  assert.fail(message);
}

(async () => {
  const browser = await {chromium, webkit}[engine].launch({
    ...(process.env.BROWSER_BIN ? {executablePath:process.env.BROWSER_BIN} : {}),
    ...(engine === "chromium" ? {args:["--no-sandbox","--enable-unsafe-swiftshader","--use-angle=swiftshader"]} : {}),
  });
  try {
    const context = await browser.newContext({locale:"ja-JP", viewport:{width:402,height:700}, serviceWorkers:"block"});
    let catalogActive = false;
    const calls = [];
    await context.route("**/*", async r => {
      const url = new URL(r.request().url());
      if (url.href.startsWith(official)) {
        const path = resolve(decodeURIComponent(url.pathname.slice("/mojisu_mahou/".length)) || "index.html");
        if (!path.startsWith(process.cwd()+"/")) return r.abort();
        try { return await r.fulfill({body:await readFile(path),contentType:mime[extname(path)] || "application/octet-stream"}); }
        catch { return r.fulfill({status:404}); }
      }
      if (url.hostname !== "mlpnjgezrnhdxsxolyzj.supabase.co") return r.abort();
      const name = url.pathname.split("/").at(-1), body = r.request().postDataJSON();
      calls.push({name,body});
      if (name === "games") return r.fulfill({status:catalogActive?200:503,json:catalogActive?[{game_slug:"mojisu_mahou"}]:{offline:true}});
      if (name === "lab_record_play_start_v1") return r.fulfill({json:true});
      if (name === "start_game_play_v1") return r.fulfill({json:{accepted:true,play_id:body.p_start_id}});
      return r.abort();
    });
    await context.addInitScript(() => {
      localStorage.setItem("mojisu-tutorial-v1", '["complete"]');
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith("mojisu-lab:v1:")) throw new DOMException("fixture denies receipt storage","QuotaExceededError");
        return setItem.call(this,key,value);
      };
    });
    const page = await context.newPage();
    const act = action => page.locator('[data-do="'+action+'"]').first().click();
    const pending = page => page.evaluate(async () => {
      const {makeReceiptBackup} = await import("./js/receipt-backup.js");
      return (await makeReceiptBackup(indexedDB,(a,b)=>a===b).pending()).map(({job})=>JSON.parse(job));
    });
    await page.goto(official);
    await until(()=>calls.some(x=>x.name==="games"),"initial catalog attempted");
    await page.locator("#name").fill("検証");
    await act("choose");
    await act("phrase:5");
    await act("confirm");
    await act("seal");
    assert.deepEqual(await pending(page),[],"making and sealing a spell is not a start");
    await act("start");
    await page.locator("#pause").waitFor({state:"visible"});
    const starts = await until(async () => (await pending(page)).length === 1 && pending(page),"real battle saves one start to IndexedDB");
    const start = starts[0];
    assert.equal(start.kind,"start");
    assert.equal(start.name,"検証");
    assert.equal(start.batch,false);
    assert.deepEqual(calls.filter(x=>x.name!=="games"),[],"no uploads during an outage");

    await page.close();

    const guest = await context.newPage();
    await guest.goto(official);
    await guest.locator("#name").fill("");
    const guestAct = action => guest.locator('[data-do="'+action+'"]').first().click();
    await guestAct("choose");
    await guestAct("phrase:5");
    await guestAct("confirm");
    await guestAct("seal");
    assert.deepEqual((await pending(guest)).map(x=>x.id),[start.id],"guest setup keeps only the original named receipt");
    await guestAct("start");
    await guest.locator("#pause").waitFor({state:"visible"});
    const offlineBoth = await until(async () => (await pending(guest)).length === 2 && pending(guest),"one named and one guest start");
    const anon = offlineBoth.find(x=>x.id!==start.id);
    assert.ok(anon);
    assert.equal(anon.kind,"start");
    assert.equal(anon.name,"");
    assert.equal(anon.batch,false);
    assert.deepEqual(calls.filter(x=>x.name!=="games"),[],"the second start also stays local");
    await guest.close();
    catalogActive = true;
    const [restored, second] = await Promise.all([context.newPage(), context.newPage()]);
    await Promise.all([restored.goto(official), second.goto(official)]);
    await until(()=>calls.some(x=>x.name==="start_game_play_v1"),"named start delivered after reopen");
    await until(async ()=>(await pending(restored)).length===0,"accepted record removed");
    await Promise.all([restored.reload(), second.reload()]);
    await Promise.all([restored.locator("#name").waitFor(), second.locator("#name").waitFor()]);
    assert.deepEqual(await pending(restored),[],"no accepted records after reload");
    assert.deepEqual(calls.filter(x=>x.name==="lab_record_play_start_v1").map(x=>x.body.p_play_id).sort(),[start.id,anon.id].sort());
    assert.deepEqual(calls.filter(x=>x.name==="start_game_play_v1").map(x=>[x.body.p_start_id,x.body.p_display_name]),[[start.id,"検証"]]);
    assert.deepEqual(calls.filter(x=>!["games","lab_record_play_start_v1","start_game_play_v1"].includes(x.name)),[]);
    console.log(engine + ": no start before either battle, named and anonymous starts each recovered once via IndexedDB");
  } finally {
    await browser.close();
  }
})().catch(e=>{ console.error(e); process.exitCode=1; });
