/* A small QR code maker (byte mode, medium error correction, up to 213 bytes) for "receive" cards. */
(function (Boo) {
  "use strict";
  const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5]; // per version, level M
  const rawBits = (version) => {
    let bits = (16 * version + 128) * version + 64;
    if (version > 1) { const count = Math.floor(version / 7) + 2; bits -= (25 * count - 10) * count - 55; if (version > 6) bits -= 36; }
    return bits;
  };
  const multiply = (a, b) => { let product = 0; for (let bit = 7; bit >= 0; bit -= 1) { product = (product << 1) ^ ((product >>> 7) * 0x11d); product ^= ((b >>> bit) & 1) * a; } return product; };
  function divisor(degree) {
    const result = Array(degree - 1).fill(0).concat(1);
    let root = 1;
    for (let i = 0; i < degree; i += 1) { for (let j = 0; j < degree; j += 1) result[j] = multiply(result[j], root) ^ (result[j + 1] || 0); root = multiply(root, 2); }
    return result;
  }
  function remainder(data, by) {
    const result = by.map(() => 0);
    for (const byte of data) { const factor = byte ^ result.shift(); result.push(0); by.forEach((value, index) => { result[index] ^= multiply(value, factor); }); }
    return result;
  }

  /** Returns rows of true (dark) and false. */
  Boo.qr = (text) => {
    const bytes = [...new TextEncoder().encode(text)];
    let version = 1;
    const room = (number) => Math.floor(rawBits(number) / 8) - ECC[number] * BLOCKS[number];
    while (version < 11 && 4 + (version > 9 ? 16 : 8) + bytes.length * 8 > room(version) * 8) version += 1;
    if (version > 10) throw new RangeError("Too long for a QR code");

    // Data with padding, split into blocks, each followed by its own error correction.
    const bits = [], push = (value, length) => { for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1); };
    push(4, 4); push(bytes.length, version > 9 ? 16 : 8);
    for (const byte of bytes) push(byte, 8);
    const capacity = room(version) * 8;
    push(0, Math.min(4, capacity - bits.length)); push(0, (8 - bits.length % 8) % 8);
    for (let pad = 0xec; bits.length < capacity; pad ^= 0xfd) push(pad, 8);
    const words = Array.from({ length: bits.length / 8 }, (_, index) => parseInt(bits.slice(index * 8, index * 8 + 8).join(""), 2));
    const count = BLOCKS[version], ecc = ECC[version], total = Math.floor(rawBits(version) / 8), short = count - total % count, length = Math.floor(total / count), by = divisor(ecc), blocks = [];
    for (let i = 0, at = 0; i < count; i += 1) {
      const data = words.slice(at, at + length - ecc + (i < short ? 0 : 1)); at += data.length;
      const check = remainder(data, by);
      if (i < short) data.push(null);
      blocks.push([...data, ...check]);
    }
    const stream = [];
    for (let i = 0; i < blocks[0].length; i += 1) for (const block of blocks) if (block[i] !== null) stream.push(block[i]);

    // Fixed patterns.
    const size = version * 4 + 17, dark = Array.from({ length: size }, () => Array(size).fill(false)), fixed = Array.from({ length: size }, () => Array(size).fill(false));
    const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < size && y < size) { dark[y][x] = on; fixed[y][x] = true; } };
    for (let i = 0; i < size; i += 1) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy += 1) for (let dx = -4; dx <= 4; dx += 1) { const ring = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, ring !== 2 && ring !== 4); }
    const steps = version > 1 ? Math.floor(version / 7) + 2 : 0, gap = steps > 1 ? Math.ceil((version * 4 + 4) / (steps * 2 - 2)) * 2 : 0;
    const spots = steps ? [6, ...Array.from({ length: steps - 1 }, (_, index) => size - 7 - (steps - 2 - index) * gap)] : [];
    spots.forEach((x, i) => spots.forEach((y, j) => { if ((i === 0 && j === 0) || (i === 0 && j === steps - 1) || (i === steps - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
    const format = (mask) => {
      let rest = mask;
      for (let i = 0; i < 10; i += 1) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
      const code = ((mask << 10) | rest) ^ 0x5412, bit = (i) => ((code >>> i) & 1) === 1; // level M is 0
      for (let i = 0; i <= 5; i += 1) set(8, i, bit(i));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (let i = 9; i < 15; i += 1) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i += 1) set(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i += 1) set(8, size - 15 + i, bit(i));
      set(8, size - 8, true);
    };
    format(0);
    if (version > 6) {
      let rest = version;
      for (let i = 0; i < 12; i += 1) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
      const code = (version << 12) | rest;
      for (let i = 0; i < 18; i += 1) { const on = ((code >>> i) & 1) === 1, a = size - 11 + i % 3, b = Math.floor(i / 3); set(a, b, on); set(b, a, on); }
    }
    // Data zigzags upwards and downwards in pairs of columns.
    let at = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let step = 0; step < size; step += 1) for (let side = 0; side < 2; side += 1) {
        const x = right - side, y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
        if (!fixed[y][x] && at < stream.length * 8) { dark[y][x] = ((stream[at >>> 3] >>> (7 - (at & 7))) & 1) === 1; at += 1; }
      }
    }
    // The mask with the fewest long runs, solid squares and look-alikes of the corner pattern wins.
    const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
    const flip = (mask) => { for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) if (!fixed[y][x] && MASKS[mask](x, y) === 0) dark[y][x] = !dark[y][x]; };
    const penalty = () => {
      let score = 0, black = 0;
      for (const line of [...dark, ...dark.map((_, x) => dark.map((row) => row[x]))]) {
        const row = line.map(Number).join("");
        for (const run of row.match(/0{5,}|1{5,}/g) || []) score += run.length - 2;
        for (const look of ["10111010000", "00001011101"]) for (let from = row.indexOf(look); from >= 0; from = row.indexOf(look, from + 1)) score += 40;
      }
      for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) { black += dark[y][x]; if (x && y && dark[y][x] === dark[y - 1][x] && dark[y][x] === dark[y][x - 1] && dark[y][x] === dark[y - 1][x - 1]) score += 3; }
      return score + Math.floor(Math.abs(black * 20 - size * size * 10) / (size * size)) * 10;
    };
    let best = 0, lowest = Infinity;
    for (let mask = 0; mask < 8; mask += 1) { flip(mask); format(mask); const score = penalty(); if (score < lowest) { lowest = score; best = mask; } flip(mask); }
    flip(best); format(best);
    return dark;
  };

  /** Soft corners and a ghost in the middle. */
  Boo.qrSvg = (text) => {
    const rows = Boo.qr(text), size = rows.length, middle = size / 2, hole = size > 24 ? 3.6 : 2.7;
    const corner = (x, y) => (x < 7 || x > size - 8) && y < 7 ? true : x < 7 && y > size - 8, dots = [];
    rows.forEach((row, y) => row.forEach((on, x) => { if (on && !corner(x, y) && Math.hypot(x + 0.5 - middle, y + 0.5 - middle) > hole) {
      // Neighbours melt together, free corners are round: easier to read for cameras than separate dots.
      const at = (dx, dy) => rows[y + dy]?.[x + dx], r = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([dx, dy]) => (at(dx, 0) || at(0, dy) ? 0 : 0.5));
      dots.push(`M${x + r[0]} ${y}h${1 - r[0] - r[1]}a${r[1]} ${r[1]} 0 0 1 ${r[1]} ${r[1]}v${1 - r[1] - r[2]}a${r[2]} ${r[2]} 0 0 1 ${-r[2]} ${r[2]}h${r[2] + r[3] - 1}a${r[3]} ${r[3]} 0 0 1 ${-r[3]} ${-r[3]}v${r[3] + r[0] - 1}a${r[0]} ${r[0]} 0 0 1 ${r[0]} ${-r[0]}z`);
    } }));
    const eye = (x, y) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx=".200" fill="none" stroke="currentColor"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx=".4"/>`;
    return `<svg class="qr" viewBox="0 0 ${size} ${size}" fill="currentColor" role="img" aria-label="QR"><path d="${dots.join("")}"/>${eye(0, 0)}${eye(size - 7, 0)}${eye(0, size - 7)}<g transform="translate(${middle - hole + 0.6} ${middle - hole + 0.6}) scale(${(2 * hole - 1.2) / 24})">${Boo.symbolShape("ghost", "currentColor")}</g></svg>`;
  };
})(window.Boo = window.Boo || {});
