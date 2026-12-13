import {
  adventure,
  castInterval,
  lightningBoltCount,
  nextWave,
  phrases,
  verseParts,
  spell,
  stepBattle,
  waves,
  referenceTime,
} from "./battle.mjs";
import { scoreHonor } from "./honors.js";
import { createScore } from "./score.js";
import { createBattleLabels } from "./battle-labels.js";
import { tutorialText } from "./tutorial-text.js";
import { helpText } from "./help-text.js";
import { createTutorial } from "./tutorial.js";
import { strings, detect, locales } from "./i18n.js";
import { meaning } from "./meanings.js";
import { createResultShare, resultShareCopy } from "./result-share.js";
import { beginRun, endRun, connect, rankings, canonical, rankingUrl } from "./lab.js";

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
const settingsKey = "mojisu-settings-v1";
const defaultKeys = ["KeyW", "KeyA", "KeyS", "KeyD"];
const validKey = code => typeof code === "string" && /^(Key[A-Z]|Digit[0-9])$/.test(code);
function readSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey));
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
    const valid = {};
    if (typeof saved.name === "string") valid.name = saved.name;
    if (locales.includes(saved.lang)) valid.lang = saved.lang;
    if (Number.isSafeInteger(saved.best) && saved.best >= 0) valid.best = saved.best;
    for (const flag of ["low", "mute", "calm"])
      if (typeof saved[flag] === "boolean") valid[flag] = saved[flag];
    if (Array.isArray(saved.keys) && saved.keys.length === 4 &&
        new Set(saved.keys).size === 4 && saved.keys.every(validKey)) valid.keys = saved.keys;
    return valid;
  } catch { return {}; }
}
const settings = readSettings();
const score = createScore();
const resultSharing = createResultShare();
score.muted(Boolean(settings.mute));
const battleLabels = createBattleLabels(arena);
let lang = locales.includes(settings.lang)
    ? settings.lang
    : detect(navigator.language),
  t = strings(lang);
let screen = "home",
  ids = [],
  busy = false,
  game = null,
  run = null,
  world = null,
  viewRequest = 0,
  notice = "";
let lastResult = null, hitTimeout = 0;
let guideDistance = 0;
const pendingLessons = new Map();
let last = 0,
  debt = 0,
  frame = 0,
  aftermath = 0,
  lastFrameEnd = 0,
  stickId = null,
  mouseTarget = null,
  origin = [0, 0],
  axis = [0, 0],
  pressed = new Set();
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
function persist(key) {
  try {
    const saved = readSettings();
    if (key === "best") settings.best = Math.max(saved.best ?? 0, settings.best);
    saved[key] = settings[key];
    localStorage.setItem(settingsKey, JSON.stringify(saved));
  } catch {}
}
addEventListener("storage", event => {
  if (event.key !== settingsKey || !event.newValue) return;
  const { best } = readSettings();
  if (best === undefined) return;
  if (settings.best > best) persist("best");
  else settings.best = best;
});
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
function resultSummary() {
  return {
    waveLine: `WAVE ${game.wave}/${waves.length} · ${t.spellLength.replace("{n}", game.book.length)}`,
    points: game.score.toLocaleString(lang),
    honor: scoreHonor(game.score, lang),
  };
}
function openShare() {
  if (screen === "result") return resultSharing.share();
  const intent = new URL("https://x.com/intent/tweet");
  intent.search = new URLSearchParams({ text: t.title + " · " + t.intro + " #文字数魔法", url: canonical });
  window.open(intent.href, "_blank", "noopener,noreferrer");
}
function rankingLink() {
  return '<a class="button" href="' + rankingUrl + '" target="_blank" rel="noopener noreferrer">' + t.rank + '</a>';
}
function fightMusic() {
  score.scene(game.wave === 10 ? "final" : game.wave === 5 ? "boss" : "battle");
}
let menuStage = null, stageModule = null;
function showStage(mode, outcome) {
  const host = $("menu-stage");
  if (!host) return;
  stageModule ??= import("./menu-stage.js");
  return stageModule.then(({createMenuStage}) => {
    if (!host.isConnected || screen !== mode) return;
    menuStage ??= createMenuStage();
    menuStage.mount(host, mode, settings, outcome);
    menuStage.freeze(tutorial.active);
    return menuStage;
  }).catch(() => { stageModule = null; });
}
const tutorial = createTutorial(() => {
  resetInput();
  menuStage?.freeze(true);
  if (screen === "battle") cancelAnimationFrame(frame);
  score.paused(true);
}, () => {
  menuStage?.freeze(false);
  score.paused(false);
  if (screen !== "battle") return;
  resetInput();
  lastFrameEnd = last = 0;
  if (document.hidden) pause();
  else frame = requestAnimationFrame(loop);
}, Number.isFinite(settings.best));
function guide(key, target) { return tutorial.show(key, target, lang); }
function groundTarget(x, z, radius, height = 0) {
  const center = world.project(x, .12, z), edge = world.project(x + radius, .12, z);
  const half = Math.max(24, Math.abs(center.x - edge.x));
  const bounds = $("world").getBoundingClientRect();
  return {left:bounds.left+center.x-half, right:bounds.left+center.x+half,
    top:bounds.top+Math.min(center.y-half*.65, world.project(x,height,z).y), bottom:bounds.top+center.y+half*.65};
}
function queueLesson(key, target) {
  if (tutorial.wants(key) && !pendingLessons.has(key)) pendingLessons.set(key, target);
}
function showPendingLesson() {
  for (const [key, target] of pendingLessons) {
    pendingLessons.delete(key);
    if (guide(key, target)) return true;
  }
  return false;
}
addEventListener("resize", () => {
  mouseTarget = null;
  if (tutorial.active && screen === "battle") {
    world.render(game, 0, [game.heading.x, game.heading.z], settings.low, settings.calm);
    battleLabels.render(game, world, 0);
    tutorial.layout();
  }
});
function burn(button, removing, bounds) {
  if (settings.low || settings.calm || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const flame = document.createElement("span");
  flame.className = "rune-fire" + (removing ? " unwinding" : "");
  flame.setAttribute("aria-hidden", "true");
  flame.append(document.createElement("i"));
  if (button) {
    button.querySelector(".rune-fire")?.remove();
    button.append(flame);
  } else {
    Object.assign(flame.style, {position:"fixed", inset:"auto", left:bounds.x+"px", top:(bounds.bottom-5)+"px",
      width:bounds.width+"px", height:"5px", zIndex:"5"});
    document.body.append(flame);
  }
  flame.addEventListener("animationend", () => flame.remove(), {once:true});
  // Also release a detached-row effect if motion preferences change mid-sweep.
  setTimeout(() => flame.remove(), 800);
}
function entering(page) {
  resultSharing.clear();
  menuStage?.mount(null, null, settings);
  screen = page;
  score.scene(page === "result" ? "results" : "selection", page === "result");
  score.paused(false);
  viewRequest++;
  busy = false;
  document.documentElement.lang = lang;
  document.documentElement.classList.toggle("soft-effects", Boolean(settings.low || settings.calm));
  app.hidden = false;
  arena.hidden = true;
  overlay.close();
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
    (lang === "ja" ? t.intro.replace("、", "、<wbr>") : t.intro) +
    '</p><div class="homeactions"><input id="name" maxlength="20" autocomplete="nickname" aria-label="' +
    t.name +
    '" placeholder="' +
    t.name +
    '" value="' +
    esc(settings.name || "") +
    '">' +
    btn("choose", t.choose, "primary") +
    '</div><div class="note" role="status">' +
    esc(notice) +
    '</div></section><nav class="foot">' +
    btn("share", t.share, "x-share") +
    btn("help", t.help) +
    btn("settings", t.settings) +
    rankingLink() +
    "</nav></div>";
  showStage("home");
}
function duration(ms) {
  const minutes = Math.floor(ms / 60000);
  return minutes + ":" + (ms % 60000 / 1000).toFixed(2).padStart(5, "0");
}
function stats(b) {
  return (
    '<div class="stats">' +
    [
      [t.chars, b?.length || 0],
      [t.first, b ? b.firstInterval / 1000 + " s" : "—"],
      [t.interval, b ? b.interval / 1000 + " s" : "—"],
      [t.power, b?.damage || "—"],
      [t.area, b ? b.length + " m²" : "—"],
      [t.reference, b ? duration(referenceTime(b)) : "—"],
    ]
      .map(([k, v]) => "<div><small>" + k + "</small><b>" + v + "</b></div>")
      .join("") +
    "</div>"
  );
}
function verse(id) {
  return (
    '<span class="verse-text"><span lang="ja">' +
    verseParts[id].map(part => '<span class="verse-part">' + part + "</span>").join("<wbr>") + "</span>" +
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
  const blocked = !selected && (total > 60 || ids.length >= 6);
  return btn(
    "phrase:" + id,
    '<span class="choice-seal" aria-hidden="true">' +
      (selected ? ids.indexOf(id) + 1 : verseMarks[id]) + "</span>" + verse(id) +
      ' <small class="letter-count" aria-label="' + phrases[id].length + ' ' + esc(t.chars) + '">' + phrases[id].length + (lang === "ja" ? "字" : "") + '</small>',
    selected ? "selected" : "",
    (blocked ? 'disabled aria-describedby="phrase-limit" ' : "") + 'aria-pressed="' + selected + '"',
  );
}
function edit(movedTo = null) {
  const b = ids.length ? spell(ids) : null,
    y = screen === "edit" ? scrollY : 0;
  const focusAction = screen === "edit" ? document.activeElement?.dataset.do : null;
  const focusInShelf = Boolean(document.activeElement?.closest(".shelf"));
  const updating = screen === "edit";
  if (!updating) entering("edit");
  const sequence = ids.map((id, i) =>
    '<li><b class="order-no">' + (i + 1) + '</b>' + verse(id) +
    btn("up:" + i, "↑", "", i === 0 ? "disabled" : "") +
    btn("down:" + i, "↓", "", i === ids.length - 1 ? "disabled" : "") +
    btn("phrase:" + id, "×") + "</li>").join("");
  const count = ids.length + " / 6";
  const length = b?.length || 0;
  const limit = ids.length === 6 ? t.fullBook :
    phrases.some((line, i) => !ids.includes(i) && length + line.length > 60) ? t.tooLong : "";
  const summary = [[t.chars, length], [t.interval, b ? b.interval / 1000 + " s" : "—"], [t.power, b?.damage || "—"]];
  const markup =
    '<section class="page scriptorium"><div class="frame"><div class="edit-scroll">' +
    '<header class="grimoire-head">' + btn("home", "‹ " + t.back) +
    '<div id="menu-stage" class="book-stage" aria-hidden="true"></div><h2>' + t.choose + "</h2></header>" +
    '<article class="grimoire"><div class="leaf source-leaf"><div class="leaf-heading">' +
    '<h3>' + t.chantPhrases + '</h3>' +
    btn("view-chant", count + " ↓", "to-weave", 'aria-label="' + esc(t.chantOrder + " " + count) + '"') +
    '</div><p class="tradeoff">' + t.tradeoff + '</p><p id="phrase-limit" role="status">' + limit + '</p><div class="shelf">' +
    phrases.map((_, i) => phraseChoice(i, length)).join("") +
    '</div></div><section class="leaf bound-leaf" id="woven-chant" tabindex="-1"><div class="leaf-heading"><h3>' +
    t.chantOrder + '</h3><span class="folio-count">' + count + '</span></div>' +
    (sequence ? '<ol class="lines">' + sequence + '</ol>' : '<p class="blank-verse">' + t.chantHint + '</p>') +
    stats(b) + (b ? '<div class="preview"><div class="scale" aria-hidden="true"><i class="scale-person"></i>' +
      '<i class="impact-disc" style="--d:' + (b.radius * 24) + 'px"></i></div><div><strong>' +
      t.bolts.replace("{n}", lightningBoltCount(length)) + '</strong><small>' + t.area + ' · ' + length + ' m²</small></div></div>' : '') +
    '</section></article></div><div class="weave-dock"><div class="dock-stats" aria-live="polite">' +
    summary.map(([label, value]) => '<span><small>' + label + '</small><b>' + value + '</b></span>').join("") +
    '</div>' + btn("confirm", t.accept, "primary", b ? "" : "disabled") + '</div></div></section>';
  if (updating) {
    const fragment = document.createElement("template");
    fragment.innerHTML = markup;
    const updated = fragment.content;
    const currentButtons = app.querySelectorAll(".shelf button");
    updated.querySelectorAll(".shelf button").forEach((next, i) => {
      const button = currentButtons[i];
      button.className = next.className;
      button.disabled = next.disabled;
      button.setAttribute("aria-pressed", next.getAttribute("aria-pressed"));
      const flame = button.querySelector(".rune-fire");
      button.replaceChildren(...Array.from(next.childNodes));
      if (next.disabled) button.setAttribute("aria-describedby", "phrase-limit");
      else button.removeAttribute("aria-describedby");
      if (flame) button.append(flame);
    });
    const boundScroll = $("woven-chant").scrollTop;
    const numbers = app.querySelectorAll(".dock-stats b");
    updated.querySelectorAll(".dock-stats b").forEach((n, i) => {
      if (n.textContent !== numbers[i].textContent) n.classList.add("stat-changed");
    });
    for (const selector of [".to-weave", "#phrase-limit", ".bound-leaf", ".weave-dock"])
      app.querySelector(selector).replaceWith(updated.querySelector(selector));
    $("woven-chant").scrollTop = boundScroll;
  } else app.innerHTML = markup;
  if (focusAction) {
    const section = app.querySelector(focusInShelf ? ".shelf" : ".bound-leaf");
    let action = focusAction;
    if (movedTo !== null && /^(up|down):/.test(action)) {
      const direction = movedTo === 0 ? "down" : movedTo === ids.length - 1 ? "up" : action.split(":")[0];
      action = direction + ":" + movedTo;
    }
    const selector = '[data-do="' + CSS.escape(action) + '"]:enabled';
    const target = section.querySelector(selector) || app.querySelector(".shelf " + selector);
    target?.focus({ preventScroll: true });
  }
  if (!updating) showStage("edit");
  window.scrollTo(0, y);
  if (!updating) guide("choose", () => app.querySelector(".shelf button:enabled"));
}
function book(mode) {
  const retry = mode === "retry-confirm";
  const final = mode === "confirm" || retry;
  const data = retry ? game.book.ids : ids;
  if (!data?.length) return home();
  const b = spell(data);
  const actions = {
    "retry-confirm": () => btn("start", t.go, "primary"),
    confirm: () => btn("seal", t.confirm, "primary") + btn("edit", t.back),
    done: () => btn("start", t.go, "primary", "disabled"),
  };
  page(
    mode,
    final ? t.confirm : t.done,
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
      (final ? "<p>" + t.vow + "</p>" : "") +
      '<div class="actions">' +
      actions[mode]() +
      '</div><p role="status">' +
      esc(notice) +
      "</p></article>",
    retry ? "result" : final ? "edit" : "home",
  );
  if (mode === "confirm") guide("confirm", () => app.querySelector(".stats"));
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
      "</div></div>",
  );
  if (!matchMedia("(pointer:fine)").matches) $("keys").hidden = true;
}
async function showRanking(container) {
  const seq = ++viewRequest;
  container.textContent = "…";
  try {
    const list = await rankings(0, 30);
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
  } catch {
    if (viewRequest === seq) container.textContent = t.wait;
  }
}
function refreshRanking() {
  if (screen === "result") void showRanking($("top"));
}
function updateReceipt() {
  const node = $("receipt");
  if (screen !== "result" || !node || !lastResult) return;
  const messages = { sent: "✓ " + t.score, pending: t.scorePending, unavailable: t.wait };
  node.textContent = messages[lastResult.status] ?? "";
}
addEventListener("mojisu-score-sent", event => {
  if (lastResult?.runId === event.detail) {
    lastResult.status = "sent";
    updateReceipt();
  }
  refreshRanking();
});
addEventListener("online", refreshRanking);
function resetInput() {
  pressed.clear();
  mouseTarget = null;
  axis = [0, 0];
  stickId = null;
  $("stick").removeAttribute("style");
  $("stick").firstElementChild.removeAttribute("style");
}
function move() {
  if (mouseTarget) {
    const dx = mouseTarget.x - game.player.x, dz = mouseTarget.z - game.player.z;
    const distance = Math.hypot(dx, dz);
    // One simulation step travels at most 0.04 units. Stop inside a small
    // arrival radius so the standing recovery and casting clock engage.
    if (distance < .06) return [0, 0];
    return [dx / distance, dz / distance];
  }
  const k = keymap(),
    has = (code, alternate) => pressed.has(code) || pressed.has(alternate);
  return [
    axis[0] + Number(has(k[3], "ArrowRight")) - Number(has(k[1], "ArrowLeft")),
    axis[1] + Number(has(k[2], "ArrowDown")) - Number(has(k[0], "ArrowUp")),
  ];
}
async function start() {
  if (!["done", "retry-confirm"].includes(screen) || busy) return;
  const selected = screen === "retry-confirm" ? game.book.ids : ids;
  const request = viewRequest;
  busy = true;
  try {
    if (!world) {
      const mod = await import("./world.js");
      if (request !== viewRequest) return;
      world = mod.makeWorld($("world"));
    }
    world.reset();
    battleLabels.reset();
    clearTimeout(hitTimeout);
    $("hit-edge").hidden = true;
    $("hpfill").parentElement.classList.remove("hit");
    aftermath = 0;
    $("wave-clear").hidden = true;
    game = adventure(spell(selected));
    pendingLessons.clear();
    guideDistance = 0;
    nextWave(game);
    run = null;
    screen = "battle";
    menuStage?.mount(null, null, settings);
    fightMusic();
    $("pause").setAttribute("aria-label", t.pause);
    arena.hidden = false;
    app.hidden = true;
    overlay.close();
    resetInput();
    lastFrameEnd = last = 0;
    debt = 0;
    cancelAnimationFrame(frame);
    if (document.hidden) pause();
    else frame = requestAnimationFrame(loop);
  } catch (err) {
    if (request !== viewRequest) return;
    console.error(err);
    notice =
      lang === "ja"
        ? "3D画面を開始できませんでした。WebGLを利用できるブラウザで開いてください。"
        : "3D rendering unavailable (WebGL).";
    home();
  } finally {
    if (request === viewRequest) busy = false;
  }
}
function hud() {
  $("wave").textContent = "WAVE " + game.wave + " / 10";
  $("hp-number").textContent = game.hp;
  $("enemy-count").textContent = t.enemies + " " + (waves[game.wave - 1].length - game.spawn + game.enemies.length);
  $("hpfill").style.width = game.hp + "%";
  const bar = $("hpfill").parentElement;
  bar.setAttribute("aria-valuenow", game.hp);
  bar.classList.toggle("critical", game.hp < 30 && game.hp > 0);
  const interval = castInterval(game);
  const frac = game.charge / interval;
  const ready = game.phase === "fight" && game.charge >= interval;
  $("remaining").textContent = ready ? t.ready : (Math.ceil((interval - game.charge) / 100) / 10).toFixed(1) + " s";
  $("clock").classList.toggle("ready", ready);
  $("speed").hidden = ready || game.phase !== "fight" || game.chantRate !== 2;
  $("progress").style.width = frac * 100 + "%";
  const label = $("boss");
  if (game.wave !== 5 && game.wave !== 10) {
    if (label.hasChildNodes()) label.replaceChildren();
    return;
  }
  const type = game.wave === 5 ? "M" : "Z";
  if (!label.hasChildNodes() || label.dataset.wave !== String(game.wave)) {
    label.dataset.wave = String(game.wave);
    label.textContent = lang === "ja" ? (type === "M" ? "鐘の番人" : "蝕の司祭") : "BOSS";
  }
}
function loop(ts) {
  if (screen !== "battle" || tutorial.active) return;
  if (!run && document.hidden) return pause();
  const elapsed = last ? ts - last : 0;
  last = ts;
  if (lastFrameEnd && ts - lastFrameEnd > 2000) {
    pause();
    return;
  }
  const dt = Math.min(elapsed, 100) / 1000;
  const fighting = game.phase === "fight";
  let movement = [game.heading.x, game.heading.z];
  if (run && fighting) debt += dt * 1000;
  const trackWalk = game.wave === 1 && tutorial.wants("clock");
  while (debt >= 10 && game.phase === "fight") {
    const { x, z } = game.player;
    movement = move();
    stepBattle(game, ...movement);
    if (trackWalk) guideDistance += Math.hypot(game.player.x - x, game.player.z - z);
    debt -= 10;
  }
  for (const ev of game.events) score.event(ev, game.book);
  if (!run) {
    const canvas = $("world");
    if (!canvas.clientWidth || !canvas.clientHeight) return pause();
  }
  try {
    world.render(game, dt, movement, settings.low, settings.calm);
    if (!run) {
      const canvas = $("world");
      const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
      if (!gl || gl.isContextLost()) return pause();
    }
    battleLabels.render(game, world, dt);
    hud();
  } catch (error) {
    if (run) throw error;
    console.error(error);
    return pause();
  }
  const cleared = game.phase === "between" || game.phase === "won";
  if (game.events.some(ev => ev.kind === "hurt")) {
    const edge = $("hit-edge"), bar = $("hpfill").parentElement;
    edge.hidden = false;
    clearTimeout(hitTimeout);
    hitTimeout = setTimeout(() => { edge.hidden = true; bar.classList.remove("hit"); }, 280);
    bar.classList.add("hit");
  }
  if (game.wave === 1 && game.phase === "fight") {
    queueLesson("move", () => $("stick").offsetWidth ? $("stick") : groundTarget(game.player.x, game.player.z, .8, 2));
    if (guideDistance >= 1.2) queueLesson("clock", () => $("clock"));
  }
  for (const ev of game.events) {
    if (ev.kind === "hurt" && ev.source === "contact") queueLesson("contact", () => $("health"));
    if (game.wave !== 1) continue;
    if (ev.kind === "cast") queueLesson("cast", () => groundTarget(ev.x, ev.z, Math.min(ev.r, 2), 4.5));
    if (ev.kind === "warn" && game.phase === "fight") queueLesson("danger", () => groundTarget(ev.x, ev.z, ev.r));
  }
  game.events.length = 0;
  if (showPendingLesson()) return;
  if (!run) {
    const rect = pad.getBoundingClientRect();
    const vp = window.visualViewport;
    const x = vp?.offsetLeft ?? 0, y = vp?.offsetTop ?? 0;
    const left = Math.max(rect.left, x), top = Math.max(rect.top, y);
    const right = Math.min(rect.right, x + (vp?.width ?? innerWidth));
    const bottom = Math.min(rect.bottom, y + (vp?.height ?? innerHeight));
    const canMove = (u, v) => pad.contains(document.elementFromPoint(left + (right - left) * u, top + (bottom - top) * v));
    if (document.hidden || right <= left || bottom <= top ||
        !(canMove(.5,.5) || canMove(.25,.25) || canMove(.75,.25) || canMove(.25,.75) || canMove(.75,.75))) return pause();
    run = beginRun(settings.name || "");
  }
  if (cleared && $("wave-clear").hidden) {
    score.scene(null, true);
    score.cue("wave");
    $("wave-clear").textContent = "✦  WAVE " + game.wave + "  CLEAR  ✦";
    $("wave-clear").hidden = false;
    if (game.wave === 1) tutorial.finishWave();
  }
  if (game.phase !== "fight" && !fighting) aftermath += dt;
  lastFrameEnd = performance.now();
  if (aftermath >= 1.55) {
    if (game.phase !== "between") return finish();
    nextWave(game);
    world.reset();
    battleLabels.reset();
    $("wave-clear").hidden = true;
    aftermath = debt = 0;
    fightMusic();
  }
  frame = requestAnimationFrame(loop);
}
function modal(title, actions) {
  resetInput();
  overlay.innerHTML =
    '<div class="panel"><h2 id="pause-title">' +
    title +
    '</h2><div class="actions">' +
    actions +
    "</div></div>";
  if (!overlay.open) overlay.showModal();
  overlay.querySelector('[data-do="resume"]').focus({preventScroll:true});
}
overlay.addEventListener("cancel", event => {
  event.preventDefault();
  resume();
});
function pause() {
  if (screen !== "battle" || tutorial.active) return;
  screen = "pause";
  score.paused(true);
  cancelAnimationFrame(frame);
  modal(t.pause, btn("resume", t.resume, "primary") + (!run ? btn("home", t.home) : game.phase === "fight" ? btn("retire?", t.retire) : ""));
}
function resume() {
  if (screen !== "pause") return;
  screen = "battle";
  overlay.close();
  resetInput();
  if (game.phase === "fight") fightMusic();
  score.paused(false);
  lastFrameEnd = last = 0;
  frame = requestAnimationFrame(loop);
}
function finish() {
  if (!run) return;
  tutorial.endRun();
  const runId = run.id;
  const receipt = endRun(
    run,
    game.score,
    game.wave,
    { won: "clear", lost: "game_over", retired: "retire" }[game.phase],
  );
  run = null;
  resetInput();
  const newBest = game.score > (settings.best || 0);
  settings.best = Math.max(settings.best || 0, game.score);
  persist("best");
  const record = {runId, status: "local", newBest};
  lastResult = record;
  receipt.then(status => {
    if (lastResult !== record || record.status === "sent") return;
    record.status = status;
    updateReceipt();
  });
  result();
}
function result() {
  const { waveLine, points, honor } = resultSummary();
  const {contact, attack} = game.damageTaken;
  const total = contact + attack;
  const contactPercent = total ? Math.round(contact * 100 / total) : 0;
  const resultTitle = game.phase === "won" ? t.win : game.phase === "lost" ? t.fallen : t.retreated;
  const tip = game.book.length >= 25 && game.phase === "lost" ? t.tipLong :
    contact > attack ? t.tipContact : t.tipFloor;
  const scoreRows = [[t.kills,game.points.kills],[t.wavePoints,game.points.waves],[t.clearPoints,game.points.clear],
    [t.timeBonus,game.points.time],[t.penalty,game.damagePenalty ? "−"+game.damagePenalty : "0"],
    [t.battleTime,duration(game.battleMs)],[t.casts,game.casts],[t.multi,game.multi],[t.best,settings.best ?? 0]];
  const damageRows = [[t.contact,contact+' HP · '+contactPercent+'%'],
    [t.attack,attack+' HP · '+(total ? 100-contactPercent : 0)+'%']];
  const scoreText = points + " pt";
  const copy = resultShareCopy(lang);
  const bestUpdated = lastResult?.newBest ? copy[5] : "";
  const post = [t.title,waveLine,scoreText,honor,resultTitle,bestUpdated,"#文字数魔法"].filter(Boolean).join("\n");
  const intent = new URL("https://x.com/intent/tweet");
  intent.search = new URLSearchParams({text:post,url:canonical});
  const rows = entries => '<dl class="result-rows">' + entries.map(([k,v]) =>
    '<div><dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd></div>').join("") + '</dl>';
  page(
    "result", t.title,
    '<div class="panel result-panel"><header><p class="result-wave">' + esc(waveLine) + '</p><div class="result-hero"><div class="result-summary">' +
      '<h2>' + points + ' <small>pt</small></h2><p class="result-honor">' + esc(honor) + '</p>' +
      '<p class="outcome">' + esc(resultTitle) + '</p>' +
      (bestUpdated ? '<p class="result-new-best">' + esc(bestUpdated) + '</p>' : '') +
      '</div><div id="menu-stage" class="result-stage" aria-hidden="true"></div></div><div class="actions">' +
      btn("retry", t.retry, "primary") + btn("choose", t.choose) + btn("share", t.share, "x-share", 'id="result-share" disabled aria-busy="true"') + btn("home", t.home) + rankingLink() +
      '</div><details id="result-share-actions" class="result-share-actions"><summary>' + esc(copy[0]) + '</summary>' +
      '<p id="result-share-hint" role="status"></p><div class="actions"><a id="result-share-save" class="button" download="mojisu-mahou-result.png" hidden>' +
      esc(copy[1]) + '</a><a class="button" href="' + esc(intent.href) + '" target="_blank" rel="noopener noreferrer">' + esc(copy[2]) +
      '</a></div></details></header><section><h3>' + t.score + '</h3>' + rows(scoreRows) +
      '</section><section><h3>' + t.healthLost + '</h3>' + rows(damageRows) +
      '<h3>' + t.chantOrder + '</h3><div class="result-chant">' + game.book.ids.map(id =>
        '<p>' + verse(id) + '</p>').join('') + '</div><p class="result-tip">' + tip + '</p></section><section class="result-ranking"><h3>' +
      t.rank + ' · 30</h3><div id="receipt" role="status"></div><div id="top"></div></section></div>',
  );
  const stage = showStage("result", game.phase);
  const portraitHost=$("menu-stage");
  const portrait = Promise.race([
    Promise.resolve(stage).then(stage=>portraitHost?.isConnected && screen==="result" ? (stage?.snapshot() ?? null) : null).catch(()=>null),
    new Promise(resolve=>setTimeout(()=>resolve(null),8000)),
  ]);
  resultSharing.prepare({
    lang,title:t.title,waveLine,score:scoreText,honor,outcome:resultTitle,bestUpdated,
    sections:[{title:t.score,rows:scoreRows},{title:t.healthLost,rows:damageRows}],
    chantTitle:t.chantOrder,
    chants:game.book.ids.map(id=>({japanese:verseParts[id].join(""),meaning:lang==="ja"?"":meaning(lang,id)})),
    tip,text:post,url:canonical,intent:intent.href,
    button:$("result-share"),downloadLink:$("result-share-save"),hint:$("result-share-hint"),details:$("result-share-actions"),
  },portrait);
  updateReceipt();
  void showRanking($("top"));
}
let binding = null;
document.addEventListener("click", async (e) => {
  const button = e.target.closest("[data-do]");
  if (!button || button.disabled || (busy && !["home", "result"].includes(button.dataset.do))) return;
  const [a, val] = button.dataset.do.split(":");
  const i = Number(val);
  score.cue("tap");
  if (a === "home") {
    binding = null;
    notice = "";
    home();
  } else if (a === "share") openShare();
  else if (a === "lang")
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
    persist("lang");
    home();
  } else if (a === "view-chant") {
    const order = $("woven-chant");
    order?.focus({ preventScroll: true });
    order?.scrollIntoView({ block: "start" });
  } else if (a === "retry" && screen === "result") book("retry-confirm");
  else if (a === "result" && screen === "retry-confirm") result();
  else if (a === "choose") {
    ids = [];
    notice = "";
    edit();
  } else if (a === "edit") edit();
  else if (a === "phrase" && screen === "edit") {
    const removing = ids.includes(i);
    const row = button.closest(".lines li");
    const rowBounds = row?.getBoundingClientRect();
    ids = removing ? ids.filter((v) => v !== i) : [...ids, i];
    edit();
    const choice = app.querySelector('.shelf [data-do="phrase:' + i + '"]');
    burn(choice, removing);
    if (rowBounds) burn(null, true, rowBounds);
  } else if ((a === "up" || a === "down") && screen === "edit") {
    const j = i + (a === "up" ? -1 : 1);
    [ids[j], ids[i]] = [ids[i], ids[j]];
    edit(j);
  } else if (a === "confirm") book("confirm");
  else if (a === "seal" && screen === "confirm") {
    notice = "";
    score.cue("seal");
    book("done");
  } else if (a === "start") await start();
  else if (a === "help")
    page(
      "help",
      t.help,
      ((h) => '<article class="paper rules"><h3>' + h.goalTitle + '</h3><p>' + h.goal +
        '</p><h3>' + h.stepsTitle + '</h3><ol>' + [h.step1, h.step2, h.step3].map(v => '<li>' + v + '</li>').join("") +
        '</ol><h3>' + h.controls + '</h3><p>' + tutorialText(lang).move.split("|")[1] +
        '</p><p>' + h.keys.replace("{settings}", t.settings) + '</p><h3>' + h.tipsTitle + '</h3><ul>' + [h.tip1, h.tip2].map(v => '<li>' + v + '</li>').join("") +
        '</ul><h3>' + h.enemies + '</h3><ul>' + [t.bird, t.fire, t.stone, t.bell].map(v => '<li>' + v + '</li>').join("") +
        '</ul><p>' + h.boss + '</p><h3>' + t.score + '</h3><p>' + h.score + '</p></article>')(helpText(lang)),
    );
  else if (a === "settings") options();
  else if (a === "key") {
    binding = i;
    button.textContent = "…";
  } else if (a === "resume") resume();
  else if (a === "retire?" && screen === "pause")
    modal(t.retire + "?", btn("resume", t.resume) + btn("retire", t.retire));
  else if (a === "retire" && screen === "pause") {
    if (!run || game.phase !== "fight") return;
    game.phase = "retired";
    finish();
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "name") {
    settings.name = e.target.value;
    persist("name");
  }
});
document.addEventListener("change", (e) => {
  if (e.target.dataset.setting) {
    const k = e.target.dataset.setting;
    settings[k] = k === "mute" ? !e.target.checked : e.target.checked;
    document.documentElement.classList.toggle("soft-effects", Boolean(settings.low || settings.calm));
    if (k === "mute") {
      score.muted(settings.mute);
      if (!settings.mute) score.unlock();
    }
    persist(k);
  }
});
$("pause").onclick = pause;
const pad = $("pad"),
  stick = $("stick");
pad.onpointerdown = (e) => {
  if (e.pointerType === "mouse" || !run || screen !== "battle" || tutorial.active || stickId !== null) return;
  mouseTarget = null;
  arena.dataset.pointer = "touch";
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
arena.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse" || !run || screen !== "battle" || tutorial.active || stickId !== null || pressed.size) return;
  if (arena.dataset.pointer !== "mouse") arena.dataset.pointer = "mouse";
  mouseTarget = event.target.closest("button") ? null : world.floorAt(event.clientX, event.clientY);
});
arena.addEventListener("pointerleave", () => { mouseTarget = null; });
arena.oncontextmenu = (e) => e.preventDefault();
document.addEventListener("keydown", (e) => {
  if (tutorial.active || e.isComposing || e.target.matches("input,select,textarea")) return;
  if (binding !== null && screen === "settings") {
    if (e.code === "Escape") {
      binding = null;
      options();
      return;
    }
    if (!validKey(e.code)) return;
    const keys = [...keymap()],
      existing = keys.indexOf(e.code);
    if (existing >= 0) keys[existing] = keys[binding];
    keys[binding] = e.code;
    settings.keys = keys;
    binding = null;
    persist("keys");
    options();
    return;
  }
  if (screen === "battle" && e.code === "Escape") {
    e.preventDefault();
    if (!e.repeat) pause();
    return;
  }
  if (
    // A key held after guide dismissal may precede the first frame. Only a started run consumes it.
    !document.hidden && screen === "battle" &&
    [...keymap(), "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"].includes(
      e.code,
    )
  ) {
    mouseTarget = null;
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
for (const event of ["pointerup", "click", "keydown"])
  document.addEventListener(event, score.unlock, { capture: true, passive: true });
if (location.hash === "#ranking") location.replace(rankingUrl);
else {
  home();
  score.unlock();
  void connect();
}
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js").catch(() => {});
