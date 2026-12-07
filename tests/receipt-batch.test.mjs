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
