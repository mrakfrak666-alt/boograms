/* The run: three lanes through Bootown that never end. The ghost stays in place, the street moves towards it. */
(function (Boo) {
  "use strict";
  const { clamp, state, element } = Boo, { TAU, SURFACE, mix, colour, lightAt } = Boo.three, { sin, cos, abs, min, max, PI, floor } = Math, P = Boo.props;
  const { neon: NEON, shiny: SHINY, bulb: BULB, window: WINDOW, leaf: LEAF } = SURFACE;
  const LANE = 2.05, ROAD = LANE * 3 + 0.5, PIECE = 32, AHEAD = 6, PART = 13; // pieces in one part of the town
  const GRAVITY = 33, JUMP = 11.6, SLIDE = 0.68, TALL = 1.5;
  const ease = (rate, dt) => 1 - Math.exp(-rate * dt), smooth = (t) => { const v = clamp(t, 0, 1); return v * v * (3 - 2 * v); };

  /* ---- the street, in pieces of 32 metres that fit together in any order ---- */
  function base(s, { road, line, walk, side, lines = 0 }) {
    s.floor(0, 0, -PIECE / 2, ROAD, PIECE, road);
    for (const k of [-1, 1]) { s.box(k * (ROAD / 2 + 1.35), -0.03, -PIECE / 2, 2.7, 0.18, PIECE, walk, { bevel: 0.05 }); s.floor(k * (ROAD / 2 + 18.6), -0.03, -PIECE / 2, 32, PIECE, side); }
    for (let i = 0; i < 8; i += 1) for (const k of [-1, 1]) s.floor(k * LANE / 2, 0.015, -2 - i * 4, 0.12, lines ? 3.96 : 1.9, line, lines);
  }
  function street(s, seed) {
    const random = P.dice(seed);
    base(s, { road: "#4a4560", line: "#f4ecd8", walk: "#c6bad0", side: "#93c078" });
    for (const k of [-1, 1]) {
      let z = -0.5;
      while (z > -PIECE + 4) {
        const room = PIECE + z, w = room < 11 ? room - 0.5 : random.from(7.6, 9.6), d = random.from(7, 9);
        s.at({ x: k * (ROAD / 2 + 3.1 + d / 2), z: z - w / 2, yaw: -k * PI / 2 }, () => P.house(s, random, { w, d, floors: random.of([2, 3, 3, 4]), shop: random() < 0.6, sides: k > 0 ? [0, 1] : [0, 3] }));
        z -= w + random.from(0.4, 1.1);
      }
      for (const [z0, at] of [[-6, 0], [-22, 1]]) { P.lamp(s, k * (ROAD / 2 + 0.55), 0.15, z0, -k * PI / 2); if (random() < 0.8) P.tree(s, k * (ROAD / 2 + 1.5), 0.15, z0 - 8 + random.from(-1, 1), random, { size: 0.8, kind: random.of(["round", "blossom", "round", "autumn"]) }); else P.bench(s, k * (ROAD / 2 + 2.0), 0.15, z0 - 7.5 - at, -k * PI / 2); }
      if (random() < 0.5) P.bin(s, k * (ROAD / 2 + 0.6), 0.15, -11); else P.planter(s, k * (ROAD / 2 + 2.1), 0.15, -26.5, random, 0.7, 2.2);
    }
    for (const z of [-6, -22]) P.garland(s, [-ROAD / 2 - 0.5, 4.3, z], [ROAD / 2 + 0.5, 4.3, z], { sag: 0.35, step: 0.8 });
  }
  function park(s, seed) {
    const random = P.dice(seed);
    base(s, { road: "#d8bd8c", line: "#c3a26d", walk: "#8dbf72", side: "#7fb56a" });
    for (const k of [-1, 1]) {
      P.fence(s, k * (ROAD / 2 + 0.35), -0.2, k * (ROAD / 2 + 0.35), -PIECE + 0.2, 0.1, "#fff6ea");
      for (let i = 0; i < 9; i += 1) P.tree(s, k * random.from(ROAD / 2 + 2.6, ROAD / 2 + 4), 0, -1.5 - i * 3.5 - random(), random, { size: random.from(0.85, 1.25), kind: random.of(["round", "blossom", "pine", "blossom", "autumn"]) });
      for (let i = 0; i < 5; i += 1) P.tree(s, k * random.from(ROAD / 2 + 6.5, ROAD / 2 + 11), 0, -3 - i * 6, random, { size: random.from(1.3, 1.8), kind: random.of(["round", "pine", "pine"]) });
      for (let i = 0; i < 4; i += 1) { P.flowers(s, k * (ROAD / 2 + random.from(0.9, 2)), 0.14, -3 - i * 7.5, random, 8, 0.8); P.bush(s, k * (ROAD / 2 + random.from(1.4, 2.2)), 0.1, -6.5 - i * 7.5, random); }
      P.toadstool(s, k * (ROAD / 2 + 1.5), 0.1, -13 - random() * 8, random.from(0.6, 1.1), random.of(["#f0353b", "#8b3df2", "#ffab1f"])); P.lamp(s, k * (ROAD / 2 + 0.8), 0.1, -16 - k * 3, -k * PI / 2, { tall: 3.8 });
    }
  }
  function neon(s, seed) {
    const random = P.dice(seed), tints = ["#ff4fc3", "#4ff0ff", "#a77bff", "#ffd34a", "#5fe08a"];
    base(s, { road: "#2b2548", line: seed % 2 ? "#ff4fc3" : "#4ff0ff", walk: "#43387a", side: "#251d4d", lines: NEON });
    for (const z of [-8, -24]) { const tint = random.of(tints); s.at({ z }, () => { s.ring(0, 0.2, 0, ROAD / 2 + 1.7, 0.10, tint, { seg: 26, side: 5, surface: NEON, flat: false, from: 0, to: PI }); s.ring(0, 0.2, -0.25, ROAD / 2 + 2.0, 0.16, "#3a2f6e", { seg: 26, side: 5, flat: false, from: 0, to: PI }); }); }
    for (const k of [-1, 1]) {
      let z = -0.4;
      while (z > -PIECE + 4) {
        const room = PIECE + z, w = room < 11 ? room - 0.4 : random.from(6.5, 9), d = 8, tall = random.from(7, 17), wall = random.of(["#3a2b73", "#2f2a66", "#4a2f7d", "#2a3a78"]), tint = random.of(tints), x = k * (ROAD / 2 + 3.0 + d / 2);
        s.box(x, 0, z - w / 2, d, tall, w, wall, { bevel: 0.12 }); s.box(x, tall - 0.05, z - w / 2, d + 0.3, 0.3, w + 0.3, mix(wall, "#000000", 0.3), { bevel: 0.05 });
        s.at({ x: k * (ROAD / 2 + 3.0), z: z - w / 2, yaw: -k * PI / 2 }, () => {
          const columns = max(2, floor(w / 1.9)), step = w / columns;
          for (let y = 4.4; y < tall - 1.6; y += 2.3) for (let i = 0; i < columns; i += 1) { const u = -w / 2 + step * (i + 0.5); s.quad([u - 0.55, y, 0.03], [u + 0.55, y, 0.03], [u + 0.55, y + 1.3, 0.03], [u - 0.55, y + 1.3, 0.03], "#7fa3c9", P.pane(random), [0, 0, 1]); }
          s.box(0, 0.2, 0.05, w * 0.8, 2.4, 0.1, "#1c1540", { bevel: 0.02 }); s.quad([-w * 0.36, 0.5, 0.12], [w * 0.36, 0.5, 0.12], [w * 0.36, 2.3, 0.12], [-w * 0.36, 2.3, 0.12], tint, NEON, [0, 0, 1]); s.box(0, 2.9, 0.4, w * 0.9, 0.12, 0.8, tint, { surface: NEON, bevel: 0 });
          if (random() < 0.7) s.at({ y: 3.7, z: 0.25 }, () => P.neonText(s, random.of(["boo", "gift", "play", "wow", "nft", "go"]), 0.95, random.of(tints), { radius: 0.06 }));
        });
        s.quad([x - d / 2, 1, z + 0.02], [x + d / 2, 1, z + 0.02], [x + d / 2, 1.12, z + 0.02], [x - d / 2, 1.12, z + 0.02], tint, NEON, [0, 0, 1]);
        for (let y = 4.4; y < tall - 1.6; y += 2.3) for (const u of [-2.6, 0, 2.6]) s.quad([x + u - 0.5, y, z + 0.02], [x + u + 0.5, y, z + 0.02], [x + u + 0.5, y + 1.3, z + 0.02], [x + u - 0.5, y + 1.3, z + 0.02], "#7fa3c9", P.pane(random), [0, 0, 1]);
        z -= w + 0.5;
      }
      for (const z0 of [-3.5, -17]) P.tree(s, k * (ROAD / 2 + 1.5), 0.15, z0, random, { kind: "palm", size: 0.85 });
    }
  }
  const PARTS = [{ draw: street, hours: [15.6, 19.2] }, { draw: neon, hours: [19.6, 27.6] }, { draw: park, hours: [29.6, 39.4] }];

  /* ---- things on the road ---- */
  const stripes = (s, x, y, z, w, h, d, a, b, count = 6) => { for (let i = 0; i < count; i += 1) s.box(x - w / 2 + (i + 0.5) * w / count, y, z, w / count, h, d, i % 2 ? a : b, { bevel: 0.01 }); };
  const DRAW = {
    block(s) { for (const k of [-1, 1]) { s.box(k * 0.78, 0, 0, 0.12, 0.95, 0.5, "#4a4463", { bevel: 0.03 }); s.ball(k * 0.78, 1.04, 0, 0.11, 0.11, 0.11, "#ffb02e", { surface: NEON }); } stripes(s, 0, 0.62, 0.08, 1.86, 0.28, 0.1, "#ff4b5c", "#fff7ea"); stripes(s, 0, 0.22, 0.08, 1.86, 0.24, 0.1, "#fff7ea", "#ff4b5c"); },
    bar(s) { for (const k of [-1, 1]) s.box(k * 0.92, 0, 0, 0.14, 2.75, 0.14, "#4a4463", { bevel: 0.03 }); s.box(0, 1.28, 0, 1.96, 1.35, 0.22, "#2c2352", { bevel: 0.06 }); for (const y of [1.32, 2.55]) s.box(0, y, 0.12, 1.9, 0.07, 0.05, "#4ff0ff", { surface: NEON, bevel: 0 }); for (const x of [-0.5, 0, 0.5]) for (const k of [-1, 1]) s.rope([[x + k * 0.19, 2.15, 0.14], [x, 1.75, 0.14]], 0.045, "#ffd34a", { surface: NEON, side: 5 }); },
    cone(s) { for (const x of [-0.6, 0, 0.6]) { s.box(x, 0, 0, 0.5, 0.06, 0.5, "#ff7a2e", { bevel: 0.02 }); s.lathe(x, 0.05, 0, [[0.19, 0], [0.14, 0.26], [0.14, 0.26], [0.105, 0.44], [0.105, 0.44], [0.05, 0.72], [0, 0.72]], "#ff7a2e", { seg: 10, colours: ["#ff7a2e", "#ff7a2e", "#ffffff", "#ffffff", "#ff7a2e", "#ff7a2e", "#ff7a2e"] }); } },
    crates(s) { const random = P.dice(9); P.crate(s, -0.48, 0, 0, 0.92, random); P.crate(s, 0.5, 0, 0.05, 0.88, random); P.crate(s, 0.02, 0.92, 0, 0.94, random); P.crate(s, -0.35, 0, -0.95, 0.9, random); P.crate(s, 0.5, 0, -0.9, 0.9, random); P.crate(s, 0.1, 1.86, 0, 0.7, random); },
    bus(s) { // ten metres long; one can run along the roof
      s.box(0, 0.36, 0, 1.84, 2.1, 10, "#ffffff", { bevel: 0.14 }); s.part = P.PLAIN; s.box(0, 2.42, 0, 1.7, 0.1, 9.8, "#fff7ea", { bevel: 0.03 }); s.box(0, 0.9, 0, 1.87, 0.14, 10.02, "#ffd34a", { bevel: 0 });
      for (const k of [-1, 1]) { for (let i = 0; i < 6; i += 1) s.box(k * 0.915, 1.35, -3.95 + i * 1.58, 0.05, 0.72, 1.3, "#31405c", { bevel: 0.02, surface: SHINY }); s.box(k * 0.6, 0.66, 5.0, 0.34, 0.18, 0.08, "#ff3448", { surface: NEON, bevel: 0.02 }); s.ball(k * 0.6, 0.75, -5.0, 0.17, 0.17, 0.08, "#fff6d8", { surface: BULB }); }
      s.box(0, 1.3, 5.0, 1.5, 0.8, 0.05, "#31405c", { bevel: 0.03, surface: SHINY }); s.at({ y: 2.2, z: 5.05 }, () => P.neonText(s, "boo", 0.2, "#fff36b", { radius: 0.025 })); P.wheels(s, [[-0.8, 3.2], [0.8, 3.2], [-0.8, -3.2], [0.8, -3.2]], 0.42, 0.28); s.part = 0;
    },
    ramp(s) { const w = 0.9, a = [[-w, 0.02, 2.4], [w, 0.02, 2.4], [w, 2.5, -2.4], [-w, 2.5, -2.4]]; s.quad(...a, "#b98bff", 0); for (const k of [-1, 1]) s.triangle([k * w, 0, 2.4], [k * w, 0, -2.4], [k * w, 2.5, -2.4], "#7a5cf5"); for (let i = 0; i < 4; i += 1) { const t = 0.12 + i * 0.23, y = 2.5 * t, z = 2.4 - 4.8 * t; for (const k of [-1, 1]) s.rope([[k * 0.55, y + 0.05, z + 0.25], [0, y + 0.30, z - 0.25]], 0.06, "#fff36b", { surface: NEON, side: 4 }); } },
    shroom(s) { P.toadstool(s, 0, -0.35, 0, 0.95, "#ff4f7e"); },
    magnet(s) { s.at({ pitch: 0.2 }, () => { s.ring(0, 0.05, 0, 0.32, 0.13, "#ff3b4e", { seg: 14, side: 8, flat: false, from: 0, to: PI, surface: SHINY }); for (const k of [-1, 1]) { s.tube(k * 0.32, -0.25, 0, 0.13, 0.13, 0.3, "#ff3b4e", { seg: 10, surface: SHINY }); s.tube(k * 0.32, -0.45, 0, 0.13, 0.13, 0.2, "#eef1ff", { seg: 10, base: true }); } }); },
    shield(s) { s.at({ pitch: PI / 2 }, () => { s.lathe(0, -0.09, 0, [[0, 0], [0.42, 0.02], [0.46, 0.09], [0.42, 0.16], [0, 0.2]], "#3aa9ff", { seg: 22, surface: SHINY }); }); s.ring(0, 0, 0, 0.45, 0.06, "#d6f5ff", { seg: 22, side: 6, surface: NEON, flat: false }); for (const [w, h] of [[0.12, 0.46], [0.46, 0.12]]) s.box(0, -h / 2, 0.12, w, h, 0.07, "#ffffff", { surface: NEON, bevel: 0.02 }); },
    double(s) { s.at({ pitch: PI / 2 }, () => s.lathe(0, -0.08, 0, [[0, 0], [0.44, 0], [0.48, 0.08], [0.44, 0.16], [0, 0.16]], "#ffb02e", { seg: 24, surface: SHINY })); for (const k of [-1, 1]) s.at({ yaw: k > 0 ? 0 : PI, z: k * 0.11 }, () => P.neonText(s, "x2", 0.4, "#fffbe0", { radius: 0.045 })); },
    rocket(s) { s.at({ roll: -0.45 }, () => { s.lathe(0, -0.42, 0, [[0.12, 0], [0.22, 0.14], [0.24, 0.42], [0.17, 0.72], [0, 0.98]], "#ffffff", { seg: 16, surface: SHINY, colours: ["#ff4b5c", "#ffffff", "#ffffff", "#ff4b5c", "#ff4b5c"] }); for (let i = 0; i < 3; i += 1) { const a = i / 3 * TAU; s.at({ yaw: a }, () => s.box(0.26, -0.44, 0, 0.2, 0.32, 0.05, "#ff4b5c", { bevel: 0.02 })); } s.ball(0, 0.12, 0.2, 0.1, 0.1, 0.06, "#4ff0ff", { surface: NEON }); s.lathe(0, -0.72, 0, [[0, 0], [0.09, 0.22], [0.12, 0.3], [0, 0.32]], "#ffb02e", { seg: 10, surface: NEON }); }); },
    arch(s) { // the door into the next part of the town
      s.ring(0, 0.1, 0, ROAD / 2 + 1.2, 0.34, "#5b3fb8", { seg: 30, side: 8, flat: false, from: 0, to: PI }); for (const [r, tint] of [[ROAD / 2 + 0.78, "#ffd34a"], [ROAD / 2 + 1.62, "#ff4fc3"]]) s.ring(0, 0.1, 0.1, r, 0.07, tint, { seg: 34, side: 5, surface: NEON, flat: false, from: 0, to: PI });
      s.at({ y: ROAD / 2 + 2.3, z: 0.1 }, () => { s.box(0, -0.75, -0.2, 4.2, 1.5, 0.24, "#2c1c50", { bevel: 0.1 }); P.neonText(s, "boo", 0.95, "#4ff0ff", { radius: 0.075 }); });
    },
  };
  /** Half length, height, the lowest point, and whether one can stand on it. */
  const THINGS = {
    block: { half: 0.25, top: 1.0 }, cone: { half: 0.3, top: 0.72 }, bar: { half: 0.14, top: 2.7, low: 1.24 }, crates: { half: 1.0, top: 2.5 }, car: { half: 1.75, top: 1.5, stand: true }, taxi: { half: 1.75, top: 1.5, stand: true }, van: { half: 2.05, top: 2.1, stand: true },
    bus: { half: 5, top: 2.5, stand: true }, ramp: { half: 2.4, top: 2.5, slope: true }, shroom: { half: 0.7, top: 1.0, bounce: true },
  };
  const POWERS = { magnet: { time: 9, icon: "magnet", tint: "#ff3b4e" }, double: { time: 10, icon: "double", tint: "#ffb02e" }, rocket: { time: 5.5, icon: "rocket", tint: "#ff6f4e" }, shield: { time: 0, icon: "shield", tint: "#3aa9ff" } };

  class Run {
    constructor(play) { this.play = play; this.song = "run"; this.time = 0; }
    async load() {
      const { play } = this, canvas = element('<canvas class="play-canvas"></canvas>'), pause = () => new Promise((done) => setTimeout(done, 0));
      play.field.append(canvas); this.canvas = canvas;
      const stage = this.stage = new Boo.Stage(canvas), level = Boo.prefs.get("cityQuality", null);
      if (level) { stage.scale = min(stage.scale, level[0]); stage.quality = level[1]; if (!level[1]) { stage.shadowSize = 1024; stage.makeShadow(); } }
      stage.shadowHalf = 27; stage.bend = 0.00105; stage.bendFrom = -9; stage.far = 260;
      const batch = (draw, count, options) => { const shape = new Boo.Shape(1024); draw(shape); return stage.batch(shape, count, options); };
      this.pieces = [];
      for (const [part, { draw }] of PARTS.entries()) for (let seed = 0; seed < 3; seed += 1) { const made = batch((s) => draw(s, 31 + part * 10 + seed), 5); this.pieces.push(made); made.near = 2; await pause(); }
      this.batches = Object.fromEntries(Object.entries(DRAW).map(([kind, draw]) => [kind, batch(draw, kind === "arch" ? 2 : kind === "bus" ? 6 : 12)]));
      for (const kind of ["car", "taxi", "van"]) this.batches[kind] = batch((s) => P.car(s, { kind }), 10);
      this.ghosts = batch((s) => P.ghost(s, { pack: true }), 2); this.coin = batch((s) => P.coin(s), 90, { shadow: false }); this.box = batch((s) => P.present(s), 4); this.cloud = batch((s) => { for (const [x, y, z, r] of [[0, 0, 0, 5], [4.6, -0.6, 0.6, 3.8], [-4.8, -0.5, 0.2, 4], [1.8, 1.8, -0.4, 3.9], [-2, 1.5, 0.8, 3.4]]) s.ball(x, y, z, r, r * 0.7, r * 0.85, "#ffffff", { detail: 2 }); }, 8, { shadow: false });
      this.pictures = new Boo.Pictures(stage, { live: false });
      const mine = state.gifts.items.filter((gift) => gift.model), chosen = Boo.prefs.get("pets", null);
      this.pets = (chosen?.length ? chosen.map((id) => mine.find((gift) => gift.id === id)).filter(Boolean) : [...mine].sort((a, b) => b.value - a.value)).slice(0, 3);
      this.tint = colour(["#ffffff", "#c9b2ff", "#9fe8cf", "#ffc09a", "#ffa9c9", "#9fd0ff", "#ffe08f"][(state.me.color ?? 0) % 7]);
      this.controls();
    }
    controls() {
      const { field } = this.play; let from = null;
      field.addEventListener("pointerdown", (event) => { Boo.sound.unlock(); from = { x: event.clientX, y: event.clientY, id: event.pointerId, at: performance.now(), used: false }; try { field.setPointerCapture(event.pointerId); } catch { /* gone already */ } });
      field.addEventListener("pointermove", (event) => {
        if (!from || from.id !== event.pointerId) return;
        const dx = event.clientX - from.x, dy = event.clientY - from.y; if (Math.hypot(dx, dy) < 26) return;
        if (abs(dx) > abs(dy)) this.steer(dx > 0 ? 1 : -1); else if (dy < 0) this.jump(); else this.slide();
        from = { ...from, x: event.clientX, y: event.clientY, used: true };
      });
      field.addEventListener("pointerup", () => { if (from && !from.used && performance.now() - from.at < 260) this.jump(); from = null; });
      field.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false });
      this.onKey = (event) => { const act = { ArrowLeft: () => this.steer(-1), KeyA: () => this.steer(-1), ArrowRight: () => this.steer(1), KeyD: () => this.steer(1), ArrowUp: () => this.jump(), KeyW: () => this.jump(), Space: () => this.jump(), ArrowDown: () => this.slide(), KeyS: () => this.slide() }[event.code]; if (act && !event.repeat && !this.play.paused) { act(); event.preventDefault(); } };
      window.addEventListener("keydown", this.onKey);
    }
    reset() {
      const now = floor(Date.now()) % 99991; this.random = P.dice(now);
      Object.assign(this, { distance: 0, speed: 9, points: 0, coins: 0, things: [], money: [], gifts: [], sparks: [], next: 46, chain: [], used: new Map(), powers: {}, shield: false, dead: 0, shake: 0, safe: 0, bumped: -9, intro: 1, part: -1, combo: 0, comboAt: -9 });
      this.me = { lane: 0, x: 0, y: 0, vy: 0, ground: true, slide: 0, squash: 0, squashV: 0, turn: 0, was: 0, flip: 0 };
      this.play.side.innerHTML = '<div class="run-coins"></div><div class="run-powers"></div>'; this.drawSide();
    }
    drawSide() { const { side } = this.play; side.firstElementChild.innerHTML = `${Boo.coin()}<b>${this.coins}</b>`; }
    start() { this.speed = 10.5; }

    /* ---- what the player does ---- */
    steer(way) { const { me } = this; if (this.dead || !this.play.running) return; const to = clamp(me.lane + way, -1, 1); if (to === me.lane) return; me.was = me.lane; me.lane = to; me.turn = way; Boo.sound.swish(); }
    jump() { const { me } = this; if (this.dead || !this.play.running || this.powers.rocket) return; if (me.ground) { me.vy = JUMP; me.ground = false; me.slide = 0; me.squashV = 5; Boo.sound.hop(); } else this.wish = this.time; } // pressed a little early: jump on landing
    slide() { const { me } = this; if (this.dead || !this.play.running || this.powers.rocket) return; if (!me.ground) me.vy = min(me.vy, -17); me.slide = SLIDE; Boo.sound.swish(); }

    /* ---- what lies ahead ---- */
    put(kind, lane, at, more = {}) { const thing = { kind, lane, x: lane * LANE, at, v: 0, ...THINGS[kind], ...more }; if (["car", "taxi", "van", "bus"].includes(kind)) thing.tint = colour(kind === "taxi" ? "#ffd34a" : this.random.of(["#ff6b81", "#5aa9f7", "#35b98a", "#ffb02e", "#b98bff", "#7fd6c0"])); this.things.push(thing); return thing; }
    row(lane, at, count, up = 0.75, step = 1.7) { for (let i = 0; i < count; i += 1) this.money.push({ x: lane * LANE, at: at + i * step, y: typeof up === "function" ? up(i / (count - 1 || 1)) : up }); }
    /** Coins along the way of a jump. */
    arc(lane, at, high = 1.9, reach = null) { const long = reach || this.pace() * 0.7; this.row(lane, at - long / 2, 6, (t) => 0.75 + high * 4 * t * (1 - t), long / 5); }
    pace(at = this.next) { return 10.5 + 13.5 * (1 - Math.exp(-at / 1500)); }
    ahead() {
      const { random } = this, at = this.next, hard = min(1, at / 2200), v = this.pace(), lanes = [-1, 0, 1].sort(() => random() - 0.5), [a, b, c] = lanes, gap = 8 + v * (0.72 - 0.18 * hard);
      const plans = [
        () => { this.put("block", a, at); this.arc(a, at); if (random() < 0.4 + hard * 0.5) this.put(random.of(["crates", "car"]), b, at); return 4; },
        () => { this.put("bar", a, at); this.row(a, at - 5, 7, 0.55); if (random() < 0.5 + hard * 0.4) this.put(random.of(["car", "van"]), b, at + 1); return 5; },
        () => { const kinds = ["car", "taxi", "van"]; this.put(random.of(kinds), a, at); this.put(random.of(kinds), b, at + random.from(0, 3)); this.row(c, at - 4, 6); return 5; },
        () => { for (const lane of lanes) this.put(lane === c || random() < 0.5 ? "block" : "cone", lane, at); this.arc(c, at); return 3; },
        () => { for (const lane of lanes) this.put("bar", lane, at); this.row(c, at - 5, 7, 0.55); return 3; },
        () => { this.put("ramp", a, at); const bus = this.put("bus", a, at + 7.4); if (random() < 0.5) { this.put("bus", a, at + 18.2); this.row(a, bus.at - 3, 13, 3.25); } else this.row(a, bus.at - 3, 6, 3.25); this.put(random.of(["car", "crates"]), b, at + 6); if (hard > 0.3) this.put("block", c, at + 12); return 19; },
        () => { this.put("shroom", a, at); const long = v * 0.95; this.arc(a, at + long / 2 + 0.5, 4.4, long); this.put("bus", a, at + 8); this.put("crates", b, at + 4); if (random() < hard) this.put("bar", c, at + 9); return 16; },
        () => { for (let i = 0; i < 4; i += 1) { const lane = i % 2 ? b : a; this.put("cone", lane, at + i * (6 + v * 0.3)); this.row(lane === a ? b : a, at + i * (6 + v * 0.3) - 2, 3); } return 3 * (6 + v * 0.3); },
        () => { this.put("taxi", a, at + 24, { v: 7 }); this.put(random.of(["car", "van"]), b, at + 38, { v: 7 }); this.row(c, at - 2, 9); this.row(a, at + 26, 5); return 40; }, // they come towards you
        () => { this.put("bar", a, at); this.put("block", b, at); this.put("crates", c, at); this.row(a, at - 3, 4, 0.55); this.arc(b, at); return 4; },
        () => { this.put("bus", a, at + 5); this.put("bus", b, at + 9); this.row(c, at - 1, 9); if (hard > 0.25) this.put(random.of(["block", "bar"]), c, at + 14); return 16; },
        () => { for (let i = 0; i < 3; i += 1) this.row(lanes[i], at + i * 7, 4); return 20; },
      ];
      // Early on only the simple ones; the same plan never comes twice in a row.
      const open = at < 140 ? [0, 1, 2, 11] : at < 380 ? [0, 1, 2, 3, 4, 5, 7, 11] : plans.map((_, i) => i); let pick; do pick = random.of(open); while (pick === this.plan); this.plan = pick;
      const long = plans[pick](); this.next = at + long + gap;
      if (at > (this.giftAt || 90)) { this.giftAt = at + 210 + random() * 170; this.gifts.push({ at: at + long + gap * 0.5, x: random.of([-1, 0, 1]) * LANE, y: 1.0, kind: random.of(["magnet", "shield", "double", "rocket", "magnet", "double"]) }); }
    }

    /* ---- the street under the feet ---- */
    street() {
      const first = floor(this.distance / PIECE) - 1;
      for (let i = first; i <= first + AHEAD + 1; i += 1) if (!this.chain[i + 1]) { const part = floor(max(0, i) / PART) % 3; let pick; do pick = part * 3 + floor(this.random() * 3); while (pick === this.chain[i]?.pick && this.random() < 0.9); this.chain[i + 1] = { pick, gate: i > 0 && i % PART === 0 }; }
      for (let i = first + 1; i <= first + AHEAD + 1; i += 1) this.lay(i); this.lay(first);
      const where = this.distance / PIECE / PART, part = floor(where) % 3, within = where % 1, [from, to] = PARTS[part].hours, now = floor(where);
      const after = PARTS[(part + 1) % 3].hours[0] + ((part + 1) % 3 ? 0 : 24), hour = within < 0.92 ? from + (to - from) * within / 0.92 : to + (after - to) * smooth((within - 0.92) / 0.08);
      this.stage.daylight = lightAt(hour); this.night = this.stage.daylight.night;
      if (now !== this.part) { if (this.part >= 0) this.play.shout(Boo.t("run.part"), { tint: "#ffd34a", size: 26, y: 0.24 }); this.part = now; }
    }
    lay(i) { const piece = this.chain[i + 1]; if (!piece) return; const z = this.distance - i * PIECE; this.pieces[piece.pick].add(0, 0, z); if (piece.gate && z < 3) this.batches.arch.add(0, 0, z); }

    /* ---- a moment of running ---- */
    floorAt(x, y) { // how high the ground is under the ghost
      let ground = 0, under = null;
      for (const thing of this.things) {
        if (thing.gone || abs(thing.x - x) > 1.18) continue;
        const z = thing.at - this.distance; if (abs(z) > thing.half + 0.15) continue;
        if (thing.slope) { const h = clamp((thing.half - z) / (thing.half * 2), 0, 1) * thing.top; if (h > ground && y > h - 1.1) { ground = h; under = thing; } } else if ((thing.stand || thing.bounce) && y > thing.top - 0.55 && thing.top > ground) { ground = thing.top; under = thing; }
      }
      return [ground, under];
    }
    move(dt) {
      const { me, powers } = this, goal = this.pace(this.distance);
      this.speed += (goal - this.speed) * ease(1.2, dt); const step = this.speed * dt; this.distance += step;
      const before = me.x, to = me.lane * LANE, way = Math.sign(to - me.x), side = (10 + this.speed * 0.5) * dt; me.x = abs(to - me.x) <= side ? to : me.x + way * side; if (me.x === to) me.turn *= Math.exp(-dt * 12);
      me.slide = max(0, me.slide - dt); const flying = powers.rocket > 0;
      if (flying) { me.y += (5.0 - me.y) * ease(5, dt); me.vy = 0; me.ground = false; } else {
        const [ground, under] = this.floorAt(me.x, me.y);
        if (me.ground) { if (ground < me.y - 0.4) { me.ground = false; me.vy = 0; } else me.y = ground; }
        if (!me.ground) {
          me.vy -= GRAVITY * dt; me.y += me.vy * dt;
          if (me.vy <= 0 && me.y <= ground) {
            me.y = ground;
            if (under?.bounce) { me.vy = 17.5; me.squashV = -9; me.flip = 1; Boo.sound.boing(); Boo.buzz(15); this.burst(me.x, ground, "#ffb3cf", 10); } else { me.ground = true; me.squashV = clamp(me.vy * 0.45, -7, 0); me.vy = 0; me.flip = 0; if (this.time - (this.wish ?? -9) < 0.16) { this.wish = -9; this.jump(); } }
          }
        }
      }
      me.flip = max(0, me.flip - dt * 1.3); me.squashV += (-me.squash * 210 - me.squashV * 14) * dt; me.squash += me.squashV * dt;
      this.safe = max(0, this.safe - dt);
      for (const id of Object.keys(powers)) { powers[id] -= dt; if (powers[id] <= 0) { delete powers[id]; if (id === "rocket") { this.safe = 1.6; me.vy = 2; } } }
      for (const thing of this.things) if (thing.v && thing.at - this.distance < 75) { thing.at -= thing.v * dt; if (!thing.told && thing.at - this.distance < 32) { thing.told = true; Boo.sound.honk(); } }

      // Run into something?
      const tall = me.slide ? 0.78 : TALL;
      if (!flying && !this.safe) for (const thing of this.things) {
        if (thing.gone || thing.slope || thing.bounce) continue;
        const z = thing.at - this.distance; if (abs(z) > thing.half + 0.32 || abs(thing.x - me.x) > 1.16 || me.y > thing.top - (thing.stand ? 0.5 : 0.28) || me.y + tall < (thing.low || 0)) continue;
        if (abs(thing.x - before) > 1.16 && z < thing.half - 0.4) { // brushed the side while changing lanes
          me.lane = me.was; me.turn = -me.turn; this.shake = 0.5; Boo.buzz(40); Boo.sound.thud();
          if (this.time - this.bumped > 5) { this.bumped = this.time; this.speed *= 0.86; this.play.shout(Boo.t("run.close"), { tint: "#ffd34a", size: 22 }); break; }
        }
        if (this.shield) { this.shield = false; this.safe = 1.4; this.shake = 0.6; thing.gone = true; this.burst(thing.x, 1, "#9fe0ff", 34, -z); Boo.sound.thud(); Boo.buzz(50); break; }
        this.crash(); return;
      }

      // Coins and presents.
      const reach = powers.magnet ? 15 : 0;
      for (const coin of this.money) {
        const z = coin.at - this.distance; if (z > 26) continue;
        if (reach && z < reach && z > -1) { const k = ease(9, dt); coin.x += (me.x - coin.x) * k; coin.y += (me.y + 0.9 - coin.y) * k; coin.at -= max(0, z) * k * 0.6; }
        if (abs(z) < 0.75 + step && abs(coin.x - me.x) < 0.95 && abs(coin.y - me.y - 0.75) < 1.1) { coin.gone = true; this.coins += 1; this.combo = this.time - this.comboAt < 0.7 ? this.combo + 1 : 0; this.comboAt = this.time; this.points += 5 * this.times(); Boo.sound.coin(this.combo); this.drawSide(); this.sparks.push({ x: coin.x, y: coin.y, z: -z, vx: 0, vy: 3, vz: 0, age: 0, life: 0.35, tint: [0.79, 0.70, 1], size: 0.9 }); }
      }
      for (const gift of this.gifts) { const z = gift.at - this.distance; if (abs(z) < 0.9 + step && abs(gift.x - me.x) < 1.1 && abs(gift.y - me.y - 0.8) < 1.5) { gift.gone = true; this.power(gift.kind); } }
      const behind = (item) => !item.gone && item.at > this.distance - 14 - (item.half || 0);
      this.money = this.money.filter((coin) => !coin.gone && coin.at > this.distance - 6); this.things = this.things.filter(behind); this.gifts = this.gifts.filter(behind);
      this.points += step * this.times(); this.play.score(this.points, `${Boo.number(this.distance)} ${Boo.t("unit.metre")}`);
    }
    times() { return this.powers.double ? 2 : 1; }
    power(id) {
      Boo.sound.power(); Boo.buzz([15, 30, 15]); this.burst(this.me.x, this.me.y + 1, POWERS[id].tint, 26); this.play.shout(Boo.t(`run.${id}`), { tint: "#fff", size: 26 });
      if (id === "shield") { this.shield = true; return; } this.powers[id] = POWERS[id].time;
      if (id === "rocket") { const from = this.distance + 12, long = this.pace(this.distance) * (POWERS.rocket.time - 0.9); let lane = this.me.lane; for (let s = 0; s < long; s += 2.1) { if (floor(s / 14) !== floor((s - 2.1) / 14)) lane = clamp(lane + this.random.of([-1, 1]), -1, 1); this.money.push({ x: lane * LANE, at: from + s, y: 5.75 }); } }
    }
    burst(x, y, tint, count = 12, z = 0) { for (let i = 0; i < count && this.sparks.length < 140; i += 1) { const a = Math.random() * TAU, r = 1.5 + Math.random() * 4; this.sparks.push({ x, y, z, vx: cos(a) * r, vy: 2 + Math.random() * 5, vz: sin(a) * r, age: 0, life: 0.5 + Math.random() * 0.5, tint: colour(tint), size: 0.2 + Math.random() * 0.25 }); } }
    crash() { this.dead = 0.001; this.shake = 1; this.me.vy = 9; Boo.sound.crash(); Boo.buzz([60, 40, 90]); this.burst(this.me.x, this.me.y + 1, "#ffffff", 30); this.stage.white = 0.5; this.play.end({ delay: 1500 }); }

    frame(dt, running) {
      const { stage, me } = this;
      this.time += dt; stage.time = this.time; stage.white = max(0, stage.white - dt * 2);
      if (this.dead) { this.dead += dt; this.speed *= Math.exp(-dt * 7); this.distance -= dt * 5 * Math.exp(-this.dead * 3); me.vy -= GRAVITY * 0.8 * dt; me.y = max(0, me.y + me.vy * dt); } else if (running) { while (this.next < this.distance + PIECE * AHEAD - 10) this.ahead(); for (let left = dt; left > 0; left -= 0.017) { if (this.dead) break; this.move(min(left, 0.017)); } } else this.distance += this.speed * dt * 0.5;
      this.street(); this.draw(dt, running); stage.render();
      this.pace_(dt);
    }
    /** Fewer pixels when the phone cannot keep up. */
    pace_(dt) { this.frames = (this.frames || 0) + 1; if (this.frames < 40) return; this.slow = dt > 0.027 ? (this.slow || 0) + 1 : max(0, (this.slow || 0) - 0.6); if (this.slow < 24) return; this.slow = 0; const { stage } = this; if (stage.scale > 1.05) stage.scale = max(1, stage.scale * 0.8); else if (stage.quality) { stage.quality = 0; stage.shadowSize = 1024; stage.makeShadow(); } else if (stage.scale > 0.6) stage.scale *= 0.85; }
    /** Sprites do not know that the world is round, so their height is worked out here. */
    dip(z) { const far = max(0, this.stage.bendFrom - z); return far * far * this.stage.bend; }
    draw(dt, running) {
      const { stage, me, time, night, pictures } = this, wide = stage.canvas.clientWidth / (stage.canvas.clientHeight || 1);
      const glow = (x, y, z, size, tint, alpha) => { if (z > -70) stage.sprite(0, x + this.dip(z) * 0.35 * sin(time * 0.11), y - this.dip(z), z, size, size, { colour: tint, alpha }); };
      for (const thing of this.things) {
        const z = this.distance - thing.at; if (z < -PIECE * AHEAD || (thing.kind === "bar" && z > 2)) continue; // a passed sign must not hide the ghost
        this.batches[thing.kind].add(thing.x, 0, z, { tint: thing.tint, yaw: thing.v || thing.kind === "ramp" || thing.kind === "bus" ? 0 : ["car", "taxi", "van"].includes(thing.kind) ? PI : 0 });
        if (night > 0.3 && thing.v) for (const k of [-0.56, 0.56]) glow(thing.x + k, 0.7, z + 1.8, 1.7, [1, 0.9, 0.65], 0.6 * night);
        if (thing.kind === "block") for (const k of [-0.78, 0.78]) glow(thing.x + k, 1.04, z, 0.9, [1, 0.6, 0.15], (0.5 + 0.5 * sin(time * 8 + k * 4)) * (0.25 + 0.5 * night));
      }
      for (const coin of this.money) { const z = this.distance - coin.at; if (z > 6 || z < -95) continue; this.coin.add(coin.x, coin.y, z, { yaw: time * 3 + coin.at * 0.25, scale: 1.05 }); }
      for (const gift of this.gifts) { const z = this.distance - gift.at; if (z < -120) continue; this.batches[gift.kind].add(gift.x, gift.y + 0.15 * sin(time * 3), z, { yaw: time * 2, scale: 1.25 }); glow(gift.x, gift.y, z, 3.2, colour(POWERS[gift.kind].tint), 0.55); stage.sprite(5, gift.x, 0.06 - this.dip(z), z, 1.6, 1.6, { colour: colour(POWERS[gift.kind].tint), alpha: 0.7, flat: 1 }); }
      for (let i = 0; i < 8; i += 1) { const z = -((i * 41 - this.distance * 0.12) % 250 + 250) % 250; this.cloud.add(((i * 53) % 150) - 75, 34 + (i % 3) * 9, z - 40, { scale: 0.9 + (i % 3) * 0.3, glow: 0.22 * (1 - night), tint: [1, 1, 1].map((v, k) => v * (1 - night * [0.55, 0.52, 0.3][k])) }); }

      // The ghost, its board of gifts and what it is wearing.
      const beat = time * (9 + this.speed * 0.32), flying = this.powers.rocket > 0, dead = this.dead, air = !me.ground && !flying && !dead;
      const pitch = dead ? -min(1.5, dead * 5) : me.slide ? -1.12 * smooth(min((SLIDE - me.slide) * 9, me.slide * 9)) : flying ? 1.05 : 0.16 + (air ? clamp(-me.vy * 0.03, -0.25, 0.3) : 0), hide = this.safe && floor(time * 14) % 2 && !dead, bob = me.ground && running ? abs(sin(beat * 0.5)) * 0.13 : 0;
      if (!hide) this.ghosts.add(me.x, me.y + bob + 0.03 + (me.slide ? 0.12 : 0), 0, { yaw: PI - me.turn * 0.45 + (me.flip ? me.flip * TAU : 0), pitch, roll: me.turn * 0.24, wave: 1, tint: this.tint, scale: 1 + me.squash * 0.35, left: flying ? 2.6 : air ? 1.5 : 0.35 + sin(beat) * 0.6, right: flying ? 2.6 : air ? 1.5 : 0.35 - sin(beat) * 0.6, blink: dead ? 1 : 0 });
      const [ground] = dead ? [0] : this.floorAt(me.x, me.y + 0.3); stage.sprite(4, me.x, ground + 0.05, 0, 1.5 / (1 + (me.y - ground) * 0.2), 1.5 / (1 + (me.y - ground) * 0.2), { colour: [0, 0, 0], alpha: 0.3, flat: 1, pull: 0.1 });
      if (this.shield) { stage.sprite(5, me.x, me.y + 0.85, 0.1, 2.5, 2.5, { colour: [0.45, 0.85, 1], alpha: 0.75 + 0.2 * sin(time * 6) }); glow(me.x, me.y + 0.85, 0, 3.4, [0.3, 0.7, 1], 0.3); }
      if (this.powers.magnet) for (let i = 0; i < 2; i += 1) { const t = (time * 1.6 + i / 2) % 1; stage.sprite(5, me.x, me.y + 0.85, 0.05, 5 * (1 - t), 5 * (1 - t), { colour: [1, 0.35, 0.45], alpha: t * 0.6 }); }
      if (flying) { glow(me.x, me.y + 0.3, 0.9, 2.4 + 0.5 * sin(time * 30), [1, 0.55, 0.2], 0.9); if (Math.random() < 0.8) this.sparks.push({ x: me.x, y: me.y + 0.3, z: 0.9, vx: (Math.random() - 0.5) * 2, vy: -1, vz: 6, age: 0, life: 0.4, tint: [1, 0.7, 0.3], size: 0.45 }); }
      if (this.powers.double) glow(me.x, me.y + 1, 0, 3.6, [1, 0.75, 0.25], 0.3);
      this.pets.forEach((gift, i) => { const place = [[-1.0, 1.75, 0.3], [1.0, 1.75, 0.3], [0, 2.55, 0.35]][i], spot = gift.spot ||= [0, 2, 0], k = ease(9 - i, dt); spot[0] += (me.x + place[0] - spot[0]) * k; spot[1] += (me.y + place[1] + 0.12 * sin(time * 3 + i * 2) - spot[1]) * ease(6, dt); const picture = pictures.gift(gift.type, gift.model); if (dead) return; stage.sprite(8, spot[0], spot[1], place[2], 1.6, 1.6, { colour: colour(state.catalog.backdrops[gift.backdrop]?.center || "#b98bff"), alpha: 0.42 }); if (picture.ready) stage.sprite(1, spot[0], spot[1], place[2], 0.72, 0.72, { layer: picture.at }); });
      if (me.ground && running && me.y < 0.1 && Math.random() < dt * 14) this.sparks.push({ x: me.x + (Math.random() - 0.5) * 0.7, y: 0.15, z: 0.5, vx: 0, vy: 0.8, vz: 3, age: 0, life: 0.4, tint: [0.95, 0.92, 1], size: 0.34, soft: true });
      for (const s of this.sparks) { s.age += dt; if (!s.soft) s.vy -= 9 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt + (dead ? 0 : this.speed * dt * 0.4); const left = 1 - s.age / s.life; if (left > 0) stage.sprite(s.soft ? 4 : 6, s.x, s.y, s.z, s.size * (s.soft ? 1.5 - left * 0.5 : left), s.size * (s.soft ? 1.5 - left * 0.5 : left), { colour: s.tint, alpha: s.soft ? left * 0.26 : 1 }); }
      this.sparks = this.sparks.filter((s) => s.age < s.life && s.z < 6);
      if (dead) for (let i = 0; i < 4; i += 1) { const a = time * 4 + i * PI / 2; stage.sprite(6, me.x + cos(a) * 0.8, me.y + 1.9, sin(a) * 0.8, 0.4, 0.4, { colour: [1, 0.85, 0.3] }); }

      // The camera: behind and above, a little to the side of the lane.
      this.intro = max(0, this.intro - dt / 1.7); const s = Boo.calm() ? 0 : this.intro ** 2, shake = this.shake = max(0, this.shake - dt * 2.4), jx = shake * 0.22 * sin(time * 71), jy = shake * 0.2 * sin(time * 57), high = this.high = (this.high ?? 0) + (me.y - (this.high ?? 0)) * ease(me.ground ? 7 : 3.4, dt);
      this.cx = (this.cx ?? 0) + (me.x * 0.62 - (this.cx ?? 0)) * ease(8, dt);
      stage.eye = [this.cx + jx + s * 9, 4.15 + high * 0.75 + jy + s * 3, 7.4 - s * 11]; stage.target = [this.cx * 1.15 + jx * 0.5, 1.35 + high * 0.72 - s * 0.4, -6.5 + s * 6]; stage.fov = (wide < 0.8 ? 1.12 : wide < 1.3 ? 1.0 : 0.82) + (this.speed - 10) * 0.008 + (flying ? 0.12 : 0);
      stage.fog = [52, 0.012, 0.010, 0.95]; stage.shadowMiddle = [0, 0, -13];
      this.drawPowers();
    }
    drawPowers() {
      const box = this.play.side.lastElementChild, list = [...Object.keys(this.powers), ...(this.shield ? ["shield"] : [])], key = list.join();
      if (key !== this.powerKey) { this.powerKey = key; box.innerHTML = list.map((id) => `<span data-power="${id}" style="--c:${POWERS[id].tint}">${Boo.icon(POWERS[id].icon)}</span>`).join(""); }
      for (const node of box.children) { const id = node.dataset.power; node.style.setProperty("--p", id === "shield" ? 1 : this.powers[id] / POWERS[id].time); }
    }
    destroy() { window.removeEventListener("keydown", this.onKey); this.stage?.destroy(); }
  }
  Boo.GAMES.run = Run;
})(window.Boo = window.Boo || {});
