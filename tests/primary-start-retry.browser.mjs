import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const engine=process.argv.includes('webkit')?webkit:chromium;
const origin='https://mojisu-fixture.test', initial=Date.parse('2026-12-10T14:59:58Z');
const sources=new Map(await Promise.all(['lab','receipt-backup','receipt-batch'].map(async x=>[x,await readFile(new URL('../js/'+x+'.js',import.meta.url),'utf8')])));
const isolateSource=source=>{const body=source.replaceAll('https://chameleonjp-lab.github.io',origin).replace(/https:\/\/[^" ]+\.supabase\.co\/rest\/v1\//g,origin+'/isolated/');assert.ok(!body.includes('.supabase.co'),'fixture must never embed the production endpoint');return body;};
const browser=await engine.launch(engine===webkit?{}:{args:['--no-sandbox'],...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
async function verify(retryAfter, {blockedStorage = false} = {}) {
  const ctx=await browser.newContext({serviceWorkers:'block'});
  const requests=[],unexpected=[];
  let recovered=false;
  await ctx.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());
    const source=sources.get(u.pathname.split('/').at(-1)?.replace(/\.js$/,''));
    if(u.origin===origin&&source)return route.fulfill({contentType:'text/javascript',body:isolateSource(source)});
    if(u.origin===origin&&u.pathname==='/mojisu_mahou/')return route.fulfill({contentType:'text/html',body:'<script type="module">import * as game from "./lab.js";window.game=game;</script>'});
    if(u.origin===origin&&u.pathname==='/isolated/games')return route.fulfill({json:[{game_slug:'mojisu_mahou'}]});
    if(u.origin===origin&&u.pathname==='/isolated/rpc/lab_record_play_start_v1'){
      requests.push(req.postDataJSON());
      return route.fulfill({status:recovered?200:retryAfter?429:503,json:recovered,
        headers:!recovered&&retryAfter?{'Retry-After':String(retryAfter/1000)}:{}});
    }
    unexpected.push(u.href);return route.abort();
  });
  await ctx.addInitScript(({now,blockedStorage})=>{
    window.testClock=now;Date.now=()=>window.testClock;
    if(blockedStorage) Storage.prototype.setItem=function(){throw new DOMException('isolated total write denial','QuotaExceededError');};
    window.pump=null;
    window.setInterval=(fn,delay)=>{if(delay===5000)window.pump=fn;return 1;};
  },{now:initial,blockedStorage});
  const open=async()=>{const p=await ctx.newPage();await p.goto(origin+'/mojisu_mahou/');await p.waitForFunction(()=>window.game&&window.pump);return p;};
  try{
    let [a,b]=await Promise.all([open(),open()]);
    const run=await a.evaluate(()=>game.beginRun(''));
    const key='mojisu-lab:v1:start:'+run.id;
    if(blockedStorage) assert.equal(await a.evaluate(k=>localStorage.getItem(k),key),null);
    else await a.waitForFunction(k=>localStorage.getItem(k),key);
    for(let i=0;i<60&&!requests.length;i++)await new Promise(r=>setTimeout(r,25));
    assert.equal(requests.length,1);
    const boundary=retryAfter||30000;
    const persisted=()=>a.evaluate(async k=>{
      const {makeReceiptBackup}=await import('./receipt-backup.js');
      return makeReceiptBackup(indexedDB,(x,y)=>x===y).get(k);
    },key);
    let saved;
    for(let i=0;i<60;i++){
      saved=await persisted();
      if(saved?.due) break;
      await new Promise(r=>setTimeout(r,25));
    }
    assert.equal(saved?.due,initial+boundary);
    const original=JSON.parse(saved.job);
    assert.equal(original.startedAt,initial);
    assert.equal(original.id,run.id);
    assert.equal(original.batch,false,'legacy start must not change delivery route');
    if(blockedStorage){
      await Promise.all([a.close(),b.close()]);
      [a,b]=await Promise.all([open(),open()]);
      assert.equal(await a.evaluate(k=>localStorage.getItem(k),key),null);
      assert.deepEqual(await persisted(),saved,'same original bytes and due date must survive a fresh tab');
    }
    recovered=true;
    const at=async dt=>await Promise.all([a,b].map(p=>p.evaluate(n=>{window.testClock=n;window.pump();},initial+dt)));
    await at(boundary-1);await a.waitForTimeout(160);
    assert.equal(requests.length,1,'must wait through first backoff');
    await at(boundary);
    for(let i=0;i<60&&requests.length<2;i++)await new Promise(r=>setTimeout(r,25));
    assert.deepEqual(requests,[{p_play_id:run.id,p_game_slug:'mojisu_mahou'},{p_play_id:run.id,p_game_slug:'mojisu_mahou'}],'the two tabs must retry the same start once');
    for(let i=0;i<60 && (await persisted());i++) await new Promise(r=>setTimeout(r,25));
    assert.equal(await persisted(),undefined,'accepted request removes the durable backup');
    await a.waitForFunction(k=>!localStorage.getItem(k),key);
    await at(boundary+120000);await a.waitForTimeout(160);
    assert.equal(requests.length,2);
    if (!retryAfter) {
      // A returning player may have many older receipts. Keep catch-up bounded
      // without letting a record on a longer backoff block the rest of the queue.
      const fix=await a.evaluate(async ()=>{
        const {makeReceiptBackup}=await import('./receipt-backup.js');
        const j=makeReceiptBackup(indexedDB,(x,y)=>x===y);
        const ids=Array.from({length:9},(_,i)=>'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'));
        const parked='00000000-0000-4000-8000-000000000000';
        for(const id of [parked,...ids]){
          const key='mojisu-lab:v1:start:'+id;
          const raw=JSON.stringify({kind:'start',id,name:'',batch:false,startedAt:Date.now()});
          await j.put(key,raw);
          if(id===parked){
            await j.claim(key,raw,'parked',Date.now());
            await j.defer(key,raw,'parked',Date.now(),120000);
          }
        }
        return {parked,ids};
      });
      for (const total of [6,10,11]) {
        await a.evaluate(()=>window.pump());
        for(let i=0;i<60&&requests.length<total;i++)await new Promise(r=>setTimeout(r,25));
        await a.waitForTimeout(120);
        assert.equal(requests.length,total,'only four eligible starts may leave on each retry pass');
      }
      assert.deepEqual(requests.slice(2).map(r=>r.p_play_id).sort(),fix.ids);
      assert.ok(!requests.some(r=>r.p_play_id===fix.parked),'future-due record must remain queued');
      console.log(engine.name()+' backlog: 9 due starts drained as 4/4/1; future-due start retained.');
    }
    assert.deepEqual(unexpected,[]);
    console.log(engine.name()+' '+boundary+' ms ('+(blockedStorage?'full write denial + reopened tabs':'open tabs')+'): two tabs retried the same primary start once at the backoff boundary; accepted receipt cleared; zero external traffic.');
  }finally{await ctx.close();}
}

async function verifyWake(mixed) {
  const ctx=await browser.newContext({serviceWorkers:'block'});
  const calls=[],unexpected=[];
  let release;
  const gate=new Promise(r=>{release=r;});
  const home=origin+'/mojisu_mahou/';
  try {
    await ctx.routeWebSocket('**/*',ws=>{unexpected.push(ws.url());void ws.close();});
    await ctx.route('**/*',async route=>{
      const req=route.request(),u=new URL(req.url());
      const source=sources.get(u.pathname.split('/').at(-1)?.replace(/\.js$/,''));
      if(u.origin===origin&&source)return route.fulfill({contentType:'text/javascript',body:isolateSource(source)});
      if(u.origin===origin&&u.pathname==='/seed')return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
      if(u.origin===origin&&u.pathname==='/favicon.ico')return route.fulfill({status:204});
      if(u.origin===origin&&u.pathname==='/mojisu_mahou/')return route.fulfill({contentType:'text/html',body:'<script type="module">import * as game from "./lab.js";window.game=game;</script>'});
      if(u.origin===origin&&u.pathname==='/isolated/games')return route.fulfill({json:[{game_slug:'mojisu_mahou'}]});
      if(u.origin===origin&&u.pathname==='/isolated/rpc/lab_record_play_start_v1'){
        calls.push(req.postDataJSON().p_play_id);await gate;return route.fulfill({json:true});
      }
      unexpected.push(u.href);return route.abort();
    });
    await ctx.addInitScript(t=>{
      Date.now=()=>t;
      window.setInterval=(fn,ms)=>{if(ms===5000)window.pump=fn;return 1;};
    },initial);
    const seed=await ctx.newPage();
    await seed.goto(origin+'/seed');
    const {ids,parked}=await seed.evaluate(async mixed=>{
      const {makeReceiptBackup}=await import('/mojisu_mahou/receipt-backup.js');
      const journal=makeReceiptBackup(indexedDB,(a,b)=>a===b);
      const make=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0');
      const ids=Array.from({length:9},(_,i)=>make(i+1)),parked=make(0);
      for (const [i,id] of [parked,...ids].entries()){
        const key='mojisu-lab:v1:start:'+id,job=JSON.stringify({kind:'start',id,name:'',batch:false,startedAt:Date.now()-86_400_000});
        if(!mixed||i%2===0)localStorage.setItem(key,job);
        if(mixed&&i%2===1||i===0)await journal.put(key,job);
        if(i===0){
          await journal.claim(key,job,'parked',Date.now());
          await journal.defer(key,job,'parked',Date.now(),600000);
        }
      }
      const key='mojisu-lab:v1:result:'+parked;
      localStorage.setItem(key,JSON.stringify({kind:'result',id:parked,name:'Fixture',score:100,wave:1,outcome:'win'}));
      return {ids,parked};
    },mixed);
    await seed.close();
    const page=await ctx.newPage();
    await page.goto(home);
    await page.waitForFunction(()=>window.game&&window.pump);
    await page.evaluate(()=>{window.dispatchEvent(new Event('online'));document.dispatchEvent(new Event('visibilitychange'));});
    for(let i=0;i<80&&calls.length<4;i++)await page.waitForTimeout(25);
    await page.waitForTimeout(150);
    assert.equal(calls.length,4,'reopen/reconnect uses one four-start budget even while replies are held');
    // Capture the in-flight pass before unblocking its responses. Storage may
    // look empty for those rows before the pass's final housekeeping finishes.
    await page.evaluate(()=>{window.firstDrain=window.pump();});
    release();
    await page.evaluate(()=>window.firstDrain);
    const remain=()=>page.evaluate(async()=>{
      const {makeReceiptBackup}=await import('./receipt-backup.js');
      const journal=makeReceiptBackup(indexedDB,(a,b)=>a===b);
      return new Set([...Object.keys(localStorage),...(await journal.pending()).map(x=>x.key)].filter(k=>k.startsWith('mojisu-lab:v1:start:'))).size;
    });
    assert.equal(await remain(),6);
    for(const total of [8,9]){
      await page.evaluate(()=>window.pump());
      assert.equal(calls.length,total);
      assert.equal(await remain(),10-total);
    }
    assert.equal(await remain(),1);
    assert.deepEqual([...calls].sort(),ids);
    assert.ok(!calls.includes(parked));
    assert.deepEqual(unexpected,[],'the named result must not leave while its own start waits');
    console.log(engine.name()+' '+(mixed?'mixed':'primary')+' reload: held responses use one 4/4/1 budget, parked start and dependent result stay queued.');
  } finally {release();await ctx.close();}
}
try {
  await verify(0);
  await verify(120000);
  await verify(600000,{blockedStorage:true});
  await verifyWake(false);
  await verifyWake(true);
} finally { await browser.close(); }
