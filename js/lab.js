export const slug = "mojisu_mahou",
  canonical = "https://chameleonjp-lab.github.io/mojisu_mahou/",
  rankingUrl = "https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html?game=" + slug;
const host = "https://mlpnjgezrnhdxsxolyzj.supabase.co/rest/v1/",
  apikey = "sb_publishable_drzcy0v97knU6FgjqSgBHw_0A9XPdFM";
const prefix = "mojisu-lab:v1:",
  lastActiveKey = "mojisu-last-active",
  deliveries = new Map();
let active = null,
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
    if (item.kind === "result") {
      dispatchEvent(new CustomEvent("mojisu-score-sent", { detail: item.id }));
    }
    return true;
  } catch {
    return false;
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
  const key = prefix + item.kind + ":" + item.id;
  try {
    // A previously enabled game can save synchronously, even while a new
    // catalog check is pending or the user is about to close the tab.
    const previouslyActive =
      active ?? localStorage.getItem(lastActiveKey) === "true";
    if (!previouslyActive && !(await cloudMode())) return "local";
    localStorage.setItem(key, JSON.stringify(item));
  } catch {
    return "unavailable";
  }
  try {
    if (!(await cloudMode())) {
      localStorage.removeItem(key);
      return "local";
    }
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
  void queue({ kind: "start", ...run });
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
addEventListener("online", connect);
