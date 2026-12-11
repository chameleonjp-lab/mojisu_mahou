// Same-origin backup for the complete start/finish event if the primary
// LocalStorage journal cannot write. A missing database is not a read failure.
export function makeReceiptBackup(dbFactory, matches, dbName = "mojisu-lab:rescue-v1") {
  const missing = Symbol();
  let opened;
  function readRequest(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function open(create) {
    if (!opened) {
      let absent = false;
      const request = dbFactory.open(dbName);
      request.onupgradeneeded = () => {
        if (!create) {
          absent = true;
          request.transaction.abort();
        } else request.result.createObjectStore("events", { keyPath: "key" });
      };
      const pending = readRequest(request).then(db => {
        db.onversionchange = () => { db.close(); if (opened === pending) opened = undefined; };
        return db;
      }).catch(error => {
        if (opened === pending) opened = undefined;
        throw absent ? missing : error;
      });
      opened = pending;
    }
    try { return await opened; }
    catch (error) {
      if (error !== missing) throw error;
      return create ? open(true) : null;
    }
  }
  async function tx(mode, work) {
    const db = await open(mode === "readwrite");
    if (!db) return undefined;
    const transaction = db.transaction("events", mode);
    const done = new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
    });
    const working = Promise.resolve().then(() => work(transaction.objectStore("events"))).catch(error => {
      try { transaction.abort(); } catch { /* Already aborted. */ }
      throw error;
    });
    return (await Promise.all([working, done]))[0];
  }
  return {
    get(key) { return tx("readonly", store => readRequest(store.get(key))); },
    async put(key, job) {
      return await tx("readwrite", async store => {
        const old = await readRequest(store.get(key));
        if (old) return matches(old.job, job);
        await readRequest(store.put({ key, job }));
        return true;
      }) ?? false;
    },
    async claim(key, job, owner, now) {
      return await tx("readwrite", async store => {
        const old = await readRequest(store.get(key));
        if (!old || !matches(old.job, job) || (old.due || 0) > now) return false;
        if (old.owner && old.owner !== owner && old.until > now) return false;
        await readRequest(store.put({ ...old, owner, until: now + 35_000 }));
        return true;
      }) ?? false;
    },
    async defer(key, job, owner, now, retryAfter = 0) {
      await tx("readwrite", async store => {
        const old = await readRequest(store.get(key));
        if (!old || old.owner !== owner || !matches(old.job, job)) return;
        const failures = Math.min(6, (old.failures || 0) + 1);
        const due = now + Math.max(Math.min(900_000, 15_000 * 2 ** failures), retryAfter);
        await readRequest(store.put({ ...old, owner: null, until: 0, failures, due }));
      });
    },
    async remove(key, job) {
      return await tx("readwrite", async store => {
        const old = await readRequest(store.get(key));
        if (old && matches(old.job, job)) await readRequest(store.delete(key));
      });
    },
    async pending() {
      return await tx("readonly", async store => (await readRequest(store.getAll()))) ?? [];
    }
  };
}
