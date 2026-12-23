/* Three in a row, against the clock: four in a row make a rocket, a corner makes a bomb, five make a black hole. */
(function (Boo) {
  "use strict";
  const { element, clamp } = Boo, { sin, cos, abs, min, max, PI, floor } = Math;
  const COLS = 7, ROWS = 9, TIME = 75, MOST = 110;
  const KINDS = [{ gift: ["heart", "ruby"], pad: "#ff6478" }, { gift: ["cactus", "classic"], pad: "#6fd07a" }, { gift: ["planet", "ocean"], pad: "#58b8ff" }, { gift: ["crown", "imperial"], pad: "#ffc93d" }, { gift: ["donut", "strawberry"], pad: "#ff9dcb" }, { gift: ["boo", "blueberry"], pad: "#a78bff" }];
  const HOLE = ["hole", "rainbow"];

  class Match {
    constructor(play) { this.play = play; this.song = "calm"; }
    async load() {
      const { play } = this;
      this.canvas = element('<canvas class="play-canvas"></canvas>'); play.field.append(this.canvas); this.ctx = this.canvas.getContext("2d");
      const open = (gift) => new Promise((resolve) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => resolve(null); image.src = Boo.giftImage(...gift); });
      [this.hole, ...this.images] = await Promise.all([HOLE, ...KINDS.map(({ gift }) => gift)].map(open));
      const { field } = play, cell = (event) => { const box = this.canvas.getBoundingClientRect(); return [(event.clientX - box.left - this.left) / this.size, (event.clientY - box.top - this.up) / this.size]; };
      let from = null;
      field.addEventListener("pointerdown", (event) => { event.preventDefault(); Boo.sound.unlock(); const [x, y] = cell(event), c = floor(x), r = floor(y); if (c < 0 || r < 0 || c >= COLS || r >= ROWS) { this.held = null; return; } from = { x, y, c, r, id: event.pointerId }; const held = this.held; if (held && abs(held.c - c) + abs(held.r - r) === 1) { from = null; this.held = null; this.swap(held.r, held.c, r, c); } else this.held = { r, c }; try { field.setPointerCapture(event.pointerId); } catch { /* gone already */ } });
      field.addEventListener("pointermove", (event) => { if (!from || from.id !== event.pointerId) return; const [x, y] = cell(event), dx = x - from.x, dy = y - from.y; if (max(abs(dx), abs(dy)) < 0.38) return; const c = from.c + (abs(dx) > abs(dy) ? Math.sign(dx) : 0), r = from.r + (abs(dx) > abs(dy) ? 0 : Math.sign(dy)); this.held = null; this.swap(from.r, from.c, r, c); from = null; });
      field.addEventListener("pointerup", () => { from = null; }); field.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false });
    }
    token(kind, r, c, from = r) { return { kind, special: null, r, c, x: c, y: from, vy: 0, pop: 1, gone: 0 }; }
    reset() {
      Object.assign(this, { left_: TIME, total: TIME, points: 0, phase: "fall", timer: 0, chain: 0, bits: [], beams: [], rings: [], texts: [], held: null, idle: 0, hint: null, time: 0, over: false, shake: 0, told: 99 }); this.play.side.innerHTML = '<div class="match-time"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5"/><circle class="part" cx="18" cy="18" r="15.5" pathLength="100"/></svg><b></b></div>'; this.fill(); this.drawTime();
    }
    /** A fresh board without ready rows, but with a move to make. */
    fill() { do { this.grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null)); for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) { let kind; do kind = floor(Math.random() * KINDS.length); while ((c > 1 && this.kind(r, c - 1) === kind && this.kind(r, c - 2) === kind) || (r > 1 && this.kind(r - 1, c) === kind && this.kind(r - 2, c) === kind)); this.grid[r][c] = this.token(kind, r, c, r - ROWS - 1 - Math.random() * 0.5 - c * 0.08); } } while (!this.anyMove()); this.phase = "fall"; }
    kind(r, c) { const item = this.grid[r]?.[c]; return item && item.special !== "hole" ? item.kind : -1; }
    start() { this.idle = 0; }

    /* ---- rules ---- */
    runs() {
      const found = [], look = (r, c, dr, dc) => { const kind = this.kind(r, c); if (kind < 0 || this.kind(r - dr, c - dc) === kind) return; const cells = []; while (this.kind(r, c) === kind) { cells.push([r, c]); r += dr; c += dc; } if (cells.length > 2) found.push({ kind, cells, flat: Boolean(dc) }); };
      for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) { look(r, c, 0, 1); look(r, c, 1, 0); }
      const groups = []; // rows that cross are one figure
      for (const run of found) { const at = groups.filter((group) => group.kind === run.kind && group.cells.some(([r, c]) => run.cells.some(([u, v]) => u === r && v === c))), all = [run, ...at.flatMap((group) => group.runs)]; for (const old of at) groups.splice(groups.indexOf(old), 1); groups.push({ kind: run.kind, runs: all, cells: [...new Map(all.flatMap((item) => item.cells).map((cell) => [cell.join(), cell])).values()] }); }
      return groups;
    }
    swapCells(a, b, c, d) { const { grid } = this, p = grid[a][b], q = grid[c][d]; grid[a][b] = q; grid[c][d] = p; if (p) { p.r = c; p.c = d; } if (q) { q.r = a; q.c = b; } }
    anyMove() {
      for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const u = r + dr, v = c + dc; if (u >= ROWS || v >= COLS) continue; const a = this.grid[r][c], b = this.grid[u][v]; if (!a || !b) continue; if (a.special === "hole" || b.special === "hole" || (a.special && b.special)) return [r, c, u, v];
        this.swapCells(r, c, u, v); const good = this.lined(r, c) || this.lined(u, v); this.swapCells(r, c, u, v); if (good) return [r, c, u, v];
      }
      return null;
    }
    lined(r, c) { const kind = this.kind(r, c); if (kind < 0) return false; const count = (dr, dc) => { let n = 0; while (this.kind(r + dr * (n + 1), c + dc * (n + 1)) === kind) n += 1; return n; }; return count(0, 1) + count(0, -1) > 1 || count(1, 0) + count(-1, 0) > 1; }
    swap(r, c, u, v) {
      if (this.phase !== "idle" || !this.play.running || this.over || u < 0 || v < 0 || u >= ROWS || v >= COLS || !this.grid[r][c] || !this.grid[u][v]) return;
      this.swapCells(r, c, u, v); this.phase = "swap"; this.timer = 0.17; this.move = [r, c, u, v]; this.back = false; this.hint = null; this.idle = 0; Boo.sound.swish();
    }
    afterSwap() {
      const [r, c, u, v] = this.move, a = this.grid[r][c], b = this.grid[u][v]; this.chain = 0;
      if (this.back) { this.phase = "idle"; return; }
      if (a.special === "hole" || b.special === "hole") { const hole = a.special === "hole" ? a : b, other = hole === a ? b : a, kind = other.special === "hole" ? null : other.kind, all = this.grid.flat().filter((item) => item && (kind === null || item.kind === kind || item === hole)); if (other.special && other.special !== "hole") for (const item of all) if (item !== hole && !item.special) item.special = Math.random() < 0.5 ? "row" : "column"; hole.spent = true; this.rings.push({ x: hole.c, y: hole.r, age: 0, size: 5, tint: "#b98bff" }); for (const item of all) if (item !== hole) this.beams.push({ from: [hole.c, hole.r], to: [item.c, item.r], age: 0, tint: KINDS[item.kind].pad }); this.clear(all, []); return; }
      if (a.special && b.special) { this.clear([a, b], []); return; }
      if (!this.resolve(this.move)) { this.swapCells(...this.move); this.back = true; this.phase = "swap"; this.timer = 0.17; Boo.sound.thud(); }
    }
    /** Find rows and clear them; false when there are none. */
    resolve(move = null) {
      const groups = this.runs(); if (!groups.length) return false;
      const born = [];
      for (const group of groups) {
        const long = max(...group.runs.map((run) => run.cells.length)), cross = group.runs.some((run) => run.flat) && group.runs.some((run) => !run.flat), special = long > 4 ? "hole" : cross ? "bomb" : long === 4 ? group.runs[0].flat ? "row" : "column" : null; if (!special) continue;
        const spot = (move && group.cells.find(([r, c]) => (r === move[0] && c === move[1]) || (r === move[2] && c === move[3]))) || group.cells[floor(group.cells.length / 2)]; born.push({ r: spot[0], c: spot[1], kind: group.kind, special });
      }
      this.clear(groups.flatMap((group) => group.cells.map(([r, c]) => this.grid[r][c])), born); return true;
    }
    clear(list, born) {
      const all = new Set(), waiting = [...list], { grid } = this;
      while (waiting.length) {
        const item = waiting.pop(); if (!item || all.has(item)) continue; all.add(item); if (item.spent) continue;
        const add = (r, c) => { const next = grid[r]?.[c]; if (next) waiting.push(next); };
        if (item.special === "row") { for (let c = 0; c < COLS; c += 1) add(item.r, c); this.beams.push({ from: [-0.6, item.r], to: [COLS - 0.4, item.r], age: 0, tint: "#fff", wide: true }); this.loud = "whoosh"; }
        if (item.special === "column") { for (let r = 0; r < ROWS; r += 1) add(r, item.c); this.beams.push({ from: [item.c, -0.6], to: [item.c, ROWS - 0.4], age: 0, tint: "#fff", wide: true }); this.loud = "whoosh"; }
        if (item.special === "bomb") { for (let r = -2; r < 3; r += 1) for (let c = -2; c < 3; c += 1) if (abs(r) + abs(c) < 4) add(item.r + r, item.c + c); this.rings.push({ x: item.c, y: item.r, age: 0, size: 3, tint: "#ffd34a" }); this.shake = 1; this.loud = "crash"; }
        if (item.special === "hole") { const kind = floor(Math.random() * KINDS.length); for (const other of grid.flat()) if (other?.kind === kind && other.special !== "hole") { waiting.push(other); this.beams.push({ from: [item.c, item.r], to: [other.c, other.r], age: 0, tint: KINDS[kind].pad }); } this.loud = "power"; }
      }
      const times = 1 + this.chain * 0.5, gain = Math.round(all.size * 10 * times) + born.length * 40; this.points += gain; this.play.score(this.points, this.chain ? `×${times}` : "");
      const middle = [...all].reduce((sum, item) => [sum[0] + item.c / all.size, sum[1] + item.r / all.size], [0, 0]); this.texts.push({ x: middle[0], y: middle[1], text: `+${gain}`, age: 0, size: 0.34 + min(0.5, all.size * 0.02) });
      for (const item of all) { item.gone = 0.0001; for (let i = 0; i < (all.size > 14 ? 3 : 6); i += 1) { const a = Math.random() * PI * 2, v = 1.5 + Math.random() * 4; this.bits.push({ x: item.c, y: item.r, vx: cos(a) * v, vy: sin(a) * v - 1, age: 0, life: 0.35 + Math.random() * 0.4, size: 0.05 + Math.random() * 0.09, tint: item.special === "hole" ? "#b98bff" : KINDS[item.kind].pad }); } }
      this.born = born; this.phase = "clear"; this.timer = 0.21; Boo.sound.merge(min(10, this.chain * 2 + floor(all.size / 4))); if (this.loud) { Boo.sound[this.loud](); this.loud = null; } Boo.buzz(min(40, 6 + all.size * 2));
      if (born.length && this.total < MOST) { const more = min(born.length * 2, MOST - this.total); this.left_ += more; this.total += more; this.play.shout(`+${more} ${Boo.t("unit.second")}`, { tint: "#fff", size: 22, y: 0.13 }); }
      if (this.chain === 2 || this.chain === 4) this.play.shout(Boo.t(this.chain === 2 ? "match.good" : "match.great"), { tint: "#fff36b", size: 32, y: 0.4 });
    }
    collapse() {
      const { grid } = this;
      for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) if (grid[r][c]?.gone) grid[r][c] = null;
      for (const { r, c, kind, special } of this.born) { const item = this.token(kind, r, c); item.special = special; item.pop = 0; grid[r][c] = item; } this.born = [];
      for (let c = 0; c < COLS; c += 1) {
        let to = ROWS - 1; for (let r = ROWS - 1; r >= 0; r -= 1) if (grid[r][c]) { if (r !== to) { grid[to][c] = grid[r][c]; grid[r][c] = null; grid[to][c].r = to; } to -= 1; }
        for (let r = to, up = 1; r >= 0; r -= 1, up += 1) grid[r][c] = this.token(floor(Math.random() * KINDS.length), r, c, -up - 0.25);
      }
      this.phase = "fall";
    }
    settle() { // everything has landed
      if (this.over) { this.last(); return; }
      this.chain += 1; if (this.resolve()) return;
      this.phase = "idle"; this.idle = 0; if (!this.anyMove()) { this.play.shout(Boo.t("match.mix"), { size: 26, y: 0.45 }); Boo.sound.whoosh(); this.fill(); }
    }
    /** The clock has stopped: what is left of the rockets and bombs goes off. */
    last() { const left = this.grid.flat().filter((item) => item?.special); if (this.resolve()) return; if (left.length) { this.chain += 1; this.clear([left[0]], []); return; } if (!this.ended) { this.ended = true; this.phase = "end"; this.play.end({ delay: 700 }); } }

    /* ---- a moment ---- */
    drawTime() { const now = max(0, Math.ceil(this.left_)), box = this.play.side; if (now === this.told) return; this.told = now; box.querySelector("b").textContent = now; box.querySelector(".part").style.strokeDasharray = `${clamp(this.left_ / TIME, 0, 1) * 100} 100`; box.firstElementChild.classList.toggle("few", now <= 10); if (now <= 5 && now && this.play.running) Boo.sound.tock(); }
    frame(dt, running) {
      this.time += dt; this.shake = max(0, this.shake - dt * 2.5); this.resize();
      if (running && !this.over) { this.left_ -= dt; this.drawTime(); if (this.left_ <= 0) { this.over = true; this.ended = false; this.held = null; Boo.sound.tock(true); this.play.shout(Boo.t("match.time"), { tint: "#fff36b", size: 38, y: 0.42 }); if (this.phase === "idle") { this.phase = "wait"; this.timer = 0.5; } } }
      let moving = false;
      for (const item of this.grid.flat()) {
        if (!item) continue; item.pop = min(1, item.pop + dt * 5); if (item.gone) item.gone += dt; const dx = item.c - item.x; item.x += abs(dx) < dt * 7 ? dx : Math.sign(dx) * dt * 7;
        if (this.phase === "swap") { const dy = item.r - item.y; item.y += abs(dy) < dt * 7 ? dy : Math.sign(dy) * dt * 7; } else if (item.y < item.r) { item.vy += 46 * dt; item.y += item.vy * dt; if (item.y >= item.r) { item.y = item.r; if (item.vy > 7) { item.squash = 1; this.landed = true; } item.vy = 0; } else moving = true; }
        item.squash = max(0, (item.squash || 0) - dt * 5);
      }
      if (this.landed) { this.landed = false; if (this.time - (this.landAt || 0) > 0.07) { this.landAt = this.time; Boo.sound.tick?.(0.8); } }
      this.timer -= dt;
      if (this.phase === "swap" && this.timer <= 0) this.afterSwap(); else if (this.phase === "clear" && this.timer <= 0) this.collapse(); else if (this.phase === "fall" && !moving) { if (running || this.over) this.settle(); else this.phase = "idle"; } else if (this.phase === "wait" && this.timer <= 0) this.last();
      if (this.phase === "idle" && running) { this.idle += dt; if (this.idle > 4.5 && !this.hint) this.hint = this.anyMove(); }
      this.draw(dt);
    }
    resize() {
      const { canvas } = this, w = canvas.clientWidth, h = canvas.clientHeight, ratio = min(2.5, window.devicePixelRatio || 1); if (this.w === w && this.h === h && this.ratio === ratio) return;
      Object.assign(this, { w, h, ratio }); canvas.width = w * ratio; canvas.height = h * ratio; this.size = floor(min((w - 20) / COLS, (h - 130) / ROWS, 78)); this.left = (w - this.size * COLS) / 2; this.up = max(94, (h - this.size * ROWS) / 2 + 26); this.pads = null; this.scene = null;
    }
    pad(kind, special) {
      this.pads ||= new Map(); const key = `${kind}${special || ""}`, known = this.pads.get(key); if (known) return known;
      const size = Math.ceil(this.size * this.ratio), canvas = document.createElement("canvas"), c = canvas.getContext("2d"), pad = KINDS[kind].pad, e = size * 0.05, b = size - e * 2, round = size * 0.28; canvas.width = canvas.height = size;
      const shape = (x, y, w, r) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, w, r); else c.rect(x, y, w, w); };
      if (special === "hole") { if (this.hole) c.drawImage(this.hole, -size * 0.04, -size * 0.04, size * 1.08, size * 1.08); this.pads.set(key, canvas); return canvas; }
      const fill = c.createLinearGradient(0, e, 0, size - e); fill.addColorStop(0, Boo.shade(pad, 0.34)); fill.addColorStop(1, Boo.shade(pad, -0.06)); shape(e, e + size * 0.02, b, round); c.fillStyle = Boo.shade(pad, -0.34); c.fill(); shape(e, e, b - size * 0.03, round); c.fillStyle = fill; c.fill(); c.lineWidth = max(1, size * 0.022); c.strokeStyle = "rgba(255,255,255,.6)"; c.stroke();
      const image = this.images[kind], k = size * 0.88; if (image) c.drawImage(image, (size - k) / 2 - size * 0.012, (size - k) / 2 - size * 0.012, k, k);
      if (special) { c.lineCap = c.lineJoin = "round"; c.lineWidth = size * 0.07; c.strokeStyle = "#fff"; c.shadowColor = "rgba(60,20,90,.8)"; c.shadowBlur = size * 0.08; const m = size / 2 - size * 0.012, a = size * 0.36, q = size * 0.09; const arrow = (dx, dy) => { const x = m + dx * a, y = m + dy * a; c.beginPath(); c.moveTo(x - dx * q - dy * q, y - dy * q - dx * q); c.lineTo(x, y); c.lineTo(x - dx * q + dy * q, y - dy * q + dx * q); c.stroke(); }; if (special === "row") { arrow(1, 0); arrow(-1, 0); } else if (special === "column") { arrow(0, 1); arrow(0, -1); } else { c.beginPath(); c.arc(m, m, size * 0.37, 0, 7); c.setLineDash([size * 0.13, size * 0.13]); c.stroke(); c.setLineDash([]); } }
      this.pads.set(key, canvas); return canvas;
    }
    backdrop() {
      if (this.scene) return this.scene; const { w, h, ratio, size: s, left, up } = this, canvas = document.createElement("canvas"), c = canvas.getContext("2d"); canvas.width = w * ratio; canvas.height = h * ratio; c.scale(ratio, ratio);
      const sky = c.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, "#4b2aa8"); sky.addColorStop(0.5, "#7a3fc4"); sky.addColorStop(1, "#d65aa6"); c.fillStyle = sky; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i += 1) { c.fillStyle = `rgba(255,255,255,${0.10 + (i % 5) * 0.07})`; c.beginPath(); c.arc(((i * 137) % 499) / 499 * w, ((i * 211) % 503) / 503 * h, 0.8 + (i % 4) * 0.6, 0, 7); c.fill(); }
      c.beginPath(); if (c.roundRect) c.roundRect(left - 7, up - 7, s * COLS + 14, s * ROWS + 14, s * 0.36); else c.rect(left - 7, up - 7, s * COLS + 14, s * ROWS + 14); c.fillStyle = "rgba(28,10,70,.42)"; c.fill(); c.lineWidth = 2; c.strokeStyle = "rgba(255,255,255,.22)"; c.stroke();
      for (let r = 0; r < ROWS; r += 1) for (let k = 0; k < COLS; k += 1) if ((r + k) % 2) { c.fillStyle = "rgba(255,255,255,.055)"; c.beginPath(); if (c.roundRect) c.roundRect(left + k * s + 1.5, up + r * s + 1.5, s - 3, s - 3, s * 0.24); else c.rect(left + k * s, up + r * s, s, s); c.fill(); }
      return this.scene = canvas;
    }
    draw(dt) {
      const { ctx: c, size: s, left, up, ratio, time } = this, jolt = this.shake * sin(time * 70) * 5; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.backdrop(), 0, 0); c.setTransform(ratio, 0, 0, ratio, jolt * ratio, 0);
      c.save(); c.beginPath(); c.rect(left - 8, up - 7, s * COLS + 16, s * ROWS + 14); c.clip();
      for (const item of this.grid.flat()) {
        if (!item) continue; let k = item.pop < 1 ? 0.4 + 0.6 * item.pop + sin(item.pop * PI) * 0.25 : 1; if (item.gone) k = max(0, 1.12 - item.gone / 0.21 * 1.12); if (!k) continue;
        const wiggle = this.hint && ((item.r === this.hint[0] && item.c === this.hint[1]) || (item.r === this.hint[2] && item.c === this.hint[3])) ? sin(time * 9) * 0.10 : 0, held = this.held && this.held.r === item.r && this.held.c === item.c ? 1.08 : 1, squash = sin(item.squash * PI) * 0.12, w = s * k * held * (1 + squash), h = s * k * held * (1 - squash);
        c.save(); c.translate(left + (item.x + 0.5) * s, up + (item.y + 0.5) * s + squash * s * 0.4); c.rotate(wiggle + (item.special === "hole" ? time * 0.8 : 0)); if (item.special && item.special !== "hole") { c.globalAlpha = 0.55 + 0.35 * sin(time * 5 + item.c); c.fillStyle = "#fff"; c.beginPath(); c.arc(0, 0, s * 0.53, 0, 7); c.fill(); c.globalAlpha = 1; } c.drawImage(this.pad(item.kind, item.special), -w / 2, -h / 2, w, h); c.restore();
        if (held > 1) { c.lineWidth = 3; c.strokeStyle = "#fff"; c.beginPath(); if (c.roundRect) c.roundRect(left + item.x * s + 1, up + item.y * s + 1, s - 2, s - 2, s * 0.28); else c.rect(left + item.x * s, up + item.y * s, s, s); c.stroke(); }
      }
      c.restore(); c.globalCompositeOperation = "lighter"; const X = (x) => left + (x + 0.5) * s, Y = (y) => up + (y + 0.5) * s;
      for (const beam of this.beams) { beam.age += dt; const t = beam.age / 0.32; if (t >= 1) continue; c.globalAlpha = 1 - t; c.lineCap = "round"; c.lineWidth = (beam.wide ? s * 0.62 : s * 0.12) * (1 - t); c.strokeStyle = beam.tint; c.beginPath(); c.moveTo(X(beam.from[0]), Y(beam.from[1])); c.lineTo(X(beam.to[0]), Y(beam.to[1])); c.stroke(); } this.beams = this.beams.filter((beam) => beam.age < 0.32);
      for (const ring of this.rings) { ring.age += dt; const t = ring.age / 0.42; if (t >= 1) continue; c.globalAlpha = 1 - t; c.lineWidth = s * 0.3 * (1 - t); c.strokeStyle = ring.tint; c.beginPath(); c.arc(X(ring.x), Y(ring.y), ring.size * s * t, 0, 7); c.stroke(); } this.rings = this.rings.filter((ring) => ring.age < 0.42); c.globalCompositeOperation = "source-over";
      for (const bit of this.bits) { bit.age += dt; bit.vy += 9 * dt; bit.x += bit.vx * dt; bit.y += bit.vy * dt; const rest = 1 - bit.age / bit.life; if (rest <= 0) continue; c.globalAlpha = min(1, rest * 1.6); c.fillStyle = bit.tint; c.beginPath(); c.arc(X(bit.x), Y(bit.y), bit.size * s, 0, 7); c.fill(); } this.bits = this.bits.filter((bit) => bit.age < bit.life);
      for (const text of this.texts) { text.age += dt; const t = text.age / 0.85; if (t >= 1) continue; c.globalAlpha = min(1, (1 - t) * 2.4); c.font = `800 ${text.size * s}px -apple-system, system-ui, sans-serif`; c.textAlign = "center"; c.lineWidth = 5; c.lineJoin = "round"; c.strokeStyle = "rgba(50,14,90,.75)"; c.strokeText(text.text, X(text.x), Y(text.y - t * 0.8)); c.fillStyle = "#fff"; c.fillText(text.text, X(text.x), Y(text.y - t * 0.8)); } this.texts = this.texts.filter((text) => text.age < 0.85); c.globalAlpha = 1;
    }
    destroy() { /* nothing is left running */ }
  }
  Boo.GAMES.match = Match;
})(window.Boo = window.Boo || {});
