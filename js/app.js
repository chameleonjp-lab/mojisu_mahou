import {
  adventure,
  nextWave,
  phrases,
  spell,
  tick,
  waves,
  types,
} from "./battle.mjs";
import { createScore } from "./score.js";
import { createBattleLabels } from "./battle-labels.js";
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
const score = createScore();
score.muted(Boolean(settings.mute));
const battleLabels = createBattleLabels(arena);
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
  aftermath = 0,
  lastFrameEnd = 0,
  stickId = null,
  origin = [0, 0],
  axis = [0, 0],
  pressed = new Set();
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
function fightMusic() {
  score.scene(game.wave === 10 ? "final" : game.wave === 5 ? "boss" : "battle");
}
let menuStage = null, stageModule = null;
function showStage(mode) {
  const host = $("menu-stage");
  if (!host) return;
  stageModule ??= import("./menu-stage.js");
  stageModule.then(({createMenuStage}) => {
    if (!host.isConnected || screen !== mode) return;
    menuStage ??= createMenuStage();
    menuStage.mount(host, mode, settings);
  }).catch(() => { stageModule = null; });
}
function entering(page) {
  menuStage?.mount(null, null, settings);
  screen = page;
  score.scene(page === "result" ? "results" : "selection", page === "result");
  score.paused(false);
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
    '<span class="emblem">✧ SPELLWEAVER</span></header><div id="menu-stage" class="home-stage" aria-hidden="true"></div><section class="hero"><h1>' +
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
  showStage("home");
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
    '<span class="verse-text"><span lang="ja">' +
    phrases[id] + "</span>" +
    (lang === "ja"
      ? ""
      : '<small style="display:block">' + esc(meaning(lang, id)) + "</small>") +
    "</span>"
  );
}
const verseMarks = ["✹","☾","≋","ϟ","✧","✶","♩","☽","✷","✵","♬","✦"];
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
    '<span class="choice-seal" aria-hidden="true">' +
      (selected ? ids.indexOf(id) + 1 : verseMarks[id]) + "</span>" + verse(id) +
      ' <small class="letter-count" aria-label="' + phrases[id].length + ' ' + esc(t.chars) + '">' + phrases[id].length + (lang === "ja" ? "字" : "") + '</small>'  +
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
  const focusAction = screen === "edit" ? document.activeElement?.dataset.do : null;
  const focusInShelf = Boolean(document.activeElement?.closest(".shelf"));
  entering("edit");
  const sequence = ids.map((id, i) =>
    '<li><b class="order-no">' + (i + 1) + '</b>' + verse(id) +
    btn("up:" + i, "↑", "", i === 0 ? "disabled" : "") +
    btn("down:" + i, "↓", "", i === ids.length - 1 ? "disabled" : "") +
    btn("phrase:" + id, "×") + "</li>").join("");
  const count = ids.length + " / 6";
  app.innerHTML =
    '<section class="page scriptorium"><div class="frame">' +
    '<header class="grimoire-head">' + btn("home", "‹ " + t.back) +
    '<div id="menu-stage" class="book-stage" aria-hidden="true"></div><h2>' + t.choose + "</h2></header>" +
    '<article class="grimoire"><div class="leaf source-leaf"><div class="leaf-heading">' +
    '<h3>' + t.chantPhrases + '</h3>' +
    btn("view-chant", count + " ↓", "to-weave", 'aria-label="' + esc(t.chantOrder + " " + count) + '"') +
    '</div><div class="shelf">' +
    phrases.map((_, i) => phraseChoice(i, b?.length || 0)).join("") +
    '</div></div><section class="leaf bound-leaf" id="woven-chant" tabindex="-1"><div class="leaf-heading"><h3>' +
    t.chantOrder + '</h3><span class="folio-count">' + count + '</span></div>' +
    (sequence ? '<ol class="lines">' + sequence + '</ol>' : '<p class="blank-verse">' + t.chantHint + '</p>') +
    stats(b) + '<div class="preview"><span class="scale"><i style="--d:' +
    (b?.radius || 0) * 10 + 'px"></i></span><small>' + t.chars + ' · ' +
    (b?.length || 0) + ' / 60</small></div>' +
    btn("confirm", t.confirm, "primary", b ? "" : "disabled") +
    "</section></article></div></section>";
  if (focusAction) {
    const section = app.querySelector(focusInShelf ? ".shelf" : ".bound-leaf");
    section?.querySelector('[data-do="' + CSS.escape(focusAction) + '"]:enabled')?.focus({ preventScroll: true });
  }
  showStage("edit");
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
    battleLabels.reset();
    aftermath = 0;
    game = adventure(spell(record.ids));
    nextWave(game);
    run = beginRun(settings.name || "");
    screen = "battle";
    menuStage?.mount(null, null, settings);
    fightMusic();
    arena.hidden = false;
    app.hidden = true;
    overlay.hidden = true;
    resetInput();
    lastFrameEnd = last = 0;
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
  const frac = game.charge / game.book.interval;
  $("remaining").textContent =
    ((game.book.interval - game.charge) / 1000).toFixed(1) + " s";
  $("progress").style.width = frac * 100 + "%";
  const label = $("boss");
  if (game.wave !== 5 && game.wave !== 10) {
    if (label.hasChildNodes()) label.replaceChildren();
    return;
  }
  const type = game.wave === 5 ? "M" : "Z";
  const max = types[type][0], count = waves[game.wave - 1].length;
  const hp = game.enemies.reduce((sum, e) => sum + e.hp, (count - game.spawn) * max);
  if (!label.firstElementChild || label.dataset.wave !== String(game.wave)) {
    label.dataset.wave = String(game.wave);
    label.textContent = lang === "ja" ? (type === "M" ? "鐘の番人" : "蝕の司祭") : "BOSS";
    const bar = document.createElement("span");
    bar.className = "bossbar";
    bar.append(document.createElement("i"));
    label.append(bar);
  }
  label.querySelector("i").style.width = 100 * hp / (max * count) + "%";
}
function loop(ts) {
  if (screen !== "battle") return;
  const elapsed = last ? ts - last : 0;
  last = ts;
  if (lastFrameEnd && ts - lastFrameEnd > 2000) {
    pause();
    return;
  }
  const dt = Math.min(elapsed, 100) / 1000;
  const fighting = game.phase === "fight";
  const movement = fighting ? move() : [0, 0];
  if (fighting) debt += dt * 1000;
  while (debt >= 10 && game.phase === "fight") {
    tick(game, ...movement);
    debt -= 10;
  }
  for (const ev of game.events) score.event(ev, game.book);
  world.render(game, dt, movement, settings.low, settings.calm);
  battleLabels.render(game, world, dt);
  game.events.length = 0;
  hud();
  // Keep the fatal hit, its damage and sound on screen before showing a modal.
  if (game.phase !== "fight" && !fighting) aftermath += dt;
  lastFrameEnd = performance.now();
  if (aftermath >= 1.55) {
    if (game.phase === "between") {
      screen = "between";
      score.scene(null, true);
      score.cue("wave");
      modal("WAVE " + game.wave + " / 10 ✓", btn("next", t.next, "primary"));
    } else finish();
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
  score.paused(true);
  cancelAnimationFrame(frame);
  modal(t.pause, btn("resume", t.resume, "primary") + (game.phase === "fight" ? btn("retire?", t.retire) : ""));
}
function resume() {
  if (!["pause", "between"].includes(screen)) return;
  screen = "battle";
  overlay.hidden = true;
  resetInput();
  fightMusic();
  score.paused(false);
  lastFrameEnd = last = 0;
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
  score.unlock();
  score.cue("tap");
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
  } else if (a === "view-chant") {
    const order = $("woven-chant");
    order?.focus({ preventScroll: true });
    order?.scrollIntoView({ block: "start" });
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
      score.cue("seal");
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
    battleLabels.reset();
    aftermath = 0;
    debt = 0;
    resume();
  } else if (a === "retire?" && screen === "pause")
    modal(t.retire + "?", btn("resume", t.resume) + btn("retire", t.retire));
  else if (a === "retire" && screen === "pause") {
    if (game.phase !== "fight") return;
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
    if (k === "mute") {
      score.muted(settings.mute);
      if (!settings.mute) score.unlock();
    }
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
