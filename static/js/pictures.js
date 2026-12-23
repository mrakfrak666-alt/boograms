/* Pictures inside a 3D scene (see engine.js): gifts, stickers, collectible usernames and name plates.
   Gifts turn live where the phone allows it, everything else is a still. */
(function (Boo) {
  "use strict";
  const { sin, min } = Math;

  class Pictures {
    constructor(stage, { live = true } = {}) {
      this.stage = stage; this.gifts = stage.gifts = stage.layers(192, 192, 30); this.names = stage.names = stage.layers(512, 128, 6); this.known = new Map(); this.used = 0; this.words = new Map(); this.live = null; this.turn = 0;
      this.scratch = document.createElement("canvas"); this.scratch.width = this.scratch.height = 192;
      this.paper = document.createElement("canvas"); this.paper.width = 256; this.paper.height = 64; this.tagCount = 0;
      stage.tags = stage.texture(1024, 1024, new Uint8Array(1024 * 1024 * 4)); this.tags = new Map();
      if (live) try { stage.gl.bindVertexArray(null); this.live = new window.Gift3D.Renderer(stage.canvas); } catch { this.live = null; }
    }
    layer(key, address) {
      let found = this.known.get(key);
      if (!found) {
        let at = this.known.size;
        if (at >= this.gifts.count) { const [oldest, old] = [...this.known.entries()].reduce((a, b) => (b[1].seen < a[1].seen ? b : a)); this.known.delete(oldest); at = old.at; }
        found = { at, ready: false, seen: 0 }; this.known.set(key, found);
        const image = new Image(); image.crossOrigin = "anonymous";
        image.onload = () => { if (this.stage.lost || this.known.get(key) !== found) return; const ctx = this.scratch.getContext("2d"); ctx.clearRect(0, 0, 192, 192); ctx.drawImage(image, 0, 0, 192, 192); try { this.gifts.put(found.at, this.scratch); found.ready = true; } catch { /* the picture may not be used here */ } };
        image.src = address;
      }
      found.seen = this.stage.time;
      return found;
    }
    gift(type, model) { const found = this.layer(`${type}-${model}`, Boo.giftImage(type, model)); found.gift = [type, model]; return found; }
    sticker(id) { return this.layer(`sticker-${id}`, Boo.asset(`stickers/${id}.webp`)); }
    /** Redraw a few of the gifts seen in this frame, each a little further turned. */
    spin(time, budget) {
      if (!this.live || !budget) return;
      const list = [...this.known.values()].filter((item) => item.gift && item.ready && item.seen === time);
      if (!list.length) return;
      const { gl } = this.stage;
      for (let i = 0; i < min(budget, list.length); i += 1) {
        const item = list[(this.turn += 1) % list.length], [type, model] = item.gift;
        try {
          if (!this.live.ready(type, model)) continue;
          this.gifts.paint(item.at, (width, height) => { gl.activeTexture(gl.TEXTURE0); this.live.draw(type, model, { width, height, yaw: sin(time * 0.55 + item.at) * 0.9, time: 1.7 + time }); });
        } catch (error) { console.warn(error); this.live = null; return; }
      }
    }
    /** A collectible username as letters with depth. */
    letters(name, finish) {
      const key = `${finish}:${name}`; let found = this.words.get(key);
      if (!found) { found = { at: this.words.size % this.names.count, ready: false, born: 0, name, finish }; this.words.set(key, found); const image = new Image(); image.onload = () => { if (this.stage.lost || found.ready) return; const paper = document.createElement("canvas"); paper.width = 512; paper.height = 128; const k = min(500 / image.width, 120 / image.height) || 1, w = (image.width || 500) * k, h = (image.height || 120) * k; paper.getContext("2d").drawImage(image, 256 - w / 2, 64 - h / 2, w, h); try { this.names.put(found.at, paper); found.ready = true; } catch { /* stays a plate */ } }; image.src = Boo.nameImage(name, finish); }
      return found;
    }
    swing(found, time) {
      if (!this.live || time - (found.drawn || -9) < 0.05) return;
      const { gl } = this.stage;
      try { if (!this.live.ready("name", found.finish)) return; found.field ||= Boo.nameField(found.name); this.names.paint(found.at, (width, height) => { gl.activeTexture(gl.TEXTURE0); this.live.draw("name", found.finish, { width, height, field: found.field, yaw: sin(time * 0.8) * 0.35, time: 1.7 + time, fill: 0.96 }); }); found.ready = true; found.drawn = time; } catch (error) { console.warn(error); this.live = null; }
    }
    tag(text, { back = "rgba(24,16,52,.62)", ink = "#fff" } = {}) {
      const key = `${back}${text}`; let found = this.tags.get(key);
      if (found) return found;
      const at = this.tagCount % 64, { paper, stage: { gl } } = this, ctx = paper.getContext("2d"); this.tagCount += 1;
      for (const [other, item] of this.tags) if (item.cell === at) this.tags.delete(other);
      ctx.clearRect(0, 0, 256, 64); let size = 30; do { ctx.font = `600 ${size}px -apple-system, system-ui, sans-serif`; size -= 1; } while (ctx.measureText(text).width > 218 && size > 13);
      const wide = min(254, ctx.measureText(text).width + 32), left = 128 - wide / 2;
      ctx.fillStyle = back; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(left, 8, wide, 48, 24) : ctx.rect(left, 8, wide, 48); ctx.fill(); ctx.fillStyle = ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(text, 128, 33);
      gl.bindTexture(gl.TEXTURE_2D, this.stage.tags); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texSubImage2D(gl.TEXTURE_2D, 0, (at % 4) * 256, (at >> 2) * 64, gl.RGBA, gl.UNSIGNED_BYTE, paper); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      const u = (at % 4) / 4, v = (at >> 2) / 16; found = { cell: at, uv: [u + left / 1024, v + 1 / 16, u + (left + wide) / 1024, v], aspect: wide / 64 };
      this.tags.set(key, found);
      return found;
    }
  }
  Boo.Pictures = Pictures;
})(window.Boo = window.Boo || {});
