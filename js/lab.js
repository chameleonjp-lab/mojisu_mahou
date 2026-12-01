export const slug = "mojisu_mahou",
  canonical = "https://chameleonjp-lab.github.io/mojisu_mahou/";
const host = "https://mlpnjgezrnhdxsxolyzj.supabase.co/rest/v1/",
  apikey = "sb_publishable_drzcy0v97knU6FgjqSgBHw_0A9XPdFM";
const prefix = "mojisu-lab:v1:",
  busy = new Set();
let active = false,
  checking = null;
async function request(path, body) {
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const r = await fetch(host + path, {
      method: body ? "POST" : "GET",
      headers: { apikey, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      credentials: "omit",
      signal: controller.signal,
    });
    if (!r.ok) throw Error(String(r.status));
    return await r.json();
  } finally {
    clearTimeout(timeout);
  }
}
export function cloudMode() {
  if (!location.href.startsWith(canonical)) return Promise.resolve(false);
  if (!checking)
    checking = request(
      "games?select=game_slug&is_active=eq.true&game_slug=eq." + slug,
    )
      .then((data) => {
        active = data.some((row) => row.game_slug === slug);
        if (active) flush();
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
    if (await cloudMode()) flush();
  } catch {}
}
function session(item) {
  return request("rpc/start_game_play_v1", {
    p_start_id: item.id,
    p_display_name: item.name,
    p_game_slug: slug,
    p_client_version: "mojisu-v1",
  });
}
async function deliver(key) {
  if (!active || busy.has(key)) return false;
  busy.add(key);
  try {
    const item = JSON.parse(localStorage.getItem(key));
    if (!item) return;
    if (item.kind === "start") {
      if (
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
    localStorage.removeItem(key);
    return true;
  } catch {
  } finally {
    busy.delete(key);
  }
}
function flush() {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(prefix)) void deliver(key);
  } catch {}
}
async function queue(item) {
  if (!location.href.startsWith(canonical)) return "local";
  // Keep the immutable ID through timeouts. Never count preview runs retroactively.
  let enabled;
  try {
    enabled = await cloudMode();
    localStorage.setItem("mojisu-last-active", String(enabled));
  } catch {
    try {
      enabled = localStorage.getItem("mojisu-last-active") === "true";
    } catch {}
  }
  if (!enabled) return "local";
  const key = prefix + item.kind + ":" + item.id;
  try {
    localStorage.setItem(key, JSON.stringify(item));
    return (await deliver(key)) ? "sent" : "pending";
  } catch {
    return "unavailable";
  }
}
export function beginRun(name) {
  const run = {
    id: crypto.randomUUID(),
    submission: crypto.randomUUID(),
    name: name.trim().slice(0, 20),
  };
  void queue({ kind: "start", ...run });
  return run;
}
export function endRun(run, score, wave, outcome) {
  return run.name
    ? queue({ kind: "result", ...run, score, wave, outcome })
    : Promise.resolve("local");
}
export async function rankings(offset = 0, limit = 30) {
  if (!active) throw Error("unavailable");
  return request("rpc/lab_ranking_page_v1", {
    p_game_slug: slug,
    p_tab: "best",
    p_offset: offset,
    p_limit: limit,
  });
}
addEventListener("online", connect);
