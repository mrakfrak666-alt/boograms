/* Boogram gifts: live 3D models. Every gift is a small signed-distance scene drawn by a fragment shader,
   so it can be turned with a finger. The still pictures in static/gifts are rendered from this same file.
   Generated: edit the scenes and palettes in tools/gift3d and run tools/gift3d/build.py. */
(function (root) {
  "use strict";
  const GLSL = /*__GLSL__*/{};
  const KIND = { std: 0, glass: 1, plush: 2, emit: 3 };
  const PAT = { none: 0, stripes: 1, dots: 2, marble: 3, galaxy: 4, holo: 5, lava: 6, camo: 7, fade: 8, checker: 9, swirl: 10, code: 11, wood: 12, glitter: 13, knit: 14, toast: 15, stars: 16, pixel: 17 };

  function rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.pow(v / 255, 2.2);
    return [f(n >> 16 & 255), f(n >> 8 & 255), f(n & 255)];
  }
  // material shorthand: [preset, colorA, colorB, overrides]
  const PRESET = {
    plush: { kind: "plush", gloss: 0.08, sss: 0.75, bump: 0.42 },
    matte: { gloss: 0.22, sss: 0.35 },
    plastic: { gloss: 0.72, sss: 0.22 },
    candy: { gloss: 0.86, sss: 0.55 },
    ceramic: { gloss: 0.90, sss: 0.10 },
    metal: { gloss: 0.84, metal: 1 },
    satin: { gloss: 0.58, metal: 1 },
    chrome: { gloss: 0.98, metal: 1 },
    jelly: { gloss: 0.92, sss: 1.0 },
    glass: { kind: "glass", x: 1.55, scale: 0.8 },
    gem: { kind: "glass", x: 1.9, scale: 0.75, irid: 0.5 },
    emit: { kind: "emit", glow: 1.2 },
    holo: { gloss: 0.9, metal: 0.55, pat: "holo", scale: 2.2, irid: 0.55 },
    pearl: { gloss: 0.88, irid: 0.42, sss: 0.4 },
    eye: { gloss: 0.96 },
    wood: { gloss: 0.35, pat: "wood", scale: 2.4 },
    std: {},
  };
  function material(spec) {
    const [preset, a, b, over] = [spec[0], spec[1], spec[2] || spec[1], spec[3] || {}];
    const m = Object.assign({ kind: "std", pat: "none", gloss: 0.5, metal: 0, glow: 0, sss: 0, scale: 1, irid: 0, bump: 0, x: 0 }, PRESET[preset], over);
    return [...rgb(a), KIND[m.kind], ...rgb(b), PAT[m.pat], m.gloss, m.metal, m.glow, m.sss, m.scale, m.irid, m.bump, m.x];
  }

  /*__MODELS__*/

  const VERT = "#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}";

  const usesCrystal = (model) => model.mats.some((spec) => spec && (spec[0] === "glass" || spec[0] === "gem"));

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas || document.createElement("canvas");
      const gl = this.canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
      if (!gl) throw new Error("webgl2");
      this.gl = gl;
      this.programs = {};
      this.parallel = gl.getExtension("KHR_parallel_shader_compile");
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.disable(gl.BLEND);
    }
    source(type, crystal) {
      const scene = GLSL.scenes[type];
      const defines = (scene.match(/^#define .*$/gm) || []).concat(crystal ? ["#define CRYSTAL"] : []).join("\n");
      const body = scene.replace(/^#define .*$/gm, "");
      return GLSL.common.replace("#define PI", defines + "\n#define PI") + "\n" + GLSL.shade + "\n" + GLSL.main.replace("/*SCENE*/", "").replace(/#ifndef BOUND/, body + "\n#ifndef BOUND");
    }
    /* Compiles in the background where the browser allows it. Returns null until the shader is ready. */
    program(type, crystal, wait) {
      const gl = this.gl, key = type + (crystal ? "+" : "");
      let entry = this.programs[key];
      if (!entry) {
        const make = (kind, source) => { const shader = gl.createShader(kind); gl.shaderSource(shader, source); gl.compileShader(shader); return shader; };
        const program = gl.createProgram(), fragment = make(gl.FRAGMENT_SHADER, this.source(type, crystal));
        gl.attachShader(program, make(gl.VERTEX_SHADER, VERT));
        gl.attachShader(program, fragment);
        gl.bindAttribLocation(program, 0, "p");
        gl.linkProgram(program);
        entry = this.programs[key] = { program, fragment, u: null };
      }
      if (entry.u) return entry;
      if (!wait && this.parallel && !gl.getProgramParameter(entry.program, this.parallel.COMPLETION_STATUS_KHR)) return null;
      if (!gl.getProgramParameter(entry.program, gl.LINK_STATUS)) throw new Error(type + ": " + (gl.getShaderInfoLog(entry.fragment) || gl.getProgramInfoLog(entry.program) || "context lost"));
      entry.u = {};
      for (const name of ["uRes", "uTime", "uRot", "uZoom", "uShift", "uAA", "uMat", "uShape", "uGlowK", "uText", "uTextBox"]) entry.u[name] = gl.getUniformLocation(entry.program, name);
      return entry;
    }
    /* Letters come as a map of distances (see static/js/letters.js). The last few names stay on the card. */
    letters(field) {
      const gl = this.gl;
      this.fields = this.fields || new Map();
      let texture = this.fields.get(field);
      if (!texture) {
        if (this.fields.size > 11) { const [oldest, old] = this.fields.entries().next().value; gl.deleteTexture(old); this.fields.delete(oldest); }
        texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, field.cols, field.rows, 0, gl.RED, gl.FLOAT, field.data);
        for (const [name, value] of [["WRAP_S", "CLAMP_TO_EDGE"], ["WRAP_T", "CLAMP_TO_EDGE"], ["MIN_FILTER", "LINEAR"], ["MAG_FILTER", "LINEAR"]]) gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + name], gl[value]);
        this.fields.set(field, texture);
      }
      gl.bindTexture(gl.TEXTURE_2D, texture);
    }
    model(type, modelId) {
      const look = MODELS[type];
      return look.models[modelId] || Object.values(look.models)[0];
    }
    ready(type, modelId) {
      return Boolean(this.program(type, usesCrystal(this.model(type, modelId)), false));
    }
    draw(type, modelId, options) {
      const gl = this.gl;
      const o = options || {};
      const look = MODELS[type], model = this.model(type, modelId);
      const { program, u } = this.program(type, usesCrystal(model), true);
      const width = o.width || this.canvas.width, height = o.height || this.canvas.height; // o.width: drawing into a texture
      const mats = new Float32Array(7 * 16);
      model.mats.concat(look.mats || []).slice(0, 7).forEach((spec, index) => spec && mats.set(material(spec), index * 16));
      const text = type === "name" ? o.field : null;
      let zoom = (look.zoom || 1) * (o.zoom || 1);
      if (text) { // patterns keep their size next to the letters, and the whole name fits the picture
        for (let index = 0; index < 7; index += 1) mats[index * 16 + 12] *= text.detail;
        const view = 5.2 / 3.55, tall = Math.min(width, height);
        zoom *= Math.min(view * width / tall / text.halfWidth, view * height / tall / (text.halfHeight + text.radius * 0.4)) * (o.fill || 0.92);
      }
      const shape = new Float32Array(10);
      shape.set((o.shape || model.shape || []).slice(0, 10));
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);
      gl.uniform2f(u.uRes, width, height);
      gl.uniform1f(u.uTime, o.time === undefined ? 1.7 : o.time);
      gl.uniform2f(u.uRot, (look.yaw || 0) + (o.yaw || 0), (look.pitch === undefined ? 0.16 : look.pitch) + (o.pitch || 0));
      gl.uniform1f(u.uZoom, zoom);
      if (text) { this.letters(text); gl.uniform1i(u.uText, 0); gl.uniform4f(u.uTextBox, text.halfWidth, text.halfHeight, text.radius, 0); }
      gl.uniform2f(u.uShift, (look.shift || [0, 0])[0], (look.shift || [0, 0])[1]);
      gl.uniform1i(u.uAA, o.aa || 1);
      gl.uniform4fv(u.uMat, mats);
      gl.uniform1fv(u.uShape, shape);
      gl.uniform1f(u.uGlowK, o.glow || 0);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
  root.Gift3D = { Renderer, MODELS, GLSL };
})(typeof window !== "undefined" ? window : globalThis);
