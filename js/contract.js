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
async function first(record, slot = "contract") {
  await verify(record);
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction("books", "readwrite"),
      store = tx.objectStore("books"),
      r = store.get(slot);
    let winner;
    r.onsuccess = () => {
      winner = r.result || record;
      if (!r.result) store.add(record, slot);
    };
    tx.oncomplete = () => resolve(winner);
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
async function register(candidate) {
  const existing = await readContract();
  if (existing) return existing;
  if (!(await cloudMode())) return first(candidate);
  const proposed = await first(candidate, "pending");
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
  if (saved.key !== proposed.key) throw Error("identity");
  return first(saved);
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
  const winner = await register(record);
  if (winner.key !== record.key) throw Error("occupied");
  return winner;
}
