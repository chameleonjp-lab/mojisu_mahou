import test from 'node:test';
import assert from 'node:assert/strict';
import { createReceiptOutbox } from '../js/receipt-batch.js';

test('a receipt cannot confirm a start added after that request was formed', async () => {
  const meta = new Map([['s', {owner:'sender-a', last:2, ack:0, leaseUntil:20_000, failures:0}]]);
  const request = operation => {
    const result = {};
    queueMicrotask(() => {
      result.result = operation();
      result.onsuccess();
    });
    return result;
  };
  const indexedDB = {
    open: () => request(() => ({
      transaction() {
        const tx = {
          objectStore: () => ({
            get: key => request(() => structuredClone(meta.get(key))),
            put: (value, key) => request(() => {
              meta.set(key, structuredClone(value));
              queueMicrotask(() => queueMicrotask(() => tx.oncomplete()));
            }),
          }),
        };
        return tx;
      },
    })),
  };
  const outbox = createReceiptOutbox({indexedDB});
  const sent = {owner:'sender-a', rows:[{seq:1}]};
  assert.equal(await outbox.settle(sent, {status:'accepted', accepted_through:2}, 60_000, () => 0.5), false);
  assert.equal(meta.get('s').ack, 0);
  assert.equal(meta.get('s').last, 2);
  assert.equal(meta.get('s').due, 90_000);

  // The same stored starts can be retried and acknowledged by a request that actually contains them.
  meta.get('s').owner = 'sender-b';
  assert.equal(await outbox.settle({owner:'sender-b', rows:[{seq:1},{seq:2}]},
    {status:'accepted', accepted_through:2}, 90_000, () => 0.5), true);
  assert.equal(meta.get('s').ack, 2);
});

test('a different tab closing after acceptance still waits one minute', async () => {
  const rowState = {owner:'initial', producer:'producer-test', last:2, ack:0, leaseUntil:20_000, failures:0};
  let persisted = rowState;
  const ask = work => {
    const req = {};
    queueMicrotask(() => { req.result = work(); req.onsuccess(); });
    return req;
  };
  const indexedDB = {open:()=>ask(()=>({transaction() {
    const tx = {objectStore:()=>({
      get:()=>ask(()=>structuredClone(persisted)),
      put:value=>ask(()=>{persisted=structuredClone(value);}),
      getAll:(minimum,count)=>ask(()=>[{seq:2}].filter(row=>row.seq>=minimum).slice(0,count)),
    })};
    setImmediate(()=>tx.oncomplete());
    return tx;
  }}))};
  const context={indexedDB,keyRange:{lowerBound:n=>n}};
  const a=createReceiptOutbox(context), b=createReceiptOutbox(context);
  assert.equal(await a.settle({owner:'initial', rows:[{seq:1}]},
    {status:'accepted', accepted_through:1}, 60_000, ()=>0.5), true);
  assert.equal(await b.claim(60_001,true,'closing'), null);
  assert.equal(await b.claim(119_999,true,'edge'), null);
  const named=await b.claim(60_002,'named-result','named-result');
  assert.equal(named.first, 2);
  persisted.owner=null;persisted.leaseUntil=0;
  assert.equal((await b.claim(120_000,true,'due')).first, 2);
});

test('progressing partial receipts reset failures but preserve the server wait across tabs', async () => {
  let persisted = {owner:'initial',producer:'producer-test',last:10,ack:0,leaseUntil:0,failures:5};
  const ask = work => {
    const req = {};
    queueMicrotask(() => { req.result = work(); req.onsuccess(); });
    return req;
  };
  const indexedDB = {open:()=>ask(()=>({transaction() {
    const tx = {objectStore:()=>({
      get:()=>ask(()=>structuredClone(persisted)),
      put:value=>ask(()=>{persisted=structuredClone(value);}),
      getAll:(minimum,count)=>ask(()=>Array.from({length:11-minimum},(_,i)=>({seq:minimum+i})).slice(0,count)),
    })};
    setImmediate(()=>tx.oncomplete());
    return tx;
  }}))};
  const options={indexedDB,keyRange:{lowerBound:n=>n}};
  const a=createReceiptOutbox(options), b=createReceiptOutbox(options);
  const accept=(sent,ack,now,seconds)=>a.settle(sent,{status:'accepted',accepted_through:ack,
    retry_after_seconds:seconds},now,()=>0.5);
  assert.equal(await accept({owner:'initial',rows:[{seq:1},{seq:2}]},1,60_000,90), true);
  // An installed older tab only checks failures and due.
  assert.equal(persisted.failures, 1);
  assert.equal(persisted.partialWait, true);
  assert.equal(persisted.due, 150_000);
  assert.equal(await b.claim(149_999,'named-result','named-too-early'), null);
  assert.equal(await b.claim(149_999,true,'closing-too-early'), null);
  const second=await b.claim(150_000,true,'next');
  assert.equal(second.first,2);
  assert.equal(await accept(second,2,150_000,0), true);
  assert.equal(persisted.due,210_000);
  assert.equal(await accept({owner:'initial',rows:[{seq:3}]},3,155_000,0), false);
  assert.equal(persisted.ack,2);
  assert.equal(persisted.due,210_000);
  const stalled=await b.claim(210_000,false,'stall');
  assert.equal(await accept(stalled,2,210_000,0), false);
  assert.equal(persisted.due,240_000);
  assert.equal(await b.claim(239_999,'named-result','stall-too-early'),null);
  assert.equal((await b.claim(240_000,true,'after-stall')).first,3);
});
