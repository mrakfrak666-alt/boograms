/* Chat wallpaper: four soft colour spots that drift a step with every sent message, under a doodle pattern. */
(function (Boo) {
  "use strict";
  Boo.WALLPAPERS = {
    meadow: { light: ["#d9e6bd", "#86c2a6", "#e6e3a0", "#a1cfb2"], dark: ["#2f9c86", "#5a6cf0", "#8a5cf0", "#2c8fd6"] },
    sky: { light: ["#bfe0f7", "#8db9ee", "#d6e9fb", "#a9c9f4"], dark: ["#2f7bff", "#38c6ff", "#5a5cf0", "#2fd6c0"] },
    peach: { light: ["#ffd9bf", "#f7a9a0", "#ffe6b8", "#f5b8c0"], dark: ["#ff8a4a", "#ff5a7a", "#ffb84a", "#d05cf0"] },
    lilac: { light: ["#dccdf7", "#b0a6f0", "#f3cfe6", "#c3bdf7"], dark: ["#8a5cff", "#d05cf0", "#5a6cff", "#ff6ab8"] },
    rose: { light: ["#f9cfdc", "#eaa0bd", "#fde0d6", "#f3b6cf"], dark: ["#ff5a92", "#ff8a6a", "#c05cf0", "#ff4a6a"] },
    mono: { light: ["#e3e6ea", "#cfd5dc", "#eceff2", "#d8dde3"], dark: ["#6b7685", "#4f5968", "#7d8899", "#5b6675"] },
  };
  const SIZE = 48;
  const parse = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };

  /** Seamless tile of small line drawings: the same symbols that live on gift backdrops. */
  function tile() {
    const cell = 58, columns = 8, side = cell * columns, names = Object.keys(Boo.SYMBOLS);
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    let previous = [], shapes = "";
    for (let row = 0; row < columns; row += 1) {
      const line = [];
      for (let column = 0; column < columns; column += 1) {
        let name;
        do name = names[Math.floor(random() * names.length)]; while (name === line[column - 1] || name === previous[column]);
        line.push(name);
        const scale = 0.95 + random() * 0.55, turn = Math.round(random() * 70 - 35);
        const x = column * cell + (row % 2 ? cell / 2 : 0) + random() * 12, y = row * cell + 14 + random() * 12;
        for (const wrap of x > side - 34 ? [0, -side] : [0]) {
          shapes += `<path d="${Boo.SYMBOLS[name].d}" transform="translate(${(x + wrap).toFixed(1)} ${y.toFixed(1)}) rotate(${turn} 12 12) scale(${scale.toFixed(2)})"/>`;
        }
      }
      previous = line;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"><g fill="none" stroke="#000" stroke-width="1.15" stroke-linejoin="round" stroke-linecap="round">${shapes}</g></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  class Wallpaper {
    constructor(host) {
      host.innerHTML = '<canvas width="48" height="48"></canvas><i></i>';
      this.host = host;
      this.canvas = host.firstChild;
      this.ctx = this.canvas.getContext("2d");
      this.phase = 0;
      Wallpaper.tile = Wallpaper.tile || tile();
      host.style.setProperty("--doodles", Wallpaper.tile);
    }
    paint(phase = this.phase) {
      const set = Boo.WALLPAPERS[Boo.prefs.get("wallpaper", "meadow")] || Boo.WALLPAPERS.meadow;
      const colors = set[Boo.isDark() ? "dark" : "light"].map(parse), image = this.ctx.createImageData(SIZE, SIZE);
      const spots = colors.map((_, index) => {
        const angle = index * Math.PI / 2 + phase * Math.PI / 4 + 0.5;
        return [0.5 + 0.44 * Math.cos(angle), 0.5 + 0.44 * Math.sin(angle)];
      });
      for (let y = 0; y < SIZE; y += 1) {
        for (let x = 0; x < SIZE; x += 1) {
          const dx = x / SIZE - 0.5, dy = y / SIZE - 0.5, twist = (dx * dx + dy * dy) * 1.6, c = Math.cos(twist), s = Math.sin(twist);
          const px = 0.5 + dx * c - dy * s, py = 0.5 + dx * s + dy * c;
          let r = 0, g = 0, b = 0, total = 0;
          for (let i = 0; i < 4; i += 1) {
            const weight = Math.max(0, 0.95 - Math.hypot(px - spots[i][0], py - spots[i][1])) ** 4;
            r += weight * colors[i][0]; g += weight * colors[i][1]; b += weight * colors[i][2]; total += weight;
          }
          const at = (y * SIZE + x) * 4;
          image.data[at] = r / total; image.data[at + 1] = g / total; image.data[at + 2] = b / total; image.data[at + 3] = 255;
        }
      }
      this.ctx.putImageData(image, 0, 0);
    }
    /** Drift to the next arrangement. */
    step() {
      const from = this.phase, to = from + 1, started = performance.now();
      this.phase = to;
      if (Boo.calm()) { this.paint(to); return; }
      cancelAnimationFrame(this.request);
      const frame = (now) => {
        const part = Math.min(1, (now - started) / 650), eased = 1 - (1 - part) ** 3;
        this.paint(from + (to - from) * eased);
        if (part < 1) this.request = requestAnimationFrame(frame);
      };
      this.request = requestAnimationFrame(frame);
    }
  }
  Boo.Wallpaper = Wallpaper;

  /* ---- theme ---- */
  Boo.ACCENTS = { blue: "#2f8ff0", violet: "#7a5cf5", green: "#23a86b", orange: "#f0802f", pink: "#ec4f8b", cyan: "#12a5c4" };
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  Boo.isDark = () => { const theme = Boo.prefs.get("theme", "auto"); return theme === "dark" || (theme === "auto" && system.matches); };
  Boo.applyTheme = () => {
    const root = document.documentElement, dark = Boo.isDark();
    root.dataset.theme = dark ? "dark" : "light";
    root.style.setProperty("--accent", Boo.ACCENTS[Boo.prefs.get("accent", "blue")] || Boo.ACCENTS.blue);
    root.style.setProperty("--text-size", `${Boo.prefs.get("textSize", 16)}px`);
    Boo.$('meta[name="theme-color"]')?.setAttribute("content", dark ? "#10151b" : "#ffffff");
    Boo.emit("theme");
  };
  system.addEventListener?.("change", () => Boo.applyTheme());
})(window.Boo = window.Boo || {});
