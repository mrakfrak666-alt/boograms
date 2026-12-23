/* Things the city is made of: ghosts, cars, houses, trees, lamps. Every function draws into a Shape (see engine.js).
   One unit is a metre, y is up, and things look towards +z. */
(function (Boo) {
  "use strict";
  const { SURFACE, mix, unit, cross, TAU } = Boo.three, { sin, cos, abs, max, min, PI } = Math;
  const { window: WINDOW, neon: NEON, leaf: LEAF, shiny: SHINY, bulb: BULB, flag: FLAG, soft: SOFT } = SURFACE;
  const PLAIN = 4; // parts from 3 on keep their own colour when the thing is tinted

  /** Repeatable randomness: the same seed always builds the same street. */
  const dice = (seed) => {
    let state = seed * 7919 + 17;
    const next = () => { state = (state * 16807) % 2147483647; return state / 2147483647; };
    for (let i = 0; i < 4; i += 1) next();
    next.of = (list) => list[Math.floor(next() * list.length)]; next.from = (a, b) => a + (b - a) * next();
    return next;
  };
  /** Windows light up one by one: every pane gets its own moment. */
  const pane = (random) => WINDOW + 8 * Math.floor(random() * 32);

  /* ---- the ghost everybody plays: white parts take the owner's colour ---- */
  function ghost(s, { face = "happy", pack = false } = {}) {
    const outline = [[0.67, 0], [0.655, 0.16], [0.63, 0.36], [0.615, 0.62], [0.60, 0.86], [0.565, 1.08], [0.50, 1.28], [0.40, 1.45], [0.27, 1.57], [0.13, 1.635], [0, 1.65]], seg = 30, rows = outline.length;
    const at = (row, k) => {
      const a = k / seg * TAU, [r, h] = outline[row], hem = max(0, 1 - h / 0.34), scallop = 0.5 + 0.5 * cos(a * 6);
      const radius = r * (1 + 0.045 * hem * scallop) * (1 - 0.06 * abs(sin(a)) * (h > 0.5 ? 1 : 0.4));
      return [cos(a) * radius, h + hem * (0.03 + 0.15 * (1 - scallop)), sin(a) * radius];
    };
    s.part = 0;
    const first = s.count;
    for (let row = 0; row < rows; row += 1) for (let k = 0; k <= seg; k += 1) {
      const p = at(row, k), a = at(row, k + 1), b = at(row, k - 1), c = at(min(rows - 1, row + 1), k), d = at(max(0, row - 1), k);
      let n = unit(cross([c[0] - d[0], c[1] - d[1], c[2] - d[2]], [a[0] - b[0], a[1] - b[1], a[2] - b[2]]));
      if (row === rows - 1) n = [0, 1, 0]; else if (n[0] * p[0] + n[2] * p[2] < 0) n = n.map((value) => -value);
      s.vertex(p[0], p[1], p[2], n[0], n[1], n[2], row < 2 ? "#e9e4f7" : "#ffffff", SOFT);
    }
    for (let row = 0; row < rows - 1; row += 1) for (let k = 0; k < seg; k += 1) { const a = first + row * (seg + 1) + k, b = a + seg + 1; s.tri(a, a + 1, b); if (row < rows - 2) s.tri(a + 1, b + 1, b); }
    const under = s.vertex(0, 0.42, 0, 0, -1, 0, "#a79fc9", SOFT), start = s.count; // the dark inside, seen when it jumps
    for (let k = 0; k <= seg; k += 1) { const p = at(0, k); s.vertex(p[0] * 0.97, p[1] + 0.01, p[2] * 0.97, 0, -1, 0, "#c9c2e4", SOFT); }
    for (let k = 0; k < seg; k += 1) s.tri(under, start + k, start + k + 1);
    for (const side of [-1, 1]) { s.part = side < 0 ? 1 : 2; s.at({ x: side * 0.63, y: 0.70, z: 0.06, roll: side * 0.42 }, () => s.ball(0, 0, 0, 0.135, 0.22, 0.14, "#ffffff", { detail: 2, surface: SOFT })); }
    s.part = 3;
    for (const side of [-1, 1]) {
      s.at({ x: side * 0.205, y: 1.12, z: 0.505, yaw: side * 0.36 }, () => { s.ball(0, 0, 0, 0.082, 0.122, 0.05, "#17131f", { detail: 2, surface: SHINY }); s.ball(-0.022, 0.045, 0.043, 0.027, 0.034, 0.014, "#ffffff", { detail: 1, surface: NEON }); });
    }
    s.part = PLAIN;
    for (const side of [-1, 1]) s.at({ x: side * 0.365, y: 0.955, z: 0.435, yaw: side * 0.68 }, () => s.ball(0, 0, 0, 0.083, 0.055, 0.03, "#ff9db8", { detail: 1 }));
    if (face === "happy") { s.ball(0, 0.985, 0.555, 0.058, 0.05, 0.03, "#7a1f3d", { detail: 1 }); s.ball(0, 0.966, 0.568, 0.04, 0.026, 0.022, "#ff6f8e", { detail: 1 }); s.box(0, 1.012, 0.556, 0.15, 0.03, 0.06, "#ffffff", { bevel: 0.01 }); }
    if (pack) { // a little rucksack: the part one sees most of the time
      s.at({ y: 0.62, z: -0.62, pitch: 0.06 }, () => { s.box(0, 0, 0, 0.60, 0.62, 0.30, "#7a5cf5", { bevel: 0.12 }); s.box(0, 0.40, -0.02, 0.62, 0.25, 0.34, "#6646e0", { bevel: 0.11 }); s.box(0, 0.07, -0.16, 0.40, 0.24, 0.12, "#ffd34a", { bevel: 0.05 }); s.ball(0, 0.42, -0.19, 0.045, 0.045, 0.03, "#fff3c2", { detail: 1 }); s.rope([[-0.10, 0.62, 0], [-0.07, 0.72, 0], [0.07, 0.72, 0], [0.10, 0.62, 0]], 0.028, "#4b2fb0", { side: 5 }); });
    }
    s.part = 0;
    return s;
  }

  /* ---- coins, boxes, cars ---- */
  function coin(s) {
    s.at({ pitch: PI / 2 }, () => { s.lathe(0, -0.055, 0, [[0, 0], [0.30, 0], [0.30, 0], [0.335, 0.02], [0.335, 0.09], [0.30, 0.11], [0.30, 0.11], [0, 0.11]], "#8f6bff", { seg: 22, surface: NEON }); });
    s.ring(0, 0, 0, 0.315, 0.036, "#cbb8ff", { seg: 22, side: 5, surface: NEON, flat: false });
    const outline = [[-0.15, -0.17], [-0.10, -0.13], [-0.05, -0.18], [0, -0.13], [0.05, -0.18], [0.10, -0.13], [0.15, -0.17], [0.155, 0.03], [0.13, 0.12], [0.07, 0.185], [0, 0.205], [-0.07, 0.185], [-0.13, 0.12], [-0.155, 0.03]];
    for (const k of [-1, 1]) {
      const z = 0.078 * k, middle = s.vertex(0, 0, z, 0, 0, k, "#ffffff", NEON), first = s.count;
      for (const [x, y] of outline) s.vertex(x, y, z, 0, 0, k, "#ffffff", NEON);
      outline.forEach((_, i) => s.tri(middle, first + i, first + (i + 1) % outline.length));
      for (const side of [-1, 1]) s.ball(side * 0.055, 0.055, z, 0.026, 0.038, 0.012, "#4b2fb0", { detail: 0 });
    }
    return s;
  }
  function present(s) {
    s.box(0, 0, 0, 0.8, 0.62, 0.8, "#ffffff", { bevel: 0.05 }); s.box(0, 0.58, 0, 0.9, 0.2, 0.9, "#f1ecff", { bevel: 0.05 });
    s.part = PLAIN;
    s.box(0, 0.003, 0, 0.17, 0.62, 0.822, "#ffd34a", { bevel: 0.01 }); s.box(0, 0.003, 0, 0.822, 0.62, 0.17, "#ffd34a", { bevel: 0.01 }); s.box(0, 0.585, 0, 0.18, 0.21, 0.92, "#ffd34a", { bevel: 0.01 }); s.box(0, 0.585, 0, 0.92, 0.21, 0.18, "#ffd34a", { bevel: 0.01 });
    for (const side of [-1, 1]) s.at({ x: side * 0.17, y: 0.93, roll: side * -0.75, yaw: 0.3 }, () => s.ring(0, 0, 0, 0.13, 0.055, "#ffd34a", { seg: 12, side: 5, flat: false }));
    s.ball(0, 0.84, 0, 0.09, 0.07, 0.09, "#ffbf1f"); s.part = 0;
    return s;
  }
  function wheels(s, places, radius = 0.36, wide = 0.26) {
    for (const [x, z] of places) s.at({ x, y: radius, z, roll: PI / 2 }, () => { s.tube(0, -wide / 2, 0, radius, radius, wide, "#25222e", { seg: 14, base: true }); for (const k of [-1, 1]) s.tube(0, k > 0 ? wide / 2 - 0.02 : -wide / 2 - 0.02, 0, radius * 0.55, radius * 0.5, 0.04, "#d9dbe8", { seg: 10, base: true }); });
  }
  function car(s, { kind = "car" } = {}) {
    const long = kind === "van" ? 4.1 : 3.5, wide = 1.72;
    s.part = 0;
    if (kind === "van") { s.box(0, 0.34, -0.25, wide, 1.75, long - 0.6, "#ffffff", { bevel: 0.2 }); s.box(0, 0.34, long / 2 - 0.62, wide * 0.98, 0.85, 1.1, "#ffffff", { bevel: 0.18 }); } else { s.box(0, 0.32, 0, wide, 0.62, long, "#ffffff", { bevel: 0.2 }); s.box(0, 0.88, -0.18, wide * 0.86, 0.62, long * 0.52, "#ffffff", { bevel: 0.22 }); }
    s.part = PLAIN;
    if (kind === "van") { s.box(0, 1.2, long / 2 - 0.52, wide * 0.84, 0.62, 0.06, "#31405c", { bevel: 0.05, surface: SHINY }); for (const k of [-1, 1]) s.box(k * wide / 2, 1.15, 0.72, 0.05, 0.6, 0.7, "#31405c", { bevel: 0.03, surface: SHINY }); s.box(0, 2.08, -0.3, 0.9, 0.16, 1.1, "#ffd34a", { bevel: 0.05 }); } else {
      s.at({ x: 0, y: 1.12, z: 0.74, pitch: -0.42 }, () => s.box(0, -0.2, 0, wide * 0.76, 0.5, 0.05, "#31405c", { bevel: 0.05, surface: SHINY })); s.at({ x: 0, y: 1.12, z: -1.09, pitch: 0.42 }, () => s.box(0, -0.2, 0, wide * 0.74, 0.44, 0.05, "#31405c", { bevel: 0.05, surface: SHINY }));
      for (const k of [-1, 1]) for (const [z, w] of [[0.22, 0.62], [-0.55, 0.66]]) s.box(k * wide * 0.43, 0.98, z, 0.05, 0.36, w, "#31405c", { bevel: 0.03, surface: SHINY });
      if (kind === "taxi") { s.box(0, 1.5, -0.18, 0.7, 0.2, 0.26, "#fff3c2", { surface: BULB, bevel: 0.05 }); for (let i = 0; i < 9; i += 1) for (const k of [-1, 1]) if (i % 2) s.box(k * wide / 2, 0.66, -1.25 + i * 0.31, 0.03, 0.12, 0.3, "#25222e", { bevel: 0 }); }
    }
    for (const k of [-1, 1]) { s.ball(k * 0.56, 0.66, long / 2 - 0.02, 0.17, 0.15, 0.08, "#fff6d8", { surface: BULB }); s.box(k * 0.6, 0.58, -long / 2 + 0.01, 0.3, 0.14, 0.06, "#ff3448", { surface: NEON, bevel: 0.02 }); }
    s.box(0, 0.36, long / 2 + 0.01, wide * 0.92, 0.16, 0.12, "#e6e8f2", { bevel: 0.05 }); s.box(0, 0.36, -long / 2 - 0.01, wide * 0.92, 0.16, 0.12, "#e6e8f2", { bevel: 0.05 });
    wheels(s, [[-wide / 2 + 0.06, long * 0.29], [wide / 2 - 0.06, long * 0.29], [-wide / 2 + 0.06, -long * 0.29], [wide / 2 - 0.06, -long * 0.29]]);
    s.part = 0;
    return s;
  }
  function scooter(s) {
    s.box(0, 0.16, 0, 0.34, 0.07, 1.25, "#ffffff", { bevel: 0.03 }); s.part = PLAIN;
    s.box(0, 0.231, -0.05, 0.26, 0.012, 0.8, "#2c2838", { bevel: 0 }); s.rope([[0, 0.2, 0.55], [0, 1.02, 0.42]], 0.035, "#d9dbe8"); s.rope([[-0.3, 1.04, 0.41], [0.3, 1.04, 0.41]], 0.035, "#2c2838");
    wheels(s, [[0, 0.62], [0, -0.6]], 0.14, 0.09); s.ball(0, 0.84, 0.5, 0.06, 0.06, 0.05, "#fff6d8", { surface: BULB }); s.box(0, 0.12, 0, 0.36, 0.03, 1.1, "#5ff0ff", { surface: NEON, bevel: 0 }); s.part = 0;
    return s;
  }

  /* ---- plants ---- */
  const GREENS = ["#5fae6a", "#74bd62", "#4b9f74", "#86c266"], BLOSSOM = ["#ffb3cf", "#ff9cc0", "#ffc9dc"], AUTUMN = ["#f2a545", "#e8804a", "#f4c257"];
  function tree(s, x, y, z, random, { kind = "round", size = 1 } = {}) {
    s.at({ x, y, z, yaw: random() * TAU, scale: size }, () => {
      if (kind === "pine") {
        const green = random.of(["#3f8a6a", "#357a63", "#4b967a"]);
        s.tube(0, 0, 0, 0.2, 0.14, 1.1, "#7a5542", { seg: 6, lid: false });
        for (let i = 0; i < 4; i += 1) { const r = 1.55 - i * 0.34, h = 0.85 + i * 0.82; s.lathe(0, h, 0, [[0.05, 0.15], [r, 0], [r, 0], [r * 0.42, 0.62], [0.02, 1.35]], mix(green, "#ffffff", i * 0.05), { seg: 9, surface: LEAF }); }
      } else if (kind === "cypress") { s.tube(0, 0, 0, 0.14, 0.12, 0.7, "#7a5542", { seg: 6, lid: false }); s.lathe(0, 0.45, 0, [[0, 0], [0.52, 0.45], [0.62, 1.2], [0.46, 2.5], [0.2, 3.6], [0, 4.1]], random.of(["#4d9a72", "#458c6c"]), { seg: 9, surface: LEAF }); } else if (kind === "palm") {
        const lean = random.from(0.4, 1.0), top = [lean, 4.6, 0];
        s.rope(Array.from({ length: 8 }, (_, i) => { const t = i / 7; return [lean * t * t, 4.6 * t, 0]; }), (t) => 0.21 - 0.09 * t, "#a77b57", { side: 7, ends: false });
        for (let i = 0; i < 9; i += 1) {
          const a = i / 9 * TAU + random() * 0.4, c = cos(a), d = sin(a), reach = random.from(1.7, 2.3), green = random.of(["#55ad5e", "#6dbb58", "#3f9a66"]), points = Array.from({ length: 6 }, (_, k) => { const t = k / 5; return [top[0] + c * reach * t, top[1] + 0.55 * sin(t * 2.4) - 1.5 * t * t, top[2] + d * reach * t]; });
          for (let k = 0; k < 5; k += 1) { const w = (t) => 0.34 * sin(min(1, t * 1.3 + 0.12) * PI * 0.92), a0 = w(k / 5), a1 = w((k + 1) / 5), p = points[k], q = points[k + 1]; for (const e of [-1, 1]) s.quad([p[0], p[1], p[2]], [q[0], q[1], q[2]], [q[0] - d * a1 * e, q[1] - a1 * 0.45, q[2] + c * a1 * e], [p[0] - d * a0 * e, p[1] - a0 * 0.45, p[2] + c * a0 * e], green, LEAF, unit([-d * e * 0.35, 1, c * e * 0.35])); }
        }
        for (let i = 0; i < 3; i += 1) s.ball(top[0] + cos(i * 2.1) * 0.2, top[1] - 0.14, top[2] + sin(i * 2.1) * 0.2, 0.13, 0.14, 0.13, "#8a5b3a");
      } else {
        const list = kind === "blossom" ? BLOSSOM : kind === "autumn" ? AUTUMN : GREENS, tint = random.of(list), bark = kind === "blossom" ? "#6d4a4f" : "#84604a", tall = random.from(1.5, 2.1);
        s.rope([[0, 0, 0], [random.from(-0.1, 0.1), tall * 0.6, 0], [random.from(-0.15, 0.15), tall + 0.3, 0]], (t) => 0.2 - 0.08 * t, bark, { side: 6, ends: false });
        for (const k of [-1, 1]) s.rope([[0, tall * 0.7, 0], [k * 0.45, tall + 0.35, k * 0.2]], 0.07, bark, { side: 4, ends: false });
        s.ball(0, tall + 0.95, 0, 1.3, 1.1, 1.25, tint, { surface: LEAF, rough: 0.05, shade: 0.45, detail: 2 });
        for (let i = 0; i < 4; i += 1) { const a = i * 1.57 + random(), r = random.from(0.75, 1.0); s.ball(cos(a) * 0.95, tall + random.from(0.45, 0.95), sin(a) * 0.95, r * 0.8, r * 0.68, r * 0.8, mix(tint, random.of(list), 0.6), { surface: LEAF, rough: 0.05, shade: 0.45 }); }
        s.ball(0.25, tall + 1.75, 0.1, 0.78, 0.62, 0.78, mix(tint, "#ffffff", 0.14), { surface: LEAF, shade: 0.3 });
      }
    });
  }
  function bush(s, x, y, z, random, tint = null) { const green = tint || random.of(GREENS); for (let i = 0; i < 3; i += 1) s.ball(x + random.from(-0.35, 0.35), y + 0.25, z + random.from(-0.35, 0.35), random.from(0.38, 0.55), random.from(0.34, 0.48), random.from(0.38, 0.55), mix(green, "#ffffff", random() * 0.12), { surface: LEAF, shade: 0.4 }); }
  function flowers(s, x, y, z, random, count = 7, spread = 0.6) {
    for (let i = 0; i < count; i += 1) {
      const a = random() * TAU, r = random() * spread, u = x + cos(a) * r, v = z + sin(a) * r, h = random.from(0.22, 0.4);
      s.triangle([u - 0.07, y, v], [u + 0.07, y, v], [u, y + h, v], "#5aa85e", LEAF); s.triangle([u, y, v - 0.07], [u, y, v + 0.07], [u, y + h, v], "#4e9a58", LEAF);
      s.ball(u, y + h, v, 0.085, 0.06, 0.085, random.of(["#ff8fb8", "#ffd34a", "#ffffff", "#b893ff", "#ff7a59", "#7fd6ff"]), { detail: 0, surface: LEAF });
    }
  }
  function grass(s, x, y, z, random, green) { for (let i = 0; i < 4; i += 1) { const a = random() * PI, h = random.from(0.18, 0.36), u = x + random.from(-0.22, 0.22), v = z + random.from(-0.22, 0.22); s.tri(...[[u - cos(a) * 0.05, y, v - sin(a) * 0.05], [u + cos(a) * 0.05, y, v + sin(a) * 0.05], [u + random.from(-0.1, 0.1), y + h, v]].map((p) => s.vertex(p[0], p[1], p[2], 0, 1, 0, green, LEAF))); s.tri(...[[u + cos(a) * 0.05, y, v + sin(a) * 0.05], [u - cos(a) * 0.05, y, v - sin(a) * 0.05], [u + 0.04, y + h * 0.9, v]].map((p) => s.vertex(p[0], p[1], p[2], 0, -1, 0, green, LEAF))); } }
  function toadstool(s, x, y, z, size = 1, cap = "#f0353b") {
    s.at({ x, y, z, scale: size }, () => {
      s.lathe(0, 0, 0, [[0.30, 0], [0.24, 0.25], [0.22, 0.6], [0.26, 0.85]], "#fbeed8", { seg: 12 });
      s.lathe(0, 0.72, 0, [[0.2, 0.06], [0.88, 0], [0.95, 0.06], [0.90, 0.26], [0.70, 0.50], [0.36, 0.66], [0, 0.70]], cap, { seg: 18, surface: SHINY, colours: ["#ffe3c4", "#ffe3c4", cap, cap, cap, cap, cap] });
      for (const [a, h, r] of [[0.3, 0.62, 0.15], [1.7, 0.45, 0.13], [2.9, 0.60, 0.16], [4.1, 0.40, 0.12], [5.2, 0.62, 0.14], [0, 0.71, 0]]) { const w = h > 0.55 ? 0.42 : 0.74; if (r) s.at({ x: cos(a) * w, y: 0.72 + h - 0.02, z: sin(a) * w }, () => s.ball(0, 0, 0, r, 0.06, r, "#ffffff")); }
    });
  }
  function rock(s, x, y, z, r, random, tint = "#a9a6bb") { s.ball(x, y + r * 0.3, z, r, r * random.from(0.55, 0.8), r * random.from(0.8, 1.1), tint, { rough: 0.12, shade: 0.35 }); }

  /* ---- street furniture ---- */
  function lamp(s, x, y, z, yaw, { double = false, tall = 4.3 } = {}) {
    s.at({ x, y, z, yaw }, () => {
      const iron = "#3f3a58";
      s.lathe(0, 0, 0, [[0.2, 0], [0.2, 0.12], [0.2, 0.12], [0.12, 0.3], [0.07, 0.5], [0.055, tall]], iron, { seg: 8 });
      for (const k of double ? [-1, 1] : [1]) {
        s.rope([[0, tall - 0.12, 0], [0, tall + 0.22, k * 0.25], [0, tall + 0.22, k * 0.75]], 0.045, iron, { side: 5 });
        s.lathe(0, tall - 0.18, k * 0.78, [[0, 0.34], [0.1, 0.32], [0.25, 0.2], [0.27, 0.16]], iron, { seg: 10 }); s.ball(0, tall - 0.06, k * 0.78, 0.2, 0.2, 0.2, "#fff1cf", { surface: BULB, detail: 1 });
      }
    });
  }
  function bench(s, x, y, z, yaw) { s.at({ x, y, z, yaw }, () => { for (let i = 0; i < 3; i += 1) s.box(0, 0.42, -0.2 + i * 0.2, 1.7, 0.06, 0.16, "#b9794f", { bevel: 0.02 }); for (let i = 0; i < 2; i += 1) s.at({ y: 0.66 + i * 0.2, z: -0.33 - i * 0.05, pitch: -0.2 }, () => s.box(0, 0, 0, 1.7, 0.14, 0.05, "#c5855a", { bevel: 0.02 })); for (const k of [-0.68, 0.68]) { s.box(k, 0, -0.02, 0.08, 0.44, 0.5, "#3f3a58", { bevel: 0.02 }); s.box(k, 0.42, -0.34, 0.07, 0.5, 0.07, "#3f3a58", { bevel: 0.02 }); } }); }
  function bin(s, x, y, z, tint = "#5c7bd9") { s.tube(x, y, z, 0.24, 0.28, 0.72, tint, { seg: 10, top: "#2c2838" }); s.ring(x, y + 0.72, z, 0.27, 0.035, mix(tint, "#ffffff", 0.35), { seg: 14, side: 4 }); }
  function planter(s, x, y, z, random, w = 1.6, d = 0.6) { s.box(x, y, z, w, 0.46, d, "#e9dccb", { bevel: 0.05 }); s.box(x, y + 0.4, z, w - 0.14, 0.08, d - 0.14, "#6b4c3c", { bevel: 0 }); for (let i = 0; i < w * 1.7; i += 1) flowers(s, x - w / 2 + 0.3 + i * 0.55, y + 0.46, z, random, 4, 0.22); }
  function table(s, x, y, z, random, cloth) {
    s.tube(x, y, z, 0.05, 0.05, 0.72, "#e8e6f2", { seg: 6 }); s.tube(x, y + 0.7, z, 0.5, 0.5, 0.05, "#fff7ea", { seg: 14 }); s.tube(x, y + 0.7, z, 0.03, 0.03, 1.75, "#e8e6f2", { seg: 5 });
    const seg = 10; for (let i = 0; i < seg; i += 1) { const a = i / seg * TAU, b = (i + 1) / seg * TAU, q = (t) => [x + cos(t) * 1.25, y + 2.05, z + sin(t) * 1.25]; s.triangle([x, y + 2.62, z], q(a), q(b), i % 2 ? cloth : "#fff7ea"); s.quad(q(a), q(b), [q(b)[0], y + 1.9, q(b)[2]], [q(a)[0], y + 1.9, q(a)[2]], i % 2 ? cloth : "#fff7ea"); const u = s.vertex(x, y + 2.55, z, 0, -1, 0, mix(cloth, "#000000", 0.3)); s.tri(u, ...[a, b].map((t) => s.vertex(...q(t), 0, -1, 0, mix(cloth, "#000000", 0.3)))); }
    for (let i = 0; i < 3; i += 1) { const a = i * 2.1 + random(); s.tube(x + cos(a) * 0.85, y, z + sin(a) * 0.85, 0.2, 0.22, 0.44, cloth, { seg: 9 }); }
  }
  function crate(s, x, y, z, size, random) { const wood = random.of(["#c9935f", "#b9824f", "#d6a26e"]); s.at({ x, y, z, yaw: random.from(-0.3, 0.3) }, () => { s.box(0, 0, 0, size, size, size, wood, { bevel: 0.04 }); for (const k of [-1, 1]) for (const [w, d, u, v] of [[size * 1.03, 0.1, 0, k * size / 2], [0.1, size * 1.03, k * size / 2, 0]]) { s.box(u, 0.02, v, w, size * 0.16, d, mix(wood, "#5a3418", 0.35), { bevel: 0.01 }); s.box(u, size * 0.82, v, w, size * 0.16, d, mix(wood, "#5a3418", 0.35), { bevel: 0.01 }); } }); }
  function fence(s, x0, z0, x1, z1, y = 0, tint = "#fff6ea") { const long = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0), count = Math.round(long / 0.42); s.at({ x: x0, y, z: z0, yaw }, () => { for (const h of [0.28, 0.62]) s.box(long / 2, h, 0, long, 0.08, 0.05, tint, { bevel: 0.01 }); for (let i = 0; i <= count; i += 1) { s.box(i * long / count, 0, 0.04, 0.13, 0.82, 0.04, tint, { bevel: 0 }); } }); }
  /** Coloured bulbs on a sagging wire. */
  function garland(s, a, b, { sag = 0.8, colours = ["#ffd34a", "#ff6fa8", "#5fe0ff", "#9dff8a", "#c58bff"], step = 0.9 } = {}) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), count = max(4, Math.round(long / step)), point = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    s.rope(Array.from({ length: count + 1 }, (_, i) => point(i / count)), 0.018, "#2f2a45", { side: 3, ends: false });
    for (let i = 1; i < count; i += 1) { const p = point(i / count); s.ball(p[0], p[1] - 0.09, p[2], 0.085, 0.11, 0.085, colours[i % colours.length], { detail: 0, surface: NEON }); }
  }
  /** Boogram's own letters bent from glass tubes. */
  function neonText(s, text, tall, tint, { radius = 0.075, z = 0 } = {}) {
    const { parts, box } = Boo.layoutName(text, { wrap: false }), k = tall / box.h, place = (x, y) => [(x - box.x - box.w / 2) * k, (box.h / 2 + box.y - y) * k, z];
    for (const letter of parts) for (const { kind, n } of letter) {
      if (kind === "l") s.rope([place(n[0], n[1]), place(n[2] + (n[0] === n[2] && n[1] === n[3] ? 0.05 : 0), n[3])], radius, tint, { side: 5, surface: NEON });
      else { const steps = max(4, Math.round((n[4] - n[3]) / 24)); s.rope(Array.from({ length: steps + 1 }, (_, i) => { const a = (n[3] + (n[4] - n[3]) * i / steps) * PI / 180; return place(n[0] + cos(a) * n[2], n[1] + sin(a) * n[2]); }), radius, tint, { side: 5, surface: NEON, ends: n[4] - n[3] < 360 }); }
    }
    return box.w * k;
  }

  /* ---- houses ---- */
  const WALLS = ["#f6d5b8", "#f3b8a8", "#bfe3d0", "#cbc4f4", "#f7e3a8", "#a9d3ee", "#f2c4da", "#efe8da", "#e0b295"], ROOFS = ["#8a4b5f", "#4b5687", "#3f7a7a", "#a85a4a", "#5d4a86", "#74606a"], AWNING = ["#ff6b81", "#5aa9f7", "#35b98a", "#ffb02e", "#9a6bff"], CREAM = "#fff8ec";

  function windowAt(s, x, y, w, h, random, { trim = CREAM, box = false, shutters = null } = {}) { // on the wall that looks along +z
    s.box(x, y - 0.09, 0.03, w + 0.24, h + 0.2, 0.1, trim, { bevel: 0 }); s.quad([x - w / 2, y, 0.092], [x + w / 2, y, 0.092], [x + w / 2, y + h, 0.092], [x - w / 2, y + h, 0.092], "#7fa3c9", pane(random), [0, 0, 1]);
    s.box(x, y, 0.1, 0.055, h, 0.03, trim, { bevel: 0 }); s.box(x, y + h * 0.58, 0.1, w, 0.055, 0.03, trim, { bevel: 0 }); s.box(x, y - 0.16, 0.1, w + 0.4, 0.1, 0.26, trim, { bevel: 0 });
    if (shutters) for (const k of [-1, 1]) s.box(x + k * (w / 2 + 0.3), y - 0.04, 0.05, 0.34, h + 0.08, 0.07, shutters, { bevel: 0 });
    if (box) { s.box(x, y - 0.32, 0.22, w + 0.1, 0.24, 0.28, "#b9794f", { bevel: 0.03 }); for (let i = 0; i < 5; i += 1) s.ball(x - w / 2 + 0.12 + i * w / 4.6, y - 0.05, 0.24, 0.13, 0.12, 0.12, i % 2 ? random.of(["#ff7fa8", "#ffd34a", "#ff8a5c"]) : "#5fae6a", { detail: 0, surface: LEAF }); }
  }
  function awning(s, x, y, w, deep, tint) { const count = max(4, Math.round(w / 0.45)), step = w / count; for (let i = 0; i < count; i += 1) { const a = x - w / 2 + i * step, c = i % 2 ? "#fff7ea" : tint; s.quad([a, y, 0], [a, y - 0.5, deep], [a + step, y - 0.5, deep], [a + step, y, 0], c, 0, unit([0, deep, 0.5])); s.quad([a, y - 0.02, 0], [a + step, y - 0.02, 0], [a + step, y - 0.52, deep], [a, y - 0.52, deep], mix(c, "#000000", 0.35), 0, unit([0, -deep, -0.5])); s.at({ x: a + step / 2, y: y - 0.5, z: deep }, () => s.tube(0, -0.2, 0, 0.02, step / 2, 0.2, c, { seg: 6, lid: false })); } }
  function door(s, x, y, w, h, tint, random) { s.box(x, y, 0.04, w + 0.3, h + 0.18, 0.12, CREAM, { bevel: 0.03 }); s.box(x, y, 0.08, w, h, 0.1, tint, { bevel: 0.03 }); s.quad([x - w * 0.32, y + h * 0.52, 0.14], [x + w * 0.32, y + h * 0.52, 0.14], [x + w * 0.32, y + h * 0.9, 0.14], [x - w * 0.32, y + h * 0.9, 0.14], "#7fa3c9", pane(random), [0, 0, 1]); s.ball(x + w * 0.36, y + h * 0.45, 0.16, 0.055, 0.055, 0.055, "#ffd34a", { detail: 0, surface: SHINY }); }

  /** A town house: w wide, d deep, its front looks along +z. Returns the height of the walls. */
  function house(s, random, { w = 9, d = 9, floors = 3, wall = null, roof = null, top = null, shop = false, sign = null, sides = [0, 1, 2, 3] } = {}) { // sides: front, right, back, left
    const paint = wall || random.of(WALLS), tiles = roof || random.of(ROOFS), low = 3.5, each = 2.9, tall = low + (floors - 1) * each, trim = random() < 0.75 ? CREAM : mix(paint, "#ffffff", 0.6), cap = top || random.of(floors > 3 ? ["flat", "flat", "hip"] : ["gable", "hip", "gable", "flat"]);
    const shutters = random() < 0.35 ? random.of(["#5b8f8a", "#8a5b7a", "#5c74b0", "#a8694f"]) : null, bloom = random() < 0.5, side = mix(paint, "#8a6f8f", 0.14);
    s.box(0, 0, 0, w + 0.28, 0.5, d + 0.28, "#b5aec0", { bevel: 0.05 }); s.box(0, 0.2, 0, w, tall - 0.2, d, paint, { bevel: 0.14 });
    if (floors > 1) s.box(0, low - 0.12, 0, w + 0.3, 0.24, d + 0.3, trim, { bevel: 0.05 });
    if (random() < 0.6) for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) s.box(x * (w / 2 - 0.12), 0.4, z * (d / 2 - 0.12), 0.42, tall - 0.5, 0.42, mix(trim, paint, 0.35), { bevel: 0.03 });
    for (const turn of sides) {
      const across = turn % 2 ? d : w, deep = turn % 2 ? w : d, front = turn === 0, count = max(2, Math.floor(across / 2.35)), step = across / count;
      s.at({ yaw: turn * PI / 2 }, () => s.at({ z: deep / 2 }, () => {
        for (let floor = 0; floor < floors; floor += 1) {
          const y = floor ? low + (floor - 1) * each + 0.75 : 1.05, balcony = front && floor > 0 && random() < 0.28 ? Math.floor(random() * count) : -1;
          for (let i = 0; i < count; i += 1) {
            const x = -across / 2 + step * (i + 0.5);
            if (!floor && front) continue;
            if (!floor && random() < 0.3) continue;
            if (i === balcony) { s.box(x, y - 0.75, 0.55, step * 0.92, 0.14, 1.1, trim, { bevel: 0.03 }); s.box(x, y - 0.7, 0.05, 1.06, 2.15, 0.1, trim, { bevel: 0.02 }); s.quad([x - 0.42, y - 0.6, 0.11], [x + 0.42, y - 0.6, 0.11], [x + 0.42, y + 1.35, 0.11], [x - 0.42, y + 1.35, 0.11], "#7fa3c9", pane(random), [0, 0, 1]); const r = step * 0.44, iron = "#4a4463"; for (const h of [0.35, 0.02]) { s.box(x, y - 0.45 + h, 1.05, r * 2, 0.06, 0.05, iron, { bevel: 0 }); for (const k of [-1, 1]) s.box(x + k * r, y - 0.45 + h, 0.55, 0.05, 0.06, 1.0, iron, { bevel: 0 }); } for (let b = 0; b <= 8; b += 1) s.box(x - r + b * r / 4, y - 0.62, 1.05, 0.035, 0.55, 0.035, iron, { bevel: 0 }); continue; }
            windowAt(s, x, y, 0.98, floor ? 1.35 : 1.5, random, { trim, shutters: floor && step > 2.1 ? shutters : null, box: bloom && front && floor > 0 && random() < 0.7 });
          }
        }
        if (front && shop) {
          const tint = sign || random.of(AWNING), way = random() < 0.5 ? -1 : 1, wide = w - 2.9;
          door(s, way * (w / 2 - 1.05), 0.2, 1.1, 2.3, tint, random);
          s.box(-way * 0.95, 0.45, 0.03, wide + 0.24, 2.15, 0.12, CREAM, { bevel: 0.03 });
          for (let i = 0; i < 2; i += 1) { const a = -way * 0.95 - wide / 2 + i * wide / 2; s.quad([a + 0.06, 0.6, 0.1], [a + wide / 2 - 0.06, 0.6, 0.1], [a + wide / 2 - 0.06, 2.45, 0.1], [a + 0.06, 2.45, 0.1], "#8fb4d6", WINDOW + 8, [0, 0, 1]); }
          awning(s, 0, 3.12, w - 0.5, 1.15, tint);
          for (let i = 0; i < 3; i += 1) s.ball(-way * 0.95 - wide / 3 + i * wide / 3, 0.95, 0.14, 0.24, 0.3, 0.1, random.of(AWNING), { surface: SHINY });
        } else if (front) {
          const spot = random.of([-0.24, 0, 0.24]) * w; door(s, spot, 0.35, 1.15, 2.25, random.of(["#5c74b0", "#a8694f", "#5b8f8a", "#8a5b9a", "#d2694f"]), random); s.box(spot, 0, 0.55, 1.8, 0.2, 1.1, "#cfc7da", { bevel: 0.04 }); s.box(spot, 0.18, 0.35, 1.6, 0.18, 0.7, "#cfc7da", { bevel: 0.04 }); s.box(spot, 2.95, 0.45, 1.9, 0.12, 0.95, tiles, { bevel: 0.03 });
          for (let i = 0; i < count; i += 1) { const x = -across / 2 + step * (i + 0.5); if (abs(x - spot) > 1.5) windowAt(s, x, 1.05, 0.98, 1.5, random, { trim, box: bloom }); }
          for (const k of [-1, 1]) { s.box(spot + k * 1.0, 2.2, 0.16, 0.14, 0.3, 0.14, "#3f3a58", { bevel: 0.02 }); s.ball(spot + k * 1.0, 2.2, 0.2, 0.11, 0.13, 0.11, "#fff1cf", { detail: 0, surface: BULB }); }
        }
      }));
    }
    if (cap === "gable") { s.gable(0, tall, 0, w, 2.6, d, tiles, { over: 0.55, wall: side }); s.at({ y: tall, z: 0, x: w / 2, yaw: PI / 2 }, () => windowAt(s, 0, 0.55, 0.8, 0.9, random, { trim })); s.at({ y: tall, z: 0, x: -w / 2, yaw: -PI / 2 }, () => windowAt(s, 0, 0.55, 0.8, 0.9, random, { trim })); } else if (cap === "hip") { s.box(0, tall - 0.1, 0, w + 0.5, 0.26, d + 0.5, trim, { bevel: 0.06 }); s.hip(0, tall + 0.14, 0, w, 2.2, d, tiles, { over: 0.45, flat: 0.32 }); } else {
      s.box(0, tall - 0.14, 0, w + 0.5, 0.3, d + 0.5, trim, { bevel: 0.07 }); s.floor(0, tall + 0.17, 0, w - 0.3, d - 0.3, "#a79fb8");
      for (const [x, z, a, b] of [[0, d / 2, w + 0.2, 0.26], [0, -d / 2, w + 0.2, 0.26], [w / 2, 0, 0.26, d + 0.2], [-w / 2, 0, 0.26, d + 0.2]]) s.box(x, tall + 0.1, z, a, 0.66, b, paint, { bevel: 0.05 });
      const extra = random();
      if (extra < 0.34) { for (const [x, z] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) s.box(w * 0.18 + x, tall + 0.15, -d * 0.15 + z, 0.13, 1.1, 0.13, "#6b5a6a", { bevel: 0.01 }); s.tube(w * 0.18, tall + 1.2, -d * 0.15, 1.05, 1.05, 1.6, "#b9794f", { seg: 14 }); s.lathe(w * 0.18, tall + 2.8, -d * 0.15, [[1.2, 0], [0, 0.75]], "#7a4b3f", { seg: 14 }); for (const h of [1.5, 2.3]) s.ring(w * 0.18, tall + h, -d * 0.15, 1.06, 0.035, "#4a4463", { seg: 16, side: 4 }); } else if (extra < 0.7) { for (let i = 0; i < 3; i += 1) bush(s, -w * 0.28 + i * 1.5, tall + 0.35, -d * 0.2, random); s.box(-w * 0.05, tall + 0.17, -d * 0.2, w * 0.7, 0.26, 1.2, "#b9794f", { bevel: 0.04 }); tableTop(s, w * 0.16, tall + 0.17, d * 0.16, random); } else { s.box(-w * 0.2, tall + 0.17, d * 0.1, 1.5, 0.9, 1.2, "#d9dbe8", { bevel: 0.06 }); s.at({ x: -w * 0.2, y: tall + 1.09, z: d * 0.1 }, () => s.tube(0, 0, 0, 0.42, 0.42, 0.06, "#6f7488", { seg: 12 })); s.rope([[w * 0.25, tall + 0.2, 0], [w * 0.25, tall + 2.9, 0]], 0.045, "#6f7488", { side: 4 }); for (const h of [1.9, 2.3, 2.7]) s.box(w * 0.25, tall + h, 0, 1.1 - (h - 1.9) * 0.6, 0.04, 0.04, "#6f7488", { bevel: 0 }); s.ball(w * 0.25, tall + 2.95, 0, 0.08, 0.08, 0.08, "#ff3448", { detail: 0, surface: NEON }); }
    }
    if (cap !== "flat") { const x = w * random.of([-0.27, 0.27]); s.box(x, tall + 0.4, -d * 0.16, 0.85, 2.9, 0.85, "#b0705f", { bevel: 0.05 }); s.box(x, tall + 3.2, -d * 0.16, 1.05, 0.22, 1.05, "#e9dccb", { bevel: 0.05 }); }
    return tall;
  }
  function tableTop(s, x, y, z, random) { table(s, x, y, z, random, random.of(AWNING)); }

  Boo.props = { dice, pane, ghost, coin, present, car, scooter, tree, bush, flowers, grass, toadstool, rock, lamp, bench, bin, planter, table, crate, fence, garland, neonText, house, windowAt, awning, door, wheels, WALLS, ROOFS, AWNING, CREAM, PLAIN };
})(window.Boo = window.Boo || {});
