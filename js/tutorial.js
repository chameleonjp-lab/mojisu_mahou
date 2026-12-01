// The target can be a control or a projected area of the 3D scene.
import { tutorialText } from "./tutorial-text.js";

export function createTutorial(onFreeze, onContinue, hasPreviousRun) {
  const storageKey = "mojisu-tutorial-v1";
  let seen = new Set();
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) seen = new Set(JSON.parse(saved));
    else if (hasPreviousRun) seen.add("complete");
  } catch {}
  const dialog = document.createElement("dialog");
  dialog.className = "tutorial";
  dialog.setAttribute("aria-labelledby", "guide-title");
  dialog.setAttribute("aria-describedby", "guide-message");
  dialog.innerHTML = '<div class="guide-ring" aria-hidden="true"></div><section class="guide-page"><h2 id="guide-title"></h2><p id="guide-message"></p><div class="guide-actions"><button type="button" class="skip-guide"></button><button type="button" class="read-guide" autofocus></button></div></section>';
  document.body.append(dialog);
  const ring = dialog.querySelector(".guide-ring"), page = dialog.querySelector(".guide-page");
  let current, previousFocus, contactAfterWave = false;
  function wants(key) {
    return !seen.has(key) && (!seen.has("complete") || (key === "contact" && contactAfterWave));
  }
  function remember(key) {
    seen.add(key);
    try { localStorage.setItem(storageKey, JSON.stringify([...seen])); } catch {}
  }
  function layout() {
    if (!current) return;
    const target = current.target();
    const r = target?.getBoundingClientRect?.() || target;
    if (!r) return;
    const { width, height } = dialog.getBoundingClientRect();
    const x = Math.max(4, Math.min(width - 16, r.left - 5)), y = Math.max(4, Math.min(height - 16, r.top - 5));
    const right = Math.min(width - 4, r.right + 5), bottom = Math.min(height - 4, r.bottom + 5);
    Object.assign(ring.style, {left:x+"px", top:y+"px", width:Math.max(12,right-x)+"px", height:Math.max(12,bottom-y)+"px"});
    page.dataset.placement = y > height - bottom ? "top" : "bottom";
    const sideSpace = Math.max(x, width - right);
    page.dataset.side = sideSpace >= 235 ? (x > width - right ? "left" : "right") : "center";
    page.style.setProperty("--guide-side-space", sideSpace + "px");
    page.style.setProperty("--guide-vertical-space", Math.max(y, height - bottom) + "px");
  }
  function close(skip) {
    if (!current) return;
    if (skip) contactAfterWave = false;
    remember(skip ? "complete" : current.key);
    current = null;
    dialog.close();
    document.documentElement.classList.remove("reading-guide");
    previousFocus?.focus({preventScroll:true});
    onContinue();
  }
  dialog.querySelector(".read-guide").onclick = () => close(false);
  dialog.querySelector(".skip-guide").onclick = () => close(true);
  dialog.addEventListener("cancel", e => { e.preventDefault(); close(false); });
  addEventListener("resize", layout);
  window.visualViewport?.addEventListener("resize", layout);
  document.fonts.ready.then(layout);
  return {
    get active() { return Boolean(current); },
    wants,
    finishWave() {
      contactAfterWave = wants("contact");
      if (!seen.has("complete")) remember("complete");
    },
    complete() {
      contactAfterWave = false;
      if (!seen.has("complete")) remember("complete");
    },
    show(key, target, lang) {
      if (!wants(key) || current) return false;
      const el = target();
      if (!el) return false;
      const words = tutorialText(lang);
      const [title, message] = words[key].split("|");
      dialog.querySelector("h2").textContent = title;
      dialog.querySelector("p").textContent = message;
      dialog.querySelector(".skip-guide").textContent = words.skip;
      dialog.querySelector(".read-guide").textContent = words.next;
      previousFocus = document.activeElement;
      el.scrollIntoView?.({block:"nearest", behavior:"instant"});
      current = {key, target};
      dialog.dataset.step = key;
      onFreeze();
      document.documentElement.classList.add("reading-guide");
      dialog.showModal();
      layout();
      return true;
    },
    layout,
  };
}
