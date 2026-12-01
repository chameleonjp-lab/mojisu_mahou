// A sealed travel copy includes the public verification key, never the signing key.
// Within one browser the read + first insert is a single IndexedDB transaction.
import { cloudMode } from "./lab.js";
import { spell } from "./battle.mjs";
const encode = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const payload = (ids) =>
  new TextEncoder().encode(JSON.stringify(["mojisu_mahou", 1, ids]));
const curve = { name: "ECDSA", namedCurve: "P-256" },
  signing = { name: "ECDSA", hash: "SHA-256" };
let database;
function db() {
  if (!database)
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open("mojisu-mahou-v1", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("books");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      database = null;
      throw error;
    });
  return database;
}
export async function verify(record) {
  if (
    !record ||
    record.version !== 1 ||
    typeof record.key !== "string" ||
    record.key.length !== 88 ||
    typeof record.signature !== "string" ||
    record.signature.length !== 88
  )
    throw Error("invalid");
  const book = spell(record.ids);
  const key = await crypto.subtle.importKey(
    "raw",
    decode(record.key),
    curve,
    false,
    ["verify"],
  );
  if (
    !(await crypto.subtle.verify(
      signing,
      key,
      decode(record.signature),
      payload(book.ids),
    ))
  )
    throw Error("invalid");
  return book;
}
export async function readContract() {
  const d = await db();
  const row = await new Promise((resolve, reject) => {
    const r = d.transaction("books").objectStore("books").get("contract");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  if (row) await verify(row);
  return row || null;
}
function sameBook(a, b) {
  return (
    a.key === b.key &&
    a.ids.length === b.ids.length &&
    a.ids.every((id, i) => id === b.ids[i])
  );
}

// Both slots must be inspected in the same transaction, including for local imports.
async function claimBook(candidate, stage, restoring) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction("books", "readwrite");
    const books = tx.objectStore("books");
    const confirmed = books.get("contract");
    const pending = books.get("pending");
    let result;
    pending.onsuccess = () => {
      const book = confirmed.result || pending.result || candidate;
      if (restoring && !sameBook(book, candidate)) {
        reject(Error("occupied"));
        return;
      }
      if (confirmed.result) {
        result = { book, confirmed: true };
        return;
      }
      if (stage === "reserve") {
        if (!pending.result) books.add(book, "pending");
        result = { book, confirmed: false };
        return;
      }
      // A previous request may have reached the server before its response was lost.
      if (pending.result && stage === "local") {
        reject(Error("offline"));
        return;
      }
      books.add(candidate, "contract");
      if (pending.result) books.delete("pending");
      result = { book: candidate, confirmed: true };
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error);
  });
}
export async function seal(ids) {
  spell(ids);
  const pair = await crypto.subtle.generateKey(curve, true, ["sign", "verify"]);
  const candidate = {
    version: 1,
    key: encode(await crypto.subtle.exportKey("raw", pair.publicKey)),
    ids: [...ids],
    signature: encode(
      await crypto.subtle.sign(signing, pair.privateKey, payload(ids)),
    ),
  };
  return register(candidate);
}
// The canonical release requires the server receipt for a new contract.
// Local preview remains playable without contacting a production account.
async function register(candidate, restoring = false) {
  const existing = await readContract();
  if (existing) {
    if (restoring && !sameBook(existing, candidate)) throw Error("occupied");
    return existing;
  }
  const online = await cloudMode();
  const { book: proposed, confirmed } = await claimBook(
    candidate,
    online ? "reserve" : "local",
    restoring,
  );
  if (confirmed) return proposed;
  const response = await fetch(
    "https://mlpnjgezrnhdxsxolyzj.supabase.co/functions/v1/mojisu-contract",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(proposed),
      signal: AbortSignal.timeout(10000),
      credentials: "omit",
    },
  );
  if (!response.ok) throw Error("offline");
  const saved = await response.json();
  await verify(saved);
  if (!sameBook(saved, proposed)) throw Error("identity");
  return (await claimBook(saved, "confirm", true)).book;
}
export async function pendingContract() {
  const d = await db();
  return new Promise((resolve, reject) => {
    const r = d.transaction("books").objectStore("books").get("pending");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function restore(json) {
  if (json.length > 3000) throw Error("invalid");
  const record = JSON.parse(json);
  await verify(record);
  return register(record, true);
}
