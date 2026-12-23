/* How a gift looks: names, rarity, pattern backdrops, live 3D with a level aura, and the reveal scene. */
(function (Boo) {
  "use strict";
  const { element, escape } = Boo;
  Boo.TIERS = {
    common: "#8b98ad", uncommon: "#35b98a", rare: "#3f8cff", epic: "#a45cff", legendary: "#f5a524", mythic: "#ff4fa8",
  };
  const LEVEL_COLORS = ["#8fb4ff", "#8fb4ff", "#7fd0ff", "#43e0a8", "#35d6c0", "#43a8ff", "#5a86ff", "#a86bff", "#d85cff", "#ff8a3d", "#ffd23f"];
  Boo.levelColor = (level) => LEVEL_COLORS[level] || LEVEL_COLORS[0];

  /* ---- names ---- */
  const catalog = () => Boo.state.catalog;
  const local = (thing) => thing.name[Boo.lang] || thing.name.en;
  // A collectible username has the same shape as a gift: {type: "name", name: "moon", model: "gold", backdrop, symbol, number}.
  Boo.giftInfo = (type) => (type === "name" ? catalog().names : catalog().gifts[type]);
  Boo.modelInfo = (type, model) => Boo.giftInfo(type).models[model];
  Boo.giftName = (type) => local(Boo.giftInfo(type));
  Boo.modelName = (type, model) => local(Boo.modelInfo(type, model));
  Boo.backdropName = (id) => local(catalog().backdrops[id]);
  Boo.symbolName = (id) => local(catalog().symbols[id]);
  Boo.share = (weight, type) => (weight ? Boo.percent(weight / 1000) : Boo.t(type === "name" ? "tier.auctionOnly" : "tier.craftOnly"));
  /** Gifts have models and usernames have materials: in Russian and Ukrainian the words differ. */
  Boo.tierName = (tier, type) => (type === "name" ? Boo.t(`finish.${tier}`) : Boo.t(`tier.${tier}`));
  Boo.giftTitle = (gift) => (gift.type === "name" ? `@${gift.name}` : gift.model ? `${Boo.giftName(gift.type)} #${gift.number}` : Boo.giftName(gift.type));
  Boo.giftImage = (type, model) => Boo.asset(`gifts/${type}-${model || Object.keys(Boo.giftInfo(type).models)[0]}.webp`);
  Boo.preloadGift = (type) => { for (const model of Object.keys(Boo.giftInfo(type).models)) new Image().src = Boo.giftImage(type, model); };

  /* ---- backdrop: symbols on a sunflower spiral, fading outwards ---- */
  const patterns = new Map();
  Boo.patternUrl = (symbol, color, clear = 0) => {
    const id = `${symbol}${color}${clear}`;
    if (!patterns.has(id)) {
      let shapes = "";
      for (let i = 1; i < 46; i += 1) {
        const radius = 13 + 13.4 * Math.sqrt(i), angle = i * 2.39996;
        if (radius < 40 + clear) continue;
        const size = 13.5 - radius * 0.062, x = 100 + Math.cos(angle) * radius, y = 100 + Math.sin(angle) * radius;
        const strength = Math.max(0.10, 0.62 - (radius - 40) / 118);
        shapes += `<g transform="translate(${(x - size / 2).toFixed(1)} ${(y - size / 2).toFixed(1)}) scale(${(size / 24).toFixed(3)})" opacity="${strength.toFixed(2)}">${Boo.symbolShape(symbol, color)}</g>`;
      }
      patterns.set(id, `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${shapes}</svg>`)}")`);
    }
    return patterns.get(id);
  };
  Boo.backdropStyle = (backdrop, symbol, clear) => {
    const colors = catalog().backdrops[backdrop];
    return `--c:${colors.center};--e:${colors.edge};--p:${escape(Boo.patternUrl(symbol, colors.pattern, clear))}`;
  };

  /** The same backdrop for an element that is already on the page. */
  Boo.dress = (node, item, clear) => {
    const colors = item && catalog().backdrops[item.backdrop];
    for (const [name, value] of [["--c", colors?.center], ["--e", colors?.edge], ["--p", colors && Boo.patternUrl(item.symbol, colors.pattern, clear)]]) node.style.setProperty(name, value || "");
  };

  /** Just the thing itself, without a background. */
  Boo.picture = (gift) => (gift.type === "name"
    ? gift.model ? `<boo-name text="${escape(gift.name)}" look="${escape(gift.model)}"></boo-name>` : Boo.nameLine(gift.name)
    : `<img src="${Boo.giftImage(gift.type, gift.model)}" alt="" loading="lazy" draggable="false">`);
  /** Square card with a still picture. Collectibles get their backdrop, others stand on plain ground. */
  Boo.cover = (gift, { className = "", ribbon = true } = {}) => {
    const unique = Boolean(gift.model);
    const label = !ribbon ? "" : unique ? `<span class="ribbon">#${gift.number}</span>` : "";
    const level = gift.level ? `<span class="level-chip" style="--l:${Boo.levelColor(gift.level)}">+${gift.level}</span>` : "";
    return `<span class="cover ${unique ? "unique" : ""} ${gift.type === "name" ? "named" : ""} ${gift.level ? "leveled" : ""} ${className}" style="${unique ? Boo.backdropStyle(gift.backdrop, gift.symbol) : ""}${gift.level ? `;--l:${Boo.levelColor(gift.level)}` : ""}">${Boo.picture(gift)}${label}${level}</span>`;
  };
  Boo.price = (value, className = "") => `<span class="price ${className}">${Boo.coin()}${Boo.number(value)}</span>`;

  /* ---- level aura: glow, sparks, rings, flames and lightning drawn around the model ---- */
  function drawAura(ctx, size, level, time, boost) {
    ctx.clearRect(0, 0, size, size);
    if (!level && boost < 0.02) return;
    const c = size / 2, hue = `${((time * 60) % 360).toFixed(1)} 100% 65%`, color = level >= 10 ? `hsl(${hue})` : LEVEL_COLORS[level] || LEVEL_COLORS[1], clear = level >= 10 ? `hsl(${hue} / 0)` : `${color}00`;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const glow = ctx.createRadialGradient(c, c, size * 0.08, c, c, size * (0.42 + boost * 0.10));
    glow.addColorStop(0, color); glow.addColorStop(1, clear);
    ctx.globalAlpha = Math.min(0.85, 0.16 + level * 0.035 + boost * 0.5);
    ctx.fillStyle = glow; ctx.fillRect(0, 0, size, size);
    ctx.lineCap = "round"; ctx.strokeStyle = color; ctx.fillStyle = color;
    if (level >= 7) { // flames licking around the ring, all bent the same way
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 54; i += 1) {
        const life = (time * (0.55 + (i % 7) * 0.09) + i * 0.618) % 1, angle = i / 54 * Math.PI * 2 + Math.sin(i * 7.3) * 0.05 + time * 0.10;
        const from = size * (0.30 + life * 0.045), to = from + size * (0.030 + 0.085 * Math.sin(life * Math.PI) * (0.55 + 0.45 * Math.sin(i * 4.1)) + 0.05 * boost), bend = 0.10 + 0.13 * life;
        const x = c + Math.cos(angle) * from, y = c + Math.sin(angle) * from, tipX = c + Math.cos(angle + bend) * to, tipY = c + Math.sin(angle + bend) * to;
        const fade = ctx.createLinearGradient(x, y, tipX, tipY);
        fade.addColorStop(0, color); fade.addColorStop(1, clear);
        ctx.globalAlpha = 0.62 * Math.sin(life * Math.PI); ctx.strokeStyle = fade; ctx.lineWidth = size * (0.020 - 0.010 * life);
        ctx.beginPath(); ctx.moveTo(x, y);
        ctx.quadraticCurveTo(c + Math.cos(angle + bend * 0.15) * (from + to) / 2, c + Math.sin(angle + bend * 0.15) * (from + to) / 2, tipX, tipY); ctx.stroke();
      }
      ctx.strokeStyle = color; ctx.globalCompositeOperation = "source-over";
    }
    if (level >= 5) { // energy rings
      for (let ring = 0; ring < 2; ring += 1) {
        ctx.globalAlpha = 0.75 - ring * 0.25; ctx.lineWidth = size * (0.010 - ring * 0.003);
        const radius = size * (0.36 + ring * 0.045), turn = time * (ring ? -1.1 : 0.8);
        for (let arc = 0; arc < 3; arc += 1) { ctx.beginPath(); ctx.arc(c, c, radius, turn + arc * 2.094, turn + arc * 2.094 + 1.15); ctx.stroke(); }
      }
    }
    const sparks = level ? 4 + level * 3 : 0;
    for (let i = 0; i < sparks; i += 1) {
      const life = (time * (0.16 + (i % 5) * 0.035) + i * 0.618) % 1, angle = i * 2.39996 + time * 0.22;
      const radius = size * (0.20 + 0.29 * life), twinkle = Math.sin(life * Math.PI);
      ctx.globalAlpha = twinkle * 0.95;
      ctx.beginPath(); ctx.arc(c + Math.cos(angle) * radius, c + Math.sin(angle) * radius - life * size * 0.05, size * (0.004 + 0.006 * twinkle), 0, 7); ctx.fill();
    }
    if (level >= 9) { // lightning
      const beat = Math.floor(time * 7);
      for (let bolt = 0; bolt < 3; bolt += 1) {
        const seed = (n) => { const x = Math.sin((beat + bolt * 17 + n) * 91.7) * 43758.5; return x - Math.floor(x); };
        if (seed(1) < 0.45) continue;
        const start = seed(2) * 6.28;
        ctx.globalAlpha = 0.9; ctx.lineWidth = size * 0.006; ctx.strokeStyle = "#fff"; ctx.shadowColor = color; ctx.shadowBlur = size * 0.04;
        ctx.beginPath();
        for (let k = 0; k <= 7; k += 1) { const a = start + k * 0.17, r = size * (0.37 + (seed(k + 3) - 0.5) * 0.09); ctx[k ? "lineTo" : "moveTo"](c + Math.cos(a) * r, c + Math.sin(a) * r); }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* ---- live 3D. One WebGL canvas is shared: it always belongs to the newest viewer on screen. ---- */
  const engine = { renderer: null, failed: false, viewers: [] };
  function renderer() {
    if (!engine.renderer && !engine.failed) {
      try {
        engine.renderer = new Gift3D.Renderer();
        engine.renderer.canvas.className = "viewer-gl";
        engine.renderer.canvas.addEventListener("webglcontextlost", () => { engine.failed = true; engine.renderer = null; });
      } catch { engine.failed = true; }
    }
    return engine.renderer;
  }

  Boo.Viewer = class {
    constructor(host, { interactive = true, detail = 1, shape = null } = {}) {
      this.host = host; this.shape = shape; this.detail = detail;
      this.yaw = 0; this.pitch = 0; this.turn = 0; this.tilt = 0; this.boost = 0; this.level = 0; this.scale = 1;
      this.born = performance.now(); this.last = this.born; this.slow = 0; this.even = false; this.live = false;
      host.classList.add("viewer");
      this.aura = element('<canvas class="viewer-aura" width="360" height="360"></canvas>');
      this.still = element('<img class="viewer-still" alt="" draggable="false">');
      host.append(this.aura, this.still);
      engine.viewers.push(this);
      if (interactive) this.listen();
      this.frame = this.frame.bind(this);
      requestAnimationFrame(this.frame);
    }
    set(type, model, level = 0, text = "") {
      this.type = type; this.model = model; this.level = level; this.text = text; this.live = false;
      this.host.classList.remove("live");
      this.still.src = type === "cauldron" ? "data:," : type === "name" ? Boo.nameStill(text, model) || Boo.nameImage(text, model) : Boo.giftImage(type, model);
      this.still.hidden = type === "cauldron"; this.aura.hidden = type === "name";
      return this;
    }
    /** Show any thing a person can own: a gift or a username. */
    show(gift) { return this.set(gift.type, gift.model || Object.keys(Boo.giftInfo(gift.type).models)[0], gift.level || 0, gift.name); }
    /** Push the model: it keeps turning and slows down. */
    spin(speed) { this.turn = speed; }
    listen() {
      let x = 0, y = 0, active = false;
      this.host.classList.add("no-drag", "turnable");
      this.host.addEventListener("pointerdown", (event) => {
        active = true; this.held = true; x = event.clientX; y = event.clientY; this.turn = 0; this.tilt = 0;
        try { this.host.setPointerCapture(event.pointerId); } catch { /* old browser */ }
      });
      this.host.addEventListener("pointermove", (event) => {
        if (!active) return;
        const dx = event.clientX - x, dy = event.clientY - y;
        x = event.clientX; y = event.clientY;
        this.yaw -= dx * 0.011; this.pitch = Boo.clamp(this.pitch + dy * 0.008, -0.95, 1.05);
        this.turn = -dx * 0.65; this.touched = true;
      });
      const release = () => { active = false; this.held = false; };
      for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) this.host.addEventListener(name, release);
    }
    destroy() {
      this.dead = true;
      engine.viewers = engine.viewers.filter((viewer) => viewer !== this);
    }
    frame(now) {
      if (this.dead) return;
      if (!this.host.isConnected) { this.missing = (this.missing || 0) + 1; if (this.missing > 30) { this.destroy(); return; } } else this.missing = 0;
      requestAnimationFrame(this.frame);
      if (document.hidden || !this.type || !this.host.isConnected) { this.last = now; return; }
      const passed = Math.min(0.1, (now - this.last) / 1000), moving = this.held || Math.abs(this.turn) > 0.6;
      if (!moving && this.boost < 0.05 && passed < 0.030) return; // half the frame rate at rest saves the battery
      this.last = now;
      const time = (now - this.born) / 1000;
      if (!this.held) {
        this.yaw += this.turn * passed;
        this.turn *= Math.exp(-passed * 1.9);
        this.pitch += (0 - this.pitch) * Math.min(1, passed * 1.6);
        if (Math.abs(this.turn) < 0.5 && !Boo.calm()) {
          const rest = Math.round(this.yaw / (Math.PI * 2)) * Math.PI * 2 + Math.sin(time * 0.75) * (this.text ? 0.30 : 0.42);
          this.yaw += (rest - this.yaw) * Math.min(1, passed * 1.5);
        }
      }
      this.boost = Math.max(0, this.boost - passed * 0.9);
      drawAura(this.aura.getContext("2d"), 360, this.level, time, Boo.calm() ? 0 : this.boost);
      this.draw(time, passed, moving);
    }
    draw(time, passed, moving) {
      const gl = engine.viewers[engine.viewers.length - 1] === this && !this.flat && renderer();
      if (!gl) { if (this.live) { this.live = false; this.host.classList.remove("live"); } return; }
      try {
        if (!gl.ready(this.type, this.model)) return;
        if (gl.canvas.parentNode !== this.host) this.host.append(gl.canvas);
        const limit = this.host.clientWidth * Math.min(2.5, window.devicePixelRatio || 1) * this.detail;
        this.pixels = Math.min(this.pixels || 420, limit) || 200;
        const size = Math.max(140, Math.round(this.pixels)), tall = this.text ? Math.max(60, Math.round(size * this.host.clientHeight / (this.host.clientWidth || 1))) : size;
        if (gl.canvas.width !== size || gl.canvas.height !== tall) { gl.canvas.width = size; gl.canvas.height = tall; }
        gl.draw(this.type, this.model, { yaw: this.yaw, pitch: this.pitch, time: 1.7 + time, zoom: this.scale, shape: this.shape, field: this.text ? Boo.nameField(this.text) : null });
      } catch (error) { console.warn(error); engine.failed = true; engine.renderer = null; return; }
      if (!this.live) { this.live = true; this.host.classList.add("live"); }
      // Too slow for this phone: draw fewer pixels, and in the end fall back to the still picture.
      this.slow = passed > (moving ? 0.040 : 0.062) ? this.slow + 1 : Math.max(0, this.slow - 0.5);
      if (this.slow > 9) { this.slow = 0; if (this.pixels <= 170) this.flat = true; else this.pixels *= 0.72; }
    }
  };

  /* ---- full screen reveal used by upgrades, the cauldron and upgrader wins ---- */
  Boo.reveal = async ({ gift, title, roulette = false, note = "", actions = [] }) => {
    const info = Boo.modelInfo(gift.type, gift.model || Object.keys(Boo.giftInfo(gift.type).models)[0]);
    const tier = gift.model ? info.tier : "common", color = Boo.TIERS[tier], models = Object.entries(Boo.giftInfo(gift.type).models).filter(([, model]) => model.weight).map(([id]) => id);
    const layer = element(`<div class="layer reveal ${roulette && !Boo.calm() ? "rolling" : ""} ${gift.type === "name" ? "named" : ""}" style="--tier:${color}"><div class="reveal-bg"></div><div class="reveal-pattern"></div><div class="rays"></div><div class="reveal-stage"><p class="reveal-title">${escape(roulette && !Boo.calm() ? Boo.t("mint.rolling") : title)}</p><div class="reveal-model"></div><div class="reveal-text"><h2></h2><p class="reveal-tier"></p></div><div class="reels"></div><p class="reveal-note"></p><div class="reveal-actions"></div></div></div>`);
    const $ = (selector) => Boo.$(selector, layer), background = $(".reveal-bg"), pattern = $(".reveal-pattern");
    const paint = (backdrop, symbol) => {
      const colors = Boo.state.catalog.backdrops[backdrop];
      background.style.background = `radial-gradient(circle at 50% 38%, ${colors.center}, ${colors.edge} 78%)`;
      pattern.style.backgroundImage = Boo.patternUrl(symbol, colors.pattern, 12);
    };
    let closed = false, release = () => {}, skip = false;
    const finished = new Promise((resolve) => { layer.finish = resolve; });
    const close = (fromHistory) => {
      if (closed) return;
      closed = true;
      if (fromHistory !== true) release();
      layer.classList.remove("open"); viewer.destroy();
      setTimeout(() => layer.remove(), 300);
      layer.finish();
    };
    release = Boo.pushLayer(close);
    const viewer = new Boo.Viewer($(".reveal-model"), { interactive: true });
    document.body.append(layer);
    if (gift.model) {
      const rows = [["model", Boo.modelName(gift.type, gift.model), info.weight, info.tier], ["backdrop", Boo.backdropName(gift.backdrop), Boo.state.catalog.backdrops[gift.backdrop].weight, Boo.state.catalog.backdrops[gift.backdrop].tier], ["symbol", Boo.symbolName(gift.symbol), Boo.state.catalog.symbols[gift.symbol].weight, Boo.state.catalog.symbols[gift.symbol].tier]];
      $(".reels").innerHTML = rows.map(([part, name, weight, rarity]) => `<div class="reel" data-part="${part}"><span>${Boo.t(part === "model" && gift.type === "name" ? "attribute.finish" : `attribute.${part}`)}</span><b>${escape(name)}</b><em style="--t:${Boo.TIERS[rarity]}">${Boo.share(weight, part === "model" ? gift.type : "")}</em></div>`).join("");
    }
    paint(gift.backdrop || "lavender", gift.symbol || "ghost");
    viewer.set(gift.type, gift.model || models[0], 0, gift.name);
    layer.getBoundingClientRect();
    layer.classList.add("open");

    if (roulette && !Boo.calm()) {
      const order = { model: models, backdrop: Object.keys(Boo.state.catalog.backdrops), symbol: Object.keys(Boo.state.catalog.symbols) };
      const names = { model: (id) => Boo.modelName(gift.type, id), backdrop: Boo.backdropName, symbol: Boo.symbolName };
      const stops = { symbol: 1250, backdrop: 2050, model: 3000 }, now = {}, started = performance.now();
      const pickNext = (part) => { const list = order[part]; let id; do id = list[Math.floor(Math.random() * list.length)]; while (id === now[part]); return id; };
      const reel = (part) => $(`[data-part="${part}"]`);
      layer.addEventListener("click", () => { skip = true; }, { once: true });
      viewer.flat = true;
      while (!skip && !closed) {
        const passed = performance.now() - started;
        for (const part of ["symbol", "backdrop", "model"]) {
          if (passed < stops[part]) { now[part] = pickNext(part); $(`[data-part="${part}"] b`).textContent = names[part](now[part]); reel(part).classList.add("turning"); } else if (reel(part).classList.contains("turning")) {
            now[part] = gift[part]; $(`[data-part="${part}"] b`).textContent = names[part](gift[part]);
            reel(part).classList.replace("turning", "landed"); Boo.sound.pop(); Boo.buzz(18);
          }
        }
        paint(now.backdrop, now.symbol);
        viewer.set(gift.type, now.model, 0, gift.name);
        viewer.still.classList.toggle("jump");
        Boo.sound.tick(0.8 + passed / 5000);
        if (passed >= stops.model) break;
        await Boo.wait(70 + Math.max(0, passed - 1500) ** 1.5 / 260);
      }
      if (closed) return finished;
      for (const part of ["model", "backdrop", "symbol"]) { $(`[data-part="${part}"] b`).textContent = names[part](gift[part]); reel(part).classList.remove("turning"); reel(part).classList.add("landed"); }
      paint(gift.backdrop, gift.symbol);
      viewer.flat = false;
      viewer.set(gift.type, gift.model, 0, gift.name);
    }
    layer.classList.remove("rolling");
    layer.classList.add("done", `tier-${tier}`);
    $(".reveal-title").textContent = title;
    $("h2").textContent = Boo.giftTitle(gift);
    $(".reveal-tier").textContent = gift.model ? Boo.tierName(tier, gift.type) : "";
    $(".reveal-note").textContent = note;
    viewer.boost = 1; viewer.spin(13);
    const big = ["epic", "legendary", "mythic"].includes(tier);
    Boo.sound[big ? "jackpot" : "success"]();
    Boo.buzz(big ? [30, 40, 30, 40, 90] : [25, 30, 40]);
    Boo.confetti(layer, big ? [color, "#ffffff", "#ffd23f", "#ff6fae", "#6fe3ff"] : [color, "#ffffff", "#ffe08a"], big ? 190 : 90);
    const buttons = $(".reveal-actions");
    for (const action of [...actions, { label: Boo.t("reveal.done"), main: !actions.length }]) {
      const button = element(`<button type="button" class="big-button ${action.main ? "" : "quiet"}">${escape(action.label)}</button>`);
      button.addEventListener("click", (event) => { event.stopPropagation(); close(); action.run?.(); });
      buttons.append(button);
    }
    return finished;
  };
})(window.Boo = window.Boo || {});
