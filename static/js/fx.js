/* Sounds (synthesised, no files), vibration and confetti. */
(function (Boo) {
  "use strict";
  let audio;
  const context = () => {
    if (!Boo.prefs.get("sounds", true)) return null;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      return audio;
    } catch { return null; }
  };
  function tone(frequency, { at = 0, length = 0.12, type = "sine", volume = 0.12, slide = 0 } = {}) {
    const ctx = context();
    if (!ctx) return;
    const start = ctx.currentTime + at, oscillator = ctx.createOscillator(), gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (slide) oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, frequency + slide), start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + length + 0.03);
  }
  function noise({ at = 0, length = 0.4, volume = 0.10, from = 400, to = 4000 } = {}) {
    const ctx = context();
    if (!ctx) return;
    const start = ctx.currentTime + at, buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = buffer;
    filter.type = "bandpass"; filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + length * 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(start);
  }
  const chord = (notes, step, options) => notes.forEach((note, index) => tone(note, { at: index * step, ...options }));

  Boo.sound = {
    unlock: () => { context(); },
    sent: () => tone(620, { length: 0.09, volume: 0.05, slide: 260 }),
    message: () => { tone(740, { length: 0.10, volume: 0.07 }); tone(988, { at: 0.08, length: 0.16, volume: 0.07 }); },
    tick: (pitch = 1) => tone(1500 * pitch, { length: 0.025, type: "square", volume: 0.022 }),
    pop: () => tone(420, { length: 0.10, volume: 0.09, slide: 420 }),
    charge: (seconds = 0.9) => { tone(110, { length: seconds, type: "sawtooth", volume: 0.035, slide: 700 }); noise({ length: seconds, volume: 0.045, from: 300, to: 5200 }); },
    success: () => { chord([523, 659, 784, 1047], 0.075, { length: 0.30, type: "triangle", volume: 0.11 }); noise({ length: 0.5, volume: 0.05, from: 5000, to: 9000 }); },
    jackpot: () => { chord([523, 659, 784, 1047, 1319, 1568, 2093], 0.085, { length: 0.50, type: "triangle", volume: 0.12 }); chord([262, 392, 523], 0.17, { length: 0.9, volume: 0.09 }); noise({ length: 1.1, volume: 0.06, from: 3000, to: 10000 }); },
    fail: () => { tone(300, { length: 0.32, type: "triangle", volume: 0.12, slide: -190 }); tone(210, { at: 0.13, length: 0.45, type: "triangle", volume: 0.11, slide: -140 }); },
    boil: () => noise({ length: 1.5, volume: 0.07, from: 180, to: 900 }),
    // the city and the games
    hop: (pitch = 1) => tone(290 * pitch, { length: 0.15, volume: 0.07, slide: 330 }),
    land: () => { noise({ length: 0.12, volume: 0.06, from: 500, to: 160 }); tone(120, { length: 0.10, volume: 0.08, slide: -60 }); },
    boing: () => { tone(170, { length: 0.34, type: "triangle", volume: 0.13, slide: 560 }); tone(340, { at: 0.03, length: 0.26, volume: 0.05, slide: 700 }); },
    coin: (step = 0) => { const note = 988 * 2 ** (Math.min(step, 12) / 12); tone(note, { length: 0.07, type: "square", volume: 0.026 }); tone(note * 1.335, { at: 0.06, length: 0.22, type: "square", volume: 0.026 }); },
    honk: (loud = 1) => { if (loud) for (const at of [0, 0.16]) { tone(392, { at, length: 0.11, type: "square", volume: 0.022 * loud }); tone(494, { at, length: 0.11, type: "square", volume: 0.022 * loud }); } },
    whoosh: () => noise({ length: 0.45, volume: 0.09, from: 500, to: 3800 }),
    swish: () => noise({ length: 0.16, volume: 0.05, from: 1400, to: 3600 }),
    boom: (far = 30) => { const loud = Boo.clamp(1 - far / 170, 0.12, 1); noise({ length: 0.5, volume: 0.16 * loud, from: 240, to: 60 }); noise({ at: 0.10, length: 0.9, volume: 0.05 * loud, from: 5200, to: 2600 }); },
    shutter: () => { noise({ length: 0.05, volume: 0.10, from: 3000, to: 5000 }); noise({ at: 0.09, length: 0.06, volume: 0.08, from: 2400, to: 1500 }); },
    drop: () => tone(520, { length: 0.10, volume: 0.05, slide: -260 }),
    merge: (level = 0) => { const note = 262 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][Math.min(level, 10)] / 12); tone(note, { length: 0.16, type: "triangle", volume: 0.12, slide: note * 0.5 }); tone(note * 2, { at: 0.05, length: 0.20, volume: 0.06 }); },
    stack: (row = 0) => { const note = 330 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28][Math.min(row, 12)] / 12); tone(note, { length: 0.28, type: "triangle", volume: 0.12 }); tone(note * 1.5, { at: 0.04, length: 0.24, volume: 0.06 }); },
    thud: () => { tone(150, { length: 0.13, type: "triangle", volume: 0.13, slide: -70 }); noise({ length: 0.07, volume: 0.05, from: 900, to: 300 }); },
    crash: () => { noise({ length: 0.42, volume: 0.17, from: 1600, to: 130 }); tone(170, { length: 0.4, type: "sawtooth", volume: 0.07, slide: -110 }); },
    power: () => chord([523, 784, 1047, 1568], 0.05, { length: 0.16, type: "square", volume: 0.03 }),
    tock: (last) => tone(last ? 1175 : 784, { length: last ? 0.35 : 0.10, type: "triangle", volume: 0.10 }),
  };

  /* ---- quiet music, played note by note, so there are no files to load ---- */
  const SONGS = {
    // seconds per half beat, chords as MIDI notes, how busy the tune and the drums are
    city: { step: 0.365, chords: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59], [53, 57, 60, 64], [55, 59, 62, 65], [57, 60, 64, 67], [52, 56, 59, 62]], tune: 0.42, drums: 0.7, pad: 1 },
    calm: { step: 0.31, chords: [[48, 52, 55, 59], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]], tune: 0.55, drums: 0.35, pad: 0.8 },
    run: { step: 0.215, chords: [[45, 52, 57, 60], [45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59], [45, 52, 57, 60], [48, 55, 60, 64], [41, 48, 53, 57], [40, 47, 52, 56]], tune: 0.6, drums: 1.3, pad: 0.5, drive: true },
    tower: { step: 0.27, chords: [[50, 57, 62, 65], [46, 53, 58, 62], [53, 60, 65, 69], [48, 55, 60, 64]], tune: 0.5, drums: 0.8, pad: 0.8 },
  };
  const pitch = (note) => 440 * 2 ** ((note - 69) / 12);
  const music = { timer: 0, song: null, out: null };
  function musicOut(ctx) {
    if (music.out?.context === ctx) return music.out;
    const out = ctx.createGain(), soft = ctx.createBiquadFilter(), echo = ctx.createDelay(1), back = ctx.createGain(), send = ctx.createGain();
    soft.type = "lowpass"; soft.frequency.value = 3400; echo.delayTime.value = 0.42; back.gain.value = 0.34; send.gain.value = 0.35;
    out.connect(soft).connect(ctx.destination); send.connect(echo).connect(back).connect(echo); echo.connect(soft);
    music.out = { context: ctx, dry: out, wet: send };
    return music.out;
  }
  function play(note, start, length, { type = "triangle", volume = 0.03, wet = false, attack = 0.02 } = {}) {
    const ctx = audio, out = musicOut(ctx), oscillator = ctx.createOscillator(), gain = ctx.createGain();
    oscillator.type = type; oscillator.frequency.value = pitch(note);
    gain.gain.setValueAtTime(0.0001, start); gain.gain.linearRampToValueAtTime(volume, start + attack); gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain); gain.connect(out.dry); if (wet) gain.connect(out.wet);
    oscillator.start(start); oscillator.stop(start + length + 0.05);
  }
  let hiss = null;
  function drum(kind, start, volume) {
    const ctx = audio, out = musicOut(ctx), gain = ctx.createGain();
    if (kind === "kick") { const o = ctx.createOscillator(); o.frequency.setValueAtTime(120, start); o.frequency.exponentialRampToValueAtTime(42, start + 0.14); gain.gain.setValueAtTime(volume, start); gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22); o.connect(gain).connect(out.dry); o.start(start); o.stop(start + 0.25); return; }
    if (hiss?.sampleRate !== ctx.sampleRate) { hiss = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate); const data = hiss.getChannelData(0); for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1; }
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), length = kind === "snare" ? 0.16 : 0.05;
    source.buffer = hiss; filter.type = kind === "snare" ? "bandpass" : "highpass"; filter.frequency.value = kind === "snare" ? 1900 : 7000;
    gain.gain.setValueAtTime(volume, start); gain.gain.exponentialRampToValueAtTime(0.0001, start + length); source.connect(filter).connect(gain).connect(ctx.destination); source.start(start); source.stop(start + length + 0.02);
  }
  Boo.music = {
    play(id) {
      if (music.song === id) return;
      Boo.music.stop();
      if (!Boo.prefs.get("music", true)) return;
      music.song = id;
      const song = SONGS[id];
      let step = 0, next = 0, last = 72;
      const work = () => {
        if (document.hidden || !context() || audio.state !== "running") { next = 0; return; }
        if (next < audio.currentTime) next = audio.currentTime + 0.08;
        while (next < audio.currentTime + 0.7) {
          const chord = song.chords[Math.floor(step / 8) % song.chords.length], at = step % 8, swing = at % 2 && !song.drive ? song.step * 0.14 : 0, start = next + swing;
          if (!at) for (const note of chord) play(note + 12, start, song.step * 8.4, { type: "sine", volume: 0.017 * song.pad, attack: 0.35, wet: true });
          if (song.drive ? at % 2 === 0 || at === 3 : [0, 3, 6].includes(at)) play(chord[0] - 12 + (song.drive && at === 6 ? 12 : 0), start, song.step * 1.7, { type: "triangle", volume: 0.075 });
          if (at === 0 || at === 4 || (song.drive && at === 7 && step % 16 > 8)) drum("kick", start, 0.13 * song.drums); if (at === 4 && song.drums > 0.6) drum("snare", start, 0.028 * song.drums); if (at % 2 || song.drive) drum("hat", start, 0.011 * song.drums);
          if (Math.random() < song.tune * (at % 2 ? 0.55 : 1) && step % 64 < 56) { // a tune that wanders over the notes of the chord
            const notes = chord.flatMap((note) => [note + 12, note + 24]).concat(chord[0] + 26), near = notes.filter((note) => Math.abs(note - last) <= 7 && note !== last); last = near[Math.floor(Math.random() * near.length)] ?? notes[4];
            play(last, start, song.step * (Math.random() < 0.3 ? 3 : 1.6), { type: song.drive ? "square" : "triangle", volume: song.drive ? 0.011 : 0.032, wet: true });
          }
          step += 1; next += song.step;
        }
      };
      work(); music.timer = setInterval(work, 220);
    },
    stop() { clearInterval(music.timer); music.song = null; },
  };
  Boo.buzz = (pattern) => { if (Boo.prefs.get("haptics", true) && navigator.vibrate) { try { navigator.vibrate(pattern); } catch { /* not allowed */ } } };

  Boo.confetti = (host, colors, count = 130) => {
    if (Boo.calm()) return;
    const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d"), box = host.getBoundingClientRect();
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.className = "confetti";
    canvas.width = box.width * ratio; canvas.height = box.height * ratio;
    host.append(canvas);
    const bits = Array.from({ length: count }, () => {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.5, speed = 6 + Math.random() * 13;
      return {
        x: box.width / 2, y: box.height * 0.42, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, turn: Math.random() * 6, spin: (Math.random() - 0.5) * 0.35,
        w: 5 + Math.random() * 6, h: 4 + Math.random() * 9, color: colors[Math.floor(Math.random() * colors.length)], round: Math.random() < 0.3,
      };
    });
    let frame = 0;
    const draw = () => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, box.width, box.height);
      for (const bit of bits) {
        bit.vx *= 0.985; bit.vy = bit.vy * 0.985 + 0.30; bit.x += bit.vx; bit.y += bit.vy; bit.turn += bit.spin;
        ctx.save();
        ctx.translate(bit.x, bit.y); ctx.rotate(bit.turn); ctx.scale(1, Math.abs(Math.cos(bit.turn * 1.7)) * 0.8 + 0.2);
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, frame - 90) / 50);
        ctx.fillStyle = bit.color;
        if (bit.round) { ctx.beginPath(); ctx.arc(0, 0, bit.w / 2, 0, 7); ctx.fill(); } else ctx.fillRect(-bit.w / 2, -bit.h / 2, bit.w, bit.h);
        ctx.restore();
      }
      frame += 1;
      if (frame < 140 && canvas.isConnected) requestAnimationFrame(draw); else canvas.remove();
    };
    requestAnimationFrame(draw);
  };

  /** Animate a number from one value to another. */
  Boo.countTo = (element, from, to, format = Boo.number, time = 600) => {
    if (Boo.calm() || from === to) { element.textContent = format(to); return; }
    const started = performance.now();
    const step = (now) => {
      const part = Math.min(1, (now - started) / time);
      element.textContent = format(from + (to - from) * (1 - (1 - part) ** 3));
      if (part < 1 && element.isConnected) requestAnimationFrame(step); else element.textContent = format(to);
    };
    requestAnimationFrame(step);
  };
})(window.Boo = window.Boo || {});
