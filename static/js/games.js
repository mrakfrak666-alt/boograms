/* The games tab: the way into the city, four games, what is left to earn today, and records.
   Results are kept on the phone until the server has taken them, so playing without a network counts too. */
(function (Boo) {
  "use strict";
  const { $, $$, element, escape, state } = Boo;
  const GAMES = { run: "#6a4cff", jar: "#ff7aa8", tower: "#2fb7c9", match: "#ff9a3d" };
  const LIST = Object.keys(GAMES);
  let board = "run", scope = "week", table = null, sending = null;

  /* ---- what may still be earned ---- */
  const arcade = () => state.arcade;
  const queueName = () => `results-${Boo.config.local ? "local" : state.me?.id || 0}`;
  const queue = () => Boo.prefs.get(queueName(), []);
  const keep = (list) => Boo.prefs.set(queueName(), list.slice(-80));
  const promised = () => queue().reduce((sum, item) => sum + (item.reward || 0), 0);
  /** Boo that can be earned right now: the server's number, what has flowed in since, minus what waits to be sent. */
  function left() {
    const now = arcade(); if (!now) return null;
    const grown = now.left + Math.max(0, Boo.serverNow() - now.seen) / 86400000 * now.daily;
    return Math.max(0, Math.floor(Math.min(now.store, grown)) - promised());
  }
  const take = (data) => { state.arcade = { seen: Boo.serverNow(), ...data }; Boo.keepScreen(); };
  const rewardFor = (game, score) => { const rule = arcade()?.rules[game]; return rule ? Math.min(rule.most, Math.floor(score / rule.rate)) : 0; };

  /** Write a result down, then try to hand it over. Returns what the player gets. */
  function finish(game, { score, seconds = 0 }, { quiet = false } = {}) {
    const best = arcade()?.best[game]?.best || 0, reward = Math.min(rewardFor(game, score), left() ?? 0);
    if (arcade() && score > best) arcade().best[game] = { ...(arcade().best[game] || {}), best: score };
    if (score > 0) keep([...queue(), { key: Boo.key(), game, score: Math.floor(score), seconds: Math.round(seconds), reward, at: new Date().toISOString() }]);
    const sent = sync();
    if (!quiet) table = null;
    return { reward, best: Math.max(best, score), record: score > best && best > 0, sent };
  }
  /** Resolves to true when everything has reached the server. */
  function sync() {
    sending = sending || send().finally(() => { sending = null; });
    return sending;
  }
  async function send() {
    if (!state.csrf) return false; // the app has started without a network and is not signed in again yet
    for (let list = queue(); list.length; list = queue()) {
      const part = list.slice(0, 40);
      try {
        const data = await Boo.giftAction("/api/games/results", { results: part.map(({ key, game, score, seconds, at }) => ({ key, game, score, seconds, at })) }, { patient: false });
        const done = new Set(part.map((item) => item.key)); keep(queue().filter((item) => !done.has(item.key)));
        take(data.arcade); Boo.emit("arcade");
      } catch (error) {
        if (["network", "csrf"].includes(error.code) || error.status >= 500 || error.status === 401) return false; // later
        const done = new Set(part.map((item) => item.key)); keep(queue().filter((item) => !done.has(item.key))); // the server will never take these
      }
    }
    return true;
  }
  Boo.games = { left, finish, sync, take, rewardFor, waiting: () => queue().length, promised };
  Boo.on("network", () => { if (!state.me) return; sync(); if (table?.error && state.tab === "upgrade") loadTable(); });

  /* ---- the tab ---- */
  const bar = () => {
    const now = arcade(), free = left(), waits = promised();
    if (!now.daily) return ""; // the games of this server are just for fun
    return `<section class="earn"><div><b>${free ? Boo.t("games.left", { n: `<i>${Boo.price(free)}</i>` }) : Boo.t("games.done")}</b><small>${waits ? Boo.t("games.waiting", { n: Boo.number(waits) }) : Boo.t(free ? "games.left.text" : "games.done.text", { n: Boo.number(now.daily) })}</small></div><span class="earn-bar"><i style="width:${Math.min(100, (free / now.store) * 100)}%"></i></span></section>`;
  };
  const card = (id) => { const best = arcade().best[id]?.best || 0; return `<button type="button" class="game-card" data-play="${id}" style="--g:${GAMES[id]}"><img src="${Boo.asset(`games/${id}.webp`)}" alt="" loading="lazy" draggable="false"><span><b>${Boo.t(`game.${id}`)}</b><small>${best ? Boo.t("games.best", { n: Boo.number(best) }) : Boo.t(`game.${id}.text`)}</small></span></button>`; };
  const rows = () => {
    if (!table) return '<div class="older"><i class="spinner"></i></div>';
    if (table.error) return `<p class="hint">${escape(table.error)}</p>`;
    if (!table.top.length) return `<div class="empty"><img src="${Boo.asset("stickers/cool.webp")}" alt=""><b>${Boo.t("games.noTop")}</b><p>${Boo.t("games.noTop.text")}</p></div>`;
    const line = (row) => `<button type="button" class="top-row ${row.me ? "me" : ""}" data-person="${escape(row.user.username)}"><em class="place p${row.place}">${row.place}</em>${Boo.avatar(row.user, "small")}<span><b>${escape(row.user.display_name)}</b>${Boo.badge(row.user)}</span><strong>${Boo.number(row.score)}</strong></button>`;
    return `${table.top.map(line).join("")}${table.mine && !table.top.some((row) => row.me) ? `<i class="top-gap"></i>${line(table.mine)}` : ""}`;
  };
  function draw() {
    const box = $("#arcade");
    if (!box || !arcade()) return;
    box.innerHTML = `<button type="button" class="city-card" data-city-open><img src="${Boo.asset("games/city.webp")}" alt="" draggable="false"><span class="city-card-text"><b>${Boo.t("city.title")}</b><small>${Boo.t("city.text")}</small></span><em>${Boo.icon("play")}${Boo.t("city.go")}</em></button>${bar()}<div class="game-grid">${LIST.map(card).join("")}</div>
      <div class="list-title">${Boo.t("games.top")}</div><div class="chips" data-scroll-x>${LIST.map((id) => `<button type="button" data-board="${id}" class="${id === board ? "active" : ""}">${Boo.t(`game.${id}`)}</button>`).join("")}</div><div class="tab-line top-scope">${["week", "friends", "all"].map((id) => `<button type="button" data-scope="${id}" class="${id === scope ? "active" : ""}">${Boo.t(`games.scope.${id}`)}</button>`).join("")}</div><section class="top-list">${rows()}</section>`;
  }
  async function loadTable() {
    const asked = `${board}/${scope}`;
    try { const data = await Boo.api(`/api/games/top?game=${board}&who=${scope}`); if (`${board}/${scope}` === asked) table = data; } catch (error) { table = { error: error.message }; }
    if (state.tab === "upgrade") { const list = $(".top-list"); if (list) list.innerHTML = rows(); }
  }
  Boo.drawArcade = (fresh) => { draw(); if (fresh || !table) loadTable(); };
  Boo.on("arcade", () => { if (state.tab === "upgrade" && !$("#arcade").hidden) draw(); });

  let opening = false;
  /** Open one of the games. `back`: return to the city afterwards. */
  Boo.playGame = async (id, options = {}) => {
    if (opening) return;
    opening = true;
    const wait = element(`<div class="gamebox opening" style="--g:${GAMES[id]}"><img src="${Boo.asset(`games/${id}.webp`)}" alt=""><i class="spinner"></i></div>`);
    document.body.append(wait);
    try { await Boo.load(id); await Boo.startGame(id, options); } catch (error) { Boo.problem(error); } finally { opening = false; setTimeout(() => wait.remove(), 60); }
  };
  Boo.goToCity = async () => {
    if (opening) return;
    opening = true;
    try { await Boo.load("city"); await Boo.openWorld(); } catch (error) { Boo.problem(error); } finally { opening = false; }
  };
  Boo.setupArcade = () => {
    $("#arcade").addEventListener("click", (event) => {
      const at = (selector) => event.target.closest(selector), game = at("[data-play]"), tab = at("[data-board]"), who = at("[data-scope]"), person = at("[data-person]");
      if (at("[data-city-open]")) { Boo.sound.unlock(); Boo.goToCity(); }
      if (game) { Boo.sound.unlock(); Boo.playGame(game.dataset.play); }
      if (tab || who) { if (tab) board = tab.dataset.board; else scope = who.dataset.scope; table = null; for (const [name, value] of [["board", board], ["scope", scope]]) for (const node of $$(`#arcade [data-${name}]`)) node.classList.toggle("active", node.dataset[name] === value); $(".top-list").innerHTML = rows(); loadTable(); }
      if (person) Boo.openProfile(person.dataset.person);
    });
  };
})(window.Boo = window.Boo || {});
