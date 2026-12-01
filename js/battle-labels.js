// Each 500 ms cell shows its glyph at the start, giving the final glyph the
// same reading time as the first one before the page of the spell turns.
export function chantAt(book, charge) {
  let index = Math.min(book.length - 1, Math.floor(charge / 500));
  for (const [line, phrase] of book.lines.entries()) {
    const glyphs = Array.from(phrase);
    if (index < glyphs.length) return { line, text: glyphs.slice(0, index + 1).join("") };
    index -= glyphs.length;
  }
}

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export function createBattleLabels(arena) {
  const speech = arena.querySelector("#speech-layer"), hits = arena.querySelector("#hit-layer");
  const floats = [];
  let key = "", bubble = null, lastText = "", measuredWidth = 0, measuredHeight = 0, viewport = 0;
  function reset() {
    key = ""; bubble = null; lastText = ""; viewport = 0;
    speech.replaceChildren();
    hits.replaceChildren();
    floats.length = 0;
  }
  function render(g, world, dt) {
    const w = arena.clientWidth, h = arena.clientHeight;
    if (!w || !h) return;
    if (g.phase === "fight") {
      const { line, text } = chantAt(g.book, g.charge);
      const page = g.casts + "/" + line;
      if (page !== key) {
        key = page;
        bubble = document.createElement("span");
        bubble.className = "spell-speech";
        bubble.lang = "ja";
        speech.replaceChildren(bubble);
        lastText = "";
      }
      if (text !== lastText || viewport !== w) {
        bubble.textContent = text;
        measuredWidth = bubble.offsetWidth;
        measuredHeight = bubble.offsetHeight;
        lastText = text;
        viewport = w;
      }
      const head = world.project(g.player.x, 3.52, g.player.z);
      const x = clamp(head.x - measuredWidth * 0.32, 8, w - measuredWidth - 8);
      const y = clamp(head.y - measuredHeight - 12, 8, h - measuredHeight - 14);
      bubble.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
      bubble.style.setProperty("--tail", clamp(head.x - x, 12, measuredWidth - 12) + 'px');
    } else if (bubble) {
      bubble.hidden = true;
    }
    for (const ev of g.events) {
      if (ev.kind !== "damage" && ev.kind !== "hurt") continue;
      const incoming = ev.kind === "hurt", el = document.createElement("span");
      el.className = incoming ? "damage taken" : "damage dealt";
      el.textContent = (incoming ? "−" : "") + ev.amount;
      if (floats.length >= 24) floats.shift().el.remove();
      hits.append(el);
      floats.push({ el, x: ev.x, z: ev.z, y: incoming ? 1.15 : 1.65,
        dx: incoming ? -14 : 10, age: 0, width: el.offsetWidth + 6, height: el.offsetHeight + 4 });
    }
    const occupied = [];
    for (let i = 0; i < floats.length;) {
      const f = floats[i];
      f.age += dt;
      if (f.age >= 1.12) {
        f.el.remove(); floats.splice(i, 1); continue;
      }
      i++;
      const a = world.project(f.x, f.y, f.z);
      const x = clamp(a.x + f.dx, f.width/2, w-f.width/2);
      const originY = clamp(a.y - 28*f.age, f.height, h-3);
      let y = originY;
      // Test the painted rectangle, including digits and outline, for every
      // frame of a multi-hit. Spill downward if already at the top edge.
      for (let n=0; n <= occupied.length; n++) {
        const overlap = occupied.find(r => Math.abs(x-r.x) < (r.width+f.width)/2 &&
          y > r.y-r.height && y-f.height < r.y);
        if (!overlap) break;
        y = overlap.y - overlap.height >= f.height ? overlap.y - overlap.height :
          Math.min(h-3, originY + (n+1)*f.height);
      }
      occupied.push({ x, y, width: f.width, height: f.height });
      f.el.style.left = x + "px";
      f.el.style.top = y + "px";
      f.el.style.opacity = Math.min(1, (1.12 - f.age) / 0.30);
    }
  }
  return { render, reset };
}
