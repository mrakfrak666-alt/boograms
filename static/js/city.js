/* Bootown: a small island with a round square in the middle, streets, a park, a beach and a hill.
   Everything is placed by hand or by repeatable dice, so the town is the same for everyone. */
(function (Boo) {
  "use strict";
  const { SURFACE, mix, unit, TAU } = Boo.three, { sin, cos, abs, max, min, PI, hypot, atan2, sqrt } = Math, P = Boo.props;
  const { neon: NEON, leaf: LEAF, shiny: SHINY, bulb: BULB, flag: FLAG } = SURFACE;
  const SPAN = 304, SEA = -0.55, POND = -0.30, CELL = 38, TILES = 8;
  const smooth = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  /* ---- the lie of the land ---- */
  /** Metres to the edge of the island: positive on land. */
  const inland = (x, z) => { const a = atan2(z, x); return 113 + 5 * sin(2 * a + 0.6) + 3.5 * sin(3 * a + 2.1) + 2 * sin(5 * a + 0.7) - hypot(x, z); };
  const LAKE = [-34, 35];
  const inLake = (x, z) => { const u = x - LAKE[0], v = z - LAKE[1], a = atan2(v, u); return 10.6 + 1.5 * sin(2 * a + 1) + 1.0 * sin(3 * a) - hypot(u, v); };
  function height(x, z) {
    const edge = inland(x, z), slope = max(0, (16 - edge) / 16);
    let y = -1.17 * slope * slope;
    const up = max(0, 1 - hypot(x, z + 92) / 27); y += 9 * up * up * (3 - 2 * up);
    const deep = inLake(x, z); if (deep > -2) y -= 1.8 * smooth(-1.2, 3.2, deep);
    return max(-5, y);
  }
  const wave = (x, z) => 0.5 + 0.25 * sin(x * 0.31 + 1.7 * sin(z * 0.17)) + 0.25 * sin(z * 0.27 + 1.3 * sin(x * 0.23 + 2));
  function groundColour(x, z) {
    const edge = inland(x, z), lake = inLake(x, z), n = wave(x, z), fine = 0.5 + 0.5 * sin(x * 1.9 + z * 1.3) * sin(z * 2.3 - x * 0.7);
    const grass = mix(mix("#6fae66", "#93c574", n), "#5f9f63", fine * 0.35), sand = mix("#f4dfb2", "#e8cb96", fine);
    let c = mix(grass, sand, smooth(17, 11, edge + n * 3)); c = mix(c, "#c9ab7c", smooth(6.5, 3.5, edge)); c = mix(c, "#4f7f86", smooth(2, -6, edge));
    if (lake > -2.4) c = mix(c, lake > 0.8 ? "#5c8f8a" : "#dcc592", smooth(-2.4, -1.0, lake));
    const town = max(abs(x), abs(z)); // paved yards everywhere inside the ring road except the park
    if (town < 56 && !(x < -6 && z > 6)) c = mix("#bdb1c9", "#aea1bd", fine * 0.7 + n * 0.3);
    return c;
  }

  /* ---- building the town ---- */
  async function build(progress = () => {}, pause = () => Promise.resolve()) {
    const tiles = Array.from({ length: TILES * TILES }, () => new Boo.Shape(2048)), city = { height, inland, inLake, sea: SEA, pond: POND, span: SPAN, solids: [], places: [], lights: [], coins: [], walks: [], roads: {}, signs: [], stands: [], bounce: [], smoke: [], glows: [], shade: [] };
    const tile = (x, z) => tiles[min(TILES - 1, max(0, Math.floor((x + SPAN / 2) / CELL))) + TILES * min(TILES - 1, max(0, Math.floor((z + SPAN / 2) / CELL)))];
    /** Draw something at a place, turned so that its front looks where `yaw` says. */
    const put = (x, z, yaw, action, y = height(x, z)) => tile(x, z).at({ x, y, z, yaw }, action);
    /** A box one cannot walk through; one can stand on it when it is low enough to jump on. */
    const solid = (x, z, w, d, top, { yaw = 0, base = -9, shade = false } = {}) => { city.solids.push({ x, z, hw: w / 2, hd: d / 2, c: cos(yaw), s: sin(yaw), top, base, reach: hypot(w, d) / 2 }); if (shade) city.shade.push([x, z, w, d, yaw]); };
    const post = (x, z, r, top = 5) => city.solids.push({ x, z, r, top, base: -9, reach: r });
    const light = (x, z, reach, tint, power = 1) => city.lights.push([x, z, reach, Boo.three.linear(tint), power]);
    const lampAt = (x, z, yaw, options = {}) => { const y = height(x, z); put(x, z, yaw, (s) => P.lamp(s, 0, 0, 0, 0, options)); post(x, z, 0.2); const tall = (options.tall || 4.3) - 0.06; for (const k of options.double ? [-1, 1] : [1]) { const u = x + sin(yaw) * 0.78 * k, v = z + cos(yaw) * 0.78 * k; light(u, v, 9.5, "#ffb765", 0.9); city.glows.push([u, y + tall, v, "#ffcf8a", 2.1]); } };
    const treeAt = (x, z, random, options = {}) => { const s = tile(x, z); P.tree(s, x, height(x, z), z, random, options); post(x, z, 0.32 * (options.size || 1)); };
    const spot = (x, z, up = 0.9) => city.coins.push([x, height(x, z) + up, z]);

    /* The ground itself. */
    const step = 2.4, half = SPAN / 2 - 2;
    for (let i = 0; i < TILES; i += 1) for (let k = 0; k < TILES; k += 1) {
      const s = new Boo.Shape(1024), x0 = -SPAN / 2 + i * CELL, z0 = -SPAN / 2 + k * CELL, count = Math.ceil(CELL / step), size = CELL / count, ids = [];
      for (let a = 0; a <= count; a += 1) for (let b = 0; b <= count; b += 1) { const x = x0 + a * size, z = z0 + b * size, y = height(x, z), n = unit([height(x - 0.6, z) - height(x + 0.6, z), 1.2, height(x, z - 0.6) - height(x, z + 0.6)]); ids.push(s.vertex(x, y, z, n[0], n[1], n[2], groundColour(x, z))); }
      for (let a = 0; a < count; a += 1) for (let b = 0; b < count; b += 1) { const p = a * (count + 1) + b, q = p + count + 1; if (min(...[p, p + 1, q, q + 1].map((id) => s.f[id * 5 + 1])) < -4.6) continue; s.face(ids[p], ids[p + 1], ids[q + 1], ids[q]); }
      if (s.total) { s.flat = true; (city.ground ||= []).push(s); }
    }
    progress(0.12); await pause();

    /* ---- streets ---- */
    const ASPHALT = "#4a4560", WALK = "#c6bad0", KERB = "#e2d8e8", PAINT = "#f4ecd8", ringHalf = 62, corner = 16;
    /** A strip along a path from one side offset to another; `y` above the ground. */
    const strip = (path, from, to, y, tint, { closed = false, side = false, surface = 0 } = {}) => {
      const count = path.length, last = closed ? count : count - 1, normal = (i) => { const a = path[closed ? (i - 1 + count) % count : max(0, i - 1)], b = path[closed ? (i + 1) % count : min(count - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
      const at = (i, offset, up = y) => { const p = path[i % count], n = normal(i % count), x = p[0] + n[0] * offset, z = p[1] + n[1] * offset; return [x, max(0, height(x, z)) + up, z]; };
      for (let i = 0; i < last; i += 1) {
        const a = at(i, from), b = at(i, to), c = at(i + 1, to), d = at(i + 1, from), s = tile((a[0] + c[0]) / 2, (a[2] + c[2]) / 2);
        s.quad(a, b, c, d, Array.isArray(tint) ? tint[i % tint.length] : tint, surface, [0, 1, 0]);
        if (side) for (const [o, k] of [[from, -1], [to, 1]]) { const n = normal(i % count), m = normal((i + 1) % count), p = at(i, o), q = at(i + 1, o); s.quad(p, q, [q[0], q[1] - y - 0.05, q[2]], [p[0], p[1] - y - 0.05, p[2]], KERB, 0, unit([(n[0] + m[0]) * k, 0, (n[1] + m[1]) * k])); }
      }
    };
    const line = (x0, z0, x1, z1, size = 3) => { const count = max(1, Math.round(hypot(x1 - x0, z1 - z0) / size)); return Array.from({ length: count + 1 }, (_, i) => [x0 + (x1 - x0) * i / count, z0 + (z1 - z0) * i / count]); };
    const arc = (cx, cz, r, a, b, size = 2) => { const count = max(3, Math.round(abs(b - a) * r / size)); return Array.from({ length: count + 1 }, (_, i) => { const t = a + (b - a) * i / count; return [cx + cos(t) * r, cz + sin(t) * r]; }); };
    /** The rounded square of the ring road, moved outwards by `offset`. */
    const square = (offset) => { const h = ringHalf + offset, r = corner + offset, m = ringHalf - corner; return [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([sx, sz, turn]) => { const bend = arc(sx * m, sz * m, r, turn * PI / 2, (turn + 1) * PI / 2, 2.6), end = bend[bend.length - 1], next = [[m * -1, h], [-h, -m], [m, -h], [h, m]][turn]; return [...bend, ...line(end[0], end[1], next[0], next[1], 3).slice(1, -1)]; }); };
    const ring = square(0);
    strip(ring, -4.6, 4.6, 0.025, ASPHALT, { closed: true });
    const dashes = (path, closed) => path.forEach((p, i) => { if (i % 2 || (!closed && i === path.length - 1)) return; const q = path[(i + 1) % path.length], yaw = atan2(q[0] - p[0], q[1] - p[1]); if (hypot(q[0] - p[0], q[1] - p[1]) > 1) tile(p[0], p[1]).at({ x: (p[0] + q[0]) / 2, y: 0.045, z: (p[1] + q[1]) / 2, yaw }, (s) => s.floor(0, 0, 0, 0.16, 1.5, PAINT)); });
    dashes(ring, true);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const from = 27.4, to = ringHalf - 4.6, path = line(dx * from, dz * from, dx * to, dz * to);
      strip(path, -4.6, 4.6, 0.03, ASPHALT); dashes(path.slice(2, -2), false);
      for (const k of [-1, 1]) strip(line(dx * 30.4 + dz * k * 6.1, dz * 30.4 + dx * k * 6.1, dx * (to + 0.05) + dz * k * 6.1, dz * (to + 0.05) + dx * k * 6.1), -1.5, 1.5, 0.15, [WALK, "#beb1c9"], { side: true });
      for (const at of [32.2, 54.6]) for (let i = -4; i <= 4; i += 1) { const x = dx * at + dz * i * 0.98, z = dz * at + dx * i * 0.98; tile(x, z).floor(x, 0.05, z, dx ? 2.6 : 0.52, dx ? 0.52 : 2.6, PAINT); }
    }
    strip(arc(0, 0, 23.4, 0, TAU, 2).slice(0, -1), -4.5, 4.5, 0.028, ASPHALT, { closed: true });
    for (let q = 0; q < 4; q += 1) {
      const gap = Math.asin(4.6 / 29.4); strip(arc(0, 0, 29.4, q * PI / 2 + gap, (q + 1) * PI / 2 - gap, 1.8), -1.5, 1.5, 0.15, [WALK, "#beb1c9"], { side: true });
      const [sx, sz] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][q];
      // Inner and outer pavement of the ring road, broken where the avenues cross it.
      for (const [offset, start] of [[-6.1, 4.6], [6.1, q === 0 || q === 1 || q === 2 || q === 3 ? 4.6 : 0]]) {
        const h = ringHalf + offset, r = corner + offset, m = ringHalf - corner, bend = arc(sx * m, sz * m, r, q * PI / 2, (q + 1) * PI / 2, 2), a = q % 2 ? [sx * start, sz * h] : [sx * h, sz * start], b = q % 2 ? [sx * h, sz * start] : [sx * start, sz * h];
        strip([...line(a[0], a[1], bend[0][0], bend[0][1], 3), ...bend.slice(1, -1), ...line(bend[bend.length - 1][0], bend[bend.length - 1][1], b[0], b[1], 3)], -1.5, 1.5, 0.15, [WALK, "#beb1c9"], { side: true });
      }
    }
    city.roads = { ring: square(-2.2), back: square(2.2).reverse(), round: arc(0, 0, 23.4, 0, TAU, 2).slice(0, -1).reverse() };
    progress(0.2); await pause();

    /* ---- the square ---- */
    const middle = tile(0, 0);
    for (const [r0, r1, tint] of [[0, 5, "#e8dff0"], [5, 8, "#d9cde6"], [8, 9, "#b79fe0"], [9, 13.4, "#e6dcee"], [13.4, 14.2, "#b79fe0"], [14.2, 18.9, "#d9cde6"]]) for (let i = 0; i < 40; i += 1) { const a = i / 40 * TAU, b = (i + 1) / 40 * TAU, q = (r, t) => [cos(t) * r, 0.15, sin(t) * r]; middle.quad(q(r0, a), q(r1, a), q(r1, b), q(r0, b), i % 2 ? tint : mix(tint, "#ffffff", 0.18), 0, [0, 1, 0]); }
    middle.lathe(0, 0, 0, [[18.9, 0], [18.9, 0.15], [18.9, 0.15], [18.6, 0.16]], KERB, { seg: 60 });
    middle.lathe(0, 0.12, 0, [[5.2, 0], [5.25, 0.55], [5.25, 0.55], [5.1, 0.68], [4.75, 0.68], [4.65, 0.55], [4.65, 0.55], [4.6, 0.1]], "#f3ecf8", { seg: 40 }); middle.tube(0, 0.14, 0, 4.7, 4.7, 0.1, "#5cc7d8", { seg: 32 });
    middle.lathe(0, 0.2, 0, [[1.15, 0], [0.75, 0.5], [0.5, 1.2], [0.62, 1.7], [2.3, 2.15], [2.45, 2.3], [2.4, 2.42], [2.05, 2.3], [0.4, 2.05]], "#f3ecf8", { seg: 26 }); middle.tube(0, 2.3, 0, 2.1, 2.1, 0.08, "#5cc7d8", { seg: 24 }); middle.lathe(0, 2.2, 0, [[0.95, 0], [0.8, 0.45], [0.9, 0.7], [0.9, 0.7], [0, 0.72]], "#d9b04a", { seg: 20, surface: SHINY });
    post(0, 0, 5.2, 0.82); post(0, 0, 1.2, 3); light(0, 0, 13, "#7fd8ff", 0.7);
    for (let i = 0; i < 8; i += 1) {
      const a = i / 8 * TAU + TAU / 16, x = cos(a) * 16.8, z = sin(a) * 16.8, b = a + TAU / 8, u = cos(b) * 16.8, v = sin(b) * 16.8;
      lampAt(x, z, -a - PI / 2 + PI, { double: true, tall: 4.7 });
      P.garland(middle, [x, 4.75, z], [u, 4.75, v], { sag: 0.9 });
      if (i % 2) P.garland(middle, [x, 4.8, z], [cos(a) * 1.1, 5.7, sin(a) * 1.1], { sag: 0.5, step: 1.3 });
      const c = a + TAU / 16; if (i % 2 === 0) { P.bench(middle, cos(c) * 11.4, 0.15, sin(c) * 11.4, -c - PI / 2 + PI); solid(cos(c) * 11.4, sin(c) * 11.4, 1.8, 0.8, 0.62, { yaw: -c + PI / 2 }); } else { middle.at({ x: cos(c) * 11.6, y: 0.15, z: sin(c) * 11.6, yaw: -c + PI / 2 }, (s) => P.planter(s, 0, 0, 0, P.dice(i + 60), 2.6, 0.9)); solid(cos(c) * 11.6, sin(c) * 11.6, 2.6, 0.9, 0.62, { yaw: -c + PI / 2 }); }
    }

    /* ---- places people come for. The front of each looks at the square. ---- */
    const toward = (x, z) => atan2(-x, -z);
    const landmark = (id, x, z, yaw, w, d, tall, draw, { door = d / 2 + 1.6, reach = 3.4, y = 0 } = {}) => { put(x, z, yaw, draw, y); if (w) solid(x, z, w, d, tall, { yaw, shade: true }); city.places.push({ id, x: x + sin(yaw) * door, z: z + cos(yaw) * door, r: reach + 2.4, mark: [x, tall + 2.2, z], centre: [x, z] }); };

    landmark("market", 34, -34, toward(34, -34), 17, 11, 9.4, (s) => { // Boogment, the auction house
      const stone = "#eafaf6", teal = "#0f9d90", dark = "#0b6f68", random = P.dice(3);
      s.box(0, 0, 0, 18.4, 0.45, 12.6, "#cfe6e1", { bevel: 0.08 }); s.box(0, 0.4, 0.2, 17.4, 0.4, 12.0, "#dcefeb", { bevel: 0.08 }); for (let i = 0; i < 4; i += 1) s.box(0, i * 0.2, 7.6 - i * 0.42, 9.5, 0.2, 0.9, "#cfe6e1", { bevel: 0.03 });
      s.box(0, 0.7, -1, 16, 6.6, 9, stone, { bevel: 0.15 }); s.box(0, 7.0, 0.4, 17.6, 0.7, 12, "#ffffff", { bevel: 0.1 });
      for (let i = 0; i < 6; i += 1) { const x = -7.4 + i * 2.96; s.lathe(x, 0.8, 5.2, [[0.62, 0], [0.62, 0.25], [0.48, 0.4], [0.42, 1.2], [0.38, 5.6], [0.5, 5.9], [0.64, 6.0], [0.64, 6.25]], "#ffffff", { seg: 14 }); }
      s.gable(0, 7.7, 0.4, 17.4, 2.6, 12, teal, { over: 0.2, wall: "#ffffff" }); s.lathe(0, 8.8, -0.6, [[3.4, 0], [3.4, 1.0], [3.4, 1.0], [3.6, 1.1], [3.3, 1.5], [2.6, 2.7], [1.4, 3.5], [0, 3.8]], dark, { seg: 22, colours: ["#ffffff", "#ffffff", "#ffffff", "#ffffff", teal, teal, teal, teal] }); s.ball(0, 13.0, -0.6, 0.5, 0.62, 0.5, "#ffd34a", { surface: NEON, detail: 2 });
      s.box(0, 0.8, 3.5, 3.4, 4.6, 0.3, dark, { bevel: 0.05 }); for (const k of [-1, 1]) { s.box(k * 0.78, 0.8, 3.62, 1.4, 4.2, 0.2, "#ffb52e", { bevel: 0.05, surface: SHINY }); s.box(k * 0.78, 1.2, 3.74, 1.0, 3.3, 0.06, "#1d8f86", { bevel: 0.03 }); s.ball(k * 0.22, 2.7, 3.82, 0.09, 0.09, 0.09, "#fff3c2"); }
      s.at({ z: 3.5 }, () => { for (const x of [-6, -3.6, 3.6, 6]) P.windowAt(s, x, 2.0, 1.2, 3.0, random, { trim: "#ffffff" }); });
      for (const k of [-1, 1]) s.at({ x: k * 8, z: -1, yaw: k * PI / 2 }, () => { for (const x of [-2.8, 0, 2.8]) P.windowAt(s, x, 2.0, 1.3, 3.0, random, { trim: "#ffffff" }); });
      s.at({ y: 11.1, z: 6.0 }, () => { s.box(0, -1.35, -0.25, 12.8, 2.7, 0.24, "#0c4a48", { bevel: 0.1 }); P.neonText(s, "boogment", 1.75, "#5ffff0", { radius: 0.1 }); s.box(0, -1.5, -0.1, 13.2, 0.09, 0.12, "#ffd34a", { surface: NEON, bevel: 0 }); s.box(0, 1.42, -0.1, 13.2, 0.09, 0.12, "#ffd34a", { surface: NEON, bevel: 0 }); }); for (const k of [-5, 5]) s.box(k, 9.0, 5.6, 0.16, 1.2, 0.16, "#4a4463", { bevel: 0 });
      for (const k of [-1, 1]) { s.box(k * 6.2, 0.45, 7.2, 1.3, 1.1, 1.3, "#ffffff", { bevel: 0.08 }); s.ball(k * 6.2, 1.95, 7.2, 0.62, 0.5, 0.62, "#ffb52e", { surface: SHINY, detail: 2 }); }
    }, { door: 8.8, reach: 4.2 });
    light(27, -27, 11, "#3ff0e0", 0.7);

    landmark("shop", 34, 34, toward(34, 34), 12.6, 12.6, 9, (s) => { // the gift shop is itself a gift
      const pink = "#ff86ad", ribbon = "#ffd34a", random = P.dice(5);
      s.box(0, 0, 0, 13.2, 0.35, 13.2, "#d9cde6", { bevel: 0.06 }); s.box(0, 0.2, 0, 12.2, 7.0, 12.2, pink, { bevel: 0.3 }); s.box(0, 6.7, 0, 13.2, 2.0, 13.2, "#ff6d9b", { bevel: 0.35 });
      for (const [w, d] of [[2.0, 12.5], [12.5, 2.0]]) s.box(0, 0.2, 0, w, 6.6, d, ribbon, { bevel: 0.08 }); for (const [w, d] of [[2.1, 13.5], [13.5, 2.1]]) s.box(0, 6.68, 0, w, 2.1, d, "#ffdd6b", { bevel: 0.08 });
      for (let i = 0; i < 4; i += 1) s.at({ y: 9.6, yaw: i * PI / 2 + PI / 4 }, () => s.at({ x: 2.0, roll: 0.62 }, () => s.ring(0, 0, 0, 1.75, 0.5, ribbon, { seg: 20, side: 8, flat: false }))); s.ball(0, 9.6, 0, 0.95, 0.8, 0.95, "#ffbf1f", { detail: 2 });
      for (let i = 0; i < 26; i += 1) { const f = i % 4, u = ((i * 37) % 100) / 100 * 10 - 5, v = 1.1 + ((i * 53) % 100) / 100 * 5; if (abs(u) > 1.5 && (f || abs(u) > 4.9 || v > 4.4)) s.at({ yaw: f * PI / 2 }, () => s.ball(u, v, 6.1, 0.28, 0.28, 0.05, "#ffd9e6", { detail: 1 })); }
      s.at({ z: 6.12 }, () => { s.box(0, 0.15, 0.1, 2.6, 3.5, 0.3, "#fff7ea", { bevel: 0.08 }); s.at({ z: 0.26 }, () => P.door(s, 0, 0.3, 1.7, 2.75, "#9a6bff", random)); for (const k of [-1, 1]) { s.box(k * 3.55, 0.7, 0.05, 3.0, 3.0, 0.3, "#fff7ea", { bevel: 0.08 }); s.quad([k * 3.55 - 1.3, 0.95, 0.22], [k * 3.55 + 1.3, 0.95, 0.22], [k * 3.55 + 1.3, 3.45, 0.22], [k * 3.55 - 1.3, 3.45, 0.22], "#9ec9ee", SURFACE.window + 8, [0, 0, 1]); } P.awning(s, 0, 4.35, 11.2, 1.5, "#9a6bff"); s.at({ y: 5.45, z: 0.35 }, () => { s.box(0, -0.72, -0.16, 5.6, 1.45, 0.2, "#7a2f58", { bevel: 0.08 }); P.neonText(s, "gifts", 1.05, "#fff0a8", { radius: 0.075 }); }); });
      for (const k of [-1, 1]) s.at({ x: k * 5.2, z: 7.6, scale: 1.5, yaw: k * 0.4 }, () => { s.box(0, 0, 0, 0.8, 0.62, 0.8, k > 0 ? "#5aa9f7" : "#35b98a", { bevel: 0.05 }); s.box(0, 0.6, 0, 0.9, 0.18, 0.9, k > 0 ? "#7bbcff" : "#5fd3a8", { bevel: 0.05 }); s.box(0, 0.003, 0, 0.16, 0.8, 0.92, "#fff7ea", { bevel: 0 }); s.ball(0, 0.86, 0, 0.2, 0.13, 0.2, "#fff7ea"); });
    }, { door: 8.6, reach: 3.8 });
    light(27.5, 27.5, 10, "#ff9fc4", 1.0);

    landmark("arcade", -34, -34, toward(-34, -34), 0, 12, 9, (s) => { // open at the front, so the machines can be seen
      const wall = "#3a2470", deep = "#271650", hot = "#ff4fc3", cold = "#4ff0ff";
      s.box(0, 0, 0, 16.4, 0.3, 12.6, "#4a3a7a", { bevel: 0.05 }); s.box(0, 0.2, -5.6, 16, 6.6, 0.8, wall, { bevel: 0.1 }); for (const k of [-1, 1]) s.box(k * 7.6, 0.2, 0, 0.8, 6.6, 12, wall, { bevel: 0.1 }); s.box(0, 6.6, 0, 16.6, 1.0, 12.6, deep, { bevel: 0.15 }); s.floor(0, 0.32, 0.2, 14.4, 11.2, "#5a45a0");
      for (let i = 0; i < 7; i += 1) for (let k = 0; k < 5; k += 1) if ((i + k) % 2) s.floor(-6 + i * 2, 0.33, -4.2 + k * 2.1, 2, 2.1, "#48358a");
      s.box(0, 4.9, 6.1, 16, 1.9, 0.5, deep, { bevel: 0.08 }); for (const [y, c] of [[4.95, hot], [6.72, cold]]) s.box(0, y, 6.38, 16.1, 0.1, 0.1, c, { surface: NEON, bevel: 0 }); for (const k of [-1, 1]) for (const [x, c] of [[8.02, hot], [7.2, cold]]) s.box(k * x, 0.3, 6.05, 0.1, 6.4, 0.1, c, { surface: NEON, bevel: 0 });
      s.at({ y: 5.85, z: 6.45 }, () => P.neonText(s, "arcade", 1.25, "#fff36b", { radius: 0.085 }));
      s.at({ y: 7.6, z: 1.5 }, () => { // a ghost of pixels on the roof
        const rows = ["00111100", "01111110", "11111111", "12211221", "12311231", "11111111", "11111111", "11111111", "10110110"], size = 0.52, tint = { 1: "#7f55dc", 2: "#f6f0ff", 3: "#2a1550" };
        rows.forEach((row, y) => [...row].forEach((c, x) => { if (c !== "0") s.box((x - 3.5) * size, (rows.length - 1 - y) * size, 0, size * 0.96, size * 0.96, size * 0.96, tint[c], { surface: c === "3" ? 0 : NEON, bevel: 0.03 }); }));
      });
      for (let i = 0; i < 3; i += 1) s.at({ x: -4.5 + i * 4.5, y: 6.4, z: 0 }, () => s.box(0, 0, 0, 2.6, 0.12, 0.3, i % 2 ? cold : hot, { surface: NEON, bevel: 0 }));
      [["#ff5f8f", "#ffd3e4"], ["#ffb02e", "#fff1b8"], ["#4fc8ff", "#d6f5ff"], ["#5fe08a", "#dcffe6"]].forEach(([tint, screen], i) => s.at({ x: -5.1 + i * 3.4, y: 0.3, z: -3.6 }, () => {
        s.box(0, 0, 0, 1.5, 1.1, 1.3, tint, { bevel: 0.06 }); s.box(0, 1.0, -0.3, 1.5, 1.7, 0.7, tint, { bevel: 0.06 }); s.box(0, 2.5, -0.1, 1.6, 0.5, 1.1, mix(tint, "#000000", 0.35), { bevel: 0.06 }); s.box(0, 2.6, 0.46, 1.3, 0.28, 0.04, screen, { surface: NEON, bevel: 0 });
        s.at({ y: 1.75, z: 0.12, pitch: -0.18 }, () => { s.box(0, -0.52, 0, 1.24, 1.0, 0.06, "#16102e", { bevel: 0.02 }); s.box(0, -0.42, 0.035, 1.02, 0.8, 0.03, screen, { surface: NEON, bevel: 0 }); }); s.at({ y: 1.08, z: 0.42, pitch: 0.25 }, () => { s.box(0, 0, 0, 1.4, 0.1, 0.62, "#2a1f4e", { bevel: 0.03 }); s.rope([[-0.35, 0.08, 0], [-0.35, 0.32, 0]], 0.03, "#d9dbe8"); s.ball(-0.35, 0.36, 0, 0.09, 0.09, 0.09, "#ff3448", { surface: SHINY }); for (const k of [0, 1, 2]) s.tube(0.1 + k * 0.2, 0.09, 0.04 * (k % 2), 0.065, 0.065, 0.06, ["#ffd34a", "#4ff0ff", "#5fe08a"][k], { seg: 8, surface: NEON }); });
      }));
    }, { door: 1.2, reach: 5.2 });
    { const x = -34, z = -34, yaw = toward(x, z), c = cos(yaw), v = sin(yaw), way = (a, b) => [x + a * c + b * v, z - a * v + b * c]; solid(...way(0, -5.6), 16, 0.8, 8, { yaw }); for (const k of [-1, 1]) solid(...way(k * 7.6, 0), 0.8, 12, 8, { yaw }); for (let i = 0; i < 4; i += 1) solid(...way(-5.1 + i * 3.4, -3.6), 1.6, 1.5, 3, { yaw }); solid(x, z, 16.6, 12.6, 7.6, { yaw, base: 6.4 }); city.shade.push([x, z, 16, 12, yaw]); city.machines = [0, 1, 2, 3].map((i) => way(-5.1 + i * 3.4, -2.0)); light(-29, -29, 12, "#ff5fd0", 0.8); light(-34, -34, 9, "#8f7bff", 1.2); }
    progress(0.34); await pause();

    /* The big wheel by the sea: this is the upgrader. */
    city.wheel = { x: -92, y: 17.4, z: 0, r: 14 };
    landmark("wheel", -92, 0, PI / 2, 0, 6, 32, (s) => {
      for (const k of [-1, 1]) for (const e of [-1, 1]) s.rope([[e * 7.5, 0, k * 2.6], [0, 17.4, k * 1.5]], 0.32, "#f3ecf8", { side: 8 }); for (const k of [-1, 1]) for (const h of [4, 9]) s.rope([[-7.5 * (1 - h / 17.4), h, k * (2.6 - h * 0.063)], [7.5 * (1 - h / 17.4), h, k * (2.6 - h * 0.063)]], 0.14, "#d9cde6", { side: 6 }); s.at({ y: 17.4, pitch: PI / 2 }, () => s.tube(0, -2, 0, 0.7, 0.7, 4, "#ffd34a", { seg: 14, base: true, surface: SHINY }));
      s.box(0, 0, 0, 20, 0.3, 9, "#cdb7e6", { bevel: 0.06 }); s.box(0, 0.25, 0, 7, 0.5, 5, "#b79fe0", { bevel: 0.08 }); s.at({ y: 32.4, z: 0 }, () => { s.lathe(0, 0, 0, [[0, 0], [0.75, 1.6], [0, 1.9]], "#ffffff", { seg: 4, surface: NEON }); });
      s.at({ x: 8.6, z: 5.4 }, () => { s.box(0, 0, 0, 2.6, 2.6, 2.6, "#7a5cf5", { bevel: 0.1 }); s.box(0, 1.1, 1.32, 1.7, 1.0, 0.05, "#fff1cf", { surface: BULB, bevel: 0.02 }); s.box(0, 1.0, 1.5, 2.2, 0.12, 0.5, "#fff7ea", { bevel: 0.03 }); P.awning(s, 0, 2.75, 2.7, 1.9, "#ff6b81"); s.hip(0, 2.6, 0, 2.6, 1.0, 2.6, "#ff6b81", { over: 0.35 }); });
    }, { door: 6.4, reach: 4.6, y: height(-92, 0) });
    solid(-92, 0, 6, 8, 0.78); for (const k of [-1, 1]) for (const e of [-1, 1]) post(-92 + k * 2.6, e * 7.4, 0.5, 9); { const x = -92 + 5.4, z = -8.6; solid(x, z, 2.7, 2.7, 3.6); } light(-86, 0, 16, "#b98bff", 0.6);
    strip(line(-ringHalf - 4.6, 0, -86, 0, 2.6), -3.2, 3.2, 0.06, ["#e6dcee", "#d9cde6"]);

    /* Home at the end of the southern street. */
    city.home = { x: 0, z: 90, yaw: PI, sign: [0, 11.0, 86.2], stands: [] };
    landmark("home", 0, 91, PI, 12.4, 9.4, 6.6, (s) => {
      const random = P.dice(77), lilac = "#cdb9f7", roof = "#5b3fb8";
      s.box(0, 0, 0, 12.8, 0.45, 9.8, "#b5aec0", { bevel: 0.05 }); s.box(0, 0.3, 0, 12, 6.2, 9, lilac, { bevel: 0.18 }); s.gable(0, 6.5, 0, 12, 3.6, 9, roof, { over: 0.8, wall: "#bfa8f0" }); s.box(0, 3.35, 0, 12.3, 0.22, 9.3, "#fff8ec", { bevel: 0.05 });
      s.box(-3.4, 7.6, -1.6, 1.0, 3.2, 1.0, "#b0705f", { bevel: 0.05 }); s.box(-3.4, 10.7, -1.6, 1.25, 0.24, 1.25, "#e9dccb", { bevel: 0.05 });
      s.at({ z: 4.5 }, () => {
        P.door(s, 0, 0.45, 1.6, 2.5, "#ffb52e", random); s.box(0, 0, 1.0, 3.6, 0.22, 2.2, "#e6dcee", { bevel: 0.05 }); s.box(0, 0.2, 0.7, 3.0, 0.22, 1.5, "#e6dcee", { bevel: 0.05 }); for (const k of [-1, 1]) { s.lathe(k * 1.6, 0.2, 1.55, [[0.2, 0], [0.15, 0.2], [0.13, 2.8], [0.2, 3.0]], "#fff8ec", { seg: 10 }); }
        s.gable(0, 3.2, 0.9, 4.0, 1.1, 2.4, roof, { over: 0.3, wall: "#fff8ec" });
        for (const x of [-4, 4]) { P.windowAt(s, x, 1.2, 1.9, 1.7, random, { box: true }); P.windowAt(s, x, 4.2, 1.5, 1.5, random, { box: true, shutters: "#7a5cf5" }); } P.windowAt(s, 0, 4.4, 1.4, 1.3, random, {});
        for (const k of [-1, 1]) { s.box(k * 1.15, 2.2, 0.16, 0.16, 0.34, 0.16, "#3f3a58", { bevel: 0.02 }); s.ball(k * 1.15, 2.2, 0.24, 0.14, 0.17, 0.14, "#fff1cf", { surface: BULB }); }
      });
      for (const k of [-1, 1]) s.at({ x: k * 6, yaw: k * PI / 2 }, () => { for (const x of [-2.2, 2.2]) { P.windowAt(s, x, 1.2, 1.2, 1.6, random, {}); P.windowAt(s, x, 4.2, 1.2, 1.5, random, {}); } });
      for (const k of [-5, 5]) s.box(k, 6.6, 4.9, 0.18, 2.4, 0.18, "#4a4463", { bevel: 0 });
    }, { door: 7.6, reach: 3.4 });
    { const s = tile(0, 76), random = P.dice(91); strip(line(0, 68.4, 0, 85, 1.6), -1.7, 1.7, 0.07, ["#efe6f5", "#dccfe8"]); P.fence(s, -13.5, 70.6, -2.4, 70.6); P.fence(s, 2.4, 70.6, 13.5, 70.6); P.fence(s, -13.5, 70.6, -13.5, 97); P.fence(s, 13.5, 70.6, 13.5, 97); for (const [x, z, w, d] of [[-8, 70.6, 11.2, 0.3], [8, 70.6, 11.2, 0.3], [-13.5, 84, 0.3, 27], [13.5, 84, 0.3, 27]]) solid(x, z, w, d, 0.9);
      for (let i = 0; i < 12; i += 1) { const row = Math.floor(i / 2), side = i % 2 ? 1 : -1, x = side * (4.6 + (row % 2) * 3.6), z = 73.4 + row * 2.05; s.lathe(x, 0, z, [[0.78, 0], [0.78, 0.12], [0.78, 0.12], [0.6, 0.25], [0.5, 0.8], [0.64, 0.95], [0.72, 1.0], [0.72, 1.0], [0, 1.02]], "#f6f0fb", { seg: 18 }); s.ring(x, 1.0, z, 0.66, 0.05, "#b98bff", { seg: 18, side: 4, surface: NEON }); post(x, z, 0.8, 1.02); city.home.stands.push([x, 1.02, z]); light(x, z, 3.4, "#b98bff", 0.45); }
      for (const [x, z] of [[-11, 95], [11, 95], [-12, 78], [12, 86], [12, 73]]) treeAt(x, z, random, { kind: "blossom", size: 1.05 }); for (let i = 0; i < 9; i += 1) P.flowers(s, random.from(-12, 12), 0, random.from(72, 86), random, 8, 0.8);
      lampAt(-2.6, 69.6, 0); lampAt(2.6, 69.6, 0); }
    city.start = { x: 14.9, z: 0.6, yaw: -PI / 2 };
    progress(0.42); await pause();

    /* ---- the park: a lake, a bridge, a witch with her cauldron ---- */
    { const random = P.dice(11), park = (x, z) => tile(x, z);
      put(-23.6, 23.6, toward(-23.6, 23.6), (s) => { for (const k of [-1, 1]) { s.box(k * 3.1, 0, 0, 1.2, 4.2, 1.2, "#cfc3bb", { bevel: 0.12 }); s.box(k * 3.1, 4.1, 0, 1.6, 0.4, 1.6, "#e6dcd2", { bevel: 0.1 }); s.ball(k * 3.1, 4.95, 0, 0.45, 0.45, 0.45, "#fff1cf", { surface: BULB, detail: 2 }); } s.rope(Array.from({ length: 13 }, (_, i) => { const a = PI * i / 12; return [cos(a) * 3.1, 4.0 + sin(a) * 1.7, 0]; }), 0.2, "#5fae6a", { side: 7, surface: LEAF }); for (let i = 0; i < 18; i += 1) { const a = PI * (i + 0.5) / 18; s.ball(cos(a) * 3.1 + random.from(-0.15, 0.15), 4.0 + sin(a) * 1.7 + 0.12, random.from(-0.2, 0.2), 0.2, 0.18, 0.2, random.of(["#ff8fb8", "#ffd34a", "#ffffff", "#5fae6a", "#6dbb58"]), { detail: 0, surface: LEAF }); } }, 0);
      for (const k of [-1, 1]) post(-23.6 + k * 3.1 * cos(toward(-23.6, 23.6)), 23.6 - k * 3.1 * sin(toward(-23.6, 23.6)), 0.75);
      // Paths: round the lake and out to the streets.
      const round = Array.from({ length: 40 }, (_, i) => { const a = i / 40 * TAU, r = 10.6 + 1.5 * sin(2 * a + 1) + sin(3 * a) + 4.2; return [LAKE[0] + cos(a) * r, LAKE[1] + sin(a) * r]; });
      const PATH = ["#e8d3a8", "#dfc797"]; strip(round, -1.25, 1.25, 0.05, PATH, { closed: true }); strip([[-21.8, 21.8], [-23.6, 23.7], [-24.9, 25.6], [-25.6, 26.6]], -1.7, 1.7, 0.06, PATH); strip([[-34, 50.2], [-34, 52.4], [-33.6, 54.6]], -1.3, 1.3, 0.06, PATH); strip([[-49, 35], [-51.6, 35], [-54.6, 34.6]], -1.3, 1.3, 0.06, PATH); strip([[-45.4, 44.8], [-47, 46], [-48, 47.5]], -1.2, 1.2, 0.06, PATH);
      city.walks.push(round);
      // A humped bridge across the lake.
      const rise = (t) => 0.2 + 2.0 * sin(PI * t), from = [-47, 27.6], to = [-21.4, 41.6], long = hypot(to[0] - from[0], to[1] - from[1]), yaw = atan2(to[0] - from[0], to[1] - from[1]), pieces = 18;
      for (let i = 0; i < pieces; i += 1) { const t = (i + 0.5) / pieces, x = from[0] + (to[0] - from[0]) * t, z = from[1] + (to[1] - from[1]) * t, y = rise(t); park(x, z).at({ x, y, z, yaw, pitch: -Math.atan((rise(t + 0.02) - rise(t - 0.02)) / (0.04 * long)) }, (s) => { s.box(0, -0.16, 0, 3.0, 0.2, long / pieces * 1.12, i % 2 ? "#c08355" : "#b2774b", { bevel: 0.03 }); for (const k of [-1, 1]) { s.box(k * 1.45, 0, 0, 0.13, 0.95, 0.13, "#8a5636", { bevel: 0.02 }); s.box(k * 1.45, 0.88, 0, 0.17, 0.12, long / pieces * 1.12, "#d9a06e", { bevel: 0.03 }); } }); solid(x, z, 2.9, long / pieces * 1.06, y + 0.05, { yaw, base: y - 0.7 }); }
      // The witch: a crooked tower, a big pot, green steam.
      landmark("cauldron", -49, 49.4, toward(-49, 49.4), 5.4, 5.4, 7, (s) => {
        s.lathe(0, 0, 0, [[2.9, 0], [2.7, 0.4], [2.45, 1.2], [2.35, 3.4], [2.75, 4.0], [2.75, 4.0], [2.6, 4.1]], "#8f7f9e", { seg: 14 }); s.at({ y: 4.0, roll: 0.08 }, () => { s.lathe(0, 0, 0, [[3.5, -0.15], [3.5, 0.05], [2.4, 1.3], [1.35, 3.1], [0.7, 4.9], [0.35, 6.0]], "#5b3a9e", { seg: 14 }); s.rope([[0, 5.8, 0], [0.4, 6.7, 0], [1.1, 7.0, 0], [1.5, 6.5, 0]], (t) => 0.38 - 0.3 * t, "#5b3a9e", { side: 8, ends: false }); s.ball(1.55, 6.35, 0, 0.24, 0.24, 0.24, "#ffd34a", { surface: NEON }); s.lathe(0, -0.02, 0, [[3.55, 0], [3.6, 0.22], [3.45, 0.35]], "#ffd34a", { seg: 14 }); });
        s.at({ z: 2.4 }, () => { P.door(s, 0, 0.1, 1.3, 2.2, "#5f3f2e", random); s.box(0, 2.75, 0.1, 0.9, 0.62, 0.06, "#2c1c50", { bevel: 0.03 }); }); for (const [a, h] of [[0.9, 2.3], [-0.9, 2.3], [2.4, 1.8]]) s.at({ yaw: a }, () => { s.at({ y: h, z: 2.42, pitch: PI / 2 }, () => { s.tube(0, -0.08, 0, 0.52, 0.52, 0.16, "#5f3f2e", { seg: 12, base: true }); s.tube(0, 0.06, 0, 0.4, 0.4, 0.04, "#b6ff6a", { seg: 12, surface: NEON }); }); });
        s.at({ x: 4.4, z: 2.9 }, () => { for (let i = 0; i < 6; i += 1) { const a = i * TAU / 6; s.rope([[cos(a) * 1.2, 0.05, sin(a) * 1.2], [cos(a) * 0.2, 0.5, sin(a) * 0.2]], 0.13, "#6b4530", { side: 5 }); s.ball(cos(a + 0.5) * 0.7, 0.18, sin(a + 0.5) * 0.7, 0.24, 0.2, 0.24, "#ff7a2e", { surface: NEON, detail: 0 }); } s.lathe(0, 0.42, 0, [[0, 0], [0.75, 0.05], [1.25, 0.45], [1.42, 1.0], [1.25, 1.5], [1.18, 1.62], [1.4, 1.78], [1.3, 1.9], [1.12, 1.82], [1.1, 1.6]], "#3b3650", { seg: 20, surface: SHINY }); s.tube(0, 1.9, 0, 1.12, 1.12, 0.12, "#8dff6a", { seg: 18, surface: NEON }); for (const [u, v, r] of [[0.4, 0.3, 0.22], [-0.5, 0.1, 0.16], [0, -0.5, 0.2]]) s.ball(u, 2.03, v, r, r * 0.8, r, "#c9ffb0", { surface: NEON }); });
        for (let i = 0; i < 5; i += 1) P.toadstool(s, -3.4 - (i % 2) * 0.8, 0, 2.6 - i * 0.9, 0.35 + (i % 3) * 0.16, random.of(["#f0353b", "#8b3df2", "#ffab1f"]));
      }, { door: 5.6, reach: 3.8 });
      { const yaw_ = toward(-49, 49.4), x = -49 + 4.4 * cos(yaw_) + 2.9 * sin(yaw_), z = 49.4 - 4.4 * sin(yaw_) + 2.9 * cos(yaw_); post(x, z, 1.5, 2.2); city.pot = [x, 2.4, z]; city.smoke.push([x, 2.5, z, "#a8ff8a", 1.0]); light(x, z, 8, "#8dff6a", 1.0); }
      for (const [x, z, size] of [[-17, 40, 2.1], [-14.6, 44, 1.5], [-19.5, 45.6, 1.2]]) { P.toadstool(tile(x, z), x, 0, z, size); solid(x, z, size * 1.5, size * 1.5, size * 1.36, { base: size * 0.75 }); post(x, z, size * 0.28, size * 0.8); city.bounce.push([x, z, size * 0.95, size * 1.32]); }
      const kinds = ["round", "round", "blossom", "autumn", "pine", "blossom"]; let planted = 0;
      for (let i = 0; i < 260 && planted < 40; i += 1) { const x = random.from(-54, -10), z = random.from(10, 54); if (inLake(x, z) > -6.6 || hypot(x, z) < 34 || hypot(x + 49, z - 49.4) < 8 || hypot(x + 17, z - 43) < 6 || abs(x + 34) < 2.5 && z > 45 || abs(z - 35) < 2.5 && x < -45 || city.solids.some((o) => o.r && hypot(o.x - x, o.z - z) < 3.4)) continue; treeAt(x, z, random, { kind: random.of(kinds), size: random.from(0.85, 1.2) }); planted += 1; }
      for (let i = 0; i < 46; i += 1) { const x = random.from(-54, -10), z = random.from(10, 54), lake = inLake(x, z); if (lake > -1.6 || hypot(x, z) < 32) continue; const s = tile(x, z); if (i % 3 === 0) P.bush(s, x, 0, z, random); else P.flowers(s, x, height(x, z), z, random, 9, 0.9); }
      for (let i = 0; i < 420; i += 1) { const x = random.from(-55, -9), z = random.from(9, 55); if (inLake(x, z) < -0.6 && hypot(x, z) > 32) P.grass(tile(x, z), x, height(x, z), z, random, random.of(["#7fbf6b", "#69ad62", "#95cc76"])); }
      for (let i = 0; i < 10; i += 1) { const a = i * 0.67, r = 10.6 + 1.5 * sin(2 * a + 1) + sin(3 * a), x = LAKE[0] + cos(a) * (r - random.from(1.4, 3.2)), z = LAKE[1] + sin(a) * (r - random.from(1.4, 3.2)); tile(x, z).tube(x, POND + 0.01, z, 0.5, 0.5, 0.03, "#6dbb58", { seg: 9 }); if (i % 2) tile(x, z).ball(x + 0.12, POND + 0.14, z, 0.16, 0.13, 0.16, "#ff9cc0", { detail: 0 }); }
      for (const a of [0.4, 1.9, 3.3, 4.6, 5.6]) { const r = 10.6 + 1.5 * sin(2 * a + 1) + sin(3 * a) + 6.1, x = LAKE[0] + cos(a) * r, z = LAKE[1] + sin(a) * r; if (hypot(x + 49, z - 49.4) > 7) lampAt(x, z, toward(x - LAKE[0], z - LAKE[1])); const b = a + 0.32, u = LAKE[0] + cos(b) * (r - 0.4), v = LAKE[1] + sin(b) * (r - 0.4); if (hypot(u + 49, v - 49.4) > 7) { P.bench(tile(u, v), u, 0, v, toward(u - LAKE[0], v - LAKE[1])); solid(u, v, 1.8, 0.8, 0.5, { yaw: toward(u - LAKE[0], v - LAKE[1]) }); } } }
    progress(0.56); await pause();

    /* ---- houses along the streets ---- */
    const houses = [], random = P.dice(2026);
    for (const [sx, sz] of [[1, -1], [1, 1], [-1, -1]]) { const face = (x, z) => atan2(x, z); houses.push([sx * 14, sz * 41, face(-sx, 0), 8.6, 10, 1], [sx * 14, sz * 50.2, face(-sx, 0), 8.6, 10, 1], [sx * 41, sz * 14, face(0, -sz), 8.6, 10, 1], [sx * 50.2, sz * 14, face(0, -sz), 8.6, 10, 1], [sx * 26, sz * 49.4, face(0, sz), 9.4, 9.4, 0], [sx * 49.4, sz * 26, face(sx, 0), 9.4, 9.4, 0]); }
    for (const k of [-1, 1]) { for (const x of [-50, -39.6, -29.4, 29.4, 39.6, 50]) houses.push([x, k * 76, k > 0 ? PI : 0, 9, 9.4, k < 0 ? 1 : 0]); for (const z of [-48, -37.6, -27.4, 27.4, 37.6, 48]) if (!(k > 0 && abs(z) < 30)) houses.push([k * 76, z, k > 0 ? -PI / 2 : PI / 2, 9, 9.4, 0]); }
    for (const x of [-20, 20]) houses.push([x, 77, PI, 8.4, 9, 0]);
    let done = 0;
    for (const [x, z, yaw, w, d, shop] of houses) {
      const far = max(abs(x), abs(z)) > 70, floors = far ? random.of([2, 2, 3]) : random.of([3, 4, 4, 5]); let tall = 0;
      put(x, z, yaw, (s) => { tall = P.house(s, random, { w, d, floors, shop: shop && random() < 0.8 }); }, 0); solid(x, z, w, d, tall + 0.2, { yaw, shade: true });
      if (shop) light(x + sin(yaw) * (d / 2 + 2), z + cos(yaw) * (d / 2 + 2), 6.5, random.of(["#ffb765", "#ff8fb8", "#7fd8ff", "#ffd98a"]), 0.8);
      done += 1; if (done % 12 === 0) { progress(0.56 + 0.24 * done / houses.length); await pause(); }
    }

    /* ---- the hill: stairs, a pavilion, a telescope ---- */
    { const s = tile(0, -92), top = height(0, -92); for (let i = 0; i < 26; i += 1) { const z = -69.6 - i * 0.72, y = height(0, z); tile(0, z).box(0, y - 0.35, z, 3.2, 0.5, 0.86, i % 2 ? "#d9cde6" : "#cfc1de", { bevel: 0.04 }); } strip(line(0, -66.6, 0, -69.4, 1.4), -1.7, 1.7, 0.06, "#d9cde6");
      s.tube(0, top - 0.6, -92, 5.2, 5.0, 0.8, "#e6dcee", { seg: 28 }); solid(0, -92, 7.4, 7.4, top + 0.2); city.solids.push({ x: 0, z: -92, r: 5.0, top: top + 0.2, base: -9, reach: 5.0 });
      for (let i = 0; i < 8; i += 1) { const a = i / 8 * TAU + TAU / 16, x = cos(a) * 4.2, z = -92 + sin(a) * 4.2; s.lathe(x, top + 0.2, z, [[0.26, 0], [0.2, 0.2], [0.17, 3.0], [0.28, 3.2]], "#ffffff", { seg: 9 }); post(x, z, 0.28, 13); }
      s.lathe(0, top + 3.4, -92, [[4.9, 0], [4.95, 0.25], [4.95, 0.25], [3.9, 1.2], [2.3, 2.3], [0.9, 2.9], [0, 3.0]], "#6b8fe0", { seg: 24, colours: ["#ffffff", "#ffffff", "#7aa2f0", "#7aa2f0", "#7aa2f0", "#7aa2f0", "#7aa2f0"] }); s.ball(0, top + 6.7, -92, 0.3, 0.42, 0.3, "#ffd34a", { surface: NEON }); for (let i = 0; i < 24; i += 1) { const a = i / 24 * TAU; s.ball(cos(a) * 4.95, top + 3.35, -92 + sin(a) * 4.95, 0.1, 0.12, 0.1, i % 2 ? "#ffd34a" : "#ff8fd0", { detail: 0, surface: NEON }); }
      s.at({ x: 0, y: top + 0.2, z: -90.4, yaw: 0 }, () => { for (let i = 0; i < 3; i += 1) { const a = i * 2.09; s.rope([[cos(a) * 0.5, 0, sin(a) * 0.5], [0, 1.15, 0]], 0.04, "#6b5a6a", { side: 5 }); } s.at({ y: 1.25, pitch: 0.5 }, () => s.at({ pitch: PI / 2 }, () => { s.tube(0, -0.5, 0, 0.1, 0.17, 1.2, "#ffb52e", { seg: 12, base: true, surface: SHINY }); s.tube(0, 0.62, 0, 0.2, 0.2, 0.14, "#4a4463", { seg: 12 }); })); }); light(0, -92, 9, "#ffd98a", 1.0);
      city.places.push({ id: "view", x: 0, z: -90, r: 3.6, mark: [0, top + 8.6, -92], centre: [0, -92] });
      for (let i = 0; i < 34; i += 1) { const a = random() * TAU, r = random.from(9, 24), x = cos(a) * r, z = -92 + sin(a) * r; if (abs(x) < 3.4 && z > -92 || inland(x, z) < 13 || z > -70.5) continue; treeAt(x, z, random, { kind: random.of(["pine", "pine", "round", "autumn"]), size: random.from(0.8, 1.15) }); }
      P.toadstool(tile(9, -76), 9, height(9, -76) - 0.1, -76, 1.8, "#8b3df2"); { const y = height(9, -76); solid(9, -76, 2.8, 2.8, y + 1.8 * 1.36, { base: y + 1.3 }); city.bounce.push([9, -76, 1.75, y + 1.8 * 1.32]); } }

    /* ---- the beach, the pier and the lighthouse ---- */
    { const random_ = P.dice(8), wood = ["#c99a6b", "#bd8c5d", "#d3a678"], deck = 0.62; strip(line(ringHalf + 4.6, 0, 101, 0, 2.4), -2.6, 2.6, 0.06, ["#e6dcee", "#d9cde6"]);
      for (let i = 0; i < 46; i += 1) { const x = 99 + i * 0.84, y = i < 4 ? 0.1 + i * 0.13 : deck - 0.12; tile(x, 0).box(x, y, 0, 0.78, 0.12, 5.2, wood[i % 3], { bevel: 0.02 }); } for (let i = 0; i < 9; i += 1) for (const k of [-1, 1]) { const x = 103 + i * 4.3; tile(x, 0).tube(x, -4.5, k * 2.45, 0.19, 0.17, 6.2, "#8a5f42", { seg: 8 }); if (i < 8) tile(x, 0).rope([[x, 1.5, k * 2.45], [x + 2.15, 1.25, k * 2.45], [x + 4.3, 1.5, k * 2.45]], 0.045, "#fff6ea", { side: 4, ends: false }); }
      solid(119, 0, 40, 5.2, deck, { base: -1 }); for (const k of [-1, 1]) solid(119, k * 2.55, 36, 0.16, 1.6, { base: 0.5 }); const lx = 143.5;
      { const s = tile(lx, 0); s.lathe(lx, -5, 0, [[8.4, 0], [7.6, 3.4], [6.6, 5.2], [6.2, 5.62], [6.2, 5.62], [0, 5.62]], "#b9b2c8", { seg: 18 }); for (let i = 0; i < 14; i += 1) P.rock(s, lx + cos(i * 0.45) * 7.2, -0.6, sin(i * 0.45) * 7.2, random_.from(0.8, 1.5), random_); s.lathe(lx, 0.6, 0, [[2.7, 0], [2.6, 0.5], [2.3, 3.2], [2.05, 6.4], [1.8, 9.6], [1.62, 12.2]], "#ffffff", { seg: 22 }); for (const [h, a, b] of [[1.6, 2.5, 2.34], [5.6, 2.16, 2.0], [9.6, 1.86, 1.72]]) s.lathe(lx, 0.6 + h, 0, [[a, 0], [b, 1.9]], "#f0525f", { seg: 22 }); s.tube(lx, 12.8, 0, 2.3, 2.3, 0.3, "#4a4463", { seg: 20 }); s.ring(lx, 13.9, 0, 2.2, 0.05, "#fff6ea", { seg: 20, side: 4 }); s.tube(lx, 13.0, 0, 1.2, 1.2, 2.0, "#fff1b8", { seg: 14, surface: NEON }); s.lathe(lx, 15.0, 0, [[1.7, 0], [1.5, 0.3], [0, 1.6]], "#f0525f", { seg: 16 }); s.at({ x: lx, y: 0.6, z: 0, yaw: -PI / 2 }, () => s.at({ z: 2.55 }, () => P.door(s, 0, 0, 1.1, 2.1, "#5c74b0", random_))); }
      city.solids.push({ x: lx, z: 0, r: 6.2, top: deck, base: -9, reach: 6.2 }); post(lx, 0, 2.75, 14); city.lighthouse = [lx, 14.1, 0]; city.glows.push([lx, 14.1, 0, "#fff1b8", 7]); city.places.push({ id: "lighthouse", x: lx - 3.8, z: 0, r: 3, mark: [lx, 18, 0], centre: [lx, 0] }); light(130, 0, 10, "#ffcf8a", 0.6);
      for (let i = 0; i < 40; i += 1) { const a = random_.from(-0.85, 0.85), r = 113 + 5 * sin(2 * a + 0.6) + 3.5 * sin(3 * a + 2.1) + 2 * sin(5 * a + 0.7) - random_.from(9, 24), x = cos(a) * r, z = sin(a) * r; if (abs(z) < 5 || x < 74 || (x < 82 && abs(z) > 32) || city.solids.some((o) => hypot(o.x - x, o.z - z) < 3 + (o.reach < 9 ? o.reach : 0))) continue; if (i % 2) { treeAt(x, z, random_, { kind: "palm", size: random_.from(0.9, 1.15) }); } else if (inland(x, z) < 15) { const s = tile(x, z), tint = random_.of(P.AWNING), y = height(x, z), yaw = random_.from(-0.4, 0.4) - PI / 2; P.table(s, x, y, z, random_, tint); post(x, z, 0.5, 3); s.at({ x: x + 1.7, y, z: z + 0.6, yaw }, () => { s.box(0, 0.24, 0.2, 0.75, 0.12, 1.4, "#fff7ea", { bevel: 0.03 }); s.at({ y: 0.3, z: -0.52, pitch: -0.6 }, () => s.box(0, 0, -0.35, 0.75, 0.1, 0.8, tint, { bevel: 0.03 })); }); } }
      for (const [x, z, tint, yaw] of [[108, 19, "#ff6b81", 0.5], [111, 22, "#5aa9f7", 0.8], [104, -30, "#ffb02e", -0.4]]) put(x, z, yaw, (s) => s.at({ pitch: -0.18 }, () => s.ball(0, 1.3, 0, 0.36, 1.5, 0.08, tint, { detail: 2 })));
      city.boats = [[122, 26, 0.7], [128, -24, 2.4], [96, 76, 1.2]]; }

    /* ---- lamps, trees and little things along the pavements ---- */
    const lined = (path, offset, every, action) => { let walked = every * 0.4; for (let i = 0; i < path.length - 1; i += 1) { const [ax, az] = path[i], [bx, bz] = path[i + 1], l = hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l; while (walked < l) { action(ax + ux * walked - uz * offset, az + uz * walked + ux * offset, atan2(uz, -ux)); walked += every; } walked -= l; } };
    const free = (x, z, gap = 1.2) => !city.solids.some((o) => (o.r ? hypot(o.x - x, o.z - z) < o.r + gap : (() => { const u = abs((x - o.x) * o.c - (z - o.z) * o.s), v = abs((x - o.x) * o.s + (z - o.z) * o.c); return u < o.hw + gap && v < o.hd + gap; })()));
    const loop = (points) => [...points, points[0]], awayFromCrossing = (x, z) => abs(x) > 7.5 && abs(z) > 7.5;
    let turn = 0; const small = P.dice(31);
    lined(loop(square(5.2)), 0, 15.5, (x, z, yaw) => { if (awayFromCrossing(x, z)) lampAt(x, z, yaw + PI / 2 + PI / 2); }); lined(loop(square(-5.2)), 0, 15.5, (x, z, yaw) => { if (awayFromCrossing(x, z)) lampAt(x, z, yaw); });
    lined(loop(square(7.0)), 0, 7.4, (x, z) => { turn += 1; if (!awayFromCrossing(x, z) || !free(x, z, 0.9)) return; if (turn % 2) treeAt(x, z, small, { kind: small.of(["round", "blossom", "round", "autumn"]), size: small.from(0.72, 0.9) }); else if (turn % 6 === 0) { P.bin(tile(x, z), x, 0.15, z, small.of(P.AWNING)); post(x, z, 0.3, 0.9); } });
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const k of [-1, 1]) for (const [at, what] of [[35.5, "lamp"], [40.6, "tree"], [45.8, "lamp"], [50.6, "tree"]]) { const x = dx * at + dz * k * 5.1, z = dz * at + dx * k * 5.1; if (what === "lamp") lampAt(x, z, atan2(-dz * k, -dx * k)); else treeAt(x, z, small, { kind: small.of(["round", "blossom"]), size: 0.66 }); }
    for (const [x, z, yaw] of [[21.4, -31.6, 0.9], [31.6, 21.4, 2.3], [-31.2, -21.6, 0.7]]) { P.bench(tile(x, z), x, 0.02, z, yaw); solid(x, z, 1.8, 0.8, 0.5, { yaw }); }
    for (const [x, z] of [[24, -41], [40.5, -24.5], [24.6, 40], [40, 25], [-24, -41.5], [-41.6, -24]]) treeAt(x, z, small, { kind: "blossom", size: 0.9 });
    for (const [x, z, size] of [[42.6, 41.6, 1.2], [43.9, 42.4, 0.95], [43.1, 42.0, 1.0], [-42.6, -42.2, 1.2], [-43.8, -41.4, 0.9], [42.4, -42.8, 1.1], [43.6, -42.2, 0.9]]) { const y = size === 1.0 ? 1.2 : 0; P.crate(tile(x, z), x, y, z, size, small); solid(x, z, size, size, y + size, { base: y - 0.1 }); }
    for (const [x, z] of [[9.4, -38.6], [38.6, -8.8], [8.9, 38.2], [-9.2, -46.6], [-38.8, -9.0]]) { const tint = small.of(P.AWNING); P.table(tile(x, z), x, 0.02, z, small, tint); post(x, z, 0.6, 2.4); }
    for (let i = 0; i < 90; i += 1) { const a = small() * TAU, r = small.from(74, 108), x = cos(a) * r, z = sin(a) * r, edge = inland(x, z); if (edge < 13 || max(abs(x), abs(z)) < 73 || (abs(x) < 15 && abs(z) > 68) || (abs(z) < 12) || !free(x, z, 2.2)) continue; if (i % 3) treeAt(x, z, small, { kind: small.of(["round", "pine", "cypress", "autumn", "blossom"]), size: small.from(0.8, 1.2) }); else P.bush(tile(x, z), x, height(x, z), z, small); }
    for (let i = 0; i < 520; i += 1) { const a = small() * TAU, r = small.from(72, 106), x = cos(a) * r, z = sin(a) * r; if (max(abs(x), abs(z)) < 71 || inland(x, z) < 14) continue; if (i % 9 === 0) P.flowers(tile(x, z), x, height(x, z), z, small, 6, 0.7); else P.grass(tile(x, z), x, height(x, z), z, small, small.of(["#7fbf6b", "#69ad62", "#95cc76"])); }
    // Boards with pictures of rare gifts.
    for (const [x, z, yaw, type, model] of [[-70.6, -16.5, PI / 2, "hole", "rainbow"], [70.4, 17, -PI / 2, "crown", "imperial"], [17.6, -70.8, 0, "diamond", "violet"], [-18.5, -70.8, 0, "egg", "magma"]]) { put(x, z, yaw, (s) => { for (const k of [-2, 2]) s.box(k, 0, -0.1, 0.24, 3.4, 0.24, "#4a4463", { bevel: 0.03 }); s.box(0, 3.0, 0, 5.6, 4.2, 0.36, "#2c2150", { bevel: 0.08 }); for (const [u, v, w, h] of [[0, 3.0, 5.7, 0.12], [0, 7.1, 5.7, 0.12], [-2.8, 3.0, 0.12, 4.2], [2.8, 3.0, 0.12, 4.2]]) s.box(u, v, 0.2, w, h, 0.1, "#ff7fd0", { surface: NEON, bevel: 0 }); }, 0); solid(x, z, 4.6, 0.6, 3.4, { yaw }); city.signs.push({ x: x + sin(yaw) * 0.3, y: 5.1, z: z + cos(yaw) * 0.3, yaw, type, model }); light(x + sin(yaw) * 2, z + cos(yaw) * 2, 6, "#ff8fd0", 0.7); }
    progress(0.86); await pause();

    /* ---- ways for people to stroll, spots for coins ---- */
    const block = (sx, sz) => { const a = Math.asin(6.1 / 29.6), q = [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].find((row) => row[0] === sx && row[1] === sz)[2], inner = arc(0, 0, 29.6, q * PI / 2 + a, (q + 1) * PI / 2 - a, 3), outer = arc(sx * 46, sz * 46, 9.9, q * PI / 2, (q + 1) * PI / 2, 3); return [...inner.reverse(), ...(q % 2 ? [[sx * 6.1, sz * 55.9]] : [[sx * 55.9, sz * 6.1]]), ...outer, ...(q % 2 ? [[sx * 55.9, sz * 6.1]] : [[sx * 6.1, sz * 55.9]])]; };
    city.walks.push(block(1, 1), block(1, -1), block(-1, -1), block(-1, 1), arc(0, 0, 14.6, 0, TAU, 3).slice(0, -1), arc(0, 0, 8.6, 0, TAU, 2.4).slice(0, -1).reverse(), square(6.4), square(6.4).reverse());
    for (let i = 0; i < 12; i += 1) spot(cos(i / 12 * TAU) * 7.4, sin(i / 12 * TAU) * 7.4, 1.05); for (const walk of [...city.walks.slice(0, 5)]) walk.forEach((p, i) => { if (i % 4 === 1) spot(p[0], p[1], 1.0); }); square(6.1).forEach((p, i) => { if (i % 5 === 2 && awayFromCrossing(p[0], p[1])) spot(p[0], p[1], 1.0); });
    for (let i = 0; i < 6; i += 1) { spot(104 + i * 5, i % 2 ? 1 : -1, 0); city.coins[city.coins.length - 1][1] = 1.65; spot(-46 + i * 4.6, 28.2 + i * 2.5, 0); city.coins[city.coins.length - 1][1] = 1.4 + 2.0 * sin(PI * (0.04 + i * 0.18)); spot(0, -70 - i * 3.2, 1.0); spot(0, 72 + i * 2, 1.0); spot(-68 - i * 3, 0, 1.0); }
    for (const [x, z, r, y] of city.bounce) for (let i = 1; i < 4; i += 1) city.coins.push([x, y + 1.3 + i * 1.6, z, r]);
    for (const o of city.solids.filter((item) => !item.r && item.hw > 4 && item.hd > 4 && item.top > 8 && item.base < 0 && item.top < 18).slice(0, 14)) city.coins.push([o.x, o.top + 1.4, o.z]);

    /* ---- two small maps of the whole island: light and shade on the ground, depth of the water ---- */
    const N = 512, glow = new Float32Array(N * N * 3), shade = new Float32Array(N * N).fill(1), cell = SPAN / N, toCell = (v) => (v + SPAN / 2) / cell;
    for (const [x, z, reach, tint, power] of city.lights) { const r = Math.ceil(reach / cell), cx = toCell(x), cz = toCell(z); for (let i = max(0, Math.floor(cz - r)); i <= min(N - 1, cz + r); i += 1) for (let k = max(0, Math.floor(cx - r)); k <= min(N - 1, cx + r); k += 1) { const d = hypot(k + 0.5 - cx, i + 0.5 - cz) * cell / reach; if (d >= 1) continue; const v = power * (1 - d) * (1 - d) * (1 + 0.8 * (1 - d)), at = (i * N + k) * 3; glow[at] += tint[0] * v; glow[at + 1] += tint[1] * v; glow[at + 2] += tint[2] * v; } }
    for (const [x, z, w, d, yaw] of city.shade) { const c = cos(yaw), v = sin(yaw), reach = hypot(w, d) / 2 + 2, r = Math.ceil(reach / cell), cx = toCell(x), cz = toCell(z); for (let i = max(0, Math.floor(cz - r)); i <= min(N - 1, cz + r); i += 1) for (let k = max(0, Math.floor(cx - r)); k <= min(N - 1, cx + r); k += 1) { const px = (k + 0.5) * cell - SPAN / 2 - x, pz = (i + 0.5) * cell - SPAN / 2 - z, a = max(0, abs(px * c - pz * v) - w / 2), b = max(0, abs(px * v + pz * c) - d / 2), near = hypot(a, b); shade[i * N + k] = min(shade[i * N + k], 0.55 + 0.45 * smooth(0, 1.7, near)); } }
    const pixels = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i += 1) { for (let k = 0; k < 3; k += 1) pixels[i * 4 + k] = min(255, sqrt(glow[i * 3 + k] / 5) * 255); pixels[i * 4 + 3] = shade[i] * 255; }
    const M = 256, depth = new Uint8Array(M * M * 4); for (let i = 0; i < M; i += 1) for (let k = 0; k < M; k += 1) { const x = (k + 0.5) / M * SPAN - SPAN / 2, z = (i + 0.5) / M * SPAN - SPAN / 2, y = height(x, z), level = inLake(x, z) > -4 ? POND : SEA; depth[(i * M + k) * 4] = min(255, max(0, (level - y) / 8 * 255)); depth[(i * M + k) * 4 + 3] = 255; }
    Object.assign(city, { maps: { light: [N, pixels], depth: [M, depth] }, tiles: tiles.filter((s) => s.total) });
    grid(city);
    progress(1);
    return city;
  }

  /* ---- walking: what is under and around a point ---- */
  function grid(city) {
    const size = 8, cells = new Map(), key = (x, z) => Math.floor(x / size) * 4096 + Math.floor(z / size);
    for (const o of city.solids) for (let x = o.x - o.reach - size; x <= o.x + o.reach + size; x += size) for (let z = o.z - o.reach - size; z <= o.z + o.reach + size; z += size) { const id = key(x, z); if (!cells.has(id)) cells.set(id, []); if (!cells.get(id).includes(o)) cells.get(id).push(o); }
    city.near = (x, z) => cells.get(key(x, z)) || [];
    const inside = (o, x, z, extra) => { if (o.r) return hypot(x - o.x, z - o.z) < o.r + extra; const u = (x - o.x) * o.c - (z - o.z) * o.s, v = (x - o.x) * o.s + (z - o.z) * o.c; return abs(u) < o.hw + extra && abs(v) < o.hd + extra; };
    /** Height of the floor for someone whose feet are at y. */
    city.floor = (x, z, y = 99, step = 0.45) => { let level = height(x, z); if (hypot(x, z) < 18.9) level = 0.15; for (const o of city.near(x, z)) if (o.top <= y + step && o.top > level && inside(o, x, z, 0.12)) level = o.top; return level; };
    /** Pushes a circle out of everything taller than a step. Returns the corrected place. */
    city.push = (x, z, y, radius = 0.45, step = 0.45, tall = 1.5) => {
      for (let round = 0; round < 2; round += 1) for (const o of city.near(x, z)) {
        if (o.top <= y + step || o.base >= y + tall) continue;
        if (o.r) { const dx = x - o.x, dz = z - o.z, d = hypot(dx, dz), need = o.r + radius; if (d < need) { const k = d > 0.001 ? need / d : 0; x = k ? o.x + dx * k : o.x + need; z = k ? o.z + dz * k : o.z; } continue; }
        const px = x - o.x, pz = z - o.z, u = px * o.c - pz * o.s, v = px * o.s + pz * o.c, cu = min(o.hw, max(-o.hw, u)), cv = min(o.hd, max(-o.hd, v)); let nu = u, nv = v;
        if (cu === u && cv === v) { const a = o.hw - abs(u), b = o.hd - abs(v); if (a < b) nu = (u < 0 ? -1 : 1) * (o.hw + radius); else nv = (v < 0 ? -1 : 1) * (o.hd + radius); } else { const du = u - cu, dv = v - cv, d = hypot(du, dv); if (d >= radius) continue; nu = cu + du / d * radius; nv = cv + dv / d * radius; }
        x = o.x + nu * o.c + nv * o.s; z = o.z - nu * o.s + nv * o.c;
      }
      return [x, z];
    };
    /** How far a line gets before a wall: keeps the camera out of houses. */
    city.sight = (x, y, z, dx, dy, dz, far) => { for (let t = 0.6; t < far; t += 0.45) { const px = x + dx * t, py = y + dy * t, pz = z + dz * t; if (py < height(px, pz) + 0.25) return t - 0.4; for (const o of city.near(px, pz)) if (py < o.top + 0.1 && py > o.base - 0.1 && (o.r || 0) !== 5.2 && (o.hw || o.r) > 0.6 && inside(o, px, pz, 0.25)) return max(0.8, t - 0.5); } return far; };
  }

  Boo.city = { build, height, inland, SPAN, SEA };
})(window.Boo = window.Boo || {});
