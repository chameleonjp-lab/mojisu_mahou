import { makeReceiptBackup } from "./receipt-backup.js";
import { createReceiptBatchClient, createReceiptOutbox } from "./receipt-batch.js";

// Fresh starts are not enrolled until the scoped counting RPC and date readers
// are reviewed and enabled. Previously accepted outbox rows are still drained.
const enrollMojisuBatch = false;
export const slug = "mojisu_mahou",
  canonical = "https://chameleonjp-lab.github.io/mojisu_mahou/",
  rankingUrl = (globalThis.location?.origin === "https://chameleonjp.com" ? "https://chameleonjp.com/chameleonjp_lab/ranking.html?game=" : "https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html?game=") + slug;
function isOfficialPage() {
  return location.href.startsWith(canonical) || location.href.startsWith("https://chameleonjp.com/mojisu_mahou/");
}
const host = "https://mlpnjgezrnhdxsxolyzj.supabase.co/rest/v1/",
  apikey = "sb_publishable_drzcy0v97knU6FgjqSgBHw_0A9XPdFM";
const prefix = "mojisu-lab:v1:",
  lastActiveKey = "mojisu-last-active",
  deliveries = new Map(),
  capturedStarts = new Map();
let active = null,
  checking = null;
async function request(path, body, keepalive = false) {
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const r = await fetch(host + path, {
      method: body ? "POST" : "GET",
      headers: { apikey, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      credentials: "omit",
      ...(keepalive ? { keepalive: true } : {}),
      signal: controller.signal,
    });
    if (!r.ok) {
      const error = Error(String(r.status));
      if ([429, 503].includes(r.status)) {
        const header = r.headers?.get("retry-after")?.trim() ?? "";
        const ms = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
        if (Number.isFinite(ms)) error.retryAfter = Math.max(0, Math.min(3_600_000, ms));
      }
      throw error;
    }
    return await r.json();
  } finally {
    clearTimeout(timeout);
  }
}
export function cloudMode() {
  if (!isOfficialPage()) return Promise.resolve(false);
  if (!checking)
    checking = request(
      "games?select=game_slug&is_active=eq.true&game_slug=eq." + slug,
    )
      .then((data) => {
        active = data.some((row) => row.game_slug === slug);
        try {
          localStorage.setItem(lastActiveKey, String(active));
        } catch {}
        return active;
      })
      .catch((error) => {
        checking = null;
        throw error;
      });
  return checking;
}
export async function connect() {
  try {
    await preserveCapturedStarts();
    if (navigator.onLine === false) return;
    if (await cloudMode()) {
      void flushBackup();
      void batch().flush();
    }
  } catch {}
}
let batchSender;
function batch() {
  return batchSender ??= createReceiptBatchClient({
    outbox: createReceiptOutbox({
      indexedDB: globalThis.indexedDB,
      keyRange: globalThis.IDBKeyRange,
      uuid: () => crypto.randomUUID(),
      dbName: "mojisu-counted-starts:v2",
    }),
    uuid: () => crypto.randomUUID(),
    online: () => navigator.onLine !== false,
    transport: payload => request("rpc/mojisu_start_batch_v1", payload, true),
  });
}
function session(item) {
  return request("rpc/start_game_play_v1", {
    p_start_id: item.id,
    p_display_name: item.name,
    p_game_slug: slug,
    p_client_version: "mojisu-v1",
  });
}
let backup;
function getBackup() {
  try { return globalThis.indexedDB ? backup ??= makeReceiptBackup(globalThis.indexedDB, (a,b) => a === b) : null; }
  catch { return null; }
}
function lookupPrimary(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function validRecord(key, item) {
  return item && (item.kind === "start" || item.kind === "result") &&
    typeof item.id === "string" && key === prefix + item.kind + ":" + item.id;
}
function deliver(key) {
  if (!deliveries.has(key)) {
    deliveries.set(
      key,
      sendStored(key).finally(() => deliveries.delete(key)),
    );
  }
  return deliveries.get(key);
}
async function sendStored(key) {
  let retained, retryAfter = 0;
  try {
    const primary = lookupPrimary(key), journal = getBackup();
    let saved = await journal?.get(key).catch(() => null);
    if (primary && saved && primary !== saved.job) return;
    const raw = primary ?? saved?.job;
    if (!raw) return;
    const item = JSON.parse(raw);
    if (!validRecord(key, item)) return;
    // Primary-only receipts from before this version must join the timed retries
    // too. Promote the current bytes, then use the existing atomic claim.
    if (!saved && primary && journal) {
      if (lookupPrimary(key) !== raw) return;
      try {
        if (!await journal.put(key,raw)) return; // Another tab holds different bytes for this key.
        saved = { job: raw };
      } catch { /* IndexedDB unavailable: retain the primary-only legacy behavior. */ }
    }
    if (item.kind === "result") {
      const startKey = prefix + "start:" + item.id;
      if (capturedStarts.has(startKey)) return;
      if (lookupPrimary(startKey) || await journal?.get(startKey)) {
        if (!await deliver(startKey) && (lookupPrimary(startKey) || await journal?.get(startKey))) return;
      }
    }
    if (saved) {
      const owner = crypto.randomUUID();
      if (!await journal.claim(key,raw,owner,Date.now())) return;
      retained={journal,raw,owner};
    }
    if (item.kind === "start") {
      if (item.batch === true) {
        // A successful append is a durable local receipt, not a server ack.
        // Never fall back to v1 just because a v2 reply was lost.
        await batch().append(item.id, item.startedAt);
      } else if (
        (await request("rpc/lab_record_play_start_v1", {
          p_play_id: item.id,
          p_game_slug: slug,
        })) !== true
      )
        return;
      if (item.name && !(await session(item)).accepted) return;
    } else {
      const opened = await session(item);
      if (!opened.accepted || !opened.play_id) return;
      const payload = {
        p_play_id: opened.play_id,
        p_display_name: item.name,
        p_game_slug: slug,
        p_client_version: "mojisu-v1",
        p_score: item.score,
      };
      const finished = await request("rpc/finish_game_play_v1", {
        ...payload,
        p_result_type: item.outcome,
        p_reached_wave: item.wave,
        p_ranking_score: null,
      });
      if (!finished.accepted) return;
      const receipt = await request("rpc/submit_score_idempotent_v1", {
        ...payload,
        p_submission_id: item.submission,
      });
      if (!Array.isArray(receipt) || !receipt[0]?.accepted) return;
    }
    try { if (localStorage.getItem(key) === raw) localStorage.removeItem(key); } catch {}
    if (saved) await journal.remove(key,raw);
    if (item.kind === "result") {
      dispatchEvent(new CustomEvent("mojisu-score-sent", { detail: item.id }));
    }
    return true;
  } catch (error) {
    retryAfter = error?.retryAfter ?? 0;
    return false;
  } finally {
    // If this exact job was acknowledged and removed, defer is a no-op.
    if (retained) await retained.journal.defer(key,retained.raw,retained.owner,Date.now(),retryAfter).catch(()=>{});
  }
}
let flushingBackup;
function flushBackup() {
  return flushingBackup ??= (async () => {
    try {
      const journal = getBackup();
      const saved = journal ? await journal.pending().catch(() => []) : [];
      const rows = new Map(saved.map(row => [row.key, row]));
      // The old LocalStorage queue uses the same recovery budget as IndexedDB.
      // Do not start delivery while enumerating or lose a duplicate's saved deadline.
      try {
        for (const key of Object.keys(localStorage)) {
          if (!key.startsWith(prefix) || rows.has(key)) continue;
          const job = localStorage.getItem(key);
          if (job) rows.set(key, {key, job});
        }
      } catch {}
      const startPrefix = prefix + "start:", resultPrefix = prefix + "result:";
      const pendingStarts = new Set([...rows.keys()].filter(key => key.startsWith(startPrefix)));
      const now = Date.now();
      const ready = [...rows.values()].filter(row => {
        if (row.due > now || row.until > now) return false;
        try { return validRecord(row.key, JSON.parse(row.job)); } catch { return false; }
      });
      // A due backlog must not burst into unbounded parallel HTTP requests.
      // Skip entries still waiting instead of letting the first blocked row starve the rest.
      const starts = ready.filter(row => row.key.startsWith(startPrefix)).slice(0,4);
      await Promise.all(starts.map(async row => {
        if (await deliver(row.key)) pendingStarts.delete(row.key);
      }));
      const results = ready.filter(row => {
        if (!row.key.startsWith(resultPrefix)) return false;
        const startKey = startPrefix + row.key.slice(resultPrefix.length);
        return !pendingStarts.has(startKey) && !lookupPrimary(startKey);
      }).slice(0,2);
      await Promise.all(results.map(row => deliver(row.key)));
    } catch {}
  })().finally(() => { flushingBackup = undefined; });
}
function storePrimary(key, raw) {
  try {
    const existing = localStorage.getItem(key);
    if (existing !== null && existing !== raw) return "conflict";
    if (existing === null) localStorage.setItem(key, raw);
    if (localStorage.getItem(key) !== raw) throw Error("Local journal not committed");
    return "saved";
  } catch { return "unavailable"; }
}
async function storeJob(key, raw) {
  const primary = storePrimary(key, raw);
  if (primary !== "unavailable") return primary;
  try { return await getBackup()?.put(key, raw) ? "saved" : "unavailable"; }
  catch { return "unavailable"; }
}
let preserving;
function preserveCapturedStarts() {
  if (active === false || !capturedStarts.size) return;
  // Before pagehide returns, try the synchronous store even if a previous
  // IndexedDB open is still pending; the remaining tab cannot be assumed alive.
  for (const [key, raw] of capturedStarts) {
    if (storePrimary(key, raw) === "saved" && capturedStarts.get(key) === raw) {
      capturedStarts.delete(key);
    }
  }
  if (!capturedStarts.size) return;
  return preserving ??= (async () => {
    for (const [key, raw] of capturedStarts) {
      if (await storeJob(key, raw) === "saved" && capturedStarts.get(key) === raw) {
        capturedStarts.delete(key);
      }
    }
  })().finally(() => { preserving = undefined; });
}
async function queue(item) {
  if (!isOfficialPage() || active === false) return "local";
  const key = prefix + item.kind + ":" + item.id, raw = JSON.stringify(item);
  // Keep an exact copy in this tab while both browser stores are unavailable.
  if (item.kind === "start" && !capturedStarts.has(key)) capturedStarts.set(key, raw);
  const stored = await storeJob(key, raw);
  if (stored !== "saved") return stored === "conflict" ? "pending" : "unavailable";
  if (capturedStarts.get(key) === raw) capturedStarts.delete(key);
  try {
    if (!(await cloudMode())) return "pending";
    return (await deliver(key)) ? "sent" : "pending";
  } catch {
    return "pending";
  }
}
export function beginRun(name) {
  const run = {
    id: crypto.randomUUID(),
    submission: crypto.randomUUID(),
    name: name.trim().slice(0, 20),
  };
  void queue({ kind: "start", ...run, batch: enrollMojisuBatch, startedAt: Date.now() });
  return run;
}
export function endRun(run, score, wave, outcome) {
  return run.name
    ? queue({ kind: "result", ...run, score, wave, outcome })
    : Promise.resolve("local");
}
export async function rankings(offset = 0, limit = 30) {
  if (!(await cloudMode())) throw Error("unavailable");
  return request("rpc/lab_ranking_page_v1", {
    p_game_slug: slug,
    p_tab: "best",
    p_offset: offset,
    p_limit: limit,
  });
}
if (isOfficialPage()) {
  addEventListener("online", connect);
  addEventListener("pagehide", () => {
    void preserveCapturedStarts();
    if (active) void batch().flush(true);
  });
  addEventListener("pageshow", () => void connect());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      void preserveCapturedStarts();
      if (active) void batch().flush(true);
    } else if (active !== false) {
      void connect();
    }
  });
  // Read the local journal periodically only on the canonical game. An empty
  // outbox performs no request, and IndexedDB leases coalesce competing tabs.
  setInterval(async () => {
    if (capturedStarts.size && active === null && navigator.onLine !== false) return connect();
    await preserveCapturedStarts();
    if (active && navigator.onLine !== false) {
      void batch().flush();
      return flushBackup();
    }
  }, 5_000);
}
