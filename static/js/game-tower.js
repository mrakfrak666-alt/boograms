/* The tower: gift boxes swing in, one tap lets them fall, whatever hangs over is cut off. */
(function (Boo) {
  "use strict";
  const { state, element } = Boo, { TAU, SURFACE, mix, colour, lightAt } = Boo.three, { sin, cos, abs, min, max, PI, floor } = Math, P = Boo.props;
  const { neon: NEON } = SURFACE, HIGH = 1.15, WIDE = 5, NEAR_ENOUGH = 0.16;
  const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
  // The colours of the boxes drift through the rainbow while the tower grows.
  const TINTS = ["#ff6fa3", "#ff8a6b", "#ffb14a", "#ffd84f", "#b6dd5c", "#5fd08c", "#43c7c1", "#4eaef5", "#7b8cff", "#a77bff", "#d977e6"], RIBBONS = ["#fff7ea", "#ffe27a", "#ffffff", "#ff5f8f", "#7a4bd8", "#fff7ea", "#ffe27a", "#ffffff", "#ffd34a", "#fff7ea", "#ffe27a"];
  const tintAt = (floor_) => { const t = floor_ / 3.2, i = floor(t) % TINTS.length; return mix(TINTS[i], TINTS[(i + 1) % TINTS.length], t % 1); };

  /** One box, w by d, standing on y = 0. */
  function gift(s, w, d, number, golden) {
    const body = golden ? "#ffc83d" : tintAt(number), ribbon = golden ? "#ffffff" : RIBBONS[floor(number / 3.2) % RIBBONS.length], band = min(0.62, w * 0.3, d * 0.3), lid = mix(body, "#ffffff", 0.16);
    s.box(0, 0, 0, w, HIGH * 0.72, d, body, { bevel: min(0.06, w * 0.1, d * 0.1) }); s.box(0, HIGH * 0.70, 0, w + 0.07, HIGH * 0.30, d + 0.07, lid, { bevel: min(0.07, w * 0.1, d * 0.1) });
    s.box(0, 0.01, 0, band, HIGH * 0.71, d + 0.03, ribbon, { bevel: 0, surface: golden ? NEON : 0 }); s.box(0, 0.01, 0, w + 0.03, HIGH * 0.71, band, ribbon, { bevel: 0, surface: golden ? NEON : 0 });
    s.box(0, HIGH * 0.70, 0, band, HIGH * 0.306, d + 0.10, ribbon, { bevel: 0, surface: golden ? NEON : 0 }); s.box(0, HIGH * 0.70, 0, w + 0.10, HIGH * 0.306, band, ribbon, { bevel: 0, surface: golden ? NEON : 0 });
  }

  class Tower {
    constructor(play) { this.play = play; this.song = "tower"; this.time = 0; this.countdown = false; }
    async load() {
      const { play } = this, canvas = element('<canvas class="play-canvas"></canvas>'); play.field.append(canvas);
      const stage = this.stage = new Boo.Stage(canvas), level = Boo.prefs.get("cityQuality", null);
      if (level) { stage.scale = min(stage.scale, level[0]); stage.quality = level[1]; if (!level[1]) { stage.shadowSize = 1024; stage.makeShadow(); } }
      stage.shadowHalf = 13; stage.near = 0.5; stage.moon = Boo.three.unit([-0.62, 0.10, -0.78]);
      // A little island with a few houses, far below soon.
      const ground = new Boo.Shape(4096), random = P.dice(23);
      ground.lathe(0, -3.2, 0, [[0, 0], [9, 0.4], [17, 1.6], [21, 2.6], [22, 3.0], [21.6, 3.2], [0, 3.2]], "#8a6a55", { seg: 40, colours: ["#6d5145", "#7a5a4a", "#8a6a55", "#a07c5e", "#86bd6b", "#8fc673", "#8fc673"] });
      ground.tube(0, 0, 0, 6.4, 6.2, 0.35, "#e6dcee", { seg: 40, top: "#efe6f5" }); ground.ring(0, 0.36, 0, 5.6, 0.07, "#b98bff", { seg: 40, side: 5, surface: NEON });
      for (const [x, z, yaw, floors] of [[-13.5, -5, 1.2, 2], [-6, -14, 0.4, 3], [6.5, -13.5, -0.4, 2], [14, -4.5, -1.25, 2]]) ground.at({ x, z, yaw }, () => P.house(ground, random, { w: 6, d: 5.5, floors }));
      for (let i = 0; i < 16; i += 1) { const a = i / 16 * TAU + 0.2, r = random.from(9.5, 19); const x = cos(a) * r, z = sin(a) * r; if (abs(x) < 4.5 && z > 0) continue; P.tree(ground, x, 0, z, random, { size: random.from(0.6, 1), kind: random.of(["round", "blossom", "pine", "autumn"]) }); }
      for (let i = 0; i < 8; i += 1) { const a = i / 8 * TAU + 0.3; P.lamp(ground, cos(a) * 7.4, 0, sin(a) * 7.4, -a - PI / 2 + PI, { tall: 3 }); P.flowers(ground, cos(a + 0.35) * 7.6, 0, sin(a + 0.35) * 7.6, random, 9, 0.9); }
      stage.chunk(ground);
      const batch = (draw, count, options) => { const shape = new Boo.Shape(512); draw(shape); return stage.batch(shape, count, options); };
      this.cloud = batch((s) => { for (const [x, y, z, r] of [[0, 0, 0, 5], [4.6, -0.6, 0.6, 3.8], [-4.8, -0.5, 0.2, 4], [1.8, 1.8, -0.4, 3.9], [-2, 1.5, 0.8, 3.4]]) s.ball(x, y, z, r, r * 0.68, r * 0.85, "#ffffff", { detail: 2 }); }, 26, { shadow: false });
      this.ghosts = batch((s) => P.ghost(s), 4); this.coin = batch((s) => P.coin(s), 12, { shadow: false }); this.ufo = batch((s) => { s.lathe(0, 0, 0, [[0, 0], [1.4, 0.05], [2.2, 0.5], [2.1, 0.7], [1.1, 0.95], [0, 1.0]], "#ffffff", { seg: 24 }); s.part = P.PLAIN; s.ball(0, 0.95, 0, 0.95, 0.75, 0.95, "#9fe8ff", { detail: 2, surface: SURFACE.shiny }); for (let i = 0; i < 8; i += 1) { const a = i / 8 * TAU; s.ball(cos(a) * 1.95, 0.42, sin(a) * 1.95, 0.15, 0.12, 0.15, i % 2 ? "#ffd34a" : "#ff6fa8", { surface: NEON }); } }, 3);
      this.tint = colour(["#ffffff", "#c9b2ff", "#9fe8cf", "#ffc09a", "#ffa9c9", "#9fd0ff", "#ffe08f"][(state.me.color ?? 0) % 7]);
      play.field.addEventListener("pointerdown", (event) => { Boo.sound.unlock(); event.preventDefault(); this.drop(); }); play.field.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false });
      this.onKey = (event) => { if (event.code === "Space" && !event.repeat && !play.paused) { event.preventDefault(); this.drop(); } }; window.addEventListener("keydown", this.onKey);
    }
    box(w, d, number, golden) { const shape = new Boo.Shape(256); gift(shape, w, d, number, golden); return this.stage.batch(shape, 1); }
    reset() {
      for (const item of [...(this.stack || []), ...(this.falling || []), ...(this.moving ? [this.moving] : [])]) this.stage.drop(item.batch);
      Object.assign(this, { stack: [], falling: [], sparks: [], rings: [], row: 0, best: 0, points: 0, dead: 0, sway: 0, hop: 0, level: 0, moving: null });
      this.stack.push({ x: 0, z: 0, w: WIDE, d: WIDE, y: 0.35, batch: this.box(WIDE, WIDE, 0) }); this.level = 1; this.camera = 0.35; this.play.side.innerHTML = '<div class="tower-row"></div>'; this.spawn();
    }
    spawn() {
      const top = this.stack[this.stack.length - 1], along = this.level % 2 ? "x" : "z", golden = this.level % 10 === 0;
      this.moving = { ...top, y: 0.35 + this.level * HIGH, along, golden, side: this.level % 4 < 2 ? -1 : 1, t: 0, batch: this.box(top.w, top.d, this.level, golden) };
    }
    get pace() { return min(2.7, 1.18 + this.level * 0.034); }
    drop() {
      const { moving } = this;
      if (!moving || this.dead || !this.play.running || moving.t < 0.12) return;
      const top = this.stack[this.stack.length - 1], { along } = moving, size = along === "x" ? "w" : "d", off = moving[along] - top[along], left = top[size] - abs(off);
      this.hop = 1;
      if (left <= 0.06) { this.falling.push({ ...moving, vx: along === "x" ? Math.sign(off) * 1.5 : 0, vz: along === "z" ? Math.sign(off) * 1.5 : 0, vy: 0, spin: Math.sign(off) * 0.8, turn: 0 }); this.moving = null; this.dead = 0.001; Boo.sound.crash(); Boo.buzz([50, 30, 80]); this.play.end({ delay: 1500 }); return; }
      if (abs(off) < NEAR_ENOUGH) { // right on top
        this.row += 1; moving[along] = top[along]; const grow = this.row >= 5 && this.row % 5 === 0 ? 0.55 : 0;
        if (grow && moving.w + moving.d < WIDE * 2) { this.stage.drop(moving.batch); moving.w = min(WIDE, moving.w + grow); moving.d = min(WIDE, moving.d + grow); moving.batch = this.box(moving.w, moving.d, this.level, moving.golden); }
        Boo.sound.stack(this.row - 1); Boo.buzz(12); this.rings.push({ x: moving.x, y: moving.y + 0.05, z: moving.z, size: max(moving.w, moving.d) * 1.5, age: 0 }); this.play.shout(this.row > 1 ? `${Boo.t("tower.perfect")} ×${this.row}` : Boo.t("tower.perfect"), { tint: "#fff36b", size: 24 + min(this.row, 6) * 1.5, y: 0.26 });
      } else { // cut what hangs over
        this.row = 0; const cut = abs(off), way = Math.sign(off), middle = top[along] + off / 2; this.stage.drop(moving.batch);
        const piece = { ...moving, [size]: cut, [along]: middle + way * (left / 2 + cut / 2), vx: along === "x" ? way * 1.6 : 0, vz: along === "z" ? way * 1.6 : 0, vy: 0, spin: way * 2.2, turn: 0 };
        piece.batch = this.box(piece.w, piece.d, this.level, moving.golden); this.falling.push(piece); moving[size] = left; moving[along] = middle; moving.batch = this.box(moving.w, moving.d, this.level, moving.golden); Boo.sound.thud(); Boo.buzz(8);
      }
      this.stack.push(moving); this.points += 10 + 5 * min(this.row, 6) + (moving.golden ? 50 : 0); this.play.score(this.points, Boo.t("tower.floors", { n: this.level }));
      if (moving.golden) { Boo.sound.power(); this.play.shout(Boo.t("tower.gold"), { tint: "#ffd34a", size: 30, y: 0.36 }); for (let i = 0; i < 40; i += 1) { const a = Math.random() * TAU, r = 2 + Math.random() * 4; this.sparks.push({ x: moving.x, y: moving.y + 1, z: moving.z, vx: cos(a) * r, vy: 3 + Math.random() * 6, vz: sin(a) * r, age: 0, life: 0.8 + Math.random() * 0.6, tint: colour(["#ffd34a", "#ff6fa8", "#6fe3ff", "#9dff8a"][i % 4]), size: 0.3 }); } }
      this.play.side.firstElementChild.textContent = this.row > 1 ? `×${this.row}` : ""; this.level += 1;
      while (this.stack.length > 15) this.stage.drop(this.stack.shift().batch);
      this.spawn();
    }
    frame(dt, running) {
      const { stage, moving, time } = this; this.time += dt; stage.time = this.time; stage.white = max(0, stage.white - dt * 2);
      if (this.dead) this.dead += dt;
      if (moving) { moving.t += dt; const reach = WIDE * 1.12, wave = sin(moving.t * this.pace + (moving.side < 0 ? -PI / 2 : PI / 2)); moving[moving.along] = (running ? wave : moving.side) * reach; }
      const top = this.stack[this.stack.length - 1], high = top.y + HIGH; this.camera += (high - this.camera) * ease(4, dt);
      for (const item of this.falling) { item.vy -= 22 * dt; item.x += item.vx * dt; item.y += item.vy * dt; item.z += item.vz * dt; item.turn += item.spin * dt; }
      this.falling = this.falling.filter((item) => { if (item.y > this.camera - 26) return true; stage.drop(item.batch); return false; });

      const floorNumber = this.level, hour = 16.2 + min(floorNumber, 46) * 0.145; stage.daylight = lightAt(hour); const { night } = stage.daylight;
      const lit = 0.24 * night; // the paper glows a little once it is dark
      for (const item of this.stack) item.batch.add(item.x, item.y, item.z, { glow: item.golden ? 0.08 + lit : lit });
      for (const item of this.falling) item.batch.add(item.x, item.y, item.z, { roll: item.along === "x" ? -item.turn : 0, pitch: item.along === "z" ? item.turn : 0, glow: lit });
      if (moving) { moving.batch.add(moving.x, moving.y, moving.z, { glow: (moving.golden ? 0.12 : 0.02) + lit }); if (moving.golden) stage.sprite(0, moving.x, moving.y + 0.6, moving.z, 9, 9, { colour: [1, 0.8, 0.3], alpha: 0.4 }); this.ufo.add(moving.x, moving.y + 3.0 + 0.1 * sin(time * 3), moving.z, { yaw: time * 0.8, tint: colour("#b9a4ff"), scale: 0.8 }); for (let i = 0; i < 5; i += 1) stage.sprite(0, moving.x, moving.y + 1.25 + i * 0.38, moving.z, 2.6 - i * 0.32, 1.1, { colour: [0.55, 0.9, 1], alpha: 0.35 }); }

      // The builder stands on the top box and jumps when the next one arrives.
      this.hop = max(0, this.hop - dt * 2.2); const jump = this.hop > 0 ? sin(this.hop * PI) * 1.2 : 0, gone = this.dead ? min(1, this.dead) : 0;
      this.ghosts.add(top.x, high + 0.02 + jump, top.z, { yaw: 0.55 + sin(time * 0.8) * 0.3, wave: 1, scale: min(0.9, 0.35 + min(top.w, top.d) * 0.16), tint: this.tint, left: this.dead ? 2.4 : 0.3 + jump * 1.4, right: this.dead ? 2.4 + sin(time * 14) * 0.3 : 0.3 + jump * 1.4, blink: gone && time % 0.4 < 0.1 ? 1 : 0 });
      for (const ring of this.rings) { ring.age += dt; const t = ring.age / 0.7; if (t < 1) stage.sprite(5, ring.x, ring.y, ring.z, ring.size * (1 + t * 0.9), ring.size * (1 + t * 0.9), { colour: [1, 0.95, 0.5], alpha: (1 - t), flat: 1, pull: 0.2 }); } this.rings = this.rings.filter((ring) => ring.age < 0.7);
      for (const s of this.sparks) { s.age += dt; s.vy -= 10 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; const left = 1 - s.age / s.life; if (left > 0) stage.sprite(6, s.x, s.y, s.z, s.size * left * 1.6, s.size * left * 1.6, { colour: s.tint }); } this.sparks = this.sparks.filter((s) => s.age < s.life);
      // Clouds in rings: the tower grows through them.
      for (let i = 0; i < 26; i += 1) { const a = i * 2.4 + time * 0.012 * (i % 2 ? 1 : -1), layer = floor(i / 5), r = 24 + (i % 5) * 9; const y = 13 + layer * 13 + (i % 3) * 3; if (abs(y - this.camera) > 44) continue; this.cloud.add(cos(a) * r - 8, y, sin(a) * r - 14, { scale: 0.7 + (i % 3) * 0.3, yaw: a, glow: 0.22 * (1 - night), tint: [1, 1, 1].map((v, k) => v * (1 - night * [0.6, 0.55, 0.3][k])) }); }
      if (floorNumber > 24) for (let i = 0; i < 2; i += 1) this.ufo.add(cos(time * 0.25 + i * 3) * 26 - 6, this.camera + 5 + i * 6 + sin(time + i) * 1.5, sin(time * 0.25 + i * 3) * 18 - 22, { yaw: time, tint: colour(i ? "#8fe6c6" : "#ffb48a") });

      const wide = stage.canvas.clientWidth / (stage.canvas.clientHeight || 1), far = (wide < 0.8 ? 1.42 : 1.0) * (this.dead ? 1 + min(1.4, max(0, this.dead - 0.5) * 0.8) * min(1, this.level / 12) : 1), look = this.camera - (this.dead ? min(1, max(0, this.dead - 0.5)) * min(12, this.level * 0.5) : 0), turn = PI / 4 + 0.10 * sin(time * 0.13);
      stage.eye = [cos(turn) * 14.5 * far, look + 9.2 * far, sin(turn) * 14.5 * far]; stage.target = [0, look - 1.4, 0]; stage.fov = 0.72; stage.shadowMiddle = [0, this.camera - 3, 0]; stage.fog = [60, 0.006, 0, 0.9];
      stage.render(); this.pace_(dt);
    }
    pace_(dt) { this.frames = (this.frames || 0) + 1; if (this.frames < 40) return; this.slow = dt > 0.027 ? (this.slow || 0) + 1 : max(0, (this.slow || 0) - 0.6); if (this.slow < 24) return; this.slow = 0; const { stage } = this; if (stage.scale > 1.05) stage.scale = max(1, stage.scale * 0.8); else if (stage.quality) { stage.quality = 0; stage.shadowSize = 1024; stage.makeShadow(); } else if (stage.scale > 0.6) stage.scale *= 0.85; }
    destroy() { window.removeEventListener("keydown", this.onKey); this.stage?.destroy(); }
  }
  Boo.GAMES.tower = Tower;
})(window.Boo = window.Boo || {});
