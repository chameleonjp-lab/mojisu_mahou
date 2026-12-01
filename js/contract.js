// A sealed travel copy includes the public verification key, never the signing key.
// The saved book is an editable starting point for the next adventure.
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
  const books = d.transaction("books").objectStore("books");
  // Older releases used a write-once contract and an optional pending slot.
  const rows = await Promise.all(["lastSpell", "contract", "pending"].map(slot =>
    new Promise((resolve, reject) => {
      const r = books.get(slot);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    }),
  ));
  const row = rows.find(Boolean);
  if (row) await verify(row);
  return row || null;
}
async function saveBook(record) {
  const d = await db();
  await new Promise((resolve, reject) => {
    const tx = d.transaction("books", "readwrite");
    tx.objectStore("books").put(record, "lastSpell");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
  return record;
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
  return saveBook(candidate);
}
export async function restore(json) {
  if (json.length > 3000) throw Error("invalid");
  const record = JSON.parse(json);
  await verify(record);
  return saveBook(record);
}
