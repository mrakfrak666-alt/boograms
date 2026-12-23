/* A small 3D engine for the city and the games: toy-like shading, shadows, day and night, neon glow.
   No libraries. Shapes are built in code from boxes, balls and tubes (see city.js). */
(function (Boo) {
  "use strict";
  const TAU = Math.PI * 2, { sin, cos, sqrt, abs, max, min, PI } = Math;

  /* ---- matrices, column by column, the way WebGL wants them ---- */
  const multiply = (a, b, out = new Float32Array(16)) => {
    for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) out[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3];
    return out;
  };
  const perspective = (fov, aspect, near, far) => { const f = 1 / Math.tan(fov / 2); return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]); };
  const box3 = (half, near, far) => new Float32Array([1 / half, 0, 0, 0, 0, 1 / half, 0, 0, 0, 0, -2 / (far - near), 0, 0, 0, -(far + near) / (far - near), 1]);
  const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const look = (eye, at, up = [0, 1, 0]) => {
    const z = unit([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]), x = unit(cross(up, z)), y = cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
  };
  const invert = (m) => {
    const o = new Float32Array(16), s = (a, b, c, d) => m[a] * m[b] - m[c] * m[d];
    const a0 = s(0, 5, 1, 4), a1 = s(0, 6, 2, 4), a2 = s(0, 7, 3, 4), a3 = s(1, 6, 2, 5), a4 = s(1, 7, 3, 5), a5 = s(2, 7, 3, 6), b0 = s(8, 13, 9, 12), b1 = s(8, 14, 10, 12), b2 = s(8, 15, 11, 12), b3 = s(9, 14, 10, 13), b4 = s(9, 15, 11, 13), b5 = s(10, 15, 11, 14);
    const d = 1 / (a0 * b5 - a1 * b4 + a2 * b3 + a3 * b2 - a4 * b1 + a5 * b0);
    o[0] = (m[5] * b5 - m[6] * b4 + m[7] * b3) * d; o[1] = (m[2] * b4 - m[1] * b5 - m[3] * b3) * d; o[2] = (m[13] * a5 - m[14] * a4 + m[15] * a3) * d; o[3] = (m[10] * a4 - m[9] * a5 - m[11] * a3) * d;
    o[4] = (m[6] * b2 - m[4] * b5 - m[7] * b1) * d; o[5] = (m[0] * b5 - m[2] * b2 + m[3] * b1) * d; o[6] = (m[14] * a2 - m[12] * a5 - m[15] * a1) * d; o[7] = (m[8] * a5 - m[10] * a2 + m[11] * a1) * d;
    o[8] = (m[4] * b4 - m[5] * b2 + m[7] * b0) * d; o[9] = (m[1] * b2 - m[0] * b4 - m[3] * b0) * d; o[10] = (m[12] * a4 - m[13] * a2 + m[15] * a0) * d; o[11] = (m[9] * a2 - m[8] * a4 - m[11] * a0) * d;
    o[12] = (m[5] * b1 - m[4] * b3 - m[6] * b0) * d; o[13] = (m[0] * b3 - m[1] * b1 + m[2] * b0) * d; o[14] = (m[13] * a1 - m[12] * a3 - m[14] * a0) * d; o[15] = (m[8] * a3 - m[9] * a1 + m[10] * a0) * d;
    return o;
  };

  /* ---- shapes ----
     A vertex is 20 bytes: position (3 floats), normal (3 signed bytes) and part, colour (3 bytes) and surface.
     Triangles are turned to face the way their normals look, so shapes can be written in any order. */
  const SURFACE = { plain: 0, window: 1, neon: 2, leaf: 3, shiny: 4, bulb: 5, flag: 6, soft: 7 };
  const colours = new Map();
  const rgb = (hex) => {
    if (typeof hex !== "string") return hex;
    let found = colours.get(hex);
    if (!found) { const n = parseInt(hex.slice(1), 16); found = [n >> 16 & 255, n >> 8 & 255, n & 255]; colours.set(hex, found); }
    return found;
  };
  /** Between two colours. */
  const mix = (a, b, share) => { const p = rgb(a), q = rgb(b); return [p[0] + (q[0] - p[0]) * share, p[1] + (q[1] - p[1]) * share, p[2] + (q[2] - p[2]) * share]; };

  const balls = new Map();
  /** A ball of triangles: 0 has 20 of them, 1 has 80, 2 has 320. */
  function ballOf(detail) {
    if (balls.has(detail)) return balls.get(detail);
    const t = (1 + sqrt(5)) / 2;
    let points = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit);
    let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let step = 0; step < detail; step += 1) {
      const middles = new Map(), next = [];
      points = points.slice();
      const middle = (a, b) => { const key = a < b ? a * 4096 + b : b * 4096 + a; if (!middles.has(key)) { points.push(unit([points[a][0] + points[b][0], points[a][1] + points[b][1], points[a][2] + points[b][2]])); middles.set(key, points.length - 1); } return middles.get(key); };
      for (const [a, b, c] of faces) { const x = middle(a, b), y = middle(b, c), z = middle(c, a); next.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); }
      faces = next;
    }
    const ball = { points, faces };
    balls.set(detail, ball);
    return ball;
  }

  class Shape {
    constructor(size = 1024) {
      this.count = 0; this.total = 0; this.part = 0;
      this.data = new ArrayBuffer(size * 20); this.index = new Uint32Array(size * 2);
      this.views();
      this.m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; // three axes and a place
      this.low = [1e9, 1e9, 1e9]; this.high = [-1e9, -1e9, -1e9];
    }
    views() { this.f = new Float32Array(this.data); this.s = new Int8Array(this.data); this.u = new Uint8Array(this.data); }
    room(vertices) {
      if ((this.count + vertices) * 20 <= this.data.byteLength) return;
      const old = this.u, bigger = new ArrayBuffer(max(this.data.byteLength * 2, (this.count + vertices) * 20));
      this.data = bigger; this.views(); this.u.set(old);
    }
    /** Everything drawn inside `action` is moved, turned (yaw, pitch, roll) and scaled. */
    at({ x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, scale = 1 }, action) {
      const before = this.m, [a, b, c, d, e, f, g, h, i, px, py, pz] = before;
      const cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch), cr = cos(roll), sr = sin(roll);
      const n = [cy * cr + sy * sp * sr, cp * sr, -sy * cr + cy * sp * sr, -cy * sr + sy * sp * cr, cp * cr, sy * sr + cy * sp * cr, sy * cp, -sp, cy * cp].map((value) => value * scale);
      const put = (u, v, w) => [a * u + d * v + g * w, b * u + e * v + h * w, c * u + f * v + i * w];
      this.m = [...put(n[0], n[1], n[2]), ...put(n[3], n[4], n[5]), ...put(n[6], n[7], n[8]), ...put(x, y, z).map((value, index) => value + [px, py, pz][index])];
      action(this);
      this.m = before;
      return this;
    }
    vertex(x, y, z, nx, ny, nz, colour, surface = 0) {
      if ((this.count + 1) * 20 > this.data.byteLength) this.room(1);
      const m = this.m, at = this.count * 5, byte = at * 4;
      const px = m[0] * x + m[3] * y + m[6] * z + m[9], py = m[1] * x + m[4] * y + m[7] * z + m[10], pz = m[2] * x + m[5] * y + m[8] * z + m[11];
      let ax = m[0] * nx + m[3] * ny + m[6] * nz, ay = m[1] * nx + m[4] * ny + m[7] * nz, az = m[2] * nx + m[5] * ny + m[8] * nz;
      const l = 127 / (sqrt(ax * ax + ay * ay + az * az) || 1);
      ax *= l; ay *= l; az *= l;
      this.f[at] = px; this.f[at + 1] = py; this.f[at + 2] = pz;
      this.s[byte + 12] = ax; this.s[byte + 13] = ay; this.s[byte + 14] = az; this.s[byte + 15] = this.part;
      const c = rgb(colour);
      this.u[byte + 16] = c[0]; this.u[byte + 17] = c[1]; this.u[byte + 18] = c[2]; this.u[byte + 19] = surface;
      const { low, high } = this;
      if (px < low[0]) low[0] = px; if (px > high[0]) high[0] = px; if (py < low[1]) low[1] = py; if (py > high[1]) high[1] = py; if (pz < low[2]) low[2] = pz; if (pz > high[2]) high[2] = pz;
      this.count += 1;
      return this.count - 1;
    }
    tri(a, b, c) {
      if (this.total + 3 > this.index.length) { const bigger = new Uint32Array(this.index.length * 2); bigger.set(this.index); this.index = bigger; }
      const f = this.f, s = this.s, i = a * 5, j = b * 5, k = c * 5;
      const ux = f[j] - f[i], uy = f[j + 1] - f[i + 1], uz = f[j + 2] - f[i + 2], vx = f[k] - f[i], vy = f[k + 1] - f[i + 1], vz = f[k + 2] - f[i + 2];
      const at = a * 20 + 12, bt = b * 20 + 12, ct = c * 20 + 12;
      const facing = (uy * vz - uz * vy) * (s[at] + s[bt] + s[ct]) + (uz * vx - ux * vz) * (s[at + 1] + s[bt + 1] + s[ct + 1]) + (ux * vy - uy * vx) * (s[at + 2] + s[bt + 2] + s[ct + 2]);
      this.index[this.total] = a; this.index[this.total + 1] = facing < 0 ? c : b; this.index[this.total + 2] = facing < 0 ? b : c;
      this.total += 3;
    }
    face(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
    /** Four corners in a circle; the normal follows from them unless given. */
    quad(a, b, c, d, colour, surface = 0, normal = null) {
      const n = normal || unit(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
      const list = Array.isArray(colour) && Array.isArray(colour[0]) ? colour : [colour, colour, colour, colour];
      this.face(...[a, b, c, d].map((p, index) => this.vertex(p[0], p[1], p[2], n[0], n[1], n[2], list[index], surface)));
    }
    triangle(a, b, c, colour, surface = 0) {
      const n = unit(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
      this.tri(...[a, b, c].map((p) => this.vertex(p[0], p[1], p[2], n[0], n[1], n[2], colour, surface)));
    }
    /** A flat rectangle lying on the ground. */
    floor(x, y, z, w, d, colour, surface = 0) { this.quad([x - w / 2, y, z - d / 2], [x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], colour, surface, [0, 1, 0]); }
    /** A box standing at (x, y, z) with soft edges: the light runs over the bevel. */
    box(x, y, z, w, h, d, colour, { bevel = min(w, h, d) * 0.12, surface = 0, top = colour } = {}) {
      const b = min(bevel, w / 2, h / 2, d / 2), first = this.count, u = w / 2, v = h / 2, t = d / 2, cy = y + v;
      for (let c = 0; c < 8; c += 1) {
        const i = c & 1 ? 1 : -1, j = c & 2 ? 1 : -1, k = c & 4 ? 1 : -1;
        this.vertex(x + i * u, cy + j * (v - b), z + k * (t - b), i, 0, 0, colour, surface);
        this.vertex(x + i * (u - b), cy + j * v, z + k * (t - b), 0, j, 0, j > 0 ? top : colour, surface);
        this.vertex(x + i * (u - b), cy + j * (v - b), z + k * t, 0, 0, k, colour, surface);
      }
      const id = (c, axis) => first + c * 3 + axis;
      for (let axis = 0; axis < 3; axis += 1) {
        const p = 1 << axis, q = 1 << (axis + 1) % 3, r = 1 << (axis + 2) % 3;
        for (const side of [0, p]) this.face(id(side, axis), id(side | q, axis), id(side | q | r, axis), id(side | r, axis));
        if (b > 0) for (const s of [0, q]) for (const e of [0, r]) this.face(id(s | e, (axis + 1) % 3), id(s | e | p, (axis + 1) % 3), id(s | e | p, (axis + 2) % 3), id(s | e, (axis + 2) % 3));
      }
      if (b > 0) for (let c = 0; c < 8; c += 1) this.tri(id(c, 0), id(c, 1), id(c, 2));
      return this;
    }
    /** A turned shape: the outline [radius, height] goes round the vertical axis. Repeat a point for a hard edge. */
    lathe(x, y, z, outline, colour, { seg = 12, surface = 0, from = 0, to = TAU, colours: own = null } = {}) {
      const rows = outline.length, first = this.count, full = to - from >= TAU - 1e-6;
      for (let i = 0; i < rows; i += 1) {
        const [r, h] = outline[i], a = outline[max(0, i - 1)], b = outline[min(rows - 1, i + 1)];
        let up = b, down = a;
        if (a[0] === r && a[1] === h) down = outline[i]; if (b[0] === r && b[1] === h) up = outline[i];
        const nr = up[1] - down[1], ny = down[0] - up[0], l = Math.hypot(nr, ny) || 1;
        for (let k = 0; k <= seg; k += 1) { const angle = from + (to - from) * k / seg, c = cos(angle), s = sin(angle); this.vertex(x + c * r, y + h, z + s * r, c * nr / l, ny / l, s * nr / l, own ? own[i] : colour, surface); }
      }
      for (let i = 0; i < rows - 1; i += 1) {
        if (outline[i][0] === outline[i + 1][0] && outline[i][1] === outline[i + 1][1]) continue;
        for (let k = 0; k < seg; k += 1) {
          const a = first + i * (seg + 1) + k, b = a + seg + 1;
          if (outline[i][0] > 0) this.tri(a, a + 1, b); if (outline[i + 1][0] > 0) this.tri(a + 1, b + 1, b);
        }
      }
      return full;
    }
    /** A cylinder, a cone or a stump. */
    tube(x, y, z, r0, r1, h, colour, { seg = 10, surface = 0, top = colour, lid = true, base = false } = {}) {
      this.lathe(x, y, z, [[r0, 0], [r1, h]], colour, { seg, surface });
      for (const [r, level, up, on] of [[r1, h, 1, lid], [r0, 0, -1, base]]) {
        if (!on || r <= 0) continue;
        const middle = this.vertex(x, y + level, z, 0, up, 0, up > 0 ? top : colour, surface), first = this.count;
        for (let k = 0; k < seg; k += 1) { const angle = k / seg * TAU; this.vertex(x + cos(angle) * r, y + level, z + sin(angle) * r, 0, up, 0, up > 0 ? top : colour, surface); }
        for (let k = 0; k < seg; k += 1) this.tri(middle, first + k, first + (k + 1) % seg);
      }
      return this;
    }
    ball(x, y, z, rx, ry, rz, colour, { detail = 1, surface = 0, rough = 0, shade = 0 } = {}) {
      const { points, faces } = ballOf(detail), first = this.count;
      for (const [px, py, pz] of points) {
        const bump = rough ? 1 + rough * (sin(px * 5.1 + x * 3.7) * sin(py * 4.3 + z * 2.9) + 0.5 * sin(pz * 7.7 + y)) : 1;
        this.vertex(x + px * rx * bump, y + py * ry * bump, z + pz * rz * bump, px / rx, py / ry, pz / rz, shade ? mix(colour, "#000000", shade * (0.5 - py * 0.5)) : colour, surface);
      }
      for (const [a, b, c] of faces) this.tri(first + a, first + b, first + c);
      return this;
    }
    ring(x, y, z, radius, thick, colour, { seg = 20, side = 6, surface = 0, flat = true, from = 0, to = TAU } = {}) {
      const first = this.count;
      for (let i = 0; i <= seg; i += 1) {
        const a = from + (to - from) * i / seg, c = cos(a), s = sin(a);
        for (let k = 0; k <= side; k += 1) { const b = k / side * TAU, q = cos(b), t = sin(b), r = radius + q * thick; if (flat) this.vertex(x + c * r, y + t * thick, z + s * r, c * q, t, s * q, colour, surface); else this.vertex(x + c * r, y + s * r, z + t * thick, c * q, s * q, t, colour, surface); }
      }
      for (let i = 0; i < seg; i += 1) for (let k = 0; k < side; k += 1) { const a = first + i * (side + 1) + k, b = a + side + 1; this.face(a, a + 1, b + 1, b); }
      return this;
    }
    /** A round rope through points. */
    rope(points, radius, colour, { side = 5, surface = 0, ends = true } = {}) {
      const first = this.count, rows = points.length;
      let last = [0, 1, 0];
      points.forEach((p, i) => {
        const a = points[max(0, i - 1)], b = points[min(rows - 1, i + 1)], way = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
        const helper = abs(dot(way, last)) > 0.95 ? [way[1], way[2], way[0]] : last, u = unit(cross(way, helper)), v = cross(way, u), r = typeof radius === "function" ? radius(i / (rows - 1)) : radius;
        last = v;
        for (let k = 0; k <= side; k += 1) { const angle = k / side * TAU, c = cos(angle), s = sin(angle), n = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]; this.vertex(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r, n[0], n[1], n[2], colour, surface); }
      });
      for (let i = 0; i < rows - 1; i += 1) for (let k = 0; k < side; k += 1) { const a = first + i * (side + 1) + k, b = a + side + 1; this.face(a, a + 1, b + 1, b); }
      if (ends) for (const [p, r] of [[points[0], radius], [points[rows - 1], radius]]) if (typeof r === "number") this.ball(p[0], p[1], p[2], r, r, r, colour, { detail: 0, surface });
      return this;
    }
    /** A flat outline [[x, z], ...] in a circle (every corner pointing out) raised to a slab. */
    slab(outline, y, h, colour, { top = colour, surface = 0, side = true } = {}) {
      const first = this.count;
      for (const [x, z] of outline) this.vertex(x, y + h, z, 0, 1, 0, top, surface);
      for (let i = 1; i < outline.length - 1; i += 1) this.tri(first, first + i, first + i + 1);
      if (side && h) outline.forEach(([x, z], i) => {
        const [u, v] = outline[(i + 1) % outline.length], out = unit([v - z, 0, x - u]), [cx, cz] = [outline.reduce((sum, p) => sum + p[0], 0) / outline.length, outline.reduce((sum, p) => sum + p[1], 0) / outline.length];
        const way = (x + u) / 2 - cx, far = (z + v) / 2 - cz, n = out[0] * way + out[2] * far < 0 ? [-out[0], 0, -out[2]] : out;
        this.quad([x, y, z], [u, y, v], [u, y + h, v], [x, y + h, z], colour, surface, n);
      });
      return this;
    }
    /** A roof with two slopes; the ridge runs along x. */
    gable(x, y, z, w, h, d, colour, { over = 0.4, wall = colour, thick = 0.22, surface = 0 } = {}) {
      const u = w / 2, v = d / 2, s = Math.hypot(v, h), oy = over * h / v;
      for (const k of [-1, 1]) {
        const n = unit([0, v, k * h]), low = [y - oy, z + k * (v + over)], a = u + over * 0.7;
        const corners = [[x - a, y + h, z], [x + a, y + h, z], [x + a, low[0], low[1]], [x - a, low[0], low[1]]], lift = (p) => [p[0] + n[0] * thick, p[1] + n[1] * thick, p[2] + n[2] * thick];
        const upper = corners.map(lift);
        this.quad(...upper, colour, surface, n); this.quad(...corners, mix(colour, "#000000", 0.35), surface, [-n[0], -n[1], -n[2]]);
        this.quad(corners[3], corners[2], upper[2], upper[3], mix(colour, "#ffffff", 0.12), surface, [0, -n[2] * k * 0.3, k]);
        for (const [i, j, side] of [[0, 3, -1], [1, 2, 1]]) this.quad(corners[i], corners[j], upper[j], upper[i], mix(colour, "#ffffff", 0.12), surface, [side, 0, 0]);
      }
      for (const k of [-1, 1]) this.tri(...[[x + k * u, y, z - v], [x + k * u, y, z + v], [x + k * u, y + h, z]].map((p) => this.vertex(p[0], p[1], p[2], k, 0, 0, wall, 0)));
      return s;
    }
    /** A roof with four slopes, cut flat at the top when `flat` is above 0. */
    hip(x, y, z, w, h, d, colour, { over = 0.4, flat = 0, surface = 0 } = {}) {
      const u = w / 2 + over, v = d / 2 + over, p = u * flat, q = v * flat;
      const low = [[x - u, y, z - v], [x + u, y, z - v], [x + u, y, z + v], [x - u, y, z + v]], high = [[x - p, y + h, z - q], [x + p, y + h, z - q], [x + p, y + h, z + q], [x - p, y + h, z + q]];
      const out = [[0, u, -h], [h, v, 0], [0, u, h], [-h, v, 0]];
      out[0] = [0, v - q, -h]; out[2] = [0, v - q, h]; out[1] = [h, u - p, 0]; out[3] = [-h, u - p, 0];
      for (let i = 0; i < 4; i += 1) { const j = (i + 1) % 4; if (flat) this.quad(low[i], low[j], high[j], high[i], colour, surface, unit(out[i])); else this.tri(...[low[i], low[j], high[i]].map((c) => this.vertex(c[0], c[1], c[2], ...unit(out[i]), colour, surface))); }
      if (flat) this.quad(...high, mix(colour, "#ffffff", 0.08), surface, [0, 1, 0]);
      this.quad(...low, mix(colour, "#000000", 0.4), surface, [0, -1, 0]);
    }
  }

  /* ---- shaders ---- */
  const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow; precision mediump sampler2DArray;
uniform vec3 uEye, uSun, uSunColor, uSkyLight, uGroundLight, uZenith, uHorizon, uHalo;
uniform vec4 uFog; uniform float uNight, uTime, uExposure;
vec3 haze(vec3 d) {
  float h = clamp(d.y, 0.0, 1.0), s = max(dot(d, uSun), 0.0);
  vec3 c = mix(uHorizon, uZenith, 1.0 - pow(1.0 - h, 3.2));
  return c + uHalo * (pow(s, 5.0) * 0.30 * (1.0 - h) + pow(s, 40.0) * 0.35);
}
vec3 finish(vec3 c) { c = 1.0 - exp(-c * uExposure); return pow(c, vec3(0.4545)); }
`;
  const SOLID_VERT = `${COMMON}
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aNor; layout(location=2) in vec4 aCol;
layout(location=3) in vec4 iPos; layout(location=4) in vec4 iRot; layout(location=5) in vec4 iTint; layout(location=6) in vec4 iFx;
uniform mat4 uView, uLight; uniform vec2 uBend;
out vec3 vPos, vNor, vCol, vShadow; flat out vec3 vKind; out float vLift;
void main() {
  vec3 p = aPos, n = aNor.xyz; float part = floor(aNor.w * 127.0 + 0.5), code = floor(aCol.a * 255.0 + 0.5);
  float surface = mod(code, 8.0), seed = floor(code / 8.0) / 32.0;
  if (iFx.y > 0.0) { // a ghost: a waving hem, arms, blinking eyes
    float hem = smoothstep(0.85, 0.0, p.y), a = atan(p.z, p.x), beat = uTime * 5.0 + iRot.w * 6.28;
    if (part < 0.5) { p.xz *= 1.0 + 0.07 * hem * sin(a * 3.0 + beat) * iFx.y; p.y += 0.05 * hem * sin(a * 5.0 - beat * 1.3) * iFx.y; p.x += hem * hem * 0.06 * sin(beat * 0.7) * iFx.y; }
    else if (part < 2.5) { float k = part < 1.5 ? -1.0 : 1.0, swing = (part < 1.5 ? iFx.x : iTint.a) + 0.16 * sin(beat * 0.8 + part * 2.1); vec2 c = vec2(k * 0.50, 0.86), q = p.xy - c; float s = sin(swing * k), t = cos(swing * k); p.xy = c + vec2(q.x * t - q.y * s, q.x * s + q.y * t); n.xy = vec2(n.x * t - n.y * s, n.x * s + n.y * t); }
    else if (part < 3.5) p.y = mix(p.y, 1.12, iFx.z);
  }
  if (surface == 6.0) { float w = p.x * 1.3 + p.y * 0.4; p.z += 0.16 * sin(w * 2.4 - uTime * 4.0) * clamp(aNor.w * 4.0, 0.0, 1.0); }
  p *= iPos.w;
  float cy = cos(iRot.x), sy = sin(iRot.x), cp = cos(iRot.y), sp = sin(iRot.y), cr = cos(iRot.z), sr = sin(iRot.z);
  mat3 turn = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy) * mat3(1.0, 0.0, 0.0, 0.0, cp, sp, 0.0, -sp, cp) * mat3(cr, sr, 0.0, -sr, cr, 0.0, 0.0, 0.0, 1.0);
  vec3 w = turn * p + iPos.xyz;
  if (surface == 3.0) { float k = 0.05 * clamp(w.y * 0.25, 0.0, 1.0); w.x += k * sin(uTime * 1.7 + w.z * 0.5 + w.y); w.z += k * cos(uTime * 1.3 + w.x * 0.5); }
  vPos = w; vNor = turn * n; vLift = aPos.y;
  vec3 c = aCol.rgb; if (part < 2.5) c *= iTint.rgb;
  vCol = c * c; vKind = vec3(surface, seed, iFx.w);
  vec4 l = uLight * vec4(w + vNor * 0.06, 1.0); vShadow = l.xyz * 0.5 + 0.5;
  vec3 b = w; if (uBend.x != 0.0) { float far = max(0.0, uBend.y - w.z); b.y -= far * far * uBend.x; b.x += far * far * uBend.x * 0.35 * sin(uTime * 0.11); }
  gl_Position = uView * vec4(b, 1.0);
}`;
  const SOLID_FRAG = `${COMMON}
in vec3 vPos, vNor, vCol, vShadow; flat in vec3 vKind; in float vLift;
uniform sampler2D uGround; uniform sampler2DShadow uShadow; uniform vec4 uPlace; uniform float uTexel, uSoft;
out vec4 outColor;
float sunlight(vec3 p) {
  vec2 e = abs(p.xy - 0.5); if (max(e.x, e.y) > 0.495 || p.z > 0.999) return 1.0;
  float s = 0.0;
  for (int i = 0; i < 4; i += 1) { vec2 o = vec2(i == 0 || i == 3 ? -0.6 : 0.6, i < 2 ? -0.6 : 0.6) + vec2(0.25, -0.15); s += texture(uShadow, vec3(p.xy + o * uTexel, p.z)); }
  return mix(s * 0.25, 1.0, smoothstep(0.42, 0.495, max(e.x, e.y)));
}
void main() {
  vec3 n = normalize(vNor), v = uEye - vPos; float away = length(v); v /= away;
  vec3 base = vCol; float surface = vKind.x, seed = vKind.y, glow = 0.0;
  vec4 ground = texture(uGround, (vPos.xz - uPlace.xy) * uPlace.z + 0.5);
  float sun = dot(n, uSun), lit = clamp((sun + 0.22) / 1.22, 0.0, 1.0), shadow = sun > -0.2 ? sunlight(vShadow) : 1.0;
  float corner = mix(0.62 + 0.38 * smoothstep(0.0, 1.7, vPos.y), 1.0, clamp(n.y, 0.0, 1.0)) * (vPos.y < 0.6 ? mix(ground.a, 1.0, clamp(vPos.y * 1.6, 0.0, 1.0)) : 1.0);
  vec3 light = uSunColor * lit * shadow + mix(uGroundLight, uSkyLight, n.y * 0.5 + 0.5) * corner;
  light += ground.rgb * ground.rgb * 3.1 * uNight * exp(-max(vPos.y - 0.2, 0.0) * 0.30) * (0.55 + 0.45 * n.y) * uPlace.w;
  float edge = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 c = base * light;
  if (surface == 1.0) { // glass by day, a lit room at night
    vec3 r = reflect(-v, n); float on = step(seed * 1.32 + 0.02, uNight);
    vec3 room = seed < 0.12 ? vec3(0.45, 0.75, 1.15) : mix(vec3(1.25, 0.72, 0.30), vec3(1.30, 0.98, 0.62), fract(seed * 9.0));
    c = mix(base * light * 0.6, haze(vec3(r.x, abs(r.y), r.z)), 0.38 + 0.5 * edge) * (1.0 - 0.7 * on) + room * on * 0.85; glow = on * 0.24;
  } else if (surface == 2.0) { float hum = seed > 0.9 ? 0.75 + 0.25 * step(0.12, fract(sin(floor(uTime * 9.0)) * 43.7)) : 1.0; c = base * (0.80 + 0.42 * uNight) * hum + base * light * 0.30; glow = (0.12 + 0.60 * uNight) * hum;
  } else if (surface == 3.0) c += base * uSunColor * shadow * 0.30 * pow(max(dot(-v, uSun), 0.0), 2.0) + base * edge * uSkyLight * 0.5;
  else if (surface == 4.0) { vec3 h = normalize(uSun + v); c += uSunColor * shadow * pow(max(dot(n, h), 0.0), 60.0) * 0.8 + haze(vec3(reflect(-v, n).x, abs(reflect(-v, n).y), reflect(-v, n).z)) * (0.05 + 0.35 * edge); }
  else if (surface == 5.0) { c = mix(c, vec3(1.7, 1.25, 0.72), uNight); glow = uNight; }
  else c += (base + 0.06) * edge * uSkyLight * 0.55;
  if (surface == 7.0) { c += base * pow(1.0 - abs(dot(n, v)), 2.0) * uSkyLight * 0.55 + base * vec3(0.10, 0.08, 0.14) * (1.0 + 1.6 * uNight); }
  c += vCol * vKind.z * 1.6; glow = max(glow, min(1.0, vKind.z * 0.7));
  float fog = 1.0 - exp(-max(away - uFog.x, 0.0) * uFog.y); fog *= exp(-max(vPos.y, 0.0) * uFog.z);
  c = mix(c, haze(-v), clamp(fog, 0.0, uFog.w)); glow *= 1.0 - fog * 0.8;
  outColor = vec4(finish(c), glow);
}`;
  const DEPTH_FRAG = "#version 300 es\nprecision highp float;\nvoid main() {}";
  const SCREEN_VERT = "#version 300 es\nout vec2 vAt; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vAt = p * 0.5 + 0.5; gl_Position = vec4(p, 0.9999, 1.0); }";
  const SKY_FRAG = `${COMMON}
in vec2 vAt; uniform mat4 uBack; uniform vec3 uMoon; out vec4 outColor;
float hash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(vec3(i, 1.0)), hash(vec3(i + vec2(1, 0), 1.0)), f.x), mix(hash(vec3(i + vec2(0, 1), 1.0)), hash(vec3(i + vec2(1, 1), 1.0)), f.x), f.y); }
void main() {
  vec4 q = uBack * vec4(vAt * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(q.xyz / q.w - uEye); float glow = 0.0;
  vec3 c = haze(d);
  float s = max(dot(d, uSun), 0.0), day = 1.0 - uNight;
  c += uSunColor * smoothstep(0.9988, 0.9993, s) * 2.0 * day; glow += smoothstep(0.9988, 0.9994, s) * day;
  if (uNight > 0.02 && d.y > 0.0) {
    vec3 g = d * 62.0, id = floor(g), f = fract(g) - 0.5; float h = hash(id), size = 0.05 + 0.13 * fract(h * 57.0);
    float star = step(0.90, h) * smoothstep(size, 0.0, length(f - (vec3(fract(h * 91.0), fract(h * 37.0), fract(h * 13.0)) - 0.5) * 0.6)) * (0.6 + 0.4 * sin(uTime * (1.0 + 3.0 * fract(h * 7.0)) + h * 60.0));
    c += vec3(0.95, 0.95, 1.2) * star * uNight * smoothstep(0.02, 0.35, d.y) * 1.3;
    vec2 a = vec2(atan(d.x, -d.z) * 3.0, d.y * 5.0); float band = noise(vec2(a.x * 1.4 + uTime * 0.05, 3.0)) * 0.7 + 0.8;
    float veil = exp(-pow((a.y - band * 1.15) * 1.5, 2.0)) * (0.35 + 0.65 * noise(vec2(a.x * 7.0 + uTime * 0.25, a.y * 0.6)));
    c += mix(vec3(0.10, 0.85, 0.62), vec3(0.62, 0.22, 0.95), smoothstep(0.7, 1.9, a.y)) * veil * uNight * 0.16;
  }
  float m = dot(d, uMoon);
  if (m > 0.985) { // the moon looks like a sleeping ghost
    vec3 x = normalize(cross(vec3(0, 1, 0), uMoon)), y = cross(uMoon, x); vec2 p = vec2(dot(d, x), dot(d, y)) / 0.062; float r = length(p);
    if (r < 1.0) {
      float z = sqrt(1.0 - r * r); vec3 face = vec3(1.0, 0.97, 0.88) * (0.72 + 0.28 * z);
      face *= 1.0 - 0.07 * smoothstep(0.24, 0.20, length(p - vec2(-0.45, 0.48))) - 0.06 * smoothstep(0.17, 0.13, length(p - vec2(0.52, 0.35))) - 0.06 * smoothstep(0.2, 0.15, length(p - vec2(0.30, -0.62)));
      for (float k = -1.0; k < 2.0; k += 2.0) { vec2 e = p - vec2(k * 0.30, 0.0); float lid = abs(e.y + 0.10 - e.x * e.x * -3.2 - 0.03); face *= 1.0 - 0.75 * smoothstep(0.05, 0.02, lid) * step(abs(e.x), 0.15); face = mix(face, vec3(1.0, 0.62, 0.66), 0.45 * smoothstep(0.14, 0.05, length((p - vec2(k * 0.48, -0.24)) * vec2(1.0, 1.5)))); }
      face *= 1.0 - 0.7 * smoothstep(0.04, 0.015, abs(length(p - vec2(0.0, -0.13)) - 0.10)) * step(p.y, -0.16);
      float show = smoothstep(1.0, 0.97, r) * (0.25 + 0.75 * uNight); c = mix(c, face * (0.80 + 0.25 * uNight), show); glow = max(glow, show * 0.16 * uNight);
    }
  }
  c += vec3(0.50, 0.55, 0.95) * pow(max(m, 0.0), 180.0) * 0.30 * uNight;
  outColor = vec4(finish(c), glow);
}`;
  const WATER_VERT = `${COMMON}
layout(location=0) in vec2 aPos; uniform mat4 uView; uniform vec4 uSea; out vec3 vPos;
void main() { vPos = vec3(aPos.x + uSea.x, uSea.y, aPos.y + uSea.z); gl_Position = uView * vec4(vPos, 1.0); }`;
  const WATER_FRAG = `${COMMON}
in vec3 vPos; uniform sampler2D uDepth, uGround; uniform vec4 uPlace; uniform vec3 uDeep, uShallow; out vec4 outColor;
void main() {
  vec3 v = uEye - vPos; float away = length(v); v /= away; vec2 p = vPos.xz; float t = uTime;
  vec2 at = (p - uPlace.xy) * uPlace.z + 0.5; bool near = max(abs(at.x - 0.5), abs(at.y - 0.5)) < 0.5;
  float deep = near ? texture(uDepth, at).r * 8.0 : 8.0, calm = clamp(28.0 / away, 0.12, 1.0);
  vec2 g = vec2(0.0);
  g += 0.10 * vec2(0.8, 0.6) * cos(dot(p, vec2(0.8, 0.6)) * 0.55 + t * 0.9); g += 0.08 * vec2(-0.5, 0.86) * cos(dot(p, vec2(-0.5, 0.86)) * 0.95 + t * 1.2);
  g += 0.07 * vec2(0.97, -0.24) * cos(dot(p, vec2(0.97, -0.24)) * 1.9 - t * 1.6); g += 0.06 * vec2(-0.7, -0.7) * cos(dot(p, vec2(-0.7, -0.7)) * 3.3 + t * 2.3); g += 0.05 * vec2(0.3, 0.95) * cos(dot(p, vec2(0.3, 0.95)) * 5.7 + t * 2.9);
  vec3 n = normalize(vec3(-g.x * calm, 1.0, -g.y * calm)), r = reflect(-v, n);
  vec3 body = mix(uShallow, uDeep, 1.0 - exp(-deep * 0.55)), light = uSunColor * max(uSun.y, 0.0) * 0.55 + uSkyLight;
  float fresnel = 0.05 + 0.95 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
  vec3 c = mix(body * light, haze(vec3(r.x, abs(r.y) + 0.02, r.z)), clamp(fresnel, 0.0, 0.92)); float glow = 0.0;
  float spark = pow(max(dot(r, uSun), 0.0), 260.0); c += uSunColor * spark * 5.0; glow += min(spark, 1.0) * 0.4;
  if (near) { vec3 lamp = texture(uGround, at + n.xz * 0.012).rgb; c += lamp * lamp * uNight * 2.2 * (0.5 + 0.5 * n.x + n.z); }
  float shore = deep + 0.22 * sin(p.x * 0.9 + t * 0.7) * sin(p.y * 0.8 - t * 0.5), wave = smoothstep(0.55, 0.0, shore) + 0.55 * smoothstep(0.10, 0.0, abs(shore - 0.95 - 0.25 * sin(t * 0.8)));
  c = mix(c, vec3(0.92, 0.97, 1.0) * light * 1.05, clamp(wave, 0.0, 1.0) * 0.72);
  float fog = clamp(1.0 - exp(-max(away - uFog.x, 0.0) * uFog.y), 0.0, uFog.w); c = mix(c, haze(-v), fog);
  outColor = vec4(finish(c), glow * (1.0 - fog));
}`;
  /* Flat pictures that face the camera: gifts, name plates, glows, sparks. */
  const SPRITE_VERT = `${COMMON}
layout(location=0) in vec4 iPos; layout(location=1) in vec4 iBox; layout(location=2) in vec4 iUv; layout(location=3) in vec4 iCol; layout(location=4) in vec4 iFx;
uniform mat4 uView; uniform vec3 uRight, uUp; out vec2 vAt, vUv; out vec4 vCol; flat out vec2 vKind; out float vFog;
void main() {
  vec2 q = vec2(gl_VertexID == 1 || gl_VertexID == 2 || gl_VertexID == 4 ? 0.5 : -0.5, gl_VertexID == 2 || gl_VertexID == 4 || gl_VertexID == 5 ? 0.5 : -0.5);
  if (gl_VertexID == 3) q = vec2(-0.5, -0.5); vec2 k = q; float s = sin(iBox.z), c = cos(iBox.z); vec2 o = k * iBox.xy; vec3 p = iPos.xyz;
  if (iFx.y > 1.5) p += vec3(c * o.x, o.y, -s * o.x); // standing on a wall
  else { o = vec2(o.x * c - o.y * s, o.x * s + o.y * c); p += iFx.y > 0.5 ? vec3(o.x, 0.0, o.y) : uRight * o.x + uUp * (o.y + iBox.w); }
  vAt = k * 2.0; vUv = mix(iUv.xy, iUv.zw, k + 0.5); vCol = iCol; vKind = iFx.xz; vec3 v = p - uEye; float away = length(v); vFog = clamp(1.0 - exp(-max(away - uFog.x, 0.0) * uFog.y), 0.0, uFog.w);
  gl_Position = uView * vec4(p - normalize(v) * iFx.w, 1.0);
}`;
  const SPRITE_FRAG = `${COMMON}
in vec2 vAt, vUv; in vec4 vCol; flat in vec2 vKind; in float vFog; uniform sampler2DArray uGifts, uNames; uniform sampler2D uTags; out vec4 outColor;
void main() {
  float r = length(vAt); vec4 c;
  if (vKind.x < 0.5 || vKind.x > 7.5) { float a = pow(max(1.0 - r, 0.0), 2.0); outColor = vec4(vCol.rgb * a * vCol.a * (1.0 - vFog), vKind.x > 7.5 ? 0.0 : a * vCol.a * 0.35); return; } // light, added to what is behind
  if (vKind.x < 1.5) c = texture(uGifts, vec3(vUv, vKind.y));
  else if (vKind.x < 2.5) c = texture(uNames, vec3(vUv, vKind.y));
  else if (vKind.x < 3.5) c = texture(uTags, vUv);
  else if (vKind.x < 4.5) { float a = smoothstep(1.0, 0.35, r); c = vec4(vec3(1.0), 1.0) * a; } // a soft round spot
  else if (vKind.x < 5.5) { float d = abs(r - 0.82); c = vec4(1.0) * smoothstep(0.16, 0.02, d); } // a ring
  else if (vKind.x < 6.5) { vec2 q = abs(vAt); float d = pow(q.x, 0.55) + pow(q.y, 0.55); c = vec4(1.0) * smoothstep(1.0, 0.55, d); } // a spark, light as well
  else { float d = max(abs(vAt.x), abs(vAt.y)); c = vec4(1.0) * smoothstep(1.0, 0.85, d); }
  c = vec4(c.rgb * vCol.rgb, c.a) * vCol.a;
  if (c.a < 0.01) discard;
  vec3 fog = finish(haze(vec3(0.0, 0.05, -1.0))); c.rgb = mix(c.rgb, fog * c.a, vKind.x > 2.5 && vKind.x < 3.5 ? 0.0 : vFog);
  outColor = c;
}`;
  const BLUR_FRAG = `#version 300 es
precision highp float; in vec2 vAt; uniform sampler2D uImage; uniform vec2 uStep; uniform float uFirst; out vec4 outColor;
void main() {
  if (uFirst > 0.5) { vec3 c = vec3(0.0); for (int i = 0; i < 4; i += 1) { vec4 s = texture(uImage, vAt + uStep * vec2(i % 2 == 0 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0)); c += s.rgb * s.a; } outColor = vec4(c * 0.25, 1.0); return; }
  vec3 c = texture(uImage, vAt).rgb * 0.227; c += (texture(uImage, vAt + uStep * 1.385).rgb + texture(uImage, vAt - uStep * 1.385).rgb) * 0.316; c += (texture(uImage, vAt + uStep * 3.231).rgb + texture(uImage, vAt - uStep * 3.231).rgb) * 0.0703;
  outColor = vec4(c, 1.0);
}`;
  const LAST_FRAG = `#version 300 es
precision highp float; in vec2 vAt; uniform sampler2D uImage, uGlow, uWide; uniform vec4 uGrade; uniform float uTime; out vec4 outColor;
void main() {
  vec3 c = texture(uImage, vAt).rgb;
  if (uGrade.x > 0.0) { vec3 g = texture(uGlow, vAt).rgb + texture(uWide, vAt).rgb * 1.25; c = 1.0 - (1.0 - c) * (1.0 - clamp(g * uGrade.x, 0.0, 1.0)); }
  vec2 q = vAt - 0.5; c *= 1.0 - dot(q, q) * uGrade.y; float l = dot(c, vec3(0.3, 0.6, 0.1)); c = mix(vec3(l), c, uGrade.z); c = mix(c, c * c * (3.0 - 2.0 * c), 0.28);
  c = mix(c, vec3(1.0), uGrade.w); c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  outColor = vec4(c, 1.0);
}`;

  /* ---- light through the day: hour, then sky overhead, sky at the edge, sun, light from the sky, light from the ground, glow round the sun, night ---- */
  const DAY = [
    [0, "#0c1038", "#27266b", [0.30, 0.36, 0.72], "#2a2f6e", "#17143a", [0.10, 0.10, 0.25], 1],
    [4.6, "#101545", "#3a2f78", [0.28, 0.32, 0.66], "#2c3274", "#181640", [0.2, 0.12, 0.3], 1],
    [6.0, "#3f4c9c", "#f29a86", [1.10, 0.62, 0.42], "#6a6fb4", "#43345c", [1.0, 0.42, 0.25], 0.45],
    [7.6, "#4f8fe0", "#ffd9b0", [1.85, 1.38, 0.95], "#87a9dc", "#6b5a66", [0.8, 0.45, 0.25], 0],
    [11, "#2f86e6", "#b4defa", [2.05, 1.88, 1.58], "#86aee6", "#746a72", [0.35, 0.33, 0.28], 0],
    [15.5, "#3a86e0", "#c4e0f2", [2.10, 1.78, 1.32], "#86a8de", "#76686c", [0.4, 0.35, 0.25], 0],
    [17.6, "#4a6cc4", "#ffc27d", [2.60, 1.45, 0.70], "#8088c4", "#7a5560", [1.1, 0.55, 0.22], 0.05],
    [18.9, "#3b3f98", "#ff8a6e", [1.75, 0.72, 0.42], "#6a5fae", "#573a5c", [1.3, 0.42, 0.25], 0.42],
    [19.9, "#231f66", "#c2588f", [0.55, 0.32, 0.50], "#473d8a", "#2f2350", [0.7, 0.20, 0.35], 0.86],
    [21.2, "#0e1140", "#37307c", [0.32, 0.36, 0.72], "#2f3278", "#1a1740", [0.2, 0.12, 0.3], 1],
    [24, "#0c1038", "#27266b", [0.30, 0.36, 0.72], "#2a2f6e", "#17143a", [0.10, 0.10, 0.25], 1],
  ];
  const linear = (hex) => (Array.isArray(hex) ? hex : rgb(hex).map((value) => (value / 255) ** 2.2));
  function lightAt(hour) {
    const h = ((hour % 24) + 24) % 24, index = max(1, DAY.findIndex((row) => row[0] > h)), a = DAY[index - 1], b = DAY[index], t = (h - a[0]) / (b[0] - a[0]), s = t * t * (3 - 2 * t);
    const blend = (k) => { const p = linear(a[k]), q = linear(b[k]); return p.map((value, i) => value + (q[i] - value) * s); };
    const night = a[7] + (b[7] - a[7]) * s, angle = (h - 6) / 12.9 * PI, sunUp = h > 5.4 && h < 19.6;
    // The sun rises in the east (+x) and sets in the west (-x). At night the moon gives the light.
    const sun = sunUp ? unit([cos(angle), max(0.10, sin(angle)), 0.42]) : unit([0.46, 0.80, -0.40]);
    return { hour: h, zenith: blend(1), horizon: blend(2), sunColor: blend(3), sky: blend(4), ground: blend(5), halo: blend(6), night, sun, fade: sunUp ? Boo.clamp(min(h - 5.4, 19.6 - h) * 2.2, 0, 1) : Boo.clamp(min(abs(h - 5.4), abs(h - 19.6)) * 2.2, 0, 1) };
  }

  /* ---- the stage: owns the canvas and draws a scene ---- */
  const FIX = 16; // numbers per instance
  class Stage {
    constructor(canvas) {
      const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
      if (!gl) throw new Error("webgl2");
      this.canvas = canvas; this.gl = gl; this.programs = {};
      this.quality = 2; this.scale = min(2, window.devicePixelRatio || 1); this.shadowSize = 1536;
      this.meshes = []; this.chunks = []; this.batches = []; this.sprites = []; this.time = 0; this.white = 0; this.bend = 0; this.bendFrom = 0; this.saturation = 1.10; this.bloom = 1;
      this.eye = [0, 5, 10]; this.target = [0, 0, 0]; this.fov = 1.1; this.near = 0.25; this.far = 420; this.shadowHalf = 34; this.sea = null; this.exposure = 1.15; this.fog = [30, 0.0075, 0.012, 0.94];
      this.place = [0, 0, 1 / 100, 1]; this.daylight = lightAt(18.6);
      canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); this.lost = true; });
      gl.getExtension("EXT_color_buffer_float"); this.sharp = gl.getExtension("EXT_texture_filter_anisotropic");
      this.empty = gl.createVertexArray();
      this.spriteBuffer = gl.createBuffer(); this.spriteArray = gl.createVertexArray(); this.spriteData = new Float32Array(20 * 900);
      gl.bindVertexArray(this.spriteArray); gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer); gl.bufferData(gl.ARRAY_BUFFER, this.spriteData.byteLength, gl.DYNAMIC_DRAW);
      for (let i = 0; i < 5; i += 1) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 80, i * 16); gl.vertexAttribDivisor(i, 1); }
      gl.bindVertexArray(null);
      this.groundTexture = this.texture(1, 1, new Uint8Array([0, 0, 0, 255])); this.depthTexture = this.texture(1, 1, new Uint8Array([255, 0, 0, 255]));
      this.tags = null; this.gifts = null; this.names = null;
      this.makeShadow();
    }
    program(name) {
      const known = this.programs[name];
      if (known) return known;
      const sources = { solid: [SOLID_VERT, SOLID_FRAG], depth: [SOLID_VERT.replace("gl_Position = uView * vec4(b, 1.0);", "gl_Position = uLight * vec4(w, 1.0);"), DEPTH_FRAG], sky: [SCREEN_VERT, SKY_FRAG], water: [WATER_VERT, WATER_FRAG], sprite: [SPRITE_VERT, SPRITE_FRAG], blur: [SCREEN_VERT, BLUR_FRAG], last: [SCREEN_VERT, LAST_FRAG] }[name], { gl } = this;
      const program = gl.createProgram(), shaders = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map((type, index) => { const shader = gl.createShader(type); gl.shaderSource(shader, sources[index]); gl.compileShader(shader); gl.attachShader(program, shader); return shader; });
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`${name}: ${shaders.map((shader) => gl.getShaderInfoLog(shader)).join(" ")} ${gl.getProgramInfoLog(program)}`);
      const uniforms = {}, total = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < total; i += 1) { const { name: key } = gl.getActiveUniform(program, i); uniforms[key] = gl.getUniformLocation(program, key); }
      return this.programs[name] = { program, u: uniforms };
    }
    texture(width, height, data, { smooth = true, repeat = false } = {}) {
      const { gl } = this, texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      const filter = smooth ? gl.LINEAR : gl.NEAREST, wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      return texture;
    }
    /** Pictures of one size stacked in layers. */
    layers(width, height, count) {
      const { gl } = this, texture = gl.createTexture(), frame = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, width, height, count);
      for (const [name, value] of [["MIN_FILTER", gl.LINEAR], ["MAG_FILTER", gl.LINEAR], ["WRAP_S", gl.CLAMP_TO_EDGE], ["WRAP_T", gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl[`TEXTURE_${name}`], value);
      return {
        texture, width, height, count,
        /** Draw into one layer with WebGL. */
        paint: (layer, action) => { gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, layer); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(false); action(width, height); },
        put: (layer, image) => { gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, width, height, 1, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); },
      };
    }
    makeShadow() {
      const { gl } = this, size = this.shadowSize;
      if (this.shadow) { gl.deleteTexture(this.shadow.texture); gl.deleteFramebuffer(this.shadow.frame); }
      const texture = gl.createTexture(), frame = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, texture); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
      for (const [name, value] of [["MIN_FILTER", gl.LINEAR], ["MAG_FILTER", gl.LINEAR], ["WRAP_S", gl.CLAMP_TO_EDGE], ["WRAP_T", gl.CLAMP_TO_EDGE], ["COMPARE_MODE", gl.COMPARE_REF_TO_TEXTURE], ["COMPARE_FUNC", gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${name}`], value);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.shadow = { texture, frame, size };
    }
    /** Send a shape to the graphics card. `copies` is the most instances drawn at once. */
    mesh(shape, copies = 0) {
      const { gl } = this, array = gl.createVertexArray(), vertices = gl.createBuffer(), index = gl.createBuffer();
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(shape.data, 0, shape.count * 20), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 20, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shape.index.subarray(0, shape.total), gl.STATIC_DRAW);
      let instances = null;
      if (copies) {
        instances = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, instances); gl.bufferData(gl.ARRAY_BUFFER, copies * FIX * 4, gl.DYNAMIC_DRAW);
        for (let i = 0; i < 4; i += 1) { gl.enableVertexAttribArray(3 + i); gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, FIX * 4, i * 16); gl.vertexAttribDivisor(3 + i, 1); }
      }
      gl.bindVertexArray(null);
      const mesh = { array, vertices, index, instances, copies, total: shape.total, low: shape.low, high: shape.high };
      this.meshes.push(mesh);
      return mesh;
    }
    free(mesh) { const { gl } = this; gl.deleteVertexArray(mesh.array); gl.deleteBuffer(mesh.vertices); gl.deleteBuffer(mesh.index); if (mesh.instances) gl.deleteBuffer(mesh.instances); this.meshes = this.meshes.filter((item) => item !== mesh); }
    drop(batch) { this.free(batch.mesh); this.batches = this.batches.filter((item) => item !== batch); }
    chunk(shape) { if (!shape.total) return null; const mesh = this.mesh(shape); this.chunks.push(mesh); return mesh; }
    /** Things that move: call add() for each of them every frame. Only the first `near` of them throw a shadow when that is set. */
    batch(shape, copies, { shadow = true } = {}) {
      const mesh = this.mesh(shape, copies), data = new Float32Array(copies * FIX), batch = {
        mesh, data, count: 0, shadow,
        add: (x, y, z, { scale = 1, yaw = 0, pitch = 0, roll = 0, phase = 0, tint = null, left = 0, right = 0, wave = 0, blink = 0, glow = 0 } = {}) => {
          if (batch.count >= copies) return;
          const at = batch.count * FIX;
          data[at] = x; data[at + 1] = y; data[at + 2] = z; data[at + 3] = scale; data[at + 4] = yaw; data[at + 5] = pitch; data[at + 6] = roll; data[at + 7] = phase;
          data[at + 8] = tint ? tint[0] : 1; data[at + 9] = tint ? tint[1] : 1; data[at + 10] = tint ? tint[2] : 1; data[at + 11] = right; data[at + 12] = left; data[at + 13] = wave; data[at + 14] = blink; data[at + 15] = glow;
          batch.count += 1;
        },
      };
      this.batches.push(batch);
      return batch;
    }
    /** kind: 0 light, 1 gift, 2 name in letters, 3 plate, 4 spot, 5 ring, 6 spark, 8 light behind a picture at the same place. flat: 1 lies on the ground, 2 stands on a wall. */
    sprite(kind, x, y, z, w, h, { colour = [1, 1, 1], alpha = 1, layer = 0, uv = null, turn = 0, rise = 0, flat = false, pull = 0, order = 0 } = {}) { this.sprites.push({ kind, x, y, z, w, h, colour, alpha, layer, uv, turn, rise, flat, pull, order }); }

    resize() {
      const { canvas, gl } = this, width = max(2, Math.round(canvas.clientWidth * this.scale)), height = max(2, Math.round(canvas.clientHeight * this.scale));
      if (this.view && this.view.width === width && this.view.height === height && this.view.quality === this.quality) return;
      canvas.width = width; canvas.height = height;
      if (this.view) { for (const item of this.view.trash) item(); }
      const trash = [], target = (w, h) => { const texture = this.texture(w, h, null), frame = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0); trash.push(() => { gl.deleteTexture(texture); gl.deleteFramebuffer(frame); }); return { texture, frame, w, h }; };
      const samples = this.quality > 0 ? min(4, gl.getParameter(gl.MAX_SAMPLES)) : 0, store = (format) => { const buffer = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, buffer); if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height); else gl.renderbufferStorage(gl.RENDERBUFFER, format, width, height); trash.push(() => gl.deleteRenderbuffer(buffer)); return buffer; };
      const frame = gl.createFramebuffer(), colour = store(gl.RGBA8), depth = store(gl.DEPTH_COMPONENT24);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      trash.push(() => gl.deleteFramebuffer(frame));
      const w = max(2, width >> 2), h = max(2, height >> 2), v = max(2, width >> 4), k = max(2, height >> 4);
      this.view = { width, height, quality: this.quality, frame, flat: target(width, height), a: target(w, h), b: target(w, h), c: target(v, k), d: target(v, k), trash };
    }
    camera() {
      const { width, height } = this.view, back = look(this.eye, this.target), shot = perspective(this.fov, width / height, this.near, this.far);
      this.viewMatrix = back; this.matrix = multiply(shot, back); this.back = invert(this.matrix);
      const m = this.matrix;
      this.planes = [[3, 0, 1], [3, 0, -1], [3, 1, 1], [3, 1, -1], [3, 2, 1], [3, 2, -1]].map(([a, b, s]) => [m[a] + s * m[b], m[a + 4] + s * m[b + 4], m[a + 8] + s * m[b + 8], m[a + 12] + s * m[b + 12]]);
    }
    seen(low, high) { return this.planes.every((p) => p[0] * (p[0] > 0 ? high[0] : low[0]) + p[1] * (p[1] > 0 ? high[1] : low[1]) + p[2] * (p[2] > 0 ? high[2] : low[2]) + p[3] > 0); }
    /** Where a point of the world is on the page; null behind the camera. */
    point(x, y, z) {
      const m = this.matrix, w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w < 0.1) return null;
      return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5, 0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5, w];
    }
    common(u) {
      const { gl, daylight: d } = this;
      gl.uniform3fv(u.uEye, this.eye); gl.uniform3fv(u.uSun, d.sun); gl.uniform3f(u.uSunColor, d.sunColor[0] * d.fade, d.sunColor[1] * d.fade, d.sunColor[2] * d.fade); gl.uniform3fv(u.uSkyLight, d.sky); gl.uniform3fv(u.uGroundLight, d.ground);
      gl.uniform3fv(u.uZenith, d.zenith); gl.uniform3fv(u.uHorizon, d.horizon); gl.uniform3fv(u.uHalo, d.halo); gl.uniform4fv(u.uFog, this.fog); gl.uniform1f(u.uNight, d.night); gl.uniform1f(u.uTime, this.time); gl.uniform1f(u.uExposure, this.exposure * (1 + 0.45 * d.night));
    }
    still() { const { gl } = this; gl.vertexAttrib4f(3, 0, 0, 0, 1); gl.vertexAttrib4f(4, 0, 0, 0, 0); gl.vertexAttrib4f(5, 1, 1, 1, 0); gl.vertexAttrib4f(6, 0, 0, 0, 0); }
    solids(inShadow, middle) {
      const { gl } = this;
      this.still();
      for (const mesh of this.chunks) {
        if (mesh.hidden) continue;
        if (inShadow) { if (abs((mesh.low[0] + mesh.high[0]) / 2 - middle[0]) > this.shadowHalf * 1.35 + (mesh.high[0] - mesh.low[0]) / 2 || abs((mesh.low[2] + mesh.high[2]) / 2 - middle[2]) > this.shadowHalf * 1.35 + (mesh.high[2] - mesh.low[2]) / 2 || mesh.flat) continue; } else if (!this.bend && !this.seen(mesh.low, mesh.high)) continue;
        gl.bindVertexArray(mesh.array); gl.drawElements(gl.TRIANGLES, mesh.total, gl.UNSIGNED_INT, 0);
      }
      for (const batch of this.batches) {
        if (!batch.count || (inShadow && !batch.shadow)) continue;
        gl.bindVertexArray(batch.mesh.array); gl.drawElementsInstanced(gl.TRIANGLES, batch.mesh.total, gl.UNSIGNED_INT, 0, inShadow ? min(batch.count, batch.near ?? batch.count) : batch.count);
      }
    }
    render() {
      const { gl } = this;
      if (this.lost) return;
      this.resize(); this.camera();
      const { view, daylight: d } = this;
      for (const batch of this.batches) if (batch.count) { gl.bindBuffer(gl.ARRAY_BUFFER, batch.mesh.instances); gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data, 0, batch.count * FIX); }

      // Shadows: a box around what the camera looks at, moved in whole texels so that edges do not crawl.
      const middle = this.shadowMiddle || this.target, side = look([d.sun[0], d.sun[1], d.sun[2]], [0, 0, 0]), texel = this.shadowHalf * 2 / this.shadow.size;
      const sx = side[0] * middle[0] + side[4] * middle[1] + side[8] * middle[2], sy = side[1] * middle[0] + side[5] * middle[1] + side[9] * middle[2], sz = side[2] * middle[0] + side[6] * middle[1] + side[10] * middle[2];
      side[12] = -Math.round(sx / texel) * texel; side[13] = -Math.round(sy / texel) * texel; side[14] = -sz;
      const light = multiply(box3(this.shadowHalf, -90, 90), side);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);
      const depth = this.program("depth");
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.frame); gl.viewport(0, 0, this.shadow.size, this.shadow.size); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(depth.program); gl.uniformMatrix4fv(depth.u.uLight, false, light); gl.uniform1f(depth.u.uTime, this.time);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2.2, 4); this.solids(true, middle); gl.disable(gl.POLYGON_OFFSET_FILL);

      gl.bindFramebuffer(gl.FRAMEBUFFER, view.frame); gl.viewport(0, 0, view.width, view.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const solid = this.program("solid"), bind = (unit_, type, texture) => { gl.activeTexture(gl.TEXTURE0 + unit_); gl.bindTexture(type, texture); };
      gl.useProgram(solid.program); this.common(solid.u);
      gl.uniformMatrix4fv(solid.u.uView, false, this.matrix); gl.uniformMatrix4fv(solid.u.uLight, false, light); gl.uniform1f(solid.u.uTexel, 1 / this.shadow.size); gl.uniform4fv(solid.u.uPlace, this.place); gl.uniform2f(solid.u.uBend, this.bend, this.bendFrom);
      bind(0, gl.TEXTURE_2D, this.groundTexture); bind(1, gl.TEXTURE_2D, this.shadow.texture); gl.uniform1i(solid.u.uGround, 0); gl.uniform1i(solid.u.uShadow, 1);
      this.solids(false);

      if (this.sea) {
        const water = this.program("water"), { gl: g } = this;
        g.useProgram(water.program); this.common(water.u); g.uniformMatrix4fv(water.u.uView, false, this.matrix); g.uniform4fv(water.u.uPlace, this.place); g.uniform3fv(water.u.uDeep, this.sea.deep); g.uniform3fv(water.u.uShallow, this.sea.shallow);
        bind(2, g.TEXTURE_2D, this.depthTexture); g.uniform1i(water.u.uDepth, 2); g.uniform1i(water.u.uGround, 0); g.disable(g.CULL_FACE);
        for (const [x, y, z, mesh] of this.sea.sheets) { g.uniform4f(water.u.uSea, x, y, z, 0); g.bindVertexArray(mesh.array); g.drawArrays(g.TRIANGLES, 0, mesh.total); }
      }
      const sky = this.program("sky");
      gl.disable(gl.CULL_FACE); gl.useProgram(sky.program); this.common(sky.u); gl.uniformMatrix4fv(sky.u.uBack, false, this.back); gl.uniform3fv(sky.u.uMoon, this.moon || unit([-0.50, 0.36, -0.62]));
      gl.bindVertexArray(this.empty); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.drawSprites(bind);
      gl.depthMask(true);
      this.finish(bind);
      for (const batch of this.batches) batch.count = 0;
      this.sprites.length = 0;
    }
    drawSprites(bind) {
      const { gl, sprites, eye, viewMatrix: m } = this;
      if (!sprites.length) return;
      const far = (s) => (s.x - eye[0]) ** 2 + (s.y - eye[1]) ** 2 + (s.z - eye[2]) ** 2 - s.order * 1e6;
      const light = (sprite) => sprite.kind === 0 || sprite.kind === 6; // lights come last and are added up
      for (const sprite of sprites) sprite.far = light(sprite) ? -1e9 : far(sprite) + (sprite.kind === 8 ? 0.6 : 0);
      sprites.sort((a, b) => b.far - a.far);
      const total = min(900, sprites.length), data = this.spriteData;
      for (let i = 0; i < total; i += 1) {
        const s = sprites[i], at = i * 20, uv = s.uv;
        data[at] = s.x; data[at + 1] = s.y; data[at + 2] = s.z; data[at + 3] = 0; data[at + 4] = s.w; data[at + 5] = s.h; data[at + 6] = s.turn; data[at + 7] = s.rise;
        data[at + 8] = uv ? uv[0] : 0; data[at + 9] = uv ? uv[1] : 0; data[at + 10] = uv ? uv[2] : 1; data[at + 11] = uv ? uv[3] : 1;
        data[at + 12] = s.colour[0]; data[at + 13] = s.colour[1]; data[at + 14] = s.colour[2]; data[at + 15] = s.alpha; data[at + 16] = s.kind; data[at + 17] = Number(s.flat); data[at + 18] = s.layer; data[at + 19] = s.pull;
      }
      const { program, u } = this.program("sprite");
      gl.useProgram(program); this.common(u); gl.uniformMatrix4fv(u.uView, false, this.matrix); gl.uniform3f(u.uRight, m[0], m[4], m[8]); gl.uniform3f(u.uUp, m[1], m[5], m[9]);
      if (this.gifts) bind(3, gl.TEXTURE_2D_ARRAY, this.gifts.texture); if (this.names) bind(4, gl.TEXTURE_2D_ARRAY, this.names.texture); bind(5, gl.TEXTURE_2D, this.tags || this.groundTexture);
      gl.uniform1i(u.uGifts, 3); gl.uniform1i(u.uNames, 4); gl.uniform1i(u.uTags, 5);
      gl.bindVertexArray(this.spriteArray); gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, total * 20);
      // The alpha of the scene holds its glow: a picture covers the glow behind it, a light adds its own.
      gl.enable(gl.BLEND);
      const lights = sprites.findIndex(light), pictures = lights < 0 ? total : min(lights, total);
      if (pictures) { gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); this.pictures(pictures, 0); }
      if (pictures < total) { gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE); this.pictures(total - pictures, pictures); }
      gl.disable(gl.BLEND);
    }
    pictures(count, first) { const { gl } = this; gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer); for (let i = 0; i < 5; i += 1) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 80, first * 80 + i * 16); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count); }
    finish(bind) {
      const { gl, view } = this, copy = (to, from, first, dx, dy) => { const { program, u } = this.program("blur"); gl.useProgram(program); gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame); gl.viewport(0, 0, to.w, to.h); bind(0, gl.TEXTURE_2D, from.texture); gl.uniform1i(u.uImage, 0); gl.uniform1f(u.uFirst, first); gl.uniform2f(u.uStep, dx / from.w, dy / from.h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, view.frame); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, view.flat.frame); gl.blitFramebuffer(0, 0, view.width, view.height, 0, 0, view.width, view.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.empty);
      const bloom = this.quality > 0 ? this.bloom : 0;
      if (bloom) { copy(view.a, view.flat, 1, 1, 1); copy(view.b, view.a, 0, 1, 0); copy(view.a, view.b, 0, 0, 1); copy(view.c, view.a, 0, 1.5, 0); copy(view.d, view.c, 0, 0, 1); copy(view.c, view.d, 0, 1.6, 0); copy(view.d, view.c, 0, 0, 1.6); }
      const { program, u } = this.program("last");
      gl.useProgram(program); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, view.width, view.height);
      bind(0, gl.TEXTURE_2D, view.flat.texture); bind(1, gl.TEXTURE_2D, view.a.texture); bind(2, gl.TEXTURE_2D, view.d.texture);
      gl.uniform1i(u.uImage, 0); gl.uniform1i(u.uGlow, 1); gl.uniform1i(u.uWide, 2); gl.uniform4f(u.uGrade, bloom * 0.85, 0.42, this.saturation, this.white); gl.uniform1f(u.uTime, this.time);
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
    }
    /** A sheet of water: a big square that gets finer towards the middle is not needed, the waves live in the shader. */
    water(sheets, { deep = "#1f5fa8", shallow = "#4fd6d0" } = {}) {
      const { gl } = this;
      const make = (points) => { const array = gl.createVertexArray(), buffer = gl.createBuffer(); gl.bindVertexArray(array); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points.flat()), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0); gl.bindVertexArray(null); return { array, total: points.length }; };
      this.sea = { deep: linear(deep), shallow: linear(shallow), sheets: sheets.map(({ x = 0, y = 0, z = 0, half, round = false }) => {
        const points = [];
        if (round) for (let i = 0; i < 28; i += 1) points.push([0, 0], [cos(i / 28 * TAU) * half, sin(i / 28 * TAU) * half], [cos((i + 1) / 28 * TAU) * half, sin((i + 1) / 28 * TAU) * half]);
        else for (let i = 0; i < 6; i += 1) for (let k = 0; k < 6; k += 1) { const s = half / 3, a = -half + i * s, b = -half + k * s; points.push([a, b], [a, b + s], [a + s, b + s], [a, b], [a + s, b + s], [a + s, b]); }
        return [x, y, z, make(points)];
      }) };
    }
    destroy() { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); this.lost = true; }
  }

  Boo.Shape = Shape;
  Boo.Stage = Stage;
  Boo.three = { SURFACE, rgb, mix, unit, cross, dot, look, multiply, perspective, lightAt, linear, TAU, colour: (hex) => rgb(hex).map((value) => value / 255) };
})(window.Boo = window.Boo || {});
