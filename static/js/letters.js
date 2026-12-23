/* Boogram's own lettering. Usernames look the same on every phone, flat and in 3D, because the letters
   are not a font: each one is a few straight lines and arcs drawn with one thick round stroke.
   Grid: capitals and tall letters start at y = 0, small letters at 6, the baseline is 16, tails end at 21.5. */
(function (Boo) {
  "use strict";
  const RADIUS = 1.8; // half of the stroke
  // "width sides; l x1 y1 x2 y2; a cx cy r from to" (degrees, clockwise). Sides: s straight, o round, v slanted or open.
  const GLYPHS = {
    a: "10 os; a 5 11 5 0 360; l 10 6 10 16", b: "10 so; l 0 0 0 16; a 5 11 5 0 360", c: "8.500 ov; a 5 11 5 46 314", d: "10 os; a 5 11 5 0 360; l 10 0 10 16",
    e: "10 oo; l 0 10.800 10 10.800; a 5 11 5 58 358", f: "7.900 vv; a 6.500 3.500 3.500 180 296; l 3 3.500 3 16; l 0 6.600 6.600 6.600", g: "10 os; a 5 11 5 0 360; l 10 6 10 16.500; a 5 16.500 5 0 142",
    h: "9 ss; l 0 0 0 16; a 4.500 10.500 4.500 180 360; l 9 10.500 9 16", i: "0 ss; l 0 6 0 16; l 0 .3 0 .3", j: "4.600 vs; l 4.600 6 4.600 17.500; a 1.100 17.500 3.500 0 112; l 4.600 .3 4.600 .3",
    k: "8.600 sv; l 0 0 0 16; l 8 6 .4 11.800; l 3.500 9.500 8.600 16", l: "3.400 sv; l 0 0 0 12.500; a 3.500 12.500 3.500 92 180", m: "16 ss; l 0 6 0 16; a 4 10 4 180 360; l 8 10 8 16; a 12 10 4 180 360; l 16 10 16 16",
    n: "9 ss; l 0 6 0 16; a 4.500 10.500 4.500 180 360; l 9 10.500 9 16", o: "10 oo; a 5 11 5 0 360", p: "10 so; l 0 6 0 21.500; a 5 11 5 0 360", q: "10 os; a 5 11 5 0 360; l 10 6 10 21.500",
    r: "6.200 sv; l 0 6 0 16; a 4.800 10.800 4.800 180 287", s: "8 vo; l 7.300 6 3 6; a 3 8.500 2.500 90 270; l 3 11 5.500 11; a 5.500 13.500 2.500 270 450; l 5.500 16 .7 16",
    t: "6.600 vv; l 3 1.200 3 12.500; a 6.500 12.500 3.500 92 180; l 0 6 6.400 6", u: "9 ss; l 0 6 0 11.500; a 4.500 11.500 4.500 0 180; l 9 6 9 16", v: "9.400 vv; l 0 6 4.700 16; l 4.700 16 9.400 6",
    w: "14.400 vv; l 0 6 3.700 16; l 3.700 16 7.200 7; l 7.200 7 10.700 16; l 10.700 16 14.400 6", x: "8.800 vv; l 0 6 8.800 16; l 8.800 6 0 16", y: "9.400 vv; l 0 6 4.700 16; l 9.400 6 2.100 21.500", z: "8.600 vv; l 0 6 8.600 6; l 8.600 6 0 16; l 0 16 8.600 16",
    0: "10 oo; a 5 5 5 180 360; l 10 5 10 11; a 5 11 5 0 180; l 0 11 0 5", 1: "4.200 vs; l 4.200 0 4.200 16; l 4.200 0 0 3.700", 2: "9.600 vv; a 4.700 4.700 4.700 192 388; l 8.850 6.900 .3 16; l .3 16 9.600 16", 3: "8.400 vo; a 4.300 3.900 3.900 207 450; a 4.300 11.900 4.100 270 512",
    4: "9.800 vv; l 7 0 0 10.900; l 0 10.900 9.800 10.900; l 7 0 7 16", 5: "9.400 vo; l 8.300 0 1.500 0; l 1.500 0 1.200 6.900; a 4.300 10.900 5.100 232 507", 6: "9.800 oo; a 4.900 11.100 4.900 0 360; a 12.300 11.100 12.300 180 243", 7: "9 vv; l 0 0 9 0; l 9 0 3.200 16",
    8: "8.800 oo; a 4.400 3.700 3.700 0 360; a 4.400 11.700 4.300 0 360", 9: "9.800 oo; a 4.900 4.900 4.900 0 360; a -2.500 4.900 12.300 0 63", _: "8 vv; l 0 18.200 8 18.200",
    "@": "16.600 oo; a 7.800 10 3.300 0 360; l 11.100 6.700 11.100 10.800; a 13.750 10.800 2.650 0 180; a 7.800 10 8.600 58 365", " ": "0 ss",
  };
  const EASE = { s: 0, o: 0.5, v: 0.9 }; // round and slanted sides may stand closer
  const parsed = new Map();
  const glyph = (letter) => {
    if (!parsed.has(letter)) {
      const [head, ...parts] = (GLYPHS[letter] || GLYPHS._).split("; "), [width, sides] = head.split(" ");
      parsed.set(letter, { width: Number(width), sides, parts: parts.map((part) => { const [kind, ...numbers] = part.split(" "); return { kind, n: numbers.map(Number) }; }) });
    }
    return parsed.get(letter);
  };

  /** Long names take two or three lines, broken after an underscore where there is one. */
  const breakName = (text, longest = 9) => {
    if (text.length <= longest || (text.length <= 12 && !text.slice(2, -2).includes("_"))) return [text];
    const count = Math.min(3, Math.ceil(text.length / longest)), lines = [];
    let rest = text;
    for (let line = count; line > 1; line -= 1) {
      const ideal = rest.length / line;
      let at = Math.round(ideal), best = 2.6;
      for (let index = 1; index < rest.length; index += 1) if (rest[index - 1] === "_" && Math.abs(index - ideal) < best) { best = Math.abs(index - ideal); at = index; }
      lines.push(rest.slice(0, at)); rest = rest.slice(at);
    }
    return [...lines, rest];
  };

  /** Places the letters. Returns lines and arcs in one coordinate system together with the size of the whole name. */
  const layouts = new Map();
  Boo.layoutName = (text, { wrap = true } = {}) => {
    const id = `${wrap}${text}`;
    if (layouts.has(id)) return layouts.get(id);
    const rows = (wrap ? breakName(text) : [text]).map((line) => {
      let x = 0, before = null;
      const glyphs = [...line].map((letter) => {
        const shape = glyph(letter);
        if (before) x += 2 * RADIUS + 2.1 - EASE[before.sides[1]] - EASE[shape.sides[0]];
        const at = x;
        x += shape.width; before = shape;
        return { at, shape };
      });
      const heights = glyphs.flatMap(({ shape }) => shape.parts.flatMap(({ kind, n }) => (kind === "l" ? [n[1], n[3]] : [n[1] - n[2], n[1] + n[2]])));
      // Full circles behind an arc may reach further than the arc itself.
      return { glyphs, width: x, top: Math.max(0, Math.min(...heights)), bottom: Math.min(21.5, Math.max(...heights)) };
    });
    const width = Math.max(...rows.map((row) => row.width)), parts = [];
    let y = 0;
    rows.forEach((row, index) => {
      if (index) y += 2 * RADIUS + 2.2;
      for (const { at, shape } of row.glyphs) {
        const left = at + (width - row.width) / 2, down = y - row.top;
        parts.push(shape.parts.map(({ kind, n }) => ({ kind, n: kind === "l" ? [n[0] + left, n[1] + down, n[2] + left, n[3] + down] : [n[0] + left, n[1] + down, n[2], n[3], n[4]] })));
      }
      y += row.bottom - row.top;
    });
    const made = { parts, box: { x: -RADIUS, y: -RADIUS, w: width + 2 * RADIUS, h: y + 2 * RADIUS } };
    if (layouts.size > 300) layouts.clear();
    layouts.set(id, made);
    return made;
  };

  const point = (cx, cy, r, angle) => [cx + r * Math.cos(angle * Math.PI / 180), cy + r * Math.sin(angle * Math.PI / 180)];
  const short = (value) => Number(value.toFixed(2));
  Boo.namePath = (layout) => layout.parts.flat().map(({ kind, n }) => {
    if (kind === "l") return `M${short(n[0])} ${short(n[1])}L${short(n[2])} ${short(n[3] + (n[0] === n[2] && n[1] === n[3] ? 0.01 : 0))}`;
    const [cx, cy, r, from, to] = n, [x, y] = point(cx, cy, r, from);
    if (to - from >= 360) return `M${short(cx - r)} ${short(cy)}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0`;
    const [endX, endY] = point(cx, cy, r, to);
    return `M${short(x)} ${short(y)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${short(endX)} ${short(endY)}`;
  }).join("");
  Boo.LETTER_RADIUS = RADIUS;

  /* ---- the same letters for the 3D engine: distance from every point to the middle line of the nearest letter ---- */
  const REACH = 9, DENSITY = 4.4;
  function distance({ kind, n }, x, y) {
    if (kind === "l") {
      const dx = n[2] - n[0], dy = n[3] - n[1], size = dx * dx + dy * dy, part = size ? Math.min(1, Math.max(0, ((x - n[0]) * dx + (y - n[1]) * dy) / size)) : 0;
      return Math.hypot(x - n[0] - dx * part, y - n[1] - dy * part);
    }
    const [cx, cy, r, from, to] = n;
    if (to - from < 360) {
      const angle = (((Math.atan2(y - cy, x - cx) * 180 / Math.PI - from) % 360) + 360) % 360;
      if (angle > to - from) { const a = point(cx, cy, r, from), b = point(cx, cy, r, to); return Math.min(Math.hypot(x - a[0], y - a[1]), Math.hypot(x - b[0], y - b[1])); }
    }
    return Math.abs(Math.hypot(x - cx, y - cy) - r);
  }
  /** Strokes that meet melt into each other a little, like parts of a balloon. */
  const melt = (a, b) => { const h = Math.max(1.1 - Math.abs(a - b), 0) / 1.1; return Math.min(a, b) - h * h * 1.1 * 0.25; };
  /** Parts that continue each other are one stroke and must not swell where they join. */
  const strokes = (shapes) => {
    const ends = ({ kind, n }) => (kind === "l" ? [[n[0], n[1]], [n[2], n[3]]] : [point(n[0], n[1], n[2], n[3]), point(n[0], n[1], n[2], n[4])]);
    const chains = [];
    for (const shape of shapes) {
      const [start, finish] = ends(shape), last = chains[chains.length - 1];
      if (last && last.ends.some((end) => [start, finish].some((mine) => Math.hypot(end[0] - mine[0], end[1] - mine[1]) < 0.7))) { last.shapes.push(shape); last.ends = [start, finish]; } else chains.push({ shapes: [shape], ends: [start, finish] });
    }
    return chains.map((chain) => chain.shapes);
  };
  const fields = new Map();
  Boo.nameField = (text) => {
    if (fields.has(text)) return fields.get(text);
    const { parts, box: tight } = Boo.layoutName(text), box = { x: tight.x - 2.5, y: tight.y - 2.5, w: tight.w + 5, h: tight.h + 5 }, density = Math.min(DENSITY, 700 / box.w), cols = Math.round(box.w * density), rows = Math.round(box.h * density), data = new Float32Array(cols * rows).fill(REACH);
    for (const shapes of parts) {
      const xs = shapes.flatMap(({ kind, n }) => (kind === "l" ? [n[0], n[2]] : [n[0] - n[2], n[0] + n[2]])), ys = shapes.flatMap(({ kind, n }) => (kind === "l" ? [n[1], n[3]] : [n[1] - n[2], n[1] + n[2]]));
      const chains = strokes(shapes), clamp = (value, high) => Math.min(high, Math.max(0, Math.round(value))), left = clamp((Math.min(...xs) - REACH - box.x) * density, cols), right = clamp((Math.max(...xs) + REACH - box.x) * density, cols), top = clamp((Math.min(...ys) - REACH - box.y) * density, rows), bottom = clamp((Math.max(...ys) + REACH - box.y) * density, rows);
      for (let row = top; row < bottom; row += 1) {
        for (let column = left; column < right; column += 1) {
          const x = box.x + (column + 0.5) / density, y = box.y + (row + 0.5) / density;
          let near = REACH;
          for (const chain of chains) {
            let own = REACH;
            for (const shape of chain) own = Math.min(own, distance(shape, x, y));
            near = melt(near, own);
          }
          const at = row * cols + column;
          if (near < data[at]) data[at] = near;
        }
      }
    }
    const scale = Math.min(2.8 / box.w, 1.6 / box.h);
    for (let index = 0; index < data.length; index += 1) data[index] *= scale;
    const field = { data, cols, rows, halfWidth: box.w * scale / 2, halfHeight: box.h * scale / 2, radius: RADIUS * scale, detail: 0.045 / scale };
    if (fields.size > 60) fields.delete(fields.keys().next().value);
    fields.set(text, field);
    return field;
  };

  /* ---- flat pictures of names ---- */
  // light, middle and dark side of the letters, their edge, how strongly they shine, and what is printed on them
  const PAINT = {
    chalk: ["#ffffff", "#f3f0ff", "#d3cee8", "#a6a1c4", 0.5], gum: ["#ffa3c6", "#ff5f93", "#e63d78", "#a81c52", 0.8], jelly: ["#ffd06a", "#ffa02a", "#ef760c", "#a84a00", 0.8],
    cane: ["#ff7787", "#ff3b50", "#de2440", "#8f0f26", 0.8, "stripes"], dots: ["#ffe67e", "#ffcf2e", "#eab016", "#96690a", 0.7, "dots"], copper: ["#ffd0ab", "#e07f4f", "#a84c24", "#6b2a10", 0.9],
    foil: ["#ffffff", "#d3daec", "#949dbd", "#5c6483", 1], glass: ["#e0f7ff", "#86d9ff", "#46a8e6", "#2174b5", 1], neon: ["#fff0f8", "#ff7cc3", "#ff2f9a", "#c0006a", 0.9], gold: ["#fff3bd", "#ffc940", "#df930f", "#8a5400", 1],
    lava: ["#6b302a", "#3a1c1c", "#ff6a1f", "#260f0f", 0.35, "cracks"], galaxy: ["#c47dff", "#7a2ed8", "#30126e", "#190a42", 0.7, "stars"], holo: ["#ffd3f2", "#b5e4ff", "#c9ffd9", "#8a7fd0", 0.9, "rainbow"], ecto: ["#d6ffee", "#4df2b4", "#14bb84", "#067a56", 0.95],
  };
  const PRINTS = {
    stripes: '<pattern id="p" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-62)"><path d="M0 1.250h5" stroke="#fff" stroke-width="2.500"/></pattern>',
    dots: '<pattern id="p" width="4.200" height="4.200" patternUnits="userSpaceOnUse" patternTransform="rotate(24)"><circle cx="1.300" cy="1.300" r=".85" fill="#7a4dff"/></pattern>',
    cracks: '<pattern id="p" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M0 2l2.500 1 1.500 3M2.500 3 4.500.500 7 1.500M4 6l-2 1M4 6l3-1" fill="none" stroke="#ff7a2a" stroke-width=".6"/></pattern>',
    stars: '<pattern id="p" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="1.500" cy="2" r=".4" fill="#fff"/><circle cx="5.500" cy="1" r=".25" fill="#fff"/><circle cx="4" cy="5.500" r=".5" fill="#ffd6ff"/><circle cx="7" cy="6.500" r=".25" fill="#fff"/></pattern>',
  };
  const pictures = new Map();
  /** A name in one of the finishes as an image address. Drawn at once, without WebGL. */
  Boo.nameImage = (text, look) => {
    const id = `${look}:${text}`;
    if (!pictures.has(id)) {
      const layout = Boo.layoutName(text), { x, y, w, h } = layout.box, path = Boo.namePath(layout), [light, middle, dark, edge, shine, print] = PAINT[look] || PAINT.chalk;
      const slope = print === "rainbow" ? `x1="${short(x)}" y1="${short(y)}" x2="${short(x + 26)}" y2="${short(y + 16)}" spreadMethod="reflect"` : `x1="0" y1="${short(y + 1)}" x2="0" y2="${short(y + h - 1)}"`;
      const stroke = (color, width, move = "", more = "") => `<path d="${path}" stroke="${color}" stroke-width="${width}" ${move ? `transform="translate(${move})"` : ""} ${more}/>`;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${short(x - 2.6)} ${short(y - 2.6)} ${short(w + 5.2)} ${short(h + 5.2)}"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" ${slope}><stop stop-color="${light}"/><stop offset=".45" stop-color="${middle}"/><stop offset="1" stop-color="${dark}"/></linearGradient>${PRINTS[print] || ""}</defs><g fill="none" stroke-linecap="round" stroke-linejoin="round">${stroke(edge, 3.7, "0 .7")}${stroke("url(#g)", 3.5)}${PRINTS[print] ? stroke("url(#p)", 3.4) : ""}${stroke("#fff", 0.65, "-.5 -.95", `stroke-opacity="${shine * 0.8}"`)}</g></svg>`;
      if (pictures.size > 400) pictures.clear();
      pictures.set(id, `data:image/svg+xml,${encodeURIComponent(svg)}`);
    }
    return pictures.get(id);
  };
  /** One-colour lettering that takes the colour of the text around it. `ghost`: only the outline, for names nobody has. */
  let masks = 0;
  Boo.nameLine = (text, { ghost = false, className = "", wrap = true } = {}) => {
    const layout = Boo.layoutName(text, { wrap }), { x, y, w, h } = layout.box, path = Boo.namePath(layout), id = `ghost-${ghost ? masks += 1 : 0}`;
    const line = (color, width, more = "") => `<path d="${path}" stroke="${color}" stroke-width="${width}" ${more}/>`;
    return `<svg class="name-line ${className}" viewBox="${short(x - 0.4)} ${short(y - 0.4)} ${short(w + 0.8)} ${short(h + 0.8)}" role="img" aria-label="${text}" fill="none" stroke-linecap="round" stroke-linejoin="round">${ghost
      ? `<mask id="${id}" maskUnits="userSpaceOnUse" x="${short(x - 1)}" y="${short(y - 1)}" width="${short(w + 2)}" height="${short(h + 2)}">${line("#fff", 3.9)}${line("#000", 2.7)}</mask>${line("currentColor", 3.6, 'opacity=".16"')}<rect x="${short(x - 1)}" y="${short(y - 1)}" width="${short(w + 2)}" height="${short(h + 2)}" fill="currentColor" mask="url(#${id})"/>`
      : line("currentColor", 3.6)}</svg>`;
  };
  /** The name of the market, whose two o's are a pair of eyes. */
  Boo.wordmark = () => {
    const layout = Boo.layoutName("boogment", { wrap: false }), { x, y, w, h } = layout.box, eyes = [1, 2].map((index) => layout.parts[index][0].n);
    return `<svg class="wordmark" viewBox="${short(x)} ${short(y)} ${short(w)} ${short(h)}" role="img" aria-label="Boogment" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${Boo.namePath(layout)}" stroke="currentColor" stroke-width="3.6"/><g class="pupils">${eyes.map(([cx, cy]) => `<circle cx="${short(cx)}" cy="${short(cy)}" r="1.500" fill="currentColor"/>`).join("")}</g></svg>`;
  };

  /* ---- real 3D stills for lists, made on the phone one at a time and kept until the page closes ---- */
  const stills = new Map(), waiting = new Map(), queue = [];
  let painter = null, working = false;
  Boo.nameStill = (text, look) => stills.get(`${look}:${text}`) || null;
  function order(text, look, node) {
    const id = `${look}:${text}`;
    if (painter === false || !window.Gift3D || !PAINT[look]) return;
    if (!waiting.has(id)) { waiting.set(id, new Set()); queue.push({ id, text, look }); }
    waiting.get(id).add(node);
    if (!working) { working = true; setTimeout(work, 60); }
  }
  async function work() {
    while (queue.length && painter !== false) {
      const job = queue.shift(), nodes = [...waiting.get(job.id)].filter((node) => node.isConnected && node.art === job.id);
      if (!nodes.length || document.hidden) { waiting.delete(job.id); continue; }
      try {
        painter = painter || new window.Gift3D.Renderer();
        while (!painter.ready("name", job.look)) await new Promise((done) => setTimeout(done, 50));
        const field = Boo.nameField(job.text), { canvas } = painter;
        canvas.width = 480; canvas.height = Math.round(Math.min(480, Math.max(150, 480 * field.halfHeight / field.halfWidth)));
        painter.draw("name", job.look, { field, aa: 2, time: 1.7, fill: 0.99 });
        const blob = await new Promise((done) => canvas.toBlob(done, "image/webp", 0.92));
        if (blob) stills.set(job.id, URL.createObjectURL(blob));
        for (const node of waiting.get(job.id)) if (node.art === job.id && blob) node.firstChild.src = stills.get(job.id);
      } catch (error) { console.warn(error); painter = false; }
      waiting.delete(job.id);
      await new Promise((done) => setTimeout(done, 40));
    }
    working = false;
  }
  /* <boo-name text="moon" look="gold"></boo-name>: put it anywhere, it draws itself. */
  if (window.customElements && window.HTMLElement) {
    window.customElements.define("boo-name", class extends window.HTMLElement {
      static get observedAttributes() { return ["text", "look"]; }
      connectedCallback() { this.show(); }
      attributeChangedCallback() { if (this.isConnected) this.show(); }
      show() {
        const text = this.getAttribute("text"), look = this.getAttribute("look"), id = `${look}:${text}`;
        if (!text || !look || this.art === id) return;
        this.art = id;
        if (!this.firstChild) { const image = document.createElement("img"); image.draggable = false; this.append(image); }
        this.firstChild.alt = `@${text}`;
        this.firstChild.src = Boo.nameStill(text, look) || Boo.nameImage(text, look);
        if (!stills.has(id)) order(text, look, this);
      }
    });
  }
})(window.Boo = window.Boo || {});
