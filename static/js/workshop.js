/* The games tab: mini-games (see games.js), the upgrader wheel and the cauldron. */
(function (Boo) {
  "use strict";
  const { $, $$, escape, element, state } = Boo;
  const MULTIPLIERS = [1.5, 2, 3, 5, 10, 25];
  const play = { mode: "games", stake: [], boo: 0, target: null, list: "mine", kind: "all", busy: false, brew: [], odds: null };
  let core = null, pot = null, angle = 0;
  const TURN = 10000, SIDES = { top: 0, right: 2500, bottom: 5000, left: 7500 };
  // `turn` keeps counting past a full circle, so the zones always move the short way round.
  const turned = () => ((play.turn % TURN) + TURN) % TURN;

  const mine = () => state.gifts.items.filter((gift) => !gift.lot); // things on sale are locked
  const rules = () => state.catalog.upgrader;
  const staked = () => play.stake.map((id) => mine().find((gift) => gift.id === id)).filter(Boolean);
  const stakeValue = () => staked().reduce((sum, gift) => sum + gift.value, 0) + play.boo;
  const chanceFor = (value, stake = stakeValue()) => Math.floor(Math.min(1, rules().return * stake / value) * 10000 + 1e-9) / 10000;
  const targetValue = (target) => (target.model ? Boo.modelInfo(target.type, target.model).value : Boo.giftInfo(target.type).price);

  /** Everything the upgrader can give: regular gifts and every model except the mythic ones. */
  const targets = () => {
    if (!targets.list) {
      targets.list = Object.entries(state.catalog.gifts).flatMap(([type, gift]) => [
        { type, model: null, value: gift.price }, ...Object.entries(gift.models).filter(([, model]) => model.weight).map(([model, info]) => ({ type, model, value: info.value, tier: info.tier })),
      ]).sort((a, b) => a.value - b.value);
    }
    return targets.list;
  };
  const reachable = (target) => { const chance = chanceFor(target.value); return chance >= rules().min && chance <= rules().max && Boo.leftOf(target.type) !== 0; };
  const sameTarget = (a, b) => a && b && a.type === b.type && a.model === b.model;
  const targetName = (target) => (target.model ? `${Boo.giftName(target.type)} «${Boo.modelName(target.type, target.model)}»` : Boo.giftName(target.type));

  /* ---- upgrader ---- */
  const RING = 2 * Math.PI * 138;
  function arc(chance) {
    // Equal pieces, the first centred `turn` clockwise from the top; the pointer stops at (roll - chance / 2) of a turn.
    const node = $("#wheel-arc"), piece = RING * chance / play.zones;
    node.style.strokeDasharray = `${piece} ${RING / play.zones - piece}`;
    node.style.transform = `rotate(${-90 + play.turn * 360 / TURN - chance * 180 / play.zones}deg)`;
  }
  /** A small copy of the wheel with its green on one side. */
  const sideIcon = (side) => `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="8.5" pathLength="100" stroke-dasharray="30 70" transform="rotate(${SIDES[side] * 0.036 - 144} 12 12)"/></svg>`;
  function drawZoneTools() {
    for (const node of $$("#zone-count [data-zones]")) { const on = Number(node.dataset.zones) === play.zones; node.classList.toggle("active", on); node.setAttribute("aria-pressed", on); }
    for (const node of $$("#zone-side [data-side]")) { const on = SIDES[node.dataset.side] === turned(); node.classList.toggle("active", on); node.setAttribute("aria-pressed", on); }
  }
  const keepLayout = () => { Boo.prefs.set("zones", play.zones); Boo.prefs.set("turn", turned()); };
  const chanceColor = (chance) => (chance >= 0.5 ? "#3ddc84" : chance >= 0.25 ? "#ffd23f" : chance >= 0.1 ? "#ff9a3d" : "#ff5a7a");

  function drawWheel() {
    const target = play.target, gifts = staked();
    arc(target && gifts.length && reachable(target) ? chanceFor(target.value) : 0);
    drawZoneTools();
    $("#roll-note").textContent = "";
  }
  function drawUpgrader() {
    const stake = stakeValue(), gifts = staked(), target = play.target, chance = target && gifts.length ? chanceFor(target.value) : 0;
    const good = target && gifts.length && reachable(target), wheel = $("#wheel");
    wheel.style.setProperty("--chance", good ? chanceColor(chance) : "#8b98ad");
    arc(good ? chance : 0);
    drawZoneTools();
    $("#chance").textContent = good ? Boo.percent(chance) : target && gifts.length ? "—" : "?";
    $("#chance-label").textContent = !gifts.length ? Boo.t("upgrader.pickMine") : !target ? Boo.t("upgrader.pickTarget") : chance > rules().max ? Boo.t("upgrader.tooCheap") : chance < rules().min ? Boo.t("upgrader.tooFar") : Boo.leftOf(target.type) === 0 ? Boo.t("shop.soldOut") : Boo.t("upgrader.chance");
    if (core) {
      const shown = target || gifts[0];
      $("#wheel-core").classList.toggle("empty", !shown);
      if (shown && core.shown !== `${shown.type}-${shown.model}`) { core.set(shown.type, shown.model || Object.keys(Boo.giftInfo(shown.type).models)[0]); core.spin(5); core.shown = `${shown.type}-${shown.model}`; }
    }
    $("#stake-card").innerHTML = `<small>${Boo.t("upgrader.stake")}</small><div class="thumbs n${Math.min(gifts.length, 3)}">${gifts.slice(0, 3).map((gift) => Boo.cover(gift, { ribbon: false })).join("")}${gifts.length > 3 ? `<i>+${gifts.length - 3}</i>` : ""}${gifts.length ? "" : Boo.icon("plus")}</div>${Boo.price(stake)}`;
    $("#target-card").innerHTML = `<small>${Boo.t("upgrader.target")}</small><div class="thumbs n1">${target ? `<span class="cover ${target.model ? "tinted" : ""}" style="${target.model ? `--t:${Boo.TIERS[target.tier]}` : ""}"><img src="${Boo.giftImage(target.type, target.model)}" alt="" draggable="false"></span>` : Boo.icon("plus")}</div>${target ? Boo.price(target.value) : Boo.price(0)}`;
    $("#versus").textContent = target && stake ? `×${(target.value / stake).toFixed(target.value / stake < 10 ? 2 : 1)}` : "→";
    const most = Math.min(state.gifts.balance, rules().max_boo), range = $("#boo-range");
    if (play.boo > most) play.boo = most;
    range.max = most; range.value = play.boo; range.disabled = !most || play.busy;
    range.style.setProperty("--fill", `${most ? play.boo / most * 100 : 0}%`);
    $("#boo-added").innerHTML = Boo.price(play.boo);
    $("#multipliers").innerHTML = MULTIPLIERS.map((times) => `<button type="button" data-times="${times}" ${gifts.length ? "" : "disabled"}>×${times}</button>`).join("");
    drawButton(); drawLists();
  }
  function drawLists() {
    const box = $("#work-list"), rows = [];
    for (const tab of $$("#work-tabs [data-list]")) tab.classList.toggle("active", tab.dataset.list === play.list);
    $("#mine-count").textContent = mine().length || "";
    $("#target-kinds").hidden = play.list !== "targets";
    if (play.list === "mine") {
      for (const gift of [...mine()].sort((a, b) => b.value - a.value)) {
        const at = play.stake.indexOf(gift.id);
        rows.push({ key: gift.id, html: `<button type="button" class="pick ${at >= 0 ? "on" : ""}" data-stake="${gift.id}">${Boo.cover(gift, { ribbon: false })}${Boo.price(gift.value)}<i>${Boo.icon("check")}</i></button>` });
      }
      if (!rows.length) rows.push({ key: "none", html: `<div class="empty"><img src="${Boo.asset("stickers/cry.webp")}" alt=""><b>${Boo.t("gifts.empty")}</b><p>${Boo.t("gifts.empty.text")}</p><button type="button" class="big-button" data-shop>${Boo.t("shop.open")}</button></div>` });
    } else {
      const ready = play.stake.length > 0;
      const list = targets().filter((target) => (play.kind === "all" || target.type === play.kind) && (!ready || reachable(target)));
      for (const target of list.slice(0, 160)) {
        const chance = ready ? chanceFor(target.value) : 0;
        rows.push({ key: `${target.type}-${target.model}`, html: `<button type="button" class="pick target ${sameTarget(target, play.target) ? "on" : ""}" data-target="${target.type}" data-model="${target.model || ""}" style="${target.model ? `--t:${Boo.TIERS[target.tier]}` : ""}" title="${escape(targetName(target))}"><span class="cover ${target.model ? "tinted" : ""}"><img src="${Boo.giftImage(target.type, target.model)}" alt="" loading="lazy" draggable="false"></span>${Boo.price(target.value)}${ready ? `<em style="--c:${chanceColor(chance)}">${Boo.percent(chance)}</em>` : ""}</button>` });
      }
      if (!rows.length) rows.push({ key: "none", html: `<p class="hint">${Boo.t("upgrader.noTargets")}</p>` });
    }
    Boo.reconcile(box, rows);
  }
  function drawButton() {
    const button = $("#work-button");
    if (play.mode === "craft") {
      const few = play.brew.length < state.catalog.craft.min;
      button.disabled = play.busy || few || !play.odds;
      button.innerHTML = few ? Boo.t("craft.need") : `${Boo.icon("cauldron")}${Boo.t("craft.button")}`;
      return;
    }
    const ready = play.stake.length && play.target && reachable(play.target);
    button.disabled = play.busy || !ready;
    button.innerHTML = ready ? `${Boo.icon("upgrade")}${Boo.t("upgrader.button")} · ${Boo.percent(chanceFor(play.target.value))}` : !play.stake.length ? Boo.t("upgrader.pickMine") : Boo.t("upgrader.pickTarget");
  }
  function pickByMultiplier(times) {
    const stake = stakeValue(), options = targets().filter(reachable);
    if (!options.length) { Boo.toast(Boo.t("upgrader.noTargets")); return; }
    play.target = options.reduce((best, target) => (Math.abs(target.value - stake * times) < Math.abs(best.value - stake * times) ? target : best));
    Boo.sound.pop(); drawUpgrader();
  }

  function spinWheel(roll, chance) {
    const pointer = $("#wheel-pointer"), quick = $("#fast").checked || Boo.calm();
    const stop = ((roll - chance / 2) * 360 + 360) % 360, from = angle % 360, turns = quick ? 2 : 6;
    const distance = turns * 360 + ((stop - from) % 360 + 360) % 360, length = Boo.calm() ? 300 : quick ? 1500 : 5600, started = performance.now();
    let lastTick = 0, lastSound = 0;
    return new Promise((resolve) => {
      const frame = (now) => {
        const part = Math.min(1, (now - started) / length), eased = 1 - (1 - part) ** (quick ? 3 : 4.2);
        angle = from + distance * eased;
        pointer.style.transform = `rotate(${angle}deg)`;
        const tick = Math.floor(angle / 9);
        if (tick !== lastTick && now - lastSound > 42) { lastTick = tick; lastSound = now; Boo.sound.tick(0.75 + 0.5 * part); if (part > 0.55) Boo.buzz(4); }
        if (part < 1) requestAnimationFrame(frame); else resolve();
      };
      requestAnimationFrame(frame);
    });
  }

  async function runUpgrader() {
    const target = play.target, gifts = staked(), chance = chanceFor(target.value), wheel = $("#wheel");
    const zones = play.zones, turn = turned();
    play.busy = true;
    const view = $("#view-upgrade");
    view.classList.add("spinning"); drawButton();
    $("#roll-note").textContent = "";
    let data;
    try {
      data = await Boo.giftAction("/api/gifts/upgrader", { ids: gifts.map((gift) => gift.id), boo: play.boo, target: { type: target.type, model: target.model }, chance, zones, turn });
    } catch (error) {
      play.busy = false; view.classList.remove("spinning"); Boo.problem(error);
      play.stake = play.stake.filter((id) => mine().some((gift) => gift.id === id)); drawUpgrader();
      return;
    }
    if (core) core.spin(11);
    $("#work-scroll").scrollTo({ top: 0, behavior: Boo.calm() ? "auto" : "smooth" });
    await spinWheel(data.roll, data.chance);
    // With one zone at the top the win is simply "below the chance"; with any other layout we say where the pointer stopped.
    const note = zones === 1 && !turn ? "upgrader.rolled" : data.win ? "upgrader.hit" : "upgrader.miss";
    $("#roll-note").textContent = Boo.t(note, { roll: (data.roll * 100).toFixed(2), need: (data.chance * 100).toFixed(2) });
    wheel.classList.add(data.win ? "won" : "lost");
    if (data.win) {
      await Boo.wait(Boo.calm() ? 0 : 480);
      await Boo.reveal({ gift: data.gift, title: Boo.t("upgrader.win"), note: Boo.t("upgrader.winNote", { times: (data.value / data.stake).toFixed(2), chance: Boo.percent(data.chance) }) });
    } else {
      Boo.sound.fail(); Boo.buzz([90, 40, 60]);
      $("#stake-card").classList.add("burning");
      await Boo.wait(Boo.calm() ? 300 : 1350);
      $("#stake-card").classList.remove("burning");
    }
    wheel.classList.remove("won", "lost"); view.classList.remove("spinning");
    play.busy = false; play.stake = []; play.boo = 0; play.list = "mine";
    Boo.dropItems(data.used);
    if (data.win) Boo.setItem(data.gift);
    if (gifts.some((gift) => gift.id === state.me.worn?.id)) state.me.worn = null;
    drawUpgrader();
  }

  /* ---- cauldron ---- */
  const brewing = () => play.brew.map((id) => mine().find((gift) => gift.id === id)).filter(Boolean);
  const mood = () => {
    const tiers = play.odds?.tiers;
    if (!tiers || brewing().length < 2) return "idle";
    return [["mythic", 0.18], ["legendary", 0.13], ["epic", 0.12], ["rare", 0.1]].find(([tier, share]) => tiers[tier] >= share)?.[0] || "uncommon";
  };
  function drawCraft() {
    const gifts = brewing(), odds = play.odds;
    $("#brew-slots").innerHTML = Array.from({ length: state.catalog.craft.max }, (_, index) => {
      const gift = gifts[index];
      return `<button type="button" class="slot ${gift ? "full" : ""}" ${gift ? `data-unbrew="${gift.id}"` : ""}>${gift ? Boo.cover(gift, { ribbon: false }) : Boo.icon("plus")}</button>`;
    }).join("");
    if (pot) { const look = mood(); if (pot.shown !== look) { pot.set("cauldron", look); pot.shown = look; } }
    $("#brew-odds").innerHTML = gifts.length < 2 ? `<p class="hint">${Boo.t("craft.text")}</p>` : !odds ? '<div class="older"><i class="spinner"></i></div>'
      : `<div class="odds-bar">${Object.keys(Boo.TIERS).map((tier) => `<i style="flex:${Math.max(odds.tiers[tier] || 0, 0.004)};background:${Boo.TIERS[tier]}"></i>`).join("")}</div><div class="odds-list">${Object.keys(Boo.TIERS).map((tier) => `<span><i style="background:${Boo.TIERS[tier]}"></i>${Boo.tierName(tier)}<b>${Boo.percent(odds.tiers[tier] || 0)}</b></span>`).join("")}</div>${odds.wasteful ? `<p class="warning">${Boo.icon("info")}${Boo.t("craft.wasteful")}</p>` : ""}`;
    const box = $("#brew-list"), rows = [...mine()].filter((gift) => gift.model).sort((a, b) => a.value - b.value).map((gift) => ({
      key: gift.id, html: `<button type="button" class="pick ${play.brew.includes(gift.id) ? "on" : ""}" data-brew="${gift.id}">${Boo.cover(gift, { ribbon: false })}${Boo.price(gift.value)}<i>${Boo.icon("check")}</i></button>`,
    }));
    if (rows.length < 2) rows.push({ key: "few", html: `<div class="empty"><b>${Boo.t("craft.few")}</b><p>${Boo.t("craft.few.text")}</p><button type="button" class="big-button" data-shop>${Boo.t("shop.open")}</button></div>` });
    Boo.reconcile(box, rows);
    drawButton();
  }
  const askOdds = Boo.debounce(async () => {
    const ids = [...play.brew];
    if (ids.length < 2) return;
    try {
      const odds = await Boo.post("/api/gifts/craft/odds", { ids });
      if (ids.join() === play.brew.join()) { play.odds = odds; drawCraft(); }
    } catch (error) { Boo.problem(error); }
  }, 180);
  const changeBrew = () => { play.odds = null; Boo.sound.pop(); drawCraft(); askOdds(); };

  async function runCraft() {
    const gifts = brewing(), view = $("#view-upgrade");
    const worn = gifts.some((gift) => gift.id === state.me.worn?.id);
    if ((worn || play.odds.wasteful) && !await Boo.confirm({ title: Boo.t("craft.sure"), text: Boo.t(play.odds.wasteful ? "craft.wasteful" : "craft.sureWorn"), yes: Boo.t("craft.button"), danger: true })) return;
    play.busy = true; view.classList.add("spinning"); drawButton();
    let data;
    try { data = await Boo.giftAction("/api/gifts/craft", { ids: gifts.map((gift) => gift.id), stake: play.odds.stake }); } catch (error) { play.busy = false; view.classList.remove("spinning"); Boo.problem(error); play.brew = []; play.odds = null; drawCraft(); return; }
    $("#work-scroll").scrollTo({ top: 0, behavior: "auto" });
    if (!Boo.calm()) {
      const goal = $("#pot").getBoundingClientRect();
      $$("#brew-slots .slot.full").forEach((slot, index) => {
        const box = slot.getBoundingClientRect(), fly = $(".cover", slot).cloneNode(true);
        fly.classList.add("flying"); fly.style.cssText += `;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;--x:${goal.left + goal.width / 2 - box.left - box.width / 2}px;--y:${goal.top + goal.height * 0.32 - box.top - box.height / 2}px;animation-delay:${index * 170}ms`;
        document.body.append(fly); slot.classList.add("gone");
        setTimeout(() => { Boo.sound.pop(); Boo.buzz(18); if (pot) pot.boost = 1; }, 560 + index * 170);
        setTimeout(() => fly.remove(), 760 + index * 170);
      });
      await Boo.wait(620 + gifts.length * 170);
      Boo.sound.boil(); Boo.sound.charge(1.5);
      if (pot) { pot.set("cauldron", data.tier); pot.shown = data.tier; pot.shape = [1, 0]; pot.boost = 1; }
      $("#pot").classList.add("boiling");
      await Boo.wait(1600);
      $("#pot").classList.remove("boiling");
      if (pot) { pot.shape = null; pot.shown = ""; }
    }
    await Boo.reveal({ gift: data.gift, title: Boo.t("craft.done"), note: data.tier === "mythic" ? Boo.t("craft.mythic") : "" });
    play.busy = false; view.classList.remove("spinning"); play.brew = []; play.odds = null;
    if (worn) state.me.worn = null;
    Boo.dropItems(data.used); Boo.setItem(data.gift);
    drawCraft();
  }

  /* ---- shared ---- */
  function drawFeed() {
    const box = $("#feed"), list = state.gifts.feed || [];
    box.hidden = !list.length;
    box.innerHTML = list.map((win) => `<span class="feed-item" style="${Boo.backdropStyle(win.backdrop, win.symbol)}"><img src="${Boo.giftImage(win.type, win.model)}" alt=""><span><b>${escape(win.name)}</b><small>${Boo.t(`feed.${win.kind}`)} · ${Boo.percent(win.chance)}</small></span></span>`).join("");
  }
  Boo.addToFeed = (win) => { state.gifts.feed = [win, ...(state.gifts.feed || [])].slice(0, 15); if (state.tab === "upgrade" && !play.busy && play.mode !== "games") drawFeed(); };

  Boo.renderWorkshop = () => {
    if (state.tab !== "upgrade" || play.busy) return;
    const has = (id) => mine().some((gift) => gift.id === id);
    play.stake = play.stake.filter(has); play.brew = play.brew.filter(has);
    if (play.mode === "upgrader" && !core) core = new Boo.Viewer($("#wheel-model"));
    if (play.mode === "craft" && !pot) pot = new Boo.Viewer($("#pot"));
    $("#work-balance").innerHTML = Boo.price(state.gifts.balance);
    for (const tab of $$("#work-modes [data-mode]")) tab.classList.toggle("active", tab.dataset.mode === play.mode);
    $("#view-upgrade").dataset.mode = play.mode;
    $("#arcade").hidden = play.mode !== "games"; $("#upgrader").hidden = play.mode !== "upgrader"; $("#craft").hidden = play.mode !== "craft";
    if (play.mode === "games") { $("#feed").hidden = true; Boo.drawArcade(); return; }
    drawFeed();
    if (play.mode === "upgrader") drawUpgrader(); else drawCraft();
  };
  /** Open the tab with one of its three pages: games, upgrader or craft. */
  Boo.showWorkshop = (mode) => {
    if (!play.busy) play.mode = mode;
    if (state.tab === "upgrade") { Boo.pauseWorkshop(); Boo.renderWorkshop(); $("#work-scroll").scrollTop = 0; } else Boo.showTab("upgrade");
  };
  /** Viewers stop drawing while the tab is closed. */
  Boo.pauseWorkshop = () => {
    core?.destroy(); pot?.destroy(); core = pot = null;
    for (const id of ["#wheel-model", "#pot"]) $(id).innerHTML = "";
  };

  async function openHistory() {
    const sheet = Boo.sheet({ label: Boo.t("history.title"), className: "tall", html: `<h2 class="sheet-title">${Boo.t("history.title")}</h2><div class="history"><div class="older"><i class="spinner"></i></div></div>` });
    try {
      const { history } = await Boo.api("/api/gifts/history");
      $(".history", sheet.body).innerHTML = history.length ? `<section class="card inner">${history.map((row) => {
        const gift = row.gift || { type: row.target?.type, model: row.target?.model }, good = row.kind === "upgrader" ? row.win : row.kind === "level" ? row.success : true;
        const text = row.kind === "upgrader" ? Boo.t(row.win ? "history.win" : "history.lose", { chance: Boo.percent(row.chance) }) : row.kind === "level" ? `+${row.from} → +${row.to}` : Boo.t(`history.${row.kind}`);
        return `<div class="line flat"><img class="mini" src="${Boo.giftImage(gift.type, gift.model)}" alt=""><span><b>${escape(gift.model ? `${Boo.giftName(gift.type)} «${Boo.modelName(gift.type, gift.model)}»` : Boo.giftName(gift.type))}</b><small>${text} · ${Boo.moment(row.time)}</small></span><em class="${good ? "good" : "bad"}">${row.kind === "upgrader" ? (row.win ? `+${Boo.number(row.value)}` : `−${Boo.number(row.stake)}`) : good ? Boo.icon("check") : Boo.icon("close")}</em></div>`;
      }).join("")}</section>` : `<p class="hint">${Boo.t("history.empty")}</p>`;
    } catch (error) { Boo.problem(error); }
  }

  /** Turn the zones by dragging the ring with a finger or the mouse. The middle still scrolls the page. */
  function setupTurning(wheel) {
    let last = null, free = 0;
    const at = (point) => {
      const box = wheel.getBoundingClientRect(), x = point.clientX - box.left - box.width / 2, y = point.clientY - box.top - box.height / 2;
      return { turn: Math.atan2(x, -y) / (2 * Math.PI), out: Math.hypot(x, y) / (box.width / 2) };
    };
    const onRing = (point) => !play.busy && at(point).out > 0.66 && at(point).out < 1.14;
    wheel.addEventListener("touchstart", (event) => { if (onRing(event.touches[0])) event.preventDefault(); }, { passive: false });
    wheel.addEventListener("pointerdown", (event) => {
      if (!onRing(event)) return;
      wheel.setPointerCapture(event.pointerId);
      last = at(event).turn; free = play.turn; wheel.classList.add("dragging");
    });
    wheel.addEventListener("pointermove", (event) => {
      if (last === null || play.busy) return;
      const now = at(event).turn, step = now - last - Math.round(now - last), before = play.turn;
      last = now; free += step * TURN;
      const side = Math.round(free / 2500) * 2500;
      play.turn = Math.abs(free - side) < 120 ? side : Math.round(free); // it clicks into place at the four sides
      if (Math.floor(play.turn / 500) !== Math.floor(before / 500)) { Boo.sound.tick(1); Boo.buzz(3); }
      drawWheel();
    });
    const done = () => { if (last === null) return; last = null; wheel.classList.remove("dragging"); keepLayout(); };
    wheel.addEventListener("pointerup", done);
    wheel.addEventListener("pointercancel", done);
  }

  Boo.setupWorkshop = () => {
    const ticks = Array.from({ length: 72 }, (_, index) => `<line x1="160" y1="${index % 6 ? 6 : 3}" x2="160" y2="11" transform="rotate(${index * 5} 160 160)" ${index % 6 ? 'opacity=".35"' : ""}/>`).join("");
    play.zones = Math.min(rules().max_zones || 1, Math.max(1, Number(Boo.prefs.get("zones", 1)) || 1));
    play.turn = Number(Boo.prefs.get("turn", 0)) || 0;
    $("#zone-count").innerHTML = `<span data-t="upgrader.zones">${Boo.t("upgrader.zones")}</span>${Array.from({ length: rules().max_zones }, (_, index) => `<button type="button" data-zones="${index + 1}">${index + 1}</button>`).join("")}`;
    $("#zone-side").innerHTML = Object.keys(SIDES).map((side) => `<button type="button" data-side="${side}" data-t-label="upgrader.side.${side}" aria-label="${Boo.t(`upgrader.side.${side}`)}">${sideIcon(side)}</button>`).join("");
    setupTurning($("#wheel")); Boo.setupArcade();
    $("#wheel-ring").innerHTML = `<defs><filter id="ring-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter></defs><g stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".5">${ticks}</g><circle cx="160" cy="160" r="138" class="track"/><g><circle cx="160" cy="160" r="138" id="wheel-arc" pathLength="${RING}"/></g><g id="wheel-pointer"><path class="needle" d="M160 8 150.500 31a10.500 10.500 0 1 0 19 0Z"/><circle cx="160" cy="36" r="4" fill="#1a1433"/></g>`;
    const view = $("#view-upgrade");
    view.addEventListener("click", (event) => {
      const at = (selector) => event.target.closest(selector);
      if (at("#work-balance")) { Boo.openWallet(); return; }
      if (at("[data-shop]")) { Boo.openShop(null); return; }
      if (at("[data-history]")) { openHistory(); return; }
      if (at("[data-fair]")) { Boo.openFairness(); return; }
      if (play.busy) return;
      const mode = at("[data-mode]"), list = at("[data-list]"), stake = at("[data-stake]"), target = at("[data-target]"), times = at("[data-times]"), kind = at("[data-kind]"), brew = at("[data-brew]"), unbrew = at("[data-unbrew]");
      if (mode) { play.mode = mode.dataset.mode; Boo.pauseWorkshop(); Boo.renderWorkshop(); $("#work-scroll").scrollTop = 0; }
      if (list) { play.list = list.dataset.list; drawLists(); }
      if (kind) { play.kind = kind.dataset.kind; for (const node of $$("[data-kind]")) node.classList.toggle("active", node === kind); drawLists(); }
      if (at("#stake-card")) { play.list = "mine"; drawLists(); $("#work-tabs").scrollIntoView({ behavior: "smooth", block: "start" }); }
      if (at("#target-card")) { play.list = "targets"; drawLists(); $("#work-tabs").scrollIntoView({ behavior: "smooth", block: "start" }); }
      if (stake) {
        const id = stake.dataset.stake;
        if (play.stake.includes(id)) play.stake = play.stake.filter((item) => item !== id);
        else if (play.stake.length < rules().max_gifts) play.stake.push(id); else { Boo.toast(Boo.t("upgrader.limit", { n: rules().max_gifts })); return; }
        if (play.target && play.stake.length && !reachable(play.target)) play.target = null;
        Boo.sound.pop(); drawUpgrader();
      }
      if (target) { play.target = targets().find((item) => item.type === target.dataset.target && (item.model || "") === target.dataset.model); Boo.sound.pop(); drawUpgrader(); $("#work-scroll").scrollTo({ top: 0, behavior: Boo.calm() ? "auto" : "smooth" }); }
      if (times) pickByMultiplier(Number(times.dataset.times));
      const zones = at("[data-zones]"), side = at("[data-side]");
      if (zones) { play.zones = Number(zones.dataset.zones); keepLayout(); Boo.sound.pop(); drawWheel(); }
      if (side) { play.turn += (SIDES[side.dataset.side] - turned() + 1.5 * TURN) % TURN - TURN / 2; keepLayout(); Boo.sound.pop(); drawWheel(); }
      if (brew) {
        const id = brew.dataset.brew;
        if (play.brew.includes(id)) play.brew = play.brew.filter((item) => item !== id);
        else if (play.brew.length < state.catalog.craft.max) play.brew.push(id); else { Boo.toast(Boo.t("craft.limit", { n: state.catalog.craft.max })); return; }
        changeBrew();
      }
      if (unbrew) { play.brew = play.brew.filter((item) => item !== unbrew.dataset.unbrew); changeBrew(); }
      if (at("#work-button")) { Boo.sound.unlock(); if (play.mode === "craft") runCraft(); else runUpgrader(); }
    });
    $("#boo-range").addEventListener("input", (event) => { play.boo = Number(event.target.value); if (play.target && play.stake.length && chanceFor(play.target.value) > rules().max) play.target = null; drawUpgrader(); });
    $("#fast").checked = Boo.prefs.get("fast", false);
    $("#fast").addEventListener("change", (event) => Boo.prefs.set("fast", event.target.checked));
    $("#target-kinds").innerHTML = `<button type="button" data-kind="all" class="active">${Boo.t("shop.all")}</button>${Object.keys(state.catalog.gifts).map((type) => `<button type="button" data-kind="${type}" title="${escape(Boo.giftName(type))}"><img src="${Boo.giftImage(type)}" alt="${escape(Boo.giftName(type))}" loading="lazy" draggable="false"></button>`).join("")}`;
  };
})(window.Boo = window.Boo || {});
