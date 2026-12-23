/* The frame around every game: score, pause, countdown, the end screen with the reward. */
(function (Boo) {
  "use strict";
  const { $, element, escape } = Boo;
  Boo.GAMES = Boo.GAMES || {};

  class Play {
    constructor(id, { back = false } = {}) {
      this.id = id; this.back = back; this.points = 0; this.coins = 0; this.seconds = 0; this.running = false; this.paused = false;
      this.host = element(`<div class="gamebox game-${id}" role="application" aria-label="${escape(Boo.t(`game.${id}`))}"><div class="play-field"></div><div class="play-top"><button type="button" class="play-button" data-pause aria-label="${Boo.t("games.pause")}">${Boo.icon("pause")}</button><div class="play-score"><b>0</b><small></small></div><div class="play-side"></div></div><div class="play-over" hidden></div></div>`);
      this.field = $(".play-field", this.host); this.side = $(".play-side", this.host); this.over = $(".play-over", this.host);
      this.host.addEventListener("click", (event) => {
        if (event.target.closest("[data-pause]")) this.pause();
        const act = event.target.closest("[data-over]")?.dataset.over;
        if (act === "start") { Boo.prefs.set("known-games", [...Boo.prefs.get("known-games", []), this.id]); this.begin(); }
        if (act === "again") this.again(); if (act === "go") this.resume(); if (act === "leave") this.close(); if (act === "music") { Boo.prefs.set("music", !Boo.prefs.get("music", true)); this.sing(); this.showPause(); }
      });
      this.hidden = () => { if (document.hidden) this.pause(); };
      document.addEventListener("visibilitychange", this.hidden);
      this.loop = this.loop.bind(this);
    }
    sing() { if (Boo.prefs.get("music", true)) Boo.music.play(this.game.song || "calm"); else Boo.music.stop(); }
    async open() {
      this.release = Boo.pushLayer((how) => this.close(how));
      document.body.append(this.host); document.body.classList.add("in-game");
      this.game = new Boo.GAMES[this.id](this);
      await this.game.load?.();
      if (this.closed) return;
      this.host.getBoundingClientRect(); this.host.classList.add("open"); this.sing();
      if (Boo.prefs.get("known-games", []).includes(this.id)) this.begin(); else this.explain();
      requestAnimationFrame(this.loop);
    }
    /** The first time: a few words on how to play, and the clock waits for the player. */
    explain() {
      this.game.reset(); this.game.frame(0, false); this.paused = true; this.over.hidden = false;
      this.over.innerHTML = `<div class="over-card"><img class="over-cover" src="${Boo.asset(`games/${this.id}.webp`)}" alt="" draggable="false"><h2>${Boo.t(`game.${this.id}`)}</h2><p>${Boo.t(`game.${this.id}.how`)}</p><button type="button" class="big-button" data-over="start">${Boo.t("games.play")}</button><button type="button" class="text-button" data-over="leave">${Boo.t(this.back ? "city.back" : "games.leave")}</button></div>`;
    }
    async begin() {
      this.points = 0; this.coins = 0; this.seconds = 0; this.shown = -1; this.over.hidden = true; this.paused = false; this.running = false; this.done = false; this.host.classList.remove("ended");
      this.game.reset(); this.score(0);
      if (this.game.countdown !== false) {
        const round = this.round = {}, sign = element('<div class="play-count"></div>'); this.host.append(sign);
        for (const text of ["3", "2", "1", Boo.t("games.start")]) { sign.textContent = text; sign.classList.remove("beat"); sign.getBoundingClientRect(); sign.classList.add("beat"); Boo.sound.tock(text.length > 1); await Boo.wait(text.length > 1 ? 380 : 560); while (this.paused && !this.closed) await Boo.wait(120); if (this.closed || this.round !== round) { sign.remove(); return; } }
        sign.remove();
      }
      this.running = true; this.game.start?.();
    }
    loop(now) {
      if (this.closed) return;
      requestAnimationFrame(this.loop);
      const passed = Math.min(0.05, (now - (this.before || now)) / 1000); this.before = now;
      if (this.paused || $(".layer") || document.hidden) return;
      if (this.running) this.seconds += passed;
      this.game.frame(passed, this.running);
    }
    score(value, note = "") { this.points = value; const text = Math.floor(value); if (text !== this.shown) { this.shown = text; $(".play-score b", this.host).textContent = Boo.number(text); } $(".play-score small", this.host).textContent = note; }
    /** Words that jump out over the field. */
    shout(text, { x = 0.5, y = 0.32, tint = "#fff", size = 30 } = {}) { const node = element(`<div class="play-shout" style="left:${x * 100}%;top:${y * 100}%;color:${tint};font-size:${size}px">${escape(text)}</div>`); this.host.append(node); setTimeout(() => node.remove(), 900); }
    pause() { if (this.paused || this.done || this.closed) return; this.paused = true; Boo.music.stop(); this.showPause(); }
    showPause() { this.over.hidden = false; this.over.innerHTML = `<div class="over-card"><h2>${Boo.t("games.pause")}</h2><p>${Boo.t(`game.${this.id}.how`)}</p><button type="button" class="big-button" data-over="go">${Boo.t("games.resume")}</button><div class="over-row"><button type="button" class="big-button quiet" data-over="again">${Boo.t("games.again")}</button><button type="button" class="big-button quiet" data-over="leave">${Boo.t(this.back ? "city.back" : "games.leave")}</button></div><button type="button" class="text-button" data-over="music">${Boo.t(Boo.prefs.get("music", true) ? "games.musicOff" : "games.musicOn")}</button></div>`; }
    resume() { this.over.hidden = true; this.paused = false; this.before = 0; this.sing(); }
    again() { this.round = null; this.paused = false; this.sing(); this.begin(); }
    /** The round is over: count, write down, show. */
    async end({ delay = 900 } = {}) {
      if (this.done || this.closed) return;
      this.running = false; this.done = true;
      const score = Math.floor(this.points), result = Boo.games.finish(this.id, { score, seconds: this.seconds });
      await Boo.wait(delay);
      if (this.closed || !this.done) return;
      Boo.music.stop(); this.host.classList.add("ended"); this.over.hidden = false;
      const full = Boo.games.rewardFor(this.id, score) > result.reward;
      this.over.innerHTML = `<div class="over-card result ${result.record ? "record" : ""}"><img src="${Boo.asset(`stickers/${result.record ? "party" : score ? "cool" : "think"}.webp`)}" alt=""><h2>${Boo.t(result.record ? "games.record" : "games.over")}</h2><strong>0</strong><small>${Boo.t("games.best", { n: Boo.number(result.best) })}</small><div class="over-reward ${result.reward ? "" : "none"}">${result.reward ? `${Boo.coin()}<b>+0</b>` : Boo.t(full ? "games.fullNote" : "games.moreNote")}</div><p class="over-note"></p><button type="button" class="big-button" data-over="again">${Boo.t("games.again")}</button><button type="button" class="big-button quiet" data-over="leave">${Boo.t(this.back ? "city.back" : "games.leave")}</button></div>`;
      Boo.countTo($("strong", this.over), 0, score, Boo.number, 900);
      if (result.record) { Boo.sound.jackpot(); Boo.confetti(this.host, ["#ffd34a", "#ff6fa8", "#6fe3ff", "#c58bff", "#fff"], 150); } else Boo.sound.success();
      if (result.reward) setTimeout(() => { const node = $(".over-reward b", this.over); if (node) { Boo.countTo(node, 0, result.reward, (value) => `+${Boo.number(value)}`, 700); for (let i = 0; i < 4; i += 1) setTimeout(() => Boo.sound.coin(i * 2), i * 110); } }, 650);
      if (result.reward && !await result.sent && !this.closed) { const note = $(".over-note", this.over); if (note) note.textContent = Boo.t("games.later"); }
    }
    close(fromHistory) {
      if (this.closed) return;
      this.closed = true; if (fromHistory !== true) this.release?.();
      Boo.music.stop(); document.removeEventListener("visibilitychange", this.hidden); document.body.classList.remove("in-game");
      this.game?.destroy?.(); this.host.classList.remove("open"); setTimeout(() => this.host.remove(), 260);
      Boo.emit("arcade"); Boo.drawArcade?.(true);
      if (this.back) Boo.goToCity();
    }
  }
  Boo.startGame = (id, options) => (Boo.game = new Play(id, options)).open();
})(window.Boo = window.Boo || {});
