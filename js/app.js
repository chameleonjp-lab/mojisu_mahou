import {
  adventure,
  nextWave,
  phrases,
  spell,
  tick,
  waves,
  types,
} from "./battle.mjs";
import { readContract, pendingContract, seal, restore } from "./contract.js";
import { strings, detect, locales } from "./i18n.js";
import { meaning } from "./meanings.js";
import { beginRun, endRun, connect, rankings, canonical } from "./lab.js";

const $ = (id) => document.getElementById(id),
  app = $("app"),
  arena = $("arena"),
  overlay = $("overlay");
const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
let settings = {};
try {
  settings = JSON.parse(localStorage.getItem("mojisu-settings-v1")) || {};
} catch {}
let lang = locales.includes(settings.lang)
    ? settings.lang
    : detect(navigator.language),
  t = strings(lang);
let screen = "home",
  record = null,
  ids = [],
  busy = false,
  game = null,
  run = null,
  world = null,
  viewRequest = 0,
  notice = "",
  readFailed = false,
  pending = null;
let last = 0,
  debt = 0,
  frame = 0,
  stickId = null,
  origin = [0, 0],
  axis = [0, 0],
  pressed = new Set(),
  sound = null;
const defaultKeys = ["KeyW", "KeyA", "KeyS", "KeyD"];
const keymap = () => settings.keys || defaultKeys;
const nativeNames = [
  "日本語",
  "English",
  "Español",
  "Português",
  "简体中文",
  "繁體中文",
  "Français",
  "Deutsch",
  "한국어",
  "Русский",
  "Italiano",
  "Indonesia",
  "Türkçe",
  "Tiếng Việt",
  "ไทย",
];
function persist() {
  try {
    localStorage.setItem("mojisu-settings-v1", JSON.stringify(settings));
  } catch {}
}
function btn(action, label, cls = "", attrs = "") {
  return (
    '<button type="button" data-do="' +
    action +
    '" class="' +
    cls +
    '" ' +
    attrs +
    ">" +
    label +
    "</button>"
  );
}
function share() {
  const message =
    game && screen === "result"
      ? t.title + " · WAVE " + game.wave + "/10 · " + game.score + " pt"
      : t.title + " · " + t.intro;
  return (
    '<a class="button share" target="_blank" rel="noopener noreferrer" href="https://twitter.com/intent/tweet?' +
    new URLSearchParams({
      text: message + " #文字数魔法",
      url: canonical,
    }).toString() +
    '">' +
    t.share +
    "</a>"
  );
}
function tone(freq = 440, duration = 0.1, after = 0) {
  if (settings.mute || !sound || sound.state !== "running") return;
  const o = sound.createOscillator(),
    v = sound.createGain(),
    s = sound.currentTime + after;
  o.type = "sine";
  o.frequency.setValueAtTime(freq, s);
  v.gain.setValueAtTime(0.0001, s);
  v.gain.exponentialRampToValueAtTime(0.07, s + 0.015);
  v.gain.exponentialRampToValueAtTime(0.0001, s + duration);
  o.connect(v);
  v.connect(sound.destination);
  o.start(s);
  o.stop(s + duration + 0.01);
}
function audioUnlock() {
  if (settings.mute) return;
  try {
    sound ??= new (window.AudioContext || window.webkitAudioContext)();
    if (sound.state === "suspended") sound.resume().catch(() => {});
  } catch {}
}
function entering(page) {
  screen = page;
  viewRequest++;
  document.documentElement.lang = lang;
  app.hidden = false;
  arena.hidden = true;
  overlay.hidden = true;
  window.scrollTo(0, 0);
}
function page(name, title, body, back = "home") {
  entering(name);
  app.innerHTML =
    '<section class="page"><div class="frame"><header class="pagehead"><h2>' +
    title +
    "</h2>" +
    btn(back, "‹ " + t.back) +
    "</header>" +
    body +
    "</div></section>";
}
function home() {
  entering("home");
  app.innerHTML =
    '<div class="home"><header class="bar">' +
    btn("lang", "◎ language") +
    '<span class="emblem">✧ SPELLWEAVER</span></header><section class="hero"><h1>' +
    t.title +
    "</h1><p>" +
    t.intro +
    '</p><div class="homeactions"><input id="name" maxlength="20" autocomplete="nickname" aria-label="' +
    t.name +
    '" placeholder="' +
    t.name +
    '" value="' +
    esc(settings.name || "") +
    '">' +
    btn(
      record ? "start" : "edit",
      record ? t.go : t.choose,
      "primary",
      readFailed ? "disabled" : "",
    ) +
    '</div><div class="note" role="status">' +
    esc(notice) +
    '</div></section><nav class="foot">' +
    (record ? btn("book", t.book) : "") +
    share() +
    btn("help", t.help) +
    btn("settings", t.settings) +
    btn("rank", t.rank) +
    "</nav></div>";
}
function stats(b) {
  return (
    '<div class="stats">' +
    [
      [t.chars, b?.length || 0],
      [t.interval, b ? b.interval / 1000 + " s" : "—"],
      [t.power, b?.damage || "—"],
      [t.area, b ? b.length + " m²" : "—"],
    ]
      .map(([k, v]) => "<div><small>" + k + "</small><b>" + v + "</b></div>")
      .join("") +
    "</div>"
  );
}
function verse(id) {
  return (
    "<span>" +
    phrases[id] +
    (lang === "ja"
      ? ""
      : '<small style="display:block">' + esc(meaning(lang, id)) + "</small>") +
    "</span>"
  );
}
function phraseChoice(id, length) {
  const selected = ids.includes(id);
  const total = length + phrases[id].length;
  let reason = "";
  if (!selected) {
    if (total > 60) reason = t.overLength.replace("{n}", total);
    else if (ids.length >= 6) reason = t.fullBook;
  }
  return btn(
    "phrase:" + id,
    verse(id) +
      " <small>" +
      phrases[id].length +
      "</small>" +
      (reason ? '<small class="limit-reason">' + reason + "</small>" : ""),
    selected ? "selected" : "",
    (reason ? "disabled " : "") + 'aria-pressed="' + selected + '"',
  );
}
function edit() {
  if (record) return book();
  if (pending) {
    ids = [...pending.ids];
    return book("confirm");
  }
  const b = ids.length ? spell(ids) : null,
    y = screen === "edit" ? scrollY : 0;
  page(
    "edit",
    t.choose,
    '<article class="paper"><div class="shelf">' +
      phrases.map((_, i) => phraseChoice(i, b?.length || 0)).join("") +
      '</div><ol class="lines">' +
      ids
        .map(
          (id, i) =>
            "<li>" +
            verse(id) +
            btn("up:" + i, "↑", "", i === 0 ? "disabled" : "") +
            btn("down:" + i, "↓", "", i === ids.length - 1 ? "disabled" : "") +
            btn("phrase:" + id, "×") +
            "</li>",
        )
        .join("") +
      "</ol>" +
      stats(b) +
      '<div class="preview"><span class="scale"><i style="--d:' +
      (b?.radius || 0) * 10 +
      'px"></i></span><small>' +
      ids.length +
      " / 6 · " +
      (b?.length || 0) +
      " / 60</small></div>" +
      btn("confirm", t.confirm, "primary", b ? "" : "disabled") +
      "</article>",
  );
  window.scrollTo(0, y);
}
function book(mode = "book") {
  const final = mode === "confirm",
    data = final ? ids : record?.ids;
  if (!data?.length) return home();
  const b = spell(data);
  page(
    mode,
    final ? t.confirm : mode === "done" ? t.done : t.book,
    '<article class="paper ' +
      (mode === "done" ? "seal" : "") +
      '">' +
      data
        .map(
          (id, i) =>
            '<p class="bookline" style="animation-delay:' +
            i * 0.13 +
            's">' +
            verse(id) +
            "</p>",
        )
        .join("") +
      stats(b) +
      "<p>" +
      (final ? t.vow : t.intro) +
      '</p><p class="note">' +
      t.backup +
      '</p><div class="actions">' +
      (final
        ? btn("seal", t.confirm, "primary") +
          btn(pending ? "home" : "edit", t.back)
        : btn("start", t.go, "primary", mode === "done" ? "disabled" : "")) +
      '</div><p role="status">' +
      esc(notice) +
      "</p></article>",
    final && !pending ? "edit" : "home",
  );
  if (mode === "done") {
    const startButton = app.querySelector('[data-do="start"]');
    const backButton = app.querySelector('[data-do="home"]');
    backButton.disabled = true;
    const lastLine = app.querySelectorAll(".seal .bookline")[data.length - 1];
    Promise.allSettled(
      lastLine.getAnimations().map((animation) => animation.finished),
    ).then(() => {
      startButton.disabled = false;
      backButton.disabled = false;
    });
  }
}
function options() {
  page(
    "settings",
    t.settings,
    '<div class="panel">' +
      [
        ["mute", t.sound, !settings.mute],
        ["low", t.quality, settings.low],
        ["calm", t.calm, settings.calm],
      ]
        .map(
          ([k, l, v]) =>
            "<label>" +
            l +
            '<input type="checkbox" data-setting="' +
            k +
            '" ' +
            (v ? "checked" : "") +
            "></label>",
        )
        .join("") +
      '<div id="keys"><p>' +
      t.keys +
      "</p>" +
      keymap()
        .map((code, i) =>
          btn(
            "key:" + i,
            ["↑", "←", "↓", "→"][i] + " " + esc(code.replace("Key", "")),
          ),
        )
        .join("") +
      "</div><p>" +
      t.backup +
      '</p><div class="actions">' +
      (record
        ? btn("export", t.export)
        : '<label class="button">' +
          t.import +
          '<input type="file" id="import" accept=".json,application/json" style="width:1px;opacity:0"></label>') +
      '</div><p role="status">' +
      esc(notice) +
      "</p></div>",
  );
  if (!matchMedia("(pointer:fine)").matches) $("keys").hidden = true;
}
async function showRanking(container, offset, limit) {
  const seq = ++viewRequest;
  container.textContent = "…";
  try {
    const list = await rankings(offset, limit);
    if (viewRequest !== seq) return;
    container.innerHTML = list.length
      ? "<table>" +
        list
          .map(
            (r) =>
              "<tr><td>" +
              Number(r.rank_no) +
              "</td><td>" +
              esc(r.display_name) +
              "</td><td>" +
              Number(r.best_score) +
              "</td></tr>",
          )
          .join("") +
        "</table>"
      : "<p>" + t.empty + "</p>";
    if (limit === 500)
      container.innerHTML +=
        '<div class="actions">' +
        (offset ? btn("rank:" + Math.max(0, offset - 500), "‹") : "") +
        (list.length === 500 ? btn("rank:" + (offset + 500), "›") : "") +
        "</div>";
  } catch {
    if (viewRequest === seq) container.textContent = t.wait;
  }
}
function rank(offset = 0) {
  page("rank", t.rank, '<div id="ranklist" class="panel"></div>');
  $("ranklist").dataset.offset = offset;
  void showRanking($("ranklist"), offset, 500);
}
function refreshRanking() {
  if (screen === "result") void showRanking($("top"), 0, 30);
  if (screen === "rank") {
    const list = $("ranklist");
    void showRanking(list, Number(list.dataset.offset), 500);
  }
}
addEventListener("mojisu-score-sent", (event) => {
  const status = $("receipt");
  if (screen === "result" && status.dataset.run === event.detail) {
    status.textContent = "✓ " + t.score;
  }
  refreshRanking();
});
addEventListener("online", refreshRanking);
function resetInput() {
  pressed.clear();
  axis = [0, 0];
  stickId = null;
  $("stick").removeAttribute("style");
  $("stick").firstElementChild.removeAttribute("style");
}
function move() {
  const k = keymap(),
    has = (code, alternate) => pressed.has(code) || pressed.has(alternate);
  return [
    axis[0] + Number(has(k[3], "ArrowRight")) - Number(has(k[1], "ArrowLeft")),
    axis[1] + Number(has(k[2], "ArrowDown")) - Number(has(k[0], "ArrowUp")),
  ];
}
async function start() {
  if (!record || busy) return;
  busy = true;
  try {
    if (!world) {
      const mod = await import("./world.js");
      world = mod.makeWorld($("world"));
    }
    world.reset();
    game = adventure(spell(record.ids));
    nextWave(game);
    run = beginRun(settings.name || "");
    screen = "battle";
    arena.hidden = false;
    app.hidden = true;
    overlay.hidden = true;
    resetInput();
    last = 0;
    debt = 0;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    notice =
      lang === "ja"
        ? "3D画面を開始できませんでした。WebGLを利用できるブラウザで開いてください。"
        : "3D rendering unavailable (WebGL).";
    home();
  } finally {
    busy = false;
  }
}
function hud() {
  $("wave").textContent = "WAVE " + game.wave + " / 10";
  $("health").textContent =
    "HP " +
    game.hp +
    " · " +
    t.enemies +
    " " +
    (waves[game.wave - 1].length - game.spawn + game.enemies.length);
  $("hpfill").style.width = game.hp + "%";
  const frac = game.charge / game.book.interval,
    n = game.book.length * frac;
  let sum = 0;
  const line =
    game.book.lines.find((s) => {
      sum += s.length;
      return sum > n;
    }) || game.book.lines.at(-1);
  const used = Math.max(
    0,
    Math.min(line.length, Math.floor(n - (sum - line.length))),
  );
  $("chant").innerHTML =
    "<u>" + line.slice(0, used) + "</u>" + line.slice(used);
  $("remaining").textContent =
    ((game.book.interval - game.charge) / 1000).toFixed(1) + " s";
  $("progress").style.width = frac * 100 + "%";
  const boss = game.enemies.find((e) => e.type === "M" || e.type === "Z");
  $("boss").innerHTML = boss
    ? (lang === "ja" ? (boss.type === "M" ? "鐘の番人" : "蝕の司祭") : "BOSS") +
      '<span class="bossbar"><i style="width:' +
      (boss.hp / types[boss.type][0]) * 100 +
      '%"></i></span>'
    : "";
}
function loop(ts) {
  if (screen !== "battle") return;
  const elapsed = last ? ts - last : 0;
  last = ts;
  if (last && elapsed > 2000) {
    pause();
    return;
  }
  debt += Math.min(elapsed, 100);
  const movement = move();
  while (debt >= 10 && game.phase === "fight") {
    tick(game, ...movement);
    debt -= 10;
  }
  for (const ev of game.events) {
    if (ev.kind === "cast") {
      tone(660, 0.14);
      tone(990, 0.23, 0.07);
    }
    if (ev.kind === "hurt") tone(130, 0.16);
  }
  world.render(game, elapsed / 1000, movement, settings.low, settings.calm);
  game.events.length = 0;
  hud();
  if (game.phase === "between") {
    screen = "between";
    tone(784, 0.25);
    modal("WAVE " + game.wave + " / 10 ✓", btn("next", t.next, "primary"));
    return;
  }
  if (game.phase !== "fight") {
    finish();
    return;
  }
  frame = requestAnimationFrame(loop);
}
function modal(title, actions) {
  resetInput();
  overlay.hidden = false;
  overlay.innerHTML =
    '<div class="panel"><h2>' +
    title +
    '</h2><div class="actions">' +
    actions +
    "</div></div>";
}
function pause() {
  if (screen !== "battle") return;
  screen = "pause";
  cancelAnimationFrame(frame);
  modal(t.pause, btn("resume", t.resume, "primary") + btn("retire?", t.retire));
}
function resume() {
  if (!["pause", "between"].includes(screen)) return;
  screen = "battle";
  overlay.hidden = true;
  resetInput();
  debt = 0;
  last = 0;
  frame = requestAnimationFrame(loop);
}
function finish() {
  if (!run) return;
  const runId = run.id;
  const receipt = endRun(
    run,
    game.score,
    game.wave,
    { won: "clear", lost: "game_over", retired: "retire" }[game.phase],
  );
  run = null;
  resetInput();
  settings.best = Math.max(settings.best || 0, game.score);
  persist();
  page(
    "result",
    game.phase === "won" ? t.win : t.loss,
    '<div class="panel"><h2>' +
      game.score +
      " <small>pt</small></h2><p>WAVE " +
      game.wave +
      ' / 10</p><div class="actions">' +
      btn("start", t.go, "primary") +
      shareResult() +
      btn("home", t.home) +
      btn("rank", t.rank) +
      "</div><p>" +
      t.casts +
      " " +
      game.casts +
      " · " +
      t.multi +
      " " +
      game.multi +
      " · " +
      t.best +
      " " +
      settings.best +
      "</p><h3>" +
      t.rank +
      ' · 30</h3><div id="receipt" role="status"></div><div id="top"></div></div>',
  );
  const status = $("receipt");
  status.dataset.run = runId;
  receipt.then((v) => {
    if (!status.isConnected || status.textContent) return;
    if (v === "pending") status.textContent = t.scorePending;
    if (v === "unavailable") status.textContent = t.wait;
  });
  void showRanking($("top"), 0, 30);
}
function shareResult() {
  const previous = screen;
  screen = "result";
  const a = share();
  screen = previous;
  return a;
}
let binding = null;
document.addEventListener("click", async (e) => {
  const button = e.target.closest("[data-do]");
  if (!button || button.disabled || busy) return;
  const [a, val] = button.dataset.do.split(":");
  const i = Number(val);
  audioUnlock();
  tone(400, 0.04);
  if (a === "home") {
    binding = null;
    notice = "";
    home();
  } else if (a === "lang")
    page(
      "lang",
      "language",
      '<div class="panel langs">' +
        locales.map((lc, j) => btn("locale:" + lc, nativeNames[j])).join("") +
        "</div>",
    );
  else if (a === "locale") {
    lang = val;
    settings.lang = lang;
    t = strings(lang);
    persist();
    home();
  } else if (a === "edit") edit();
  else if (a === "phrase" && screen === "edit") {
    ids = ids.includes(i) ? ids.filter((v) => v !== i) : [...ids, i];
    edit();
  } else if ((a === "up" || a === "down") && screen === "edit") {
    const j = i + (a === "up" ? -1 : 1);
    [ids[j], ids[i]] = [ids[i], ids[j]];
    edit();
  } else if (a === "confirm") book("confirm");
  else if (a === "seal" && screen === "confirm") {
    busy = true;
    button.disabled = true;
    try {
      record = await seal(ids);
      notice = "";
      tone(660, 0.25);
      tone(880, 0.35, 0.2);
      book("done");
    } catch {
      try {
        pending = await pendingContract();
        if (pending) ids = [...pending.ids];
      } catch {}
      notice = t.savefail;
      book("confirm");
    } finally {
      busy = false;
    }
  } else if (a === "book") book();
  else if (a === "start") await start();
  else if (a === "help")
    page(
      "help",
      t.help,
      '<article class="paper rules"><p>' +
        t.intro +
        "</p><p>" +
        t.vow +
        "</p><p>" +
        t.move +
        "</p><p>WAVE 5 / 10 · BOSS</p></article>",
    );
  else if (a === "settings") options();
  else if (a === "rank") rank(i || 0);
  else if (a === "key") {
    binding = i;
    button.textContent = "…";
  } else if (a === "export" && record) {
    const url = URL.createObjectURL(
        new Blob([JSON.stringify(record)], { type: "application/json" }),
      ),
      a = document.createElement("a");
    a.href = url;
    a.download = "mojisu-spellbook.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
  } else if (a === "resume") resume();
  else if (a === "next" && screen === "between") {
    nextWave(game);
    world.reset();
    resume();
  } else if (a === "retire?" && screen === "pause")
    modal(t.retire + "?", btn("resume", t.resume) + btn("retire", t.retire));
  else if (a === "retire" && screen === "pause") {
    game.phase = "retired";
    finish();
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "name") {
    settings.name = e.target.value;
    persist();
  }
});
document.addEventListener("change", async (e) => {
  if (e.target.dataset.setting) {
    const k = e.target.dataset.setting;
    settings[k] = k === "mute" ? !e.target.checked : e.target.checked;
    persist();
  }
  if (e.target.id === "import" && e.target.files?.length && !record && !busy) {
    busy = true;
    try {
      const f = e.target.files[0];
      if (f.size > 3000) throw Error();
      record = await restore(await f.text());
      notice = "";
      book("done");
    } catch (error) {
      notice = error.message === "occupied" ? t.occupied : t.savefail;
      options();
    } finally {
      busy = false;
    }
  }
});
$("pause").onclick = pause;
const pad = $("pad"),
  stick = $("stick");
pad.onpointerdown = (e) => {
  if (screen !== "battle" || stickId !== null) return;
  try {
    pad.setPointerCapture(e.pointerId);
  } catch {
    return;
  }
  stickId = e.pointerId;
  origin = [e.clientX, e.clientY];
  const r = pad.getBoundingClientRect();
  stick.style.left = e.clientX - r.left - stick.offsetWidth / 2 + "px";
  stick.style.top = e.clientY - r.top - stick.offsetHeight / 2 + "px";
  stick.style.bottom = "auto";
};
pad.onpointermove = (e) => {
  if (e.pointerId !== stickId) return;
  let x = e.clientX - origin[0],
    z = e.clientY - origin[1];
  const norm = Math.max(32, Math.hypot(x, z));
  axis = [x / norm, z / norm];
  stick.firstElementChild.style.transform =
    "translate(" + axis[0] * 23 + "px," + axis[1] * 23 + "px)";
};
for (const kind of ["pointerup", "pointercancel", "lostpointercapture"])
  pad.addEventListener(kind, (e) => {
    if (e.pointerId === stickId) resetInput();
  });
arena.oncontextmenu = (e) => e.preventDefault();
document.addEventListener("keydown", (e) => {
  if (e.isComposing || e.target.matches("input,select,textarea")) return;
  if (binding !== null && screen === "settings") {
    if (e.code === "Escape") {
      binding = null;
      options();
      return;
    }
    if (!/^Key[A-Z]$|^Digit[0-9]$/.test(e.code)) return;
    const keys = [...keymap()],
      existing = keys.indexOf(e.code);
    if (existing >= 0) keys[existing] = keys[binding];
    keys[binding] = e.code;
    settings.keys = keys;
    binding = null;
    persist();
    options();
    return;
  }
  if (screen === "battle" && e.code === "Escape") {
    pause();
    return;
  }
  if (
    screen === "battle" &&
    [...keymap(), "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"].includes(
      e.code,
    )
  ) {
    pressed.add(e.code);
    e.preventDefault();
  }
});
document.addEventListener("keyup", (e) => pressed.delete(e.code));
addEventListener("blur", () => {
  resetInput();
  pause();
});
addEventListener("orientationchange", () => {
  resetInput();
  pause();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    pause();
    sound?.suspend().catch(() => {});
  }
});
addEventListener("pageshow", async () => {
  if (screen === "home" || screen === "edit") {
    try {
      const saved = await readContract();
      if (saved && !record) {
        record = saved;
        home();
      }
    } catch {}
  }
});
try {
  record = await readContract();
  if (!record) pending = await pendingContract();
} catch {
  readFailed = true;
  notice = t.savefail;
}
void connect();
if (location.hash === "#ranking") rank();
else home();
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js").catch(() => {});
