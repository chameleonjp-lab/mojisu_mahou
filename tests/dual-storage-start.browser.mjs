import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const engine=process.argv.includes('webkit')?webkit:chromium;
const origin='https://mojisu-dual-fixture.test', at=Date.parse('2026-12-31T23:59:57+09:00');
const src=new Map(await Promise.all(['lab','receipt-backup','receipt-batch'].map(async name=>[name+'.js',
  (await readFile(new URL('../js/'+name+'.js',import.meta.url),'utf8')).replaceAll('https://chameleonjp-lab.github.io',origin).replace(/https:\/\/[^" ]+\.supabase\.co\/rest\/v1\//g,origin+'/isolated/')])));
assert.ok([...src.values()].every(x=>!x.includes('.supabase.co')));
const executablePath=engine===webkit?process.env.WEBKIT_PATH:process.env.CHROMIUM_PATH;
const browser=await engine.launch({...(executablePath?{executablePath}:{}),...(engine===chromium?{args:['--no-sandbox']}: {})});
try{
  const ctx=await browser.newContext({serviceWorkers:'block'});
  let live=false;
  const calls=[],unexpected=[];
  await ctx.addInitScript(at=>{
    window.stamp=at; Date.now=()=>window.stamp;
    if(!['?refuse','?stall'].includes(location.search))return;
    const set=Storage.prototype.setItem;
    window.allowStore=false;
    Storage.prototype.setItem=function(...args){if(!window.allowStore)throw Error('fixture quota');return set.apply(this,args)};
    Object.defineProperty(window,'indexedDB',{get(){
      if(location.search==='?stall')return {open(){window.openedStalled=true;return {}}};
      throw Error('fixture IndexedDB denied');
    }});
  },at);
  await ctx.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url()),name=u.pathname.split('/').at(-1);
    if(u.origin===origin&&src.has(name))return r.fulfill({contentType:'text/javascript',body:src.get(name)});
    if(u.origin===origin&&u.pathname==='/mojisu_mahou/')return r.fulfill({contentType:'text/html',body:'<script type="module">import * as game from "./lab.js";window.game=game;</script>'});
    if(u.origin===origin&&u.pathname==='/favicon.ico')return r.fulfill({status:204});
    if(u.origin===origin&&u.pathname==='/isolated/games')return r.fulfill(live?{json:[{game_slug:'mojisu_mahou'}]}:{status:503});
    if(u.origin===origin&&u.pathname==='/isolated/rpc/lab_record_play_start_v1'){
      calls.push(req.postDataJSON());return r.fulfill({json:true});
    }
    unexpected.push(u.href);return r.abort();
  });
  const open=async query=>{const p=await ctx.newPage();await p.goto(origin+'/mojisu_mahou/'+query);await p.waitForFunction(()=>window.game);return p};
  const p=await open(process.argv.includes('stalled')?'?stall':'?refuse');
  const run=await p.evaluate(()=>game.beginRun(''));
  const key='mojisu-lab:v1:start:'+run.id;
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),null);
  if(process.argv.includes('stalled')){
    await p.waitForFunction(()=>window.openedStalled);
    await p.evaluate(()=>{window.pendingConnect=game.connect();});
    await p.waitForTimeout(50);
  }
  await p.evaluate(at=>{window.stamp=at+5000;window.allowStore=true;window.dispatchEvent(new PageTransitionEvent('pagehide'))},at);
  const saved=await p.evaluate(k=>localStorage.getItem(k),key);
  assert.ok(saved,'first recovered storage must protect the original anonymous start before close');
  assert.deepEqual(JSON.parse(saved),{kind:'start',...run,batch:false,startedAt:at});
  assert.deepEqual(calls,[]);
  await p.close();
  live=true;
  const reopened=await open('');
  await reopened.waitForFunction(k=>localStorage.getItem(k)===null,key);
  assert.equal(calls.length,1);
  assert.equal(calls[0].p_play_id,run.id);
  await reopened.close();const control=await open('');
  await control.evaluate(()=>game.connect());
  assert.equal(calls.length,1);
  assert.deepEqual(unexpected,[]);
  console.log('PASS original anonymous ID/JST instant retained across two storage failures and cross-month close/reopen.');
}finally{await browser.close()}
