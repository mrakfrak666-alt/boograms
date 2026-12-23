/* The jar: drop gifts, two of a kind melt into the next one, from a donut to a black hole. */
(function (Boo) {
  "use strict";
  const { element, clamp } = Boo, { sin, cos, abs, min, max, PI, hypot, floor, sqrt } = Math;
  // Radius in units of the jar (100 wide), the gift inside and the glass around it.
  const LEVELS = [
    { r: 4.6, gift: ["donut", "strawberry"], glass: "#ff9cc2" }, { r: 6.1, gift: ["shroom", "fly"], glass: "#ff7a6b" }, { r: 7.8, gift: ["cactus", "classic"], glass: "#7fd67a" }, { r: 9.4, gift: ["boo", "marshmallow"], glass: "#b9a4ff" },
    { r: 11.4, gift: ["pumpkin", "classic"], glass: "#ffb04f" }, { r: 13.4, gift: ["storm", "aurora"], glass: "#5fd6d0" }, { r: 15.6, gift: ["planet", "peach"], glass: "#ff9f7f" }, { r: 17.8, gift: ["heart", "ruby"], glass: "#ff5f7f" },
    { r: 20.4, gift: ["crown", "imperial"], glass: "#ffd34a" }, { r: 23.2, gift: ["diamond", "sky"], glass: "#7fd0ff" }, { r: 26.5, gift: ["hole", "amber"], glass: "#8f6bff" },
  ];
  const WIDTH = 100, FLOOR = 158, LINE = 24, STEP = 1 / 240;

  class Jar {
    constructor(play) { this.play = play; this.song = "calm"; this.countdown = false; }
    async load() {
      const { play } = this;
      this.canvas = element('<canvas class="play-canvas"></canvas>'); play.field.append(this.canvas); this.ctx = this.canvas.getContext("2d");
      this.images = await Promise.all(LEVELS.map(({ gift }) => new Promise((resolve) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => resolve(null); image.src = Boo.giftImage(...gift); })));
      this.balls = LEVELS.map(() => null);
      const at = (event) => { const box = this.canvas.getBoundingClientRect(); return (event.clientX - box.left - this.left) / this.unit; };
      const { field } = play;
      field.addEventListener("pointerdown", (event) => { event.preventDefault(); Boo.sound.unlock(); if (event.target.closest("button")) return; this.aiming = event.pointerId; this.aim = at(event); try { field.setPointerCapture(event.pointerId); } catch { /* gone already */ } });
      field.addEventListener("pointermove", (event) => { if (this.aiming === event.pointerId || event.pointerType === "mouse") this.aim = at(event); });
      field.addEventListener("pointerup", (event) => { if (this.aiming !== event.pointerId) return; this.aiming = null; this.aim = at(event); this.drop(); }); field.addEventListener("pointercancel", () => { this.aiming = null; });
      field.addEventListener("touchstart", (event) => { if (!event.target.closest("button")) event.preventDefault(); }, { passive: false });
      this.shaker = element(`<button type="button" class="jar-shake">${Boo.icon("shake")}<b>2</b></button>`); this.shaker.addEventListener("click", () => this.shake()); play.host.append(this.shaker);
      this.onKey = (event) => { if (play.paused) return; if (event.code === "ArrowLeft") this.aim -= 4; else if (event.code === "ArrowRight") this.aim += 4; else if (event.code === "Space" && !event.repeat) this.drop(); else return; event.preventDefault(); }; window.addEventListener("keydown", this.onKey);
    }
    reset() { Object.assign(this, { items: [], bits: [], rings: [], aim: WIDTH / 2, x: WIDTH / 2, now: 0, next: this.pick(), wait: 0, points: 0, time: 0, rest: 0, dead: 0, shakes: 2, jolt: 0, top: 0, row: 0, rowAt: -9, highest: 0, sum: 0 }); this.now = this.pick(); this.play.side.innerHTML = `<div class="jar-next"><small>${Boo.t("jar.next")}</small><img alt=""></div>`; this.showNext(); this.drawShake(); }
    pick() { const roll = Math.random(); return roll < 0.32 ? 0 : roll < 0.60 ? 1 : roll < 0.80 ? 2 : roll < 0.93 ? 3 : 4; }
    showNext() { this.play.side.querySelector("img").src = Boo.giftImage(...LEVELS[this.next].gift); }
    drawShake() { this.shaker.disabled = !this.shakes || Boolean(this.dead); this.shaker.lastElementChild.textContent = this.shakes; }
    limit(x, level) { const r = LEVELS[level].r; return clamp(x, r + 0.4, WIDTH - r - 0.4); }
    drop() {
      if (this.wait > 0 || this.dead || !this.play.running) return;
      const x = this.limit(this.aim + (Math.random() - 0.5) * 0.3, this.now), { r } = LEVELS[this.now]; // never exactly the same place, or gifts would balance on top of each other
      this.items.push({ level: this.now, x, y: LINE - r - 3, px: x, py: LINE - r - 3.6, a: 0, w: 0, r, born: this.time, over: 0, pop: 1, fresh: true }); this.now = this.next; this.next = this.pick(); this.showNext(); this.wait = 0.52; Boo.sound.drop(); Boo.buzz(5);
    }
    /** Everything jumps: it frees what is stuck. */
    shake() { if (!this.shakes || this.dead || !this.play.running) return; this.shakes -= 1; this.jolt = 1; for (const item of this.items) { item.px = item.x + (Math.random() - 0.5) * 1.3; item.py = item.y + 0.7 + Math.random() * 0.7; } this.drawShake(); Boo.sound.boing(); Boo.buzz([30, 30, 30]); }

    /* Circles that push each other apart, 240 times a second. */
    solve() {
      const { items } = this, g = 330 * STEP * STEP, up = this.jolt ? -0.8 : -0.35; // nothing may be thrown out of the jar
      for (const item of items) { let vx = item.x - item.px, vy = item.y - item.py; const v = hypot(vx, vy); if (v > 1.4) { vx *= 1.4 / v; vy *= 1.4 / v; } if (vy < up) vy = up; item.px = item.x; item.py = item.y; item.x += vx * 0.9992; item.y += vy * 0.9992 + g; }
      for (let round = 0; round < 3; round += 1) {
        for (let i = 0; i < items.length; i += 1) {
          const a = items[i]; if (a.gone) continue;
          for (let k = i + 1; k < items.length; k += 1) {
            const b = items[k]; if (b.gone) continue; const dx = b.x - a.x, dy = b.y - a.y, need = a.r + b.r; if (abs(dx) > need || abs(dy) > need) continue; const d2 = dx * dx + dy * dy; if (d2 >= need * need || !d2) continue;
            if (a.level === b.level && a.level < LEVELS.length - 1 && this.time - a.born > 0.05 && this.time - b.born > 0.05) { this.merge(a, b); break; }
            const d = sqrt(d2), nx = dx / d, ny = dy / d, over = (need - d) * 0.5, ma = a.r * a.r, mb = b.r * b.r, share = mb / (ma + mb), push = over * 1.0;
            a.x -= nx * push * share * 2 * 0.5; a.y -= ny * push * share * 2 * 0.5; b.x += nx * push * (1 - share) * 2 * 0.5; b.y += ny * push * (1 - share) * 2 * 0.5; a.fresh = b.fresh = false;
            // Rubbing: neighbours slow each other down along the touching side and start to roll.
            const tx = -ny, ty = nx, slide = ((b.x - b.px) - (a.x - a.px)) * tx + ((b.y - b.py) - (a.y - a.py)) * ty, rub = slide * 0.045; a.px -= tx * rub * share; a.py -= ty * rub * share; b.px += tx * rub * (1 - share); b.py += ty * rub * (1 - share); a.w += (slide / a.r - a.w) * 0.02; b.w += (slide / b.r - b.w) * 0.02;
          }
        }
        for (const item of items) {
          if (item.x < item.r) { item.x = item.r; item.px += (item.x - item.px) * 0.6; } else if (item.x > WIDTH - item.r) { item.x = WIDTH - item.r; item.px += (item.x - item.px) * 0.6; }
          if (item.y > FLOOR - item.r) { item.y = FLOOR - item.r; item.py += (item.y - item.py) * 0.72; const vx = item.x - item.px; item.px += vx * 0.035; item.w += (vx / item.r - item.w) * 0.12; item.fresh = false; }
        }
      }
      for (const item of items) { item.a += item.w; item.w *= 0.998; }
      if (items.some((item) => item.gone)) this.items = items.filter((item) => !item.gone);
    }
    merge(a, b) {
      a.gone = b.gone = true; const level = a.level + 1, x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, vx = (a.x - a.px + b.x - b.px) / 2, vy = (a.y - a.py + b.y - b.py) / 2, { r, glass } = LEVELS[level];
      this.items.push({ level, x: clamp(x, r, WIDTH - r), y: min(y, FLOOR - r), px: x - vx * 0.4, py: y - vy * 0.4, a: (a.a + b.a) / 2, w: 0, r, born: this.time, over: 0, pop: 0 });
      this.row = this.time - this.rowAt < 0.9 ? this.row + 1 : 0; this.rowAt = this.time; const gain = floor(level * (level + 1) * (1 + min(this.row, 6) * 0.25)); this.points += gain; this.play.score(this.points, this.row > 1 ? `×${1 + min(this.row, 6) * 0.25}` : "");
      Boo.sound.merge(level); Boo.buzz(8 + level * 2); this.rings.push({ x, y, r, age: 0, tint: glass }); for (let i = 0; i < 8 + level * 2; i += 1) { const t = Math.random() * PI * 2, v = 20 + Math.random() * 50; this.bits.push({ x, y, vx: cos(t) * v, vy: sin(t) * v - 20, age: 0, life: 0.4 + Math.random() * 0.4, size: 0.8 + Math.random() * 1.6, tint: glass }); } this.bits.push({ x, y, vx: 0, vy: -16, age: 0, life: 0.9, text: `+${gain}`, size: 4 + level * 0.35, tint: "#fff" });
      if (level > this.highest) { this.highest = level; if (level >= 6) { this.play.shout(Boo.giftName(LEVELS[level].gift[0]), { tint: glass, size: 28 }); Boo.sound.power(); } if (level >= 7 && this.shakes < 3) { this.shakes += 1; this.drawShake(); } }
      if (level === LEVELS.length - 1) { Boo.sound.jackpot(); Boo.confetti(this.play.host, ["#ffd34a", "#8f6bff", "#6fe3ff", "#ff6fa8", "#fff"], 160); this.points += 500; this.play.score(this.points); }
    }
    frame(dt, running) {
      this.time += dt; this.rest += dt; this.jolt = max(0, this.jolt - dt * 2.4);
      if (running || this.dead) for (; this.rest >= STEP; this.rest -= STEP) this.solve(); else this.rest = 0;
      if (running) {
        this.wait -= dt; this.x += (this.limit(this.aim, this.now) - this.x) * (1 - Math.exp(-26 * dt)); let worst = 0;
        for (const item of this.items) { const high = item.y - item.r < LINE && !item.fresh && this.time - item.born > 0.7; item.over = high ? item.over + dt : max(0, item.over - dt * 2); worst = max(worst, item.over); }
        this.danger = worst; if (worst > 2.4) { this.dead = 0.001; this.drawShake(); Boo.sound.crash(); Boo.buzz([60, 40, 90]); this.play.end({ delay: 1700 }); }
      }
      if (this.dead) { this.dead += dt; const soon = this.items.filter((item) => !item.burst).sort((a, b) => a.y - b.y)[0]; if (soon && this.dead > (this.burstAt || 0)) { soon.burst = true; soon.gone = true; this.items = this.items.filter((item) => item !== soon); this.rings.push({ x: soon.x, y: soon.y, r: soon.r, age: 0, tint: LEVELS[soon.level].glass }); this.burstAt = this.dead + 0.05; Boo.sound.pop(); } } else this.burstAt = 0;
      this.draw(dt, running);
    }
    /** A gift inside a glass ball, drawn once for each size. */
    ball(level) {
      const size = Math.ceil(LEVELS[level].r * 2 * this.unit * this.ratio) + 6, known = this.balls[level]; if (known && known.width === size) return known;
      const canvas = document.createElement("canvas"), c = canvas.getContext("2d"), m = size / 2, r = m - 3, { glass } = LEVELS[level]; canvas.width = canvas.height = size;
      let fill = c.createRadialGradient(m - r * 0.3, m - r * 0.4, r * 0.1, m, m, r); fill.addColorStop(0, `${glass}66`); fill.addColorStop(0.65, `${glass}88`); fill.addColorStop(1, `${glass}ee`); c.beginPath(); c.arc(m, m, r, 0, 7); c.fillStyle = "rgba(255,255,255,.30)"; c.fill(); c.fillStyle = fill; c.fill();
      const image = this.images[level], k = r * 1.72; if (image) { c.save(); c.beginPath(); c.arc(m, m, r * 0.98, 0, 7); c.clip(); c.drawImage(image, m - k / 2, m - k / 2 + r * 0.02, k, k); c.restore(); }
      c.lineWidth = max(1.5, r * 0.05); c.strokeStyle = "rgba(255,255,255,.75)"; c.beginPath(); c.arc(m, m, r - c.lineWidth / 2, 0, 7); c.stroke();
      return this.balls[level] = canvas;
    }
    resize() {
      const { canvas } = this, w = canvas.clientWidth, h = canvas.clientHeight, ratio = min(2.5, window.devicePixelRatio || 1); if (this.w === w && this.h === h && this.ratio === ratio) return;
      Object.assign(this, { w, h, ratio }); canvas.width = w * ratio; canvas.height = h * ratio; const top = 92, bottom = 34; this.unit = min((w - 34) / WIDTH, (h - top - bottom) / (FLOOR + 2)); this.left = (w - WIDTH * this.unit) / 2; this.up = max(top - 6, h - bottom - (FLOOR + 2) * this.unit); this.balls = LEVELS.map(() => null); this.scene = null;
    }
    backdrop() {
      if (this.scene) return this.scene;
      const { w, h, ratio, unit: u, left, up } = this, canvas = document.createElement("canvas"), c = canvas.getContext("2d"); canvas.width = w * ratio; canvas.height = h * ratio; c.scale(ratio, ratio);
      const sky = c.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, "#ffb7d5"); sky.addColorStop(0.55, "#ffd9c2"); sky.addColorStop(1, "#ffefcf"); c.fillStyle = sky; c.fillRect(0, 0, w, h);
      c.fillStyle = "rgba(255,255,255,.28)"; for (let i = 0; i < 26; i += 1) { const x = ((i * 97) % 100) / 100 * w, y = ((i * 61) % 100) / 100 * h; c.beginPath(); c.arc(x, y, 3 + (i % 5) * 3, 0, 7); c.fill(); }
      c.fillStyle = "#e2a06e"; const table = up + (FLOOR + 1) * u; c.fillRect(0, table, w, h); c.fillStyle = "rgba(255,255,255,.35)"; c.fillRect(0, table, w, 3);
      // The jar: thick glass, a rim, light on the left side.
      const x0 = left - 7, x1 = left + WIDTH * u + 7, y0 = up + (LINE - 12) * u, y1 = up + FLOOR * u + 9, q = 26; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0, y1 - q); c.quadraticCurveTo(x0, y1, x0 + q, y1); c.lineTo(x1 - q, y1); c.quadraticCurveTo(x1, y1, x1, y1 - q); c.lineTo(x1, y0); const glass = c.createLinearGradient(x0, 0, x1, 0); glass.addColorStop(0, "rgba(255,255,255,.62)"); glass.addColorStop(0.12, "rgba(255,255,255,.30)"); glass.addColorStop(0.85, "rgba(255,255,255,.26)"); glass.addColorStop(1, "rgba(255,255,255,.55)"); c.fillStyle = glass; c.fill(); c.lineWidth = 5; c.strokeStyle = "rgba(255,255,255,.92)"; c.stroke();
      c.lineCap = "round"; c.lineWidth = 11; c.beginPath(); c.moveTo(x0 - 5, y0); c.lineTo(x0 + 9, y0); c.moveTo(x1 - 9, y0); c.lineTo(x1 + 5, y0); c.strokeStyle = "#fff"; c.stroke();
      return this.scene = canvas;
    }
    draw(dt, running) {
      this.resize(); const { ctx: c, unit: u, left, up, ratio } = this, X = (x) => left + x * u, Y = (y) => up + y * u, jolt = this.jolt * sin(this.time * 60) * 5;
      c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.backdrop(), jolt * ratio, 0); c.setTransform(ratio, 0, 0, ratio, jolt * ratio, 0);
      const danger = clamp((this.danger || 0) / 2.4, 0, 1); c.setLineDash([9, 8]); c.lineWidth = 2.5; c.strokeStyle = danger ? `rgba(240,40,70,${0.45 + 0.5 * abs(sin(this.time * 9))})` : "rgba(160,70,110,.28)"; c.beginPath(); c.moveTo(X(1), Y(LINE)); c.lineTo(X(WIDTH - 1), Y(LINE)); c.stroke(); c.setLineDash([]);
      if (running && !this.dead) { const { r } = LEVELS[this.now], show = clamp(1 - this.wait / 0.52, 0, 1), y = LINE - r - 3; if (this.wait <= 0) { const line = c.createLinearGradient(0, Y(y), 0, Y(FLOOR)); line.addColorStop(0, "rgba(255,255,255,.75)"); line.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = line; c.fillRect(X(this.x) - 1.5, Y(y), 3, (FLOOR - y) * u); } this.put(this.now, this.x, y, 0, show); }
      for (const item of this.items) { item.pop = min(1.0, item.pop + dt * 6); const t = item.pop, k = t < 1 ? 1 + sin(t * PI) * 0.16 - (1 - t) * 0.35 : 1; this.put(item.level, item.x, item.y, item.a, k); }
      for (const ring of this.rings) { ring.age += dt; const t = ring.age / 0.38; if (t >= 1) continue; c.globalAlpha = 1 - t; c.lineWidth = 5 * (1 - t) + 1; c.strokeStyle = ring.tint; c.beginPath(); c.arc(X(ring.x), Y(ring.y), ring.r * u * (0.8 + t * 0.7), 0, 7); c.stroke(); c.globalAlpha = 1; } this.rings = this.rings.filter((ring) => ring.age < 0.38);
      for (const bit of this.bits) { bit.age += dt; bit.x += bit.vx * dt; bit.y += bit.vy * dt; const left_ = 1 - bit.age / bit.life; if (left_ <= 0) continue; c.globalAlpha = min(1, left_ * 2); if (bit.text) { c.font = `800 ${bit.size * u}px -apple-system, system-ui, sans-serif`; c.textAlign = "center"; c.lineWidth = 4; c.strokeStyle = "rgba(120,40,90,.55)"; c.strokeText(bit.text, X(bit.x), Y(bit.y)); c.fillStyle = "#fff"; c.fillText(bit.text, X(bit.x), Y(bit.y)); } else { bit.vy += 160 * dt; c.fillStyle = bit.tint; c.beginPath(); c.arc(X(bit.x), Y(bit.y), bit.size * u * left_, 0, 7); c.fill(); } c.globalAlpha = 1; } this.bits = this.bits.filter((bit) => bit.age < bit.life);
      this.row_();
    }
    put(level, x, y, angle, scale) { const { ctx: c, unit: u, left, up, ratio } = this, image = this.ball(level), size = image.width / ratio * scale, px = left + x * u, py = up + y * u, r = LEVELS[level].r * u * scale; c.save(); c.translate(px, py); c.rotate(angle); c.drawImage(image, -size / 2, -size / 2, size, size); c.restore(); c.fillStyle = "rgba(255,255,255,.62)"; c.beginPath(); c.ellipse(px - r * 0.40, py - r * 0.58, r * 0.24, r * 0.13, -0.6, 0, 7); c.fill(); }
    /** The chain of gifts at the foot of the jar. */
    row_() { const { ctx: c, w, h } = this, size = min(24, (w - 40) / LEVELS.length), x0 = w / 2 - size * LEVELS.length / 2; LEVELS.forEach((_, i) => { const image = this.images[i]; if (!image) return; c.globalAlpha = i <= max(this.highest, 4) ? 1 : 0.35; c.drawImage(image, x0 + i * size, h - 30, size, size); }); c.globalAlpha = 1; }
    destroy() { window.removeEventListener("keydown", this.onKey); }
  }
  Boo.GAMES.jar = Jar;
})(window.Boo = window.Boo || {});
