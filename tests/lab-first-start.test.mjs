import test from 'node:test';
import assert from 'node:assert/strict';
const origin='https://chameleonjp-lab.github.io/mojisu_mahou/';
const prefix='mojisu-lab:v1:';
function clientFixture() {
  let catalog='unavailable';
  const calls=[], finished=[];
  const disk={};
  Object.defineProperties(disk,{
    getItem:{value:key=>Object.hasOwn(disk,key)?disk[key]:null},
    setItem:{value:(key,val)=>disk[key]=String(val)},
    removeItem:{value:key=>delete disk[key]},
  });
  globalThis.location={href:origin};
  globalThis.localStorage=disk;
  globalThis.addEventListener=()=>{};
  globalThis.setInterval=()=>{};
  const documentEvents=new Map();
  globalThis.document={visibilityState:'visible',addEventListener:(type,fn)=>documentEvents.set(type,fn)};
  globalThis.dispatchEvent=event=>finished.push(event.detail);
  globalThis.fetch=async (url,options)=>{
    const key=new URL(url).pathname.split('/').at(-1), body=JSON.parse(options.body??'null');
    calls.push({key,body});
    if(key==='games'){
      if(catalog==='unavailable')throw new Error('isolated catalog outage');
      return Response.json(catalog==='active'?[{game_slug:'mojisu_mahou'}]:[]);
    }
    if(key==='lab_record_play_start_v1')return Response.json(true);
    if(key==='start_game_play_v1')return Response.json({accepted:true,play_id:body.p_start_id});
    if(key==='finish_game_play_v1')return Response.json({accepted:true});
    if(key==='submit_score_idempotent_v1')return Response.json([{accepted:true}]);
    throw new Error('unexpected isolated route '+key);
  };
  return {disk,calls,finished,returnToTab:()=>documentEvents.get('visibilitychange')(),setCatalog:x=>catalog=x};
}
const load=()=>import('../js/lab.js?test='+crypto.randomUUID());
const tick=()=>new Promise(r=>setImmediate(r));
async function until(check) {
  for(let i=0;i<30&&!check();i++)await tick();
  assert.ok(check());
}
test('first catalog outage retains both starts and a named result, then delivers original IDs on next page',async()=>{
  const {disk,calls,finished,setCatalog}=clientFixture();
  const first=await load();
  const named=first.beginRun('検証');
  const guest=first.beginRun('');
  const status=await first.endRun(named,100,1,'clear');
  assert.equal(status,'pending');
  assert.ok(disk[prefix+'start:'+guest.id]);
  assert.equal(JSON.parse(disk[prefix+'start:'+named.id]).id,named.id);
  assert.equal(JSON.parse(disk[prefix+'result:'+named.id]).submission,named.submission);
  assert.equal(calls.filter(r=>r.key!=='games').length,0);
  setCatalog('active');
  const reopened=await load();await reopened.connect();
  await until(()=>finished.includes(named.id));
  await until(()=>!Object.keys(disk).some(k=>k.startsWith(prefix)));
  await reopened.connect();await tick();
  const writes=calls.filter(r=>r.key==='lab_record_play_start_v1').map(r=>r.body.p_play_id);
  assert.deepEqual(writes.sort(),[named.id,guest.id].sort());
  const finish=calls.findIndex(r=>r.key==='finish_game_play_v1');
  const start=calls.findIndex(r=>r.key==='lab_record_play_start_v1'&&r.body.p_play_id===named.id);
  assert.ok(start>=0&&finish>start);
  assert.equal(calls.filter(r=>r.key==='submit_score_idempotent_v1'&&r.body.p_submission_id===named.submission).length,1);
});
test('a confirmed inactive catalog cannot submit a start or score',async()=>{
  const {calls,setCatalog}=clientFixture();setCatalog('inactive');
  const lab=await load();await lab.connect();
  const run=lab.beginRun('検証');assert.equal(await lab.endRun(run,90,1,'clear'),'local');
  assert.deepEqual(calls.map(r=>r.key),['games']);
});

test('returning to the existing tab retries the initial catalog failure',async()=>{
  const {disk,calls,setCatalog,returnToTab}=clientFixture();
  const lab=await load();
  const start=lab.beginRun('');
  await until(()=>calls.some(r=>r.key==='games'));
  await tick();
  setCatalog('active');
  returnToTab();
  await until(()=>calls.some(r=>r.key==='lab_record_play_start_v1'&&r.body.p_play_id===start.id));
  await until(()=>disk[prefix+'start:'+start.id]===undefined);
});
