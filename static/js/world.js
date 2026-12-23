/* A walk around Bootown: your ghost, your gifts behind it, other people, coins, cars and doors that lead somewhere. */
(function (Boo) {
  "use strict";
  const { $, element, escape, state, clamp } = Boo, { TAU, lightAt, colour } = Boo.three, { sin, cos, abs, min, max, PI, hypot, atan2 } = Math, P = Boo.props, { Pictures } = Boo;
  const SPEED = 5.8, GRAVITY = 25, JUMP = 9.2, PETS = 5, DAY = 720; // seconds in a day of the town
  const TINTS = ["#ffffff", "#c9b2ff", "#9fe8cf", "#ffc09a", "#ffa9c9", "#9fd0ff", "#ffe08f"];
  const BOXES = () => `boxes-${Boo.config.local ? "local" : state.me.id}`; // which hidden boxes this player has found today
  const turnTo = (from, to, part) => { let d = (to - from) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return from + d * part; };
  const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
  let world = null, city = null, last = null; // `last` is where the previous walk ended

  /** A closed way with even speed along it. */
  class Way {
    constructor(points) { this.points = points; this.lengths = [0]; points.forEach((p, i) => { const q = points[(i + 1) % points.length]; this.lengths.push(this.lengths[i] + hypot(q[0] - p[0], q[1] - p[1])); }); this.total = this.lengths[points.length]; }
    at(s) { const { points, lengths, total } = this, t = ((s % total) + total) % total; let low = 0, high = points.length; while (high - low > 1) { const middle = (low + high) >> 1; if (lengths[middle] <= t) low = middle; else high = middle; } const a = points[low], b = points[(low + 1) % points.length], k = (t - lengths[low]) / (lengths[low + 1] - lengths[low] || 1); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, atan2(b[0] - a[0], b[1] - a[1])]; }
    nearest(x, z) { let best = 0, far = 1e9; this.points.forEach((p, i) => { const d = hypot(p[0] - x, p[1] - z); if (d < far) { far = d; best = this.lengths[i]; } }); return best; }
  }

  Boo.Way = Way;

  /* ---- shapes that move ---- */
  function bigWheel(s) {
    const { neon } = Boo.three.SURFACE;
    for (const k of [-1.25, 1.25]) { s.ring(0, 0, k, 14, 0.2, "#f3ecf8", { seg: 60, side: 6, flat: false }); s.ring(0, 0, k, 9, 0.11, "#e2d6ee", { seg: 40, side: 5, flat: false }); s.ring(0, 0, k * 1.14, 14.1, 0.13, "#3ddc84", { seg: 16, side: 5, surface: neon, flat: false, from: 0.35, to: 1.75 }); s.ring(0, 0, k * 1.14, 14.1, 0.10, "#a77bff", { seg: 40, side: 5, surface: neon, flat: false, from: 1.85, to: 0.25 + TAU }); for (let i = 0; i < 10; i += 1) { const a = i / 10 * TAU; s.rope([[cos(a) * 0.6, sin(a) * 0.6, k], [cos(a) * 14, sin(a) * 14, k]], 0.09, "#f3ecf8", { side: 5, ends: false }); } }
    for (let i = 0; i < 40; i += 1) { const a = i / 40 * TAU; s.ball(cos(a) * 14.35, sin(a) * 14.35, 0, 0.17, 0.17, 0.17, i % 2 ? "#ffd34a" : "#ffffff", { detail: 0, surface: neon }); }
    for (let i = 0; i < 10; i += 1) { const a = i / 10 * TAU; s.rope([[cos(a) * 14, sin(a) * 14, -1.4], [cos(a) * 14, sin(a) * 14, 1.4]], 0.12, "#ffd34a", { side: 5 }); }
  }
  function cabin(s) { const { neon } = Boo.three.SURFACE; s.lathe(0, -2.6, 0, [[0, 0], [0.75, 0.1], [1.02, 0.6], [1.02, 1.0], [0.96, 1.04], [0.9, 1.0]], "#ffffff", { seg: 14 }); s.lathe(0, -0.62, 0, [[1.12, 0], [1.08, 0.14], [0.5, 0.52], [0, 0.6]], "#ffffff", { seg: 14 }); s.part = P.PLAIN; for (let i = 0; i < 4; i += 1) { const a = i * PI / 2 + PI / 4; s.rope([[cos(a) * 0.95, -1.6, sin(a) * 0.95], [cos(a) * 0.95, -0.55, sin(a) * 0.95]], 0.05, "#fff8ec", { side: 4 }); } s.rope([[0, -0.05, 0], [0, 0.05, 0]], 0.1, "#4a4463"); s.ring(0, -1.55, 0, 1.0, 0.045, "#fff1a8", { seg: 16, side: 4, surface: neon }); s.part = 0; }
  function cloud(s) { for (const [x, y, z, r] of [[0, 0, 0, 5], [4.6, -0.6, 0.6, 3.8], [-4.8, -0.5, 0.2, 4], [1.8, 1.8, -0.4, 3.9], [-2, 1.5, 0.8, 3.4], [8, -1.4, 0, 2.4], [-8.2, -1.3, 0.4, 2.6]]) s.ball(x, y, z, r, r * 0.72, r * 0.85, "#ffffff", { detail: 2 }); }
  function boat(s) { s.slab([[-1.0, -2], [1.0, -2], [1.15, 0.4], [0, 2.7], [-1.15, 0.4]], -0.25, 0.75, "#ffffff", { top: "#c99a6b" }); s.part = P.PLAIN; s.box(0, 0.45, -0.7, 1.2, 0.8, 1.2, "#fff8ec", { bevel: 0.08 }); s.rope([[0, 0.4, 0.3], [0, 5.0, 0.3]], 0.06, "#8a5f42", { side: 6 }); s.triangle([0.02, 4.8, 0.3], [0.02, 1.2, 0.35], [0.02, 1.2, 2.5], "#fff8ec"); s.triangle([-0.02, 4.8, 0.3], [-0.02, 1.2, 2.5], [-0.02, 1.2, 0.35], "#fff8ec"); s.triangle([0.02, 4.4, 0.24], [0.02, 1.2, -1.7], [0.02, 1.2, 0.2], "#ff8fb0"); s.triangle([-0.02, 4.4, 0.24], [-0.02, 1.2, 0.2], [-0.02, 1.2, -1.7], "#ff8fb0"); s.part = 0; }

  const PLACES = {
    shop: ["gift", () => Boo.openShop(null)], market: ["gavel", () => Boo.openMarket()], wheel: ["rocket", (w) => { w.close(); Boo.showWorkshop("upgrader"); }], cauldron: ["cauldron", (w) => { w.close(); Boo.showWorkshop("craft"); }],
    home: ["wear", (w) => w.choosePets()], view: ["eye", (w) => w.lookOut()], lighthouse: ["flame", (w) => w.fireworks(true)],
  };
  const MACHINES = ["run", "jar", "tower", "match"];

  class World {
    constructor(host) {
      this.host = host; this.canvas = $("canvas", host); this.time = 0; this.keys = new Set(); this.fingers = new Map(); this.stick = [0, 0]; this.people = new Map(); this.bubbles = []; this.sparks = []; this.rockets = []; this.coins = []; this.got = 0; this.unsent = 0; this.room = 1; this.slow = 0; this.frames = 0; this.trail = []; this.hour = last?.hour ?? 18.05; this.clock = Boo.prefs.get("cityClock", "auto");
      this.frame = this.frame.bind(this);
    }
    get petGifts() {
      const mine = state.gifts.items.filter((gift) => gift.model), chosen = Boo.prefs.get("pets", null), known = chosen?.map((id) => mine.find((gift) => gift.id === id)).filter(Boolean);
      return known?.length || chosen?.length === 0 ? known : [...mine].sort((a, b) => (b.id === state.me.worn?.id) - (a.id === state.me.worn?.id) || b.value - a.value).slice(0, 3);
    }
    async load(progress) {
      const pause = () => new Promise((done) => setTimeout(done, 0));
      const stage = this.stage = new Boo.Stage(this.canvas), level = Boo.prefs.get("cityQuality", null);
      if (level) { stage.scale = min(stage.scale, level[0]); stage.quality = level[1]; if (!level[1]) { stage.shadowSize = 1024; stage.makeShadow(); } }
      stage.exposure = 1.0;
      const built = city || await Boo.city.build((share) => progress(share * 0.8), pause);
      this.city = built;
      for (const shape of built.tiles) stage.chunk(shape); for (const shape of built.ground) { const mesh = stage.chunk(shape); mesh.flat = true; }
      progress(0.88); await pause();
      const [n, light] = built.maps.light, [m, depth] = built.maps.depth;
      stage.groundTexture = stage.texture(n, n, light); stage.depthTexture = stage.texture(m, m, depth); stage.place = [0, 0, 1 / built.span, 1];
      stage.water([{ y: built.sea, half: 520 }, { x: -34, y: built.pond, z: 35, half: 13.5, round: true }]);
      const batch = (draw, count, options) => { const shape = new Boo.Shape(512); draw(shape); return stage.batch(shape, count, options); };
      this.ghosts = batch((s) => P.ghost(s), 48); this.hero = batch((s) => P.ghost(s, { pack: true }), 2); this.coin = batch((s) => P.coin(s), 40, { shadow: false }); this.box = batch((s) => P.present(s), 6);
      this.cars = [["car", 5], ["taxi", 2], ["van", 3]].map(([kind, count]) => batch((s) => P.car(s, { kind }), count)); this.board = batch((s) => P.scooter(s), 8);
      this.rim = batch(bigWheel, 1); this.cabin = batch(cabin, 10); this.cloud = batch(cloud, 9, { shadow: false }); this.boat = batch(boat, 3);
      this.pictures = new Pictures(stage);
      this.ways = built.walks.map((points) => new Way(points)); this.roads = Object.fromEntries(Object.entries(built.roads).map(([id, points]) => [id, new Way(points)]));
      const paint = ["#ff6b81", "#5aa9f7", "#35b98a", "#ffb02e", "#b98bff", "#ffd34a", "#ffd34a", "#7fd6c0", "#ff9cc0", "#ffffff"];
      this.traffic = paint.map((tint, i) => ({ kind: i < 5 ? 0 : i < 7 ? 1 : 2, road: ["ring", "back", "ring", "back", "round", "ring", "back", "ring", "back", "round"][i], s: i * 47, v: 0, top: 6 + (i % 4) * 0.7, tint: colour(tint) }));
      const dice = P.dice(Math.floor(Date.now() / 1000) % 9973); this.dice = dice;
      this.locals = Array.from({ length: 13 }, (_, i) => { const way = this.ways[1 + i % 6]; return { way, s: dice() * way.total, v: 1.1 + dice() * 0.9, side: dice.from(-0.8, 0.8), tint: colour(dice.of(TINTS)), phase: dice(), way1: dice() < 0.5 ? 1 : -1, rest: 0, x: 0, z: 0, yaw: 0, y: 0, hello: 0 }; });
      this.boards = [[17.4, -5, 0.4], [17.4, 5.6, 0.2], [-60, 57.4, 1.2], [71, -8, 1.6], [-22, 57, 0], [4.4, 66.6, 1.2]].map(([x, z, yaw]) => ({ x, z, yaw }));
      const start = last || built.start;
      this.me = { x: start.x, z: start.z, y: built.floor(start.x, start.z), yaw: start.yaw, vx: 0, vz: 0, vy: 0, ground: true, jumps: 0, squash: 0, squashV: 0, lean: 0, ride: false, idle: 0, arm: 0, tint: this.tintOf(state.me), phase: 0.3 };
      this.look = { yaw: start.yaw + PI, pitch: 0.24, far: this.wide ? 7.5 : 6.6, at: [this.me.x, this.me.y + 1.4, this.me.z], free: 0 };
      this.pets = this.petGifts.map((gift) => this.pet(gift));
      this.scatter();
      this.hideBoxes();
      progress(0.95); await pause();
      stage.daylight = lightAt(this.hour);
    }
    tintOf(user) { return colour(TINTS[(user.color ?? 0) % TINTS.length]); }
    pet(gift) { const { me } = this, backdrop = gift.backdrop ? state.catalog?.backdrops[gift.backdrop] : null; return { gift, x: me.x, y: me.y + 1, z: me.z, glow: colour(backdrop?.center || "#b98bff") }; }

    /* ---- coins and hidden boxes ---- */
    scatter() { const spots = this.city.coins, free = spots.map((_, i) => i).filter((i) => !this.coins.some((coin) => coin.i === i)); while (this.coins.length < 34 && free.length) { const [i] = free.splice(Math.floor(this.dice() * free.length), 1); this.coins.push({ i, x: spots[i][0], y: spots[i][1], z: spots[i][2], born: this.time }); } }
    hideBoxes() {
      const day = new Date().toDateString(), saved = Boo.prefs.get(BOXES(), null), found = saved?.day === day ? saved.found : [], dice = P.dice([...day].reduce((sum, c) => sum * 31 % 99991 + c.charCodeAt(0), 7)), spots = [];
      const candidates = [[-52, 20], [41.5, 43.8], [24, -52], [-24, -26], [52, 40], [-40, -54], [108, 14], [-100, -14], [12, -84], [-11, 88], [70, 70], [-68, -62], [50, -26], [-14, 14], [98, -36], [-88, 30], [0, 100], [-20, 50], [61, -80], [-60, 66]];
      while (spots.length < 3) { const [spot] = candidates.splice(Math.floor(dice() * candidates.length), 1); spots.push(spot); }
      this.boxes = spots.map(([x, z], i) => { const [u, v] = this.city.push(x, z, 0, 0.7); return { i, x: u, z: v, y: this.city.floor(u, v, 2), tint: colour(["#ff7aa8", "#7fb6ff", "#8fe08a"][i]) }; }).filter((box) => !found.includes(box.i));
      this.day = day; this.found = found;
    }
    /** How many Boo the walk can still bring today. */
    count() { const left = Boo.games?.left?.() ?? 0; this.room = max(0, left - this.unsent); }
    earn(wanted, x, y, z) {
      const amount = min(wanted, this.room);
      this.got += amount; this.unsent += amount; this.room -= amount;
      this.spark(x, y, z, "#c9b2ff", 12); this.updatePurse(true);
      if (this.unsent >= 15) this.send();
      if (amount && !this.room) Boo.toast(Boo.t("games.done"), "check");
      return amount;
    }
    send() { if (!this.unsent) return; const score = this.unsent; this.unsent = 0; Boo.games?.finish("walk", { score, seconds: Math.round(this.time - (this.sentAt || 0)) }, { quiet: true }); this.sentAt = this.time; this.count(); }
    spark(x, y, z, tint, count = 10, power = 3) { for (let i = 0; i < count && this.sparks.length < 160; i += 1) { const a = Math.random() * TAU, up = Math.random(); this.sparks.push({ x, y, z, vx: cos(a) * power * (0.4 + Math.random()), vy: power * (0.5 + up), vz: sin(a) * power * (0.4 + Math.random()), life: 0.5 + Math.random() * 0.5, age: 0, tint: colour(tint), size: 0.22 + Math.random() * 0.2 }); } }

    /* ---- moving ---- */
    input() {
      let [x, y] = this.stick; const { keys } = this;
      if (keys.has("KeyA") || keys.has("ArrowLeft")) x -= 1; if (keys.has("KeyD") || keys.has("ArrowRight")) x += 1; if (keys.has("KeyW") || keys.has("ArrowUp")) y += 1; if (keys.has("KeyS") || keys.has("ArrowDown")) y -= 1;
      const l = hypot(x, y); return l > 1 ? [x / l, y / l] : [x, y];
    }
    level(x, z, y) { const c = this.city, floor = c.floor(x, z, y); return max(floor, (c.inLake(x, z) > 0.5 ? c.pond : c.sea) + 0.06); }
    jump() {
      const { me } = this;
      if (me.ground) { me.vy = JUMP; me.ground = false; me.jumps = 1; me.squashV = 5; Boo.sound.hop?.(); } else if (me.jumps < 2) { me.vy = JUMP * 0.92; me.jumps = 2; me.twirl = 1; me.squashV = 4; Boo.sound.hop?.(1.3); this.spark(me.x, me.y + 0.2, me.z, "#ffffff", 6, 1.6); }
    }
    walk(dt) {
      const { me, look: view, city: c } = this, [jx, jy] = this.touring ? [0, 0] : this.input(), push = hypot(jx, jy), top = SPEED * (me.ride ? 2.05 : 1);
      const dx = cos(view.yaw) * jx - sin(view.yaw) * jy, dz = -sin(view.yaw) * jx - cos(view.yaw) * jy, grip = ease(me.ground ? (push ? 9 : 12) : 3.5, dt);
      me.vx += (dx * top - me.vx) * grip; me.vz += (dz * top - me.vz) * grip;
      const speed = hypot(me.vx, me.vz); me.speed = speed;
      if (push > 0.08) { me.yaw = turnTo(me.yaw, atan2(me.vx, me.vz), ease(12, dt)); me.idle = 0; } else me.idle += dt;
      let x = me.x + me.vx * dt, z = me.z + me.vz * dt; [x, z] = c.push(x, z, me.y);
      const edge = c.inland(x, z); if (edge < -7 && !(x > 95 && abs(z) < 14)) { const k = (hypot(x, z) + edge + 7) / hypot(x, z); x *= k; z *= k; } if (x > 153) x = 153;
      for (const car of this.traffic) { const u = x - car.x, v = z - car.z, d = hypot(u, v); if (d < 1.9 && abs(me.y) < 1.4 && d > 0.01) { x = car.x + u / d * 1.9; z = car.z + v / d * 1.9; if (car.v > 2 && !me.bumped) { me.bumped = 1; me.vx += u / d * 7; me.vz += v / d * 7; me.vy = 5; me.ground = false; Boo.sound.honk?.(); Boo.buzz(30); } } }
      me.bumped = max(0, (me.bumped || 0) - dt); me.x = x; me.z = z;
      const floor = this.level(x, z, me.y), wet = floor < -0.2 && c.floor(x, z, me.y) < floor - 0.03;
      if (me.ground) { if (floor < me.y - 0.55) me.ground = false; else me.y += (floor - me.y) * ease(16, dt); }
      if (!me.ground) {
        me.vy -= GRAVITY * dt; if (this.hold && me.vy < -1.7) me.vy = max(-1.7, me.vy); me.y += me.vy * dt;
        if (me.vy <= 0 && me.y <= floor) {
          const cap = c.bounce.find(([bx, bz, r]) => hypot(x - bx, z - bz) < r);
          me.y = floor;
          if (cap && floor > 0.8) { me.vy = 15.5; me.jumps = 1; me.squashV = -9; Boo.sound.boing?.(); Boo.buzz(20); this.spark(x, floor, z, "#ffb3cf", 8); } else { me.ground = true; me.squashV = clamp(me.vy * 0.55, -7, 0); if (me.vy < -7) { this.puff(x, floor, z, wet); Boo.sound.land?.(); } me.vy = 0; me.jumps = 0; me.twirl = 0; }
        }
      }
      me.squashV += (-me.squash * 190 - me.squashV * 13) * dt; me.squash += me.squashV * dt; me.twirl = max(0, (me.twirl || 0) - dt * 2.4);
      me.lean += (clamp(speed / SPEED, 0, 1.5) * 0.2 - me.lean) * ease(8, dt); me.wet = wet;
      if (wet && speed > 1 && this.time - (me.ripple || 0) > 0.22) { me.ripple = this.time; this.rings ||= []; this.rings.push({ x, z, y: floor + 0.02, age: 0 }); }
      const p = this.trail[0]; if (!p || hypot(p[0] - x, p[2] - z) > 0.14) { this.trail.unshift([x, me.y, z]); if (this.trail.length > 120) this.trail.pop(); }
      // The camera drifts behind the walker unless the finger has just turned it.
      view.free = max(0, view.free - dt); if (push > 0.2 && !view.free) view.yaw = turnTo(view.yaw, me.yaw + PI, ease(0.55 * min(1, abs(jx) * 1.6 + 0.15), dt));
      const k = ease(11, dt), rise = ease(me.ground ? 9 : 5, dt); view.at[0] += (x - view.at[0]) * k; view.at[2] += (z - view.at[2]) * k; view.at[1] += (me.y + 1.42 - view.at[1]) * rise;
      if (me.ride !== Boolean(me.board)) me.ride = Boolean(me.board);
    }
    puff(x, y, z, wet) { for (let i = 0; i < 7; i += 1) { const a = i / 7 * TAU; this.sparks.push({ x, y: y + 0.1, z, vx: cos(a) * 1.7, vy: 0.5, vz: sin(a) * 1.7, life: 0.5, age: 0, tint: wet ? [0.8, 0.95, 1] : [0.92, 0.88, 0.95], size: 0.5, soft: true }); } }

    /* ---- everybody else ---- */
    drive(dt) {
      for (const car of this.traffic) {
        const road = this.roads[car.road], ahead = (x, z) => { const u = x - car.x, v = z - car.z, f = u * sin(car.yaw) + v * cos(car.yaw), side = abs(u * cos(car.yaw) - v * sin(car.yaw)); return side < 1.7 && f > 0 ? f : 99; };
        let gap = car.x === undefined ? 99 : ahead(this.me.x, this.me.z) + (this.me.y > 1.5 ? 99 : 0);
        for (const other of this.traffic) if (other !== car && car.x !== undefined && other.x !== undefined) gap = min(gap, ahead(other.x, other.z) - 1.5);
        const want = car.top * clamp((gap - 4.2) / 7, 0, 1); car.v += (want - car.v) * ease(want < car.v ? 5 : 0.9, dt); car.s += car.v * dt;
        if (gap < 5 && car.v < 0.5 && Math.random() < dt * 0.25) Boo.sound.honk?.(hypot(car.x - this.me.x, car.z - this.me.z) < 14 ? 1 : 0);
        const [x, z] = road.at(car.s), a = road.at(car.s - 1.1), b = road.at(car.s + 1.1); car.x = x; car.z = z; car.yaw = turnTo(car.yaw ?? atan2(b[0] - a[0], b[1] - a[1]), atan2(b[0] - a[0], b[1] - a[1]), ease(8, dt));
      }
    }
    stroll(one, dt) {
      const { me } = this, near = hypot(one.x - me.x, one.z - me.z);
      if (near < 3.2 && !one.passed && me.speed < 4) { // stop and say hello
        one.rest = 2.4; one.passed = 9; one.hello = 1.8; if (Math.random() < 0.75) this.talk(one);
      }
      one.passed = max(0, (one.passed || 0) - dt); one.rest = max(0, one.rest - dt); one.hello = max(0, one.hello - dt);
      if (one.rest) { if (one.hello) one.yaw = turnTo(one.yaw, atan2(me.x - one.x, me.z - one.z), ease(8, dt)); one.moving = false; } else {
        one.s += one.v * one.way1 * dt; if (Math.random() < dt * 0.03) one.rest = 1 + Math.random() * 3;
        const [x, z, yaw] = one.way.at(one.s), side = one.side; one.x = x + cos(yaw) * side; one.z = z - sin(yaw) * side; one.yaw = turnTo(one.yaw, yaw + (one.way1 < 0 ? PI : 0), ease(5, dt)); one.moving = true;
      }
      one.y = this.level(one.x, one.z, 3);
    }
    talk(one) {
      const pets = this.pets, gift = pets.length ? pets[Math.floor(Math.random() * pets.length)].gift : null, praise = gift && Math.random() < 0.6;
      this.bubble(one, praise ? Boo.t(`city.praise.${1 + Math.floor(Math.random() * 4)}`, { gift: Boo.modelName(gift.type, gift.model) }) : Boo.t(`city.hello.${1 + Math.floor(Math.random() * 7)}`));
      if (praise) this.bubbleSticker(one, ["love", "wow", "heart", "cool"][Math.floor(Math.random() * 4)], 0.5);
    }
    bubble(who, text) { this.bubbles = this.bubbles.filter((item) => item.who !== who || item.sticker); this.bubbles.push({ who, text, age: 0, life: 3.4 }); }
    bubbleSticker(who, sticker, delay = 0) { this.bubbles = this.bubbles.filter((item) => item.who !== who || !item.sticker); this.bubbles.push({ who, sticker, age: -delay, life: 3 }); }

    /* ---- one picture ---- */
    draw(dt) {
      const { stage, me, city: c, pictures, time } = this, night = stage.daylight.night, view = this.look, reach = (x, z) => hypot(x - me.x, z - me.z);
      const spot = (x, y, z, size, alpha = 0.32) => stage.sprite(4, x, y + 0.03, z, size, size, { colour: [0, 0, 0], alpha, flat: 1, pull: 0.12 });
      // Me.
      const beat = time * (me.speed > 0.5 ? 9 : 3), swing = me.speed > 0.5 ? sin(beat) * 0.5 : 0, up = me.ground ? 0 : 1.3, wave = this.greet > 0 ? 2.3 + sin(time * 14) * 0.35 : 0;
      this.greet = max(0, (this.greet || 0) - dt);
      const lift = me.ride ? 0.26 : 0, bob = me.ground && !me.ride ? abs(sin(beat * 0.5)) * 0.10 * min(1, me.speed / 3) + 0.03 * sin(time * 2.2) : 0;
      this.hero.add(me.x, me.y + bob + 0.03 + lift, me.z, { yaw: me.yaw + (me.twirl || 0) * TAU, pitch: me.lean, phase: me.phase, wave: 1, tint: me.tint, scale: 1 + me.squash * 0.35, left: 0.25 + swing + up, right: wave || 0.25 - swing + up, blink: time % 4.1 < 0.13 ? 1 : 0 });
      if (me.ride) this.board.add(me.x, me.y, me.z, { yaw: me.yaw, pitch: me.lean * 0.3, tint: colour("#9a6bff") });
      const floor = this.level(me.x, me.z, me.y); spot(me.x, floor, me.z, 1.5 / (1 + (me.y - floor) * 0.25), 0.30);
      this.nameOf({ ...me, user: state.me, mine: true }, me.y + 2.15 + lift, 5);

      // My gifts: in line behind me while I walk, around me when I stand.
      const count = this.pets.length;
      this.pets.forEach((pet, i) => {
        const rest = me.idle > 1.1 && me.ground, row = Math.floor(i / 2), side = (i % 2 ? -1 : 1) * (1.2 + row * 0.55), behind = this.trail[min(this.trail.length - 1, 2 + row * 6)] || [me.x, me.y, me.z], a = view.yaw + PI + (i - (count - 1) / 2) * 0.72 + PI, r = 1.75;
        const goal = rest ? [me.x + sin(a) * r * -1, me.y + 1.15, me.z + cos(a) * r * -1] : [behind[0] + cos(me.yaw) * side, behind[1] + 1.15 + row * 0.35, behind[2] - sin(me.yaw) * side], k = ease(rest ? 4 : 9, dt);
        pet.x += (goal[0] - pet.x) * k; pet.y += (goal[1] - pet.y) * k; pet.z += (goal[2] - pet.z) * k;
        const y = pet.y + 0.13 * sin(time * 2.1 + i * 1.9), low = this.level(pet.x, pet.z, pet.y), picture = pictures.gift(pet.gift.type, pet.gift.model), power = pet.gift.level || 0, size = 1.12;
        spot(pet.x, low, pet.z, 0.95, 0.24); stage.sprite(5, pet.x, low + 0.04, pet.z, 1.25, 1.25, { colour: pet.glow, alpha: 0.55 + 0.2 * sin(time * 3 + i), flat: 1, pull: 0.1 }); stage.sprite(8, pet.x, y, pet.z, 2.5 + power * 0.12, 2.5 + power * 0.12, { colour: pet.glow, alpha: 0.34 + 0.22 * night + power * 0.02 });
        if (picture.ready) stage.sprite(1, pet.x, y, pet.z, size, size, { layer: picture.at });
        if (power) for (let q = 0; q < min(8, 2 + power); q += 1) { const life = (time * 0.5 + q * 0.37 + i * 0.2) % 1, b = q * 2.4 + time * 0.8; stage.sprite(6, pet.x + cos(b) * 0.62, y - 0.5 + life * 1.2, pet.z + sin(b) * 0.62, 0.17, 0.17, { colour: colour(Boo.levelColor(power)), alpha: sin(life * PI) }); }
        pet.at = [pet.x, y, pet.z];
      });

      for (const one of this.locals) { const d = reach(one.x, one.z); if (d > 75) continue; this.ghosts.add(one.x, one.y + 0.03 + (one.moving ? abs(sin(time * 4 + one.phase * 9)) * 0.08 : 0), one.z, { yaw: one.yaw, pitch: one.moving ? 0.1 : 0, phase: one.phase, wave: 1, tint: one.tint, left: 0.25 + (one.moving ? sin(time * 6 + one.phase * 6) * 0.4 : 0), right: one.hello ? 2.3 + sin(time * 13) * 0.3 : 0.25 - (one.moving ? sin(time * 6 + one.phase * 6) * 0.4 : 0), blink: (time + one.phase * 7) % 3.7 < 0.12 ? 1 : 0 }); if (d < 40) spot(one.x, one.y, one.z, 1.4, 0.26); }
      for (const one of this.people.values()) this.person(one, dt, spot);

      if (this.room) for (const coin of this.coins) { const d = reach(coin.x, coin.z); if (d < 70) { const pop = min(1, (time - coin.born) * 3), y = coin.y + 0.1 * sin(time * 2.6 + coin.i); this.coin.add(coin.x, y, coin.z, { yaw: time * 2.2 + coin.i, scale: 1.15 * pop, glow: 0.05 }); if (d < 30) stage.sprite(0, coin.x, y, coin.z, 1.5, 1.5, { colour: [0.62, 0.45, 1], alpha: 0.22 + 0.2 * night }); } }
      for (const box of this.boxes) { this.box.add(box.x, box.y, box.z, { yaw: time * 0.7, tint: box.tint, scale: 1 + 0.04 * sin(time * 4) }); if (reach(box.x, box.z) < 60) for (let q = 0; q < 8; q += 1) stage.sprite(0, box.x, box.y + 0.8 + q * 1.1, box.z, 1.5 - q * 0.12, 1.9, { colour: [1, 0.85, 0.45], alpha: 0.30 * (1 - q / 8) }); }
      for (const car of this.traffic) { this.cars[car.kind].add(car.x, 0.03, car.z, { yaw: car.yaw, tint: car.tint, pitch: (car.top - car.v) * 0.004 }); if (night > 0.3 && reach(car.x, car.z) < 60) { const fx = sin(car.yaw), fz = cos(car.yaw); stage.sprite(4, car.x + fx * 4.6, 0.06, car.z + fz * 4.6, 5.2, 5.2, { colour: [1, 0.86, 0.6], alpha: 0.16 * night, flat: 1 }); for (const side of [-0.56, 0.56]) stage.sprite(0, car.x + fx * 1.9 + fz * side, 0.7, car.z + fz * 1.9 - fx * side, 1.1, 1.1, { colour: [1, 0.9, 0.7], alpha: 0.5 * night }); } }
      for (const board of this.boards) if (!board.taken) this.board.add(board.x, c.floor(board.x, board.z, 1), board.z, { yaw: board.yaw, roll: 0.12, tint: colour("#9a6bff") });

      this.scenery(night, reach);
      for (const ring of this.rings || []) { ring.age += dt; stage.sprite(5, ring.x, ring.y, ring.z, 0.8 + ring.age * 3, 0.8 + ring.age * 3, { colour: [0.85, 0.96, 1], alpha: 0.5 * max(0, 1 - ring.age / 0.9), flat: 1, pull: 0.05 }); }
      this.rings = this.rings?.filter((ring) => ring.age < 0.9);
      for (const s of this.sparks) { s.age += dt; s.vy -= s.soft ? -0.4 * dt : 8 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; const left = 1 - s.age / s.life; if (left > 0) stage.sprite(s.soft ? 4 : 6, s.x, s.y, s.z, s.size * (s.soft ? 1.6 - left * 0.6 : left), s.size * (s.soft ? 1.6 - left * 0.6 : left), { colour: s.tint, alpha: s.soft ? left * 0.5 : 1 }); }
      this.sparks = this.sparks.filter((s) => s.age < s.life);
      this.burst(dt);
      for (const item of this.bubbles) {
        item.age += dt; if (item.age < 0) continue;
        const who = item.who === "me" ? me : item.who, near = clamp(hypot(who.x - stage.eye[0], who.z - stage.eye[2]) / 7, 0.9, 2.4), pop = min(1, item.age * 7) * min(1, (item.life - item.age) * 5), y = who.y + (item.who === "me" ? 2.75 : 2.55);
        if (item.sticker) { const picture = pictures.sticker(item.sticker); if (picture.ready) stage.sprite(1, who.x, y + 0.55 * near, who.z, 1.25 * pop * near, 1.25 * pop * near, { layer: picture.at, turn: sin(item.age * 6) * 0.1, order: 1 }); } else { const tag = pictures.tag(item.text, { back: "rgba(255,255,255,.95)", ink: "#23193f" }), h = 0.46 * near * pop; stage.sprite(3, who.x, y + 0.1 * near, who.z, h * tag.aspect, h, { uv: tag.uv, order: 1 }); }
      }
      this.bubbles = this.bubbles.filter((item) => item.age < item.life);
    }
    /** The name over a head: letters for a collectible username, a plate for a plain one. */
    nameOf(one, y, near) {
      const { stage, pictures } = this, d = hypot(one.x - stage.eye[0], y - stage.eye[1], one.z - stage.eye[2]); if (d > 34) return;
      const k = clamp(d / 7, 0.85, 2.6), item = one.mine ? state.gifts.names.find((name) => name.main && name.model) : one.user.title;
      if (item) { const found = pictures.letters(item.name, item.model); if (one.mine || d < 14) pictures.swing(found, this.time); if (found.ready) { stage.sprite(2, one.x, y + 0.16 * k, one.z, 2.0 * k, 0.5 * k, { layer: found.at }); return; } }
      const tag = pictures.tag(one.mine ? `@${state.me.username}` : one.user.display_name); stage.sprite(3, one.x, y + 0.06 * k, one.z, 0.36 * k * tag.aspect, 0.36 * k, { uv: tag.uv, alpha: d > 26 ? (34 - d) / 8 : 1 });
      return near;
    }
    person(one, dt, spot) {
      const { stage, me, pictures, time } = this, d = hypot(one.x - me.x, one.z - me.z);
      if (one.way) this.stroll(one, dt); else if (one.goal) { const k = ease(9, dt), px = one.x, pz = one.z; one.x += (one.goal[0] - one.x) * k; one.y += (one.goal[1] - one.y) * k; one.z += (one.goal[2] - one.z) * k; one.yaw = turnTo(one.yaw, one.goal[3], k); one.moving = hypot(one.x - px, one.z - pz) > dt * 0.6; }
      if (d > 80) return;
      const swing = one.moving ? sin(time * 8 + one.phase * 6) * 0.45 : 0;
      this.ghosts.add(one.x, one.y + 0.03 + (one.moving ? abs(sin(time * 4.5 + one.phase * 9)) * 0.09 : 0), one.z, { yaw: one.yaw, pitch: one.moving ? 0.14 : 0, phase: one.phase, wave: 1, tint: one.tint, left: 0.25 + swing, right: one.hello ? 2.3 + sin(time * 13) * 0.3 : 0.25 - swing, blink: (time + one.phase * 7) % 3.9 < 0.12 ? 1 : 0 });
      spot(one.x, this.level(one.x, one.z, one.y), one.z, 1.4, 0.26); this.nameOf(one, one.y + 2.15, 5);
      (one.user.pets || []).slice(0, 3).forEach((gift, i) => {
        one.pets ||= []; const pet = one.pets[i] ||= { x: one.x, y: one.y + 1, z: one.z }, a = one.yaw + PI + (i - 1) * 0.8, k = ease(5, dt); pet.x += (one.x + sin(a) * 1.35 - pet.x) * k; pet.z += (one.z + cos(a) * 1.35 - pet.z) * k; pet.y += (one.y + 1.1 - pet.y) * k;
        if (d > 32) return; const picture = pictures.gift(gift.type, gift.model), glow = colour(state.catalog.backdrops[gift.backdrop]?.center || "#b98bff"), y = pet.y + 0.12 * sin(time * 2 + i * 2 + one.phase * 5);
        stage.sprite(8, pet.x, y, pet.z, 2.1, 2.1, { colour: glow, alpha: 0.32 }); if (picture.ready) stage.sprite(1, pet.x, y, pet.z, 1, 1, { layer: picture.at }); pet.at = [pet.x, y, pet.z]; pet.gift = gift;
      });
    }
    scenery(night, reach) {
      const { stage, city: c, time, pictures } = this, wheel = c.wheel, spin = time * 0.10;
      this.rim.add(wheel.x, wheel.y, wheel.z, { yaw: PI / 2, roll: spin });
      for (let i = 0; i < 10; i += 1) { const a = spin + i / 10 * TAU; this.cabin.add(wheel.x, wheel.y + sin(a) * wheel.r, wheel.z - cos(a) * wheel.r, { yaw: PI / 2, roll: sin(time * 0.8 + i) * 0.05, tint: colour(["#ff7a9c", "#7fc8ff", "#ffd34a", "#9dffb0", "#c9a6ff"][i % 5]) }); }
      this.ghosts.add(0, 2.94, 0, { yaw: time * 0.35, wave: 0.02, scale: 1.3, tint: [1, 0.70, 0.16], right: 2.7, left: 2.7, glow: 0.06 }); this.coin.add(0, 5.9 + 0.12 * sin(time * 1.4), 0, { yaw: time * 0.9, scale: 2.4 });
      const wind = time * 0.7; for (let i = 0; i < 9; i += 1) this.cloud.add(((i * 61 + wind) % 380) - 190, 50 + (i % 4) * 7, -160 + (i * 83) % 320, { scale: 1 + (i % 3) * 0.4, yaw: i, glow: 0.22 * (1 - night), tint: [1, 1, 1].map((v, k) => v * (1 - night * [0.55, 0.52, 0.3][k])) });
      c.boats.forEach(([x, z, yaw], i) => this.boat.add(x, c.sea + 0.1 + 0.1 * sin(time * 1.1 + i), z, { yaw: yaw + 0.1 * sin(time * 0.3 + i), roll: 0.06 * sin(time * 0.9 + i * 2), tint: colour(["#5aa9f7", "#ff8a5c", "#35b98a"][i]) }));
      if (reach(0, 0) < 60) for (let i = 0; i < 34; i += 1) { const high = i % 2, t = (time * 0.85 + i * 0.137) % 1, a = i * 2.399, r0 = high ? 0.3 : 2.35, r = r0 + t * (high ? 1.5 : 1.9), y = high ? 3.1 + 2.6 * t - 4.2 * t * t : 2.35 - 1.65 * t * t; stage.sprite(4, cos(a) * r, y, sin(a) * r, 0.14 + 0.10 * t, 0.14 + 0.10 * t, { colour: [0.78, 0.94, 1], alpha: 0.75 * (1 - t * 0.6) }); }
      for (const [x, y, z, tint, size] of c.smoke) if (reach(x, z) < 60) for (let i = 0; i < 7; i += 1) { const t = (time * 0.22 + i / 7) % 1; stage.sprite(4, x + sin(time * 0.6 + i * 2) * 0.4 * t + t * 0.5, y + t * 3.6, z + cos(time * 0.5 + i) * 0.3 * t, size * (0.7 + t * 1.8), size * (0.7 + t * 1.8), { colour: colour(tint), alpha: 0.42 * sin(t * PI) }); }
      if (night > 0.05) {
        for (const [x, y, z, tint, size] of c.glows) if (reach(x, z) < 58) stage.sprite(0, x, y, z, size, size, { colour: colour(tint), alpha: 0.55 * night });
        const [lx, ly, lz] = c.lighthouse, a = time * 0.45; for (const way of [0, PI]) for (let i = 1; i < 14; i += 1) stage.sprite(0, lx + cos(a + way) * i * 4.2, ly - i * 0.12, lz + sin(a + way) * i * 4.2, 3 + i * 1.05, 3 + i * 1.05, { colour: [1, 0.94, 0.72], alpha: 0.20 * night * (1 - i / 14) });
        if (reach(-34, 35) < 45) for (let i = 0; i < 22; i += 1) { const u = -34 + 17 * sin(i * 2.7 + time * 0.10), v = 35 + 16 * cos(i * 1.9 + time * 0.13); stage.sprite(0, u, 1.2 + 0.8 * sin(time * 0.7 + i * 3), v, 0.55, 0.55, { colour: [0.8, 1, 0.45], alpha: night * max(0, sin(time * 1.6 + i * 1.7)) * 0.9 }); }
      }
      for (const sign of c.signs) if (reach(sign.x, sign.z) < 70) { const picture = pictures.gift(sign.type, sign.model); if (picture.ready) stage.sprite(1, sign.x, sign.y, sign.z, 3.7, 3.7, { layer: picture.at, flat: 2, turn: sign.yaw }); }
      if (reach(34, 34) < 46) { const yaw = -PI * 3 / 4, fx = sin(yaw), fz = cos(yaw); [["heart", "ruby"], ["boo", "king"], ["planet", "gold"], ["donut", "strawberry"]].forEach(([type, model], i) => { const side = [-4.15, -2.95, 2.95, 4.15][i], picture = pictures.gift(type, model); if (picture.ready) stage.sprite(1, 34 + fx * 6.55 + cos(yaw) * side, 2.1, 34 + fz * 6.55 - sin(yaw) * side, 1.45, 1.45, { layer: picture.at, flat: 2, turn: yaw }); }); }
      // At home the garden shows everything one owns.
      if (reach(0, 80) < 48) {
        const shown = this.shelf ||= state.gifts.items.filter((gift) => gift.model).sort((x, y) => y.value - x.value).slice(0, 12);
        shown.forEach((gift, i) => { const [x, y, z] = c.home.stands[i], picture = pictures.gift(gift.type, gift.model), glow = colour(state.catalog.backdrops[gift.backdrop].center), lift = y + 0.85 + 0.07 * sin(time * 1.7 + i); stage.sprite(8, x, lift, z, 2.8, 2.8, { colour: glow, alpha: 0.36 + 0.24 * night }); if (picture.ready) stage.sprite(1, x, lift, z, 1.35, 1.35, { layer: picture.at }); });
        const main = state.gifts.names.filter((name) => name.model).sort((x, y) => y.main - x.main)[0]; if (main) { const found = pictures.letters(main.name, main.model); pictures.swing(found, time); if (found.ready) stage.sprite(2, c.home.sign[0], c.home.sign[1], c.home.sign[2] - 0.5, 9.6, 2.4, { layer: found.at }); }
      }
    }
    burst(dt) {
      const { stage } = this;
      for (const r of this.rockets) {
        r.age += dt; if (r.age < 0) continue;
        if (r.age < 1.1) { const t = r.age / 1.1; stage.sprite(0, r.x, r.from + (r.y - r.from) * (1 - (1 - t) ** 2), r.z, 1.4, 1.4, { colour: [1, 0.9, 0.6], alpha: 0.9 }); continue; }
        if (!r.boom) { r.boom = true; Boo.sound.boom?.(hypot(r.x - this.me.x, r.z - this.me.z)); }
        const t = (r.age - 1.1) / 1.9; for (let i = 0; i < 46; i += 1) { const u = i * 2.39996, v = Math.acos(1 - 2 * (i + 0.5) / 46), d = r.size * (1 - (1 - t) ** 3); stage.sprite(i % 3 ? 6 : 0, r.x + sin(v) * cos(u) * d, r.y + cos(v) * d - 5 * t * t, r.z + sin(v) * sin(u) * d, 0.9 * (1 - t) + 0.3, 0.9 * (1 - t) + 0.3, { colour: r.tint, alpha: (1 - t) ** 1.5 }); }
      }
      this.rockets = this.rockets.filter((r) => r.age < 3);
    }

    /* ---- the loop ---- */
    frame(now) {
      if (this.closed) return;
      requestAnimationFrame(this.frame);
      if (document.hidden || $(".layer") || this.stage.lost) { this.before = now; if (this.stage.lost && !this.told) { this.told = true; Boo.toast(Boo.t("city.lost")); this.close(); } return; }
      const passed = min(0.1, (now - (this.before || now)) / 1000); this.before = now; this.step(passed, true);
      // Too slow for this phone: fewer pixels first, then no glow and simpler shadows.
      if (this.frames > 30) { this.slow = passed > 0.027 ? this.slow + 1 : max(0, this.slow - 0.6); if (this.slow > 26) { this.slow = 0; const { stage } = this; if (stage.scale > 1.05) stage.scale = max(1, stage.scale * 0.82); else if (stage.quality) { stage.quality = 0; stage.shadowSize = 1024; stage.makeShadow(); } else if (stage.scale > 0.6) stage.scale *= 0.85; Boo.prefs.set("cityQuality", [stage.scale, stage.quality]); } }
      this.frames += 1;
    }
    step(dt, live) {
      const { stage, me, look: view, city: c } = this;
      this.time += dt; stage.time = this.time;
      if (this.clock === "auto") this.hour = (this.hour + dt * 24 / DAY * (this.hour > 20.5 || this.hour < 5 ? 1.6 : 1)) % 24; else this.hour += (({ day: 14, sunset: 18.5, night: 22.5 })[this.clock] - this.hour) * ease(1.5, dt);
      stage.daylight = lightAt(this.hour);
      for (let left = dt; left > 0; left -= 0.034) this.walk(min(left, 0.034));
      this.drive(dt); for (const one of this.locals) this.stroll(one, dt);
      this.collect(); this.camera(dt); this.draw(dt); this.pictures.spin(this.time, live ? (stage.quality ? 2 : 1) : 0);
      stage.shadowMiddle = [me.x - sin(view.yaw) * 13, me.y, me.z - cos(view.yaw) * 13];
      stage.render();
      this.hud(dt); this.share();
      return c;
    }
    collect() {
      const { me } = this, y = me.y + 0.8;
      if (this.room) for (const coin of this.coins) if (hypot(coin.x - me.x, coin.z - me.z) < 1.15 && abs(coin.y - y) < 1.5) { coin.gone = true; Boo.sound.coin?.(this.chain = this.time - (this.chainAt || 0) < 2 ? (this.chain || 0) + 1 : 0); this.chainAt = this.time; Boo.buzz(8); this.earn(1, coin.x, coin.y, coin.z); }
      if (this.coins.some((coin) => coin.gone)) { this.coins = this.coins.filter((coin) => !coin.gone); if (this.coins.length < 24) this.scatter(); }
      for (const box of this.boxes) if (hypot(box.x - me.x, box.z - me.z) < 1.5 && abs(box.y - me.y) < 1.6) {
        if (!this.room) { if (this.time - (box.told || -99) > 8) { box.told = this.time; Boo.toast(Boo.t("games.done"), "clock"); } continue; } // it waits for tomorrow
        box.gone = true; this.found.push(box.i); Boo.prefs.set(BOXES(), { day: this.day, found: this.found }); Boo.sound.success(); Boo.buzz([20, 40, 30]); this.spark(box.x, box.y + 1, box.z, "#ffd34a", 40, 5);
        const got = this.earn(10, box.x, box.y + 1, box.z), more = this.boxes.filter((item) => !item.gone).length; Boo.toast(Boo.t(more ? "city.box" : "city.boxLast", { got, n: more }), "gift");
      }
      this.boxes = this.boxes.filter((box) => !box.gone);
    }
    camera(dt) {
      const { stage, look: view, city: c, me } = this, wide = stage.canvas.clientWidth / (stage.canvas.clientHeight || 1);
      stage.fov = wide < 0.8 ? 1.16 : wide < 1.3 ? 1.02 : 0.86;
      if (this.touring) { // round the island from above
        this.touring += dt; const a = 0.6 + this.touring * 0.09, k = min(1, this.touring / 1.6), s = k * k * (3 - 2 * k), goal = [cos(a) * 112, 62, sin(a) * 112]; stage.eye = this.tourFrom.map((v, i) => v + (goal[i] - v) * s); stage.target = [this.tourAt[0] * (1 - s), this.tourAt[1] * (1 - s) + 2 * s, this.tourAt[2] * (1 - s)]; stage.fog = [90, 0.0035, 0.004, 0.9]; return;
      }
      stage.fog = [34, 0.0072, 0.012, 0.93];
      const dx = sin(view.yaw) * cos(view.pitch), dy = sin(view.pitch), dz = cos(view.yaw) * cos(view.pitch), reach = view.far * (me.ride ? 1.15 : 1), room = c.sight(view.at[0], view.at[1], view.at[2], dx, dy, dz, reach);
      view.real = view.real === undefined ? room : room < view.real ? room : view.real + (room - view.real) * ease(3, dt);
      stage.target = [view.at[0], view.at[1] + 0.25, view.at[2]]; stage.eye = [view.at[0] + dx * view.real, max(view.at[1] + dy * view.real, c.floor(view.at[0] + dx * view.real, view.at[2] + dz * view.real, view.at[1]) + 0.3), view.at[2] + dz * view.real];
      if (this.intro > 0) { this.intro = max(0, this.intro - dt / 2.6); const s = this.intro ** 2.2; stage.eye = [stage.eye[0] + 34 * s, stage.eye[1] + 46 * s, stage.eye[2] + 30 * s]; stage.target = [stage.target[0] * (1 - s * 0.6), stage.target[1], stage.target[2] * (1 - s * 0.6)]; }
      stage.white = max(0, stage.white - dt * 1.4);
    }

    /* ---- buttons, the small map, doors ---- */
    updatePurse(pop) { const node = $(".city-purse", this.host), left = this.room; node.innerHTML = `${Boo.coin()}<b>${this.got ? `+${this.got}` : "0"}</b><small>${left ? Boo.t("games.leftShort", { n: Boo.number(left) }) : Boo.t("games.enough")}</small>`; if (pop) { node.classList.remove("pop"); node.getBoundingClientRect(); node.classList.add("pop"); } }
    hud(dt) {
      this.hudAt = (this.hudAt || 0) + dt; if (this.hudAt < 0.12) return; this.hudAt = 0;
      const before = this.room; this.count(); if (before !== this.room) this.updatePurse();
      const { me, city: c } = this; let near = null;
      if (!this.touring) {
        for (const place of c.places) if (place.id !== "arcade" && hypot(place.x - me.x, place.z - me.z) < place.r) near = { id: place.id, icon: PLACES[place.id][0], text: Boo.t(`city.place.${place.id}`), act: () => PLACES[place.id][1](this) };
        c.machines.forEach(([x, z], i) => { if (hypot(x - me.x, z - me.z) < 1.9) near = { id: `game-${i}`, icon: "gamepad", text: Boo.t(`game.${MACHINES[i]}`), act: () => { const id = MACHINES[i]; this.close(); Boo.playGame(id, { back: true }); } }; });
        if (!near && me.ride) near = { id: "off", icon: "down", text: Boo.t("city.getOff"), act: () => { Object.assign(me.board, { x: me.x, z: me.z, yaw: me.yaw, taken: false }); me.board = null; me.ride = false; Boo.sound.pop(); } };
        if (!near) { const board = this.boards.find((item) => !item.taken && hypot(item.x - me.x, item.z - me.z) < 1.5); if (board) near = { id: "ride", icon: "rocket", text: Boo.t("city.ride"), act: () => { board.taken = true; me.board = board; me.ride = true; Boo.sound.pop(); } }; }
        if (!near) { let best = 2.6; for (const one of this.people.values()) { const d = hypot(one.x - me.x, one.z - me.z); if (d < best) { best = d; near = { id: `person-${one.user.id}`, icon: "contacts", text: one.user.display_name, act: () => Boo.openProfile(one.user.username) }; } } }
      } else near = { id: "back", icon: "back", text: Boo.t("city.backDown"), act: () => { this.touring = 0; } };
      if (near?.id !== this.nearId) { this.nearId = near?.id; const button = $(".city-act", this.host); button.hidden = !near; this.near = near; if (near) { button.innerHTML = `${Boo.icon(near.icon)}<span>${escape(near.text)}</span>`; button.classList.remove("pop"); button.getBoundingClientRect(); button.classList.add("pop"); } }
      this.drawMap();
    }
    drawMap() {
      const canvas = $(".city-map canvas", this.host), ctx = canvas.getContext("2d"), size = canvas.width, { me, city: c } = this, k = size / 130;
      this.plan ||= Boo.cityPlan(c, 608);
      ctx.save(); ctx.clearRect(0, 0, size, size); ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2, 0, 7); ctx.clip(); ctx.fillStyle = "#6fb9d8"; ctx.fillRect(0, 0, size, size);
      ctx.translate(size / 2, size / 2); ctx.rotate(this.look.yaw); ctx.scale(k, k); ctx.translate(-me.x, -me.z); ctx.drawImage(this.plan, -c.span / 2, -c.span / 2, c.span, c.span);
      const dot = (x, z, r, tint, edge) => { const u = x - me.x, v = z - me.z, d = hypot(u, v), most = 59, s = d > most ? most / d : 1; ctx.beginPath(); ctx.arc(me.x + u * s, me.z + v * s, r / k, 0, 7); ctx.fillStyle = tint; ctx.fill(); if (edge) { ctx.lineWidth = 1.6 / k; ctx.strokeStyle = edge; ctx.stroke(); } };
      for (const one of this.people.values()) dot(one.x, one.z, 4, "#fff", "#7a5cf5"); for (const box of this.boxes) dot(box.x, box.z, 5.5, "#ffd34a", "#7a4a00"); if (this.goal) dot(this.goal[0], this.goal[1], 6, "#ff4fa8", "#fff");
      ctx.restore(); ctx.save(); ctx.translate(size / 2, size / 2); ctx.rotate(this.look.yaw - me.yaw + PI); ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 9); ctx.lineTo(0, 4.5); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fillStyle = "#fff"; ctx.strokeStyle = "#4b2fb0"; ctx.lineWidth = 3; ctx.stroke(); ctx.fill(); ctx.restore();
      if (this.goal && hypot(this.goal[0] - me.x, this.goal[1] - me.z) < 6) this.goal = null;
    }
    openMap() {
      const { city: c, me } = this, spots = [...c.places.map((place) => [place.id, place.x, place.z, place.id === "arcade" ? "gamepad" : PLACES[place.id][0]])], part = (v) => clamp((v + 152) / 304 * 100, 6.5, 93.5), at = (x, z) => `left:${part(x)}%;top:${part(z)}%`;
      const sheet = Boo.sheet({ label: Boo.t("city.map"), className: "city-plan", html: `<h2 class="sheet-title">${Boo.t("city.title")}</h2><div class="plan no-drag">${spots.map(([id, x, z, icon]) => `<button type="button" data-place="${id}" style="${at(x, z)}" aria-label="${escape(Boo.t(`city.place.${id}`))}">${Boo.icon(icon)}</button>`).join("")}${this.boxes.map((box) => `<i class="plan-box" style="${at(box.x, box.z)}">🎁</i>`).join("")}<i class="plan-me" style="${at(me.x, me.z)}">${Boo.symbol("ghost")}</i></div><p class="hint">${Boo.t("city.map.text")}</p><div class="list-title">${Boo.t("city.clock")}</div><div class="choice four">${["auto", "day", "sunset", "night"].map((id) => `<button type="button" data-clock="${id}" class="${id === this.clock ? "active" : ""}">${Boo.icon({ auto: "clock", day: "sun", sunset: "globe", night: "moon" }[id])}${Boo.t(`city.clock.${id}`)}</button>`).join("")}</div><section class="card inner"><label class="switch-line"><span>${Boo.t("city.music")}</span><input type="checkbox" data-music ${Boo.prefs.get("music", true) ? "checked" : ""}><i></i></label></section>` });
      const plan = $(".plan", sheet.body); plan.prepend(Boo.cityPlan(c, 720));
      sheet.body.addEventListener("click", (event) => {
        const place = event.target.closest("[data-place]"), clock = event.target.closest("[data-clock]");
        if (place) { const found = c.places.find((item) => item.id === place.dataset.place); sheet.close(); this.jumpTo(found); }
        if (clock) { this.clock = clock.dataset.clock; Boo.prefs.set("cityClock", this.clock); for (const node of Boo.$$("[data-clock]", sheet.body)) node.classList.toggle("active", node === clock); }
      });
      sheet.body.addEventListener("input", (event) => { if ("music" in event.target.dataset) { Boo.prefs.set("music", event.target.checked); if (event.target.checked) Boo.music?.play("city"); else Boo.music?.stop(); } });
    }
    /** Ghosts may simply appear somewhere else. */
    jumpTo(place) {
      const { me, look: view, city: c } = this, yaw = atan2(place.centre[0] - place.x, place.centre[1] - place.z) || PI, spot = (back) => { const x = place.x - sin(yaw) * back, z = place.z - cos(yaw) * back, low = max(c.height(x, z), c.floor(x, z, 1.2)) + 0.4, [u, v] = c.push(x, z, low); return { u, v, y: this.level(u, v, low), good: hypot(u - x, v - z) < 0.3 && c.floor(u, v, low) > -0.15 }; };
      const to = [4.4, 3, 1.6, 0].map(spot).find((item) => item.good) || spot(0); // a little in front of the door, never in the water
      Object.assign(me, { x: to.u, z: to.v, y: to.y, vx: 0, vz: 0, vy: 0, yaw, ground: true }); view.at = [me.x, me.y + 1.4, me.z]; view.yaw = yaw + PI; view.pitch = 0.2; this.trail = []; for (const pet of this.pets) Object.assign(pet, { x: me.x, y: me.y + 1, z: me.z }); this.touring = 0;
      this.stage.white = 1; Boo.sound.whoosh?.();
    }
    lookOut() { this.tourFrom = [...this.stage.eye]; this.tourAt = [...this.stage.target]; this.touring = 0.001; Boo.sound.whoosh?.(); }
    fireworks(mine) {
      if (mine && this.time - (this.fired || -99) < 4) return;
      this.fired = this.time; const tints = ["#ff6fa8", "#ffd34a", "#6fe3ff", "#9dff8a", "#c58bff", "#ff8a5c"];
      for (let i = 0; i < 9; i += 1) this.rockets.push({ x: 118 + this.dice.from(-26, 22), z: this.dice.from(-34, 34), from: 0, y: this.dice.from(24, 42), age: -i * 0.42 - this.dice() * 0.2, size: this.dice.from(8, 14), tint: colour(tints[i % 6]) });
      if (mine) state.socket?.emit("city_act", { act: "fireworks" });
    }
    choosePets() {
      const mine = state.gifts.items.filter((gift) => gift.model).sort((a, b) => b.value - a.value); let chosen = this.pets.map((pet) => pet.gift.id);
      const draw = () => `<h2 class="sheet-title">${Boo.t("city.pets")}</h2><p class="lead">${Boo.t("city.pets.text", { n: PETS })}</p>${mine.length ? `<div class="pick-grid">${mine.map((gift) => `<button type="button" class="pick ${chosen.includes(gift.id) ? "on" : ""}" data-pet="${gift.id}">${Boo.cover(gift, { ribbon: false })}<span>${escape(Boo.modelName(gift.type, gift.model))}</span><i>${Boo.icon("check")}</i></button>`).join("")}</div>` : `<div class="empty"><img src="${Boo.asset("stickers/gift.webp")}" alt=""><b>${Boo.t("city.pets.none")}</b><p>${Boo.t("city.pets.none.text")}</p></div>`}<button type="button" class="big-button" data-close>${Boo.t("reveal.done")}</button>`;
      const sheet = Boo.sheet({ label: Boo.t("city.pets"), className: "tall pets", html: draw(), onClose: () => { Boo.prefs.set("pets", chosen); const before = this.pets; this.pets = chosen.map((id) => before.find((pet) => pet.gift.id === id) || this.pet(mine.find((gift) => gift.id === id))); this.enter(); } });
      sheet.body.addEventListener("click", (event) => { const pick = event.target.closest("[data-pet]"); if (!pick) return; const { pet } = pick.dataset; if (chosen.includes(pet)) chosen = chosen.filter((id) => id !== pet); else if (chosen.length < PETS) chosen = [...chosen, pet]; else { Boo.toast(Boo.t("city.pets.most", { n: PETS })); return; } Boo.sound.pop(); pick.classList.toggle("on", chosen.includes(pet)); });
    }
    emotes() {
      const list = ["hi", "love", "lol", "cool", "party", "wow", "heart", "cry"], open = $(".city-emotes", this.host);
      if (open) { open.remove(); return; }
      const box = element(`<div class="city-emotes">${list.map((id) => `<button type="button" data-emote="${id}"><img src="${Boo.asset(`stickers/${id}.webp`)}" alt="${Boo.STICKER_EMOJI?.[id] || ""}" draggable="false"></button>`).join("")}</div>`);
      box.addEventListener("click", (event) => { const id = event.target.closest("[data-emote]")?.dataset.emote; if (!id) return; box.remove(); this.bubbleSticker("me", id); if (id === "hi") this.greet = 1.6; Boo.sound.pop(); state.socket?.emit("city_act", { act: "emote", sticker: id }); for (const one of [...this.locals, ...this.people.values()]) if (hypot(one.x - this.me.x, one.z - this.me.z) < 8 && (one.way)) { one.rest = 2.6; one.hello = 2; this.bubbleSticker(one, id === "cry" ? "heart" : id, 0.5 + Math.random() * 0.6); } });
      this.host.append(box);
    }
    /** A photo of what is on the screen, ready to be sent to a chat. */
    snap() {
      this.stage.render(); // the drawing buffer is only readable right after drawing
      this.draw(0); this.stage.render();
      this.canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob), sheet = Boo.sheet({ label: Boo.t("city.photo"), html: `<h2 class="sheet-title">${Boo.t("city.photo")}</h2><div class="photo-preview n1"><img src="${url}" alt=""></div><button type="button" class="big-button" data-send>${Boo.t("city.photo.send")}</button><a class="big-button quiet" download="bootown.jpg" href="${url}">${Boo.t("city.photo.save")}</a>`, onClose: () => setTimeout(() => URL.revokeObjectURL(url), 60000) });
        sheet.body.addEventListener("click", (event) => { if (event.target.closest("[data-send]")) { sheet.close(); Boo.pickChat({ title: Boo.t("forward.title"), saved: true, onPick: (chat) => { this.close(); Boo.openChat(chat.id).then(() => Boo.offerPhotos([new File([blob], "bootown.jpg", { type: "image/jpeg" })])); } }); } });
      }, "image/jpeg", 0.9);
      this.stage.white = 0.9; Boo.sound.shutter?.();
    }

    /* ---- other people in the same town ---- */
    addPerson(user) {
      if (user.id === state.me.id) return;
      const way = user.bot ? this.ways[1 + user.id % 6] : null, known = this.people.get(user.id), one = known || { x: 0, y: 0, z: 0, yaw: 0, phase: (user.id * 0.37) % 1, tint: this.tintOf(user), hello: 0, rest: 0, s: way ? (user.id * 0.137 % 1) * way.total : 0, v: 1.5, side: 0, way1: user.id % 2 ? 1 : -1 };
      Object.assign(one, { user, way }); if (user.at) { one.goal = user.at; if (!known) [one.x, one.y, one.z, one.yaw] = user.at; }
      if (!known && way) { const [x, z] = way.at(one.s); one.x = x; one.z = z; }
      this.people.set(user.id, one); this.updateCount();
    }
    updateCount() { const node = $(".city-people", this.host), count = this.people.size; node.hidden = !count; node.innerHTML = `${Boo.icon("people")}<b>${count + 1}</b>`; }
    enter() {
      const { me } = this, at = [me.x, me.y, me.z, me.yaw].map((v) => Math.round(v * 100) / 100);
      state.socket?.emit("city_enter", { at, pets: this.pets.map((pet) => pet.gift.id) }, (answer) => { if (this.closed || !answer?.ok) return; const here = new Set(answer.people.map((user) => user.id)); for (const id of this.people.keys()) if (!here.has(id)) this.people.delete(id); for (const user of answer.people) this.addPerson(user); this.updateCount(); });
    }
    share() {
      if (this.time - (this.told_ || 0) < 0.16 || !state.connected) return;
      const { me } = this, at = [me.x, me.y, me.z, me.yaw].map((v) => Math.round(v * 100) / 100), text = at.join();
      if (text === this.sharedAt) return; this.sharedAt = text; this.told_ = this.time; state.socket?.emit("city_move", { at });
    }
    listen() {
      const on = (name, action) => { const off = Boo.on(name, (data) => { if (!this.closed) action(data); }); (this.offs ||= []).push(off); };
      on("city_joined", ({ person }) => this.addPerson(person)); on("city_left", ({ id }) => { this.people.delete(id); this.updateCount(); }); on("city_moved", ({ id, at }) => { const one = this.people.get(id); if (one) one.goal = at; });
      on("city_acted", ({ id, act, sticker }) => { const one = this.people.get(id); if (act === "fireworks") this.fireworks(false); else if (one) { this.bubbleSticker(one, sticker); if (sticker === "hi") one.hello = 1.6; } }); on("connected", () => this.enter());
    }

    /* ---- fingers, mouse, keys ---- */
    controls() {
      const { canvas, host, fingers } = this, knob = $(".city-stick", host), pad = $("i", knob), sizeOf = () => canvas.getBoundingClientRect();
      const down = (event) => {
        const box = sizeOf(), x = event.clientX - box.left, y = event.clientY - box.top, left = event.pointerType !== "mouse" && x < box.width * 0.5 && y > box.height * 0.34 && ![...fingers.values()].some((f) => f.stick);
        try { canvas.setPointerCapture(event.pointerId); } catch { /* the finger is already gone */ } Boo.sound.unlock(); $(".city-emotes", host)?.remove(); $(".city-tip", host)?.remove();
        fingers.set(event.pointerId, { x, y, sx: x, sy: y, stick: left, at: performance.now(), moved: 0 });
        if (left) { knob.classList.add("on"); knob.style.left = `${x}px`; knob.style.top = `${y}px`; pad.style.transform = ""; }
      };
      const move = (event) => {
        const f = fingers.get(event.pointerId); if (!f) return;
        const box = sizeOf(), x = event.clientX - box.left, y = event.clientY - box.top, dx = x - f.x, dy = y - f.y; f.moved += abs(dx) + abs(dy);
        if (f.stick) { let u = x - f.sx, v = y - f.sy; const l = hypot(u, v), most = 46; if (l > most * 1.5) { f.sx += u / l * (l - most * 1.5); f.sy += v / l * (l - most * 1.5); knob.style.left = `${f.sx}px`; knob.style.top = `${f.sy}px`; u = x - f.sx; v = y - f.sy; } const d = hypot(u, v), k = d > most ? most / d : 1; pad.style.transform = `translate(${u * k}px, ${v * k}px)`; const strong = clamp((d - 5) / (most - 5), 0, 1); this.stick = d ? [u / d * strong, -v / d * strong] : [0, 0]; } else {
          const others = [...fingers.values()].filter((item) => !item.stick);
          if (others.length === 2) { const [a, b] = others, before = hypot(a.x - b.x, a.y - b.y); f.x = x; f.y = y; const now = hypot(a.x - b.x, a.y - b.y); this.look.far = clamp(this.look.far * before / (now || 1), 3, 13); } else { this.look.yaw -= dx * 0.0062; this.look.pitch = clamp(this.look.pitch + dy * 0.0046, -0.22, 1.25); this.look.free = 2.2; }
        }
        f.x = x; f.y = y;
      };
      const up = (event) => { const f = fingers.get(event.pointerId); if (!f) return; fingers.delete(event.pointerId); if (f.stick) { this.stick = [0, 0]; knob.classList.remove("on"); } if (event.type === "pointerup" && f.moved < 12 && performance.now() - f.at < 320) this.tap(f.x, f.y); };
      canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", move); for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(name, up);
      canvas.addEventListener("wheel", (event) => { event.preventDefault(); this.look.far = clamp(this.look.far * (1 + event.deltaY * 0.001), 3, 13); }, { passive: false });
      canvas.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false }); canvas.addEventListener("contextmenu", (event) => event.preventDefault());
      this.onKey = (event) => {
        if ($(".layer") || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return; const on = event.type === "keydown";
        if (on && !event.repeat) { if (event.code === "Space") { this.jump(); this.hold = true; } if (event.code === "KeyE" || event.code === "Enter") this.near?.act(); }
        if (!on && event.code === "Space") this.hold = false; if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) event.preventDefault();
        if (on) this.keys.add(event.code); else this.keys.delete(event.code);
      };
      for (const name of ["keydown", "keyup"]) window.addEventListener(name, this.onKey);
      const jump = $(".city-jump", host); jump.addEventListener("pointerdown", (event) => { event.preventDefault(); Boo.sound.unlock(); this.jump(); this.hold = true; jump.classList.add("down"); }); for (const name of ["pointerup", "pointercancel", "pointerleave"]) jump.addEventListener(name, () => { this.hold = false; jump.classList.remove("down"); });
      host.addEventListener("click", (event) => { const act = event.target.closest("[data-city]")?.dataset.city; if (act === "close") this.close(); if (act === "map") this.openMap(); if (act === "emote") this.emotes(); if (act === "pets") this.choosePets(); if (act === "photo") this.snap(); if (act === "act") this.near?.act(); if (act === "people") this.showPeople(); });
    }
    showPeople() { const sheet = Boo.sheet({ label: Boo.t("city.people"), html: `<h2 class="sheet-title">${Boo.t("city.people")}</h2><div class="results">${[...this.people.values()].map((one) => Boo.personRow(one.user, `${Math.round(hypot(one.x - this.me.x, one.z - this.me.z))} ${Boo.t("unit.metre")}`)).join("")}</div>` }); sheet.body.addEventListener("click", (event) => { const row = event.target.closest("[data-person]"); if (!row) return; const one = [...this.people.values()].find((item) => item.user.username === row.dataset.person); sheet.close(); if (one) { this.goal = [one.x, one.z]; this.look.yaw = atan2(this.me.x - one.x, this.me.z - one.z); this.look.free = 3; } }); }
    tap(x, y) {
      const box = this.canvas.getBoundingClientRect(), u = x / box.width, v = y / box.height, ratio = box.width / box.height; let best = 0.075, hit = null;
      const test = (px, py, pz, act, more = 1) => { const p = this.stage.point(px, py, pz); if (!p || p[2] > 40) return; const d = hypot((p[0] - u) * ratio, p[1] - v) / (more * clamp(9 / p[2], 0.6, 2)); if (d < best) { best = d; hit = act; } };
      for (const one of this.people.values()) { test(one.x, one.y + 1, one.z, () => Boo.openProfile(one.user.username)); for (const pet of one.pets || []) if (pet.at) test(...pet.at, () => Boo.openGift(pet.gift.id, pet.gift), 0.7); }
      for (const pet of this.pets) if (pet.at) test(...pet.at, () => Boo.openGift(pet.gift.id), 0.7);
      for (const one of this.locals) test(one.x, one.y + 1, one.z, () => { one.rest = 2.5; one.hello = 2; this.talk(one); }); test(this.me.x, this.me.y + 1, this.me.z, () => { this.greet = 1.4; this.bubbleSticker("me", "hi"); }, 0.8);
      for (const sign of this.city.signs) test(sign.x, sign.y, sign.z, () => { this.close(); Boo.openShop(null); }, 1.2);
      if (this.near && !hit) for (const place of this.city.places) if (place.id === this.near.id) { hit = this.near.act; }
      hit?.();
    }
    close(fromHistory) {
      if (this.closed) return;
      this.closed = true; world = null; this.send(); if (fromHistory !== true) this.release?.();
      last = this.me ? { x: this.me.x, z: this.me.z, yaw: this.me.yaw, hour: this.hour } : null;
      state.socket?.emit("city_leave", {}); for (const off of this.offs || []) off(); for (const name of ["keydown", "keyup"]) window.removeEventListener(name, this.onKey);
      Boo.music?.stop(); document.body.classList.remove("in-city"); this.host.classList.remove("open"); setTimeout(() => { this.stage?.destroy(); this.host.remove(); }, 260);
      Boo.applyTheme?.();
    }
  }

  /** The island from above, for the small map and the big one. */
  Boo.cityPlan = (c, size) => {
    const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d"), k = size / c.span, N = 152; canvas.width = canvas.height = size;
    const image = ctx.createImageData(N, N), put = (at, r, g, b) => { image.data[at] = r; image.data[at + 1] = g; image.data[at + 2] = b; image.data[at + 3] = 255; };
    for (let i = 0; i < N; i += 1) for (let j = 0; j < N; j += 1) { const x = (j + 0.5) / N * c.span - c.span / 2, z = (i + 0.5) / N * c.span - c.span / 2, edge = c.inland(x, z), y = c.height(x, z), at = (i * N + j) * 4; if (c.inLake(x, z) > 0) put(at, 104, 190, 222); else if (edge < 4) { const f = clamp((edge + 14) / 18, 0, 1); put(at, 84 + 60 * f, 160 + 45 * f, 214 + 12 * f); } else if (edge < 13) put(at, 246, 226, 178); else { const lift = y * 3; put(at, 142 + lift, 202 + lift, 126 + lift); } }
    const small = document.createElement("canvas"); small.width = small.height = N; small.getContext("2d").putImageData(image, 0, 0); ctx.imageSmoothingEnabled = true; ctx.drawImage(small, 0, 0, size, size);
    ctx.translate(size / 2, size / 2); ctx.scale(k, k); ctx.lineJoin = "round"; ctx.lineCap = "butt";
    const way = (points, wide, tint, closed = true) => { ctx.beginPath(); points.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](p[0], p[1])); if (closed) ctx.closePath(); ctx.lineWidth = wide; ctx.strokeStyle = tint; ctx.stroke(); };
    for (const [wide, tint] of [[15, "#d9cfe6"], [9, "#7d749c"]]) { way(c.roads.ring.map(([x, z]) => [x * 1.035, z * 1.035]), wide, tint); way(c.roads.round, wide, tint); for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) way([[x * 26, z * 26], [x * 60, z * 60]], wide, tint, false); }
    ctx.fillStyle = "#efe6f5"; ctx.beginPath(); ctx.arc(0, 0, 18.5, 0, 7); ctx.fill(); ctx.fillStyle = "#8fd8ec"; ctx.beginPath(); ctx.arc(0, 0, 4.8, 0, 7); ctx.fill(); way([[97, 0], [140, 0]], 5, "#c99a6b", false);
    for (const o of c.solids) if (o.hw > 2.4 && o.hd > 2.4 && o.top > 3 && o.base < 0) { ctx.save(); ctx.translate(o.x, o.z); ctx.rotate(-atan2(o.s, o.c)); ctx.fillStyle = "#8d7fb5"; ctx.fillRect(-o.hw, -o.hd, o.hw * 2, o.hd * 2); ctx.fillStyle = "#b7a9da"; ctx.fillRect(-o.hw + 0.8, -o.hd + 0.8, o.hw * 2 - 1.6, o.hd * 2 - 1.6); ctx.restore(); }
    return canvas;
  };

  Boo.openWorld = async () => {
    if (world) return;
    const host = element(`<div class="city" role="application" aria-label="${Boo.t("city.title")}"><canvas></canvas><div class="city-top"><button type="button" class="glass round" data-city="close" aria-label="${Boo.t("close")}">${Boo.icon("close")}</button><div class="glass city-purse"></div><button type="button" class="glass city-people" data-city="people" hidden aria-label="${Boo.t("city.people")}"></button><span></span><button type="button" class="glass round" data-city="photo" aria-label="${Boo.t("city.photo")}">${Boo.icon("camera")}</button></div><button type="button" class="city-map" data-city="map" aria-label="${Boo.t("city.map")}"><canvas width="184" height="184"></canvas></button><div class="city-stick"><i></i></div><button type="button" class="glass city-act" data-city="act" hidden></button><div class="city-side"><button type="button" class="glass round" data-city="pets" aria-label="${Boo.t("city.pets")}">${Boo.icon("wear")}</button><button type="button" class="glass round" data-city="emote" aria-label="${Boo.t("city.emotes")}">${Boo.icon("smile")}</button><button type="button" class="city-jump" aria-label="${Boo.t("city.jump")}">${Boo.icon("up")}</button></div><p class="city-tip">${Boo.t(window.matchMedia("(pointer: coarse)").matches ? "city.tip.touch" : "city.tip.keys")}</p><div class="city-load"><img src="${Boo.asset("games/city.webp")}" alt=""><div><h1>${Boo.nameLine("bootown")}</h1><p>${Boo.t("city.loading")}</p><i><b></b></i></div></div></div>`);
    const me = world = new World(host); document.body.append(host); document.body.classList.add("in-city"); me.release = Boo.pushLayer((how) => me.close(how)); host.getBoundingClientRect(); host.classList.add("open");
    const bar = $(".city-load b", host); let share = 0; const progress = (value) => { share = value; bar.style.width = `${Math.round(share * 100)}%`; };
    try {
      await Boo.wait(280); await me.load(progress);
      if (me.closed) return;
      me.listen(); me.controls(); me.count(); me.updatePurse(); me.intro = Boo.calm() ? 0 : 1; me.step(0.016, false); progress(1); me.stage.white = 0.7;
      host.classList.add("ready"); setTimeout(() => $(".city-load", host)?.remove(), 700); setTimeout(() => $(".city-tip", host)?.classList.add("shown"), 2600); setTimeout(() => $(".city-tip", host)?.remove(), 11000);
      me.enter(); if (Boo.prefs.get("music", true)) Boo.music?.play("city"); requestAnimationFrame(me.frame);
    } catch (error) { console.error(error); me.close(); Boo.toast(Boo.t("city.unsupported")); }
  };
  Boo.world = () => world;
})(window.Boo = window.Boo || {});
