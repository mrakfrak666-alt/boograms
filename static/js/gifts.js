/* Gifts: shop, sending, the gift page with upgrades and levels, daily bonus, fairness check. */
(function (Boo) {
  "use strict";
  const { $, $$, escape, state } = Boo;

  /* ---- wallet and collection kept in step with the server ---- */
  const ownKeys = new Set();
  let refreshing = null;
  Boo.refreshGifts = () => {
    refreshing = refreshing || Boo.api("/api/gifts").then((data) => { state.gifts = data; Boo.emit("gifts"); }).finally(() => { refreshing = null; });
    return refreshing;
  };
  Boo.giftsChanged = ({ key }) => { if (!ownKeys.has(key)) Boo.refreshGifts().catch(() => {}); };
  const setItem = (gift) => {
    const list = state.gifts.items, index = list.findIndex((item) => item.id === gift.id);
    if (index >= 0) list[index] = gift; else list.unshift(gift);
    Boo.emit("gifts");
  };
  const dropItems = (ids) => { state.gifts.items = state.gifts.items.filter((gift) => !ids.includes(gift.id)); Boo.emit("gifts"); };
  Boo.setItem = setItem; Boo.dropItems = dropItems;

  const clientSeed = () => {
    let seed = Boo.prefs.get("seed", "");
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(seed)) { seed = Boo.key().replace(/-/g, "").slice(0, 16); Boo.prefs.set("seed", seed); }
    return seed;
  };

  /** A gift action. Retries with the same key, so a lost connection never pays or rolls twice. */
  Boo.giftAction = async (url, body = {}) => {
    const key = Boo.key(), request = { key, client_seed: clientSeed(), seed_hash: state.gifts.seed_hash, ...body };
    ownKeys.add(key);
    for (let attempt = 0; ; attempt += 1) {
      try {
        const data = await Boo.post(url, request);
        state.gifts.balance = data.balance; state.gifts.seed_hash = data.seed_hash;
        if (data.proof) checkProof(request, data);
        Boo.emit("wallet");
        return data;
      } catch (error) {
        if (error.code === "network" && attempt < 4) { await Boo.wait(700 * (attempt + 1)); continue; }
        if (["odds_changed", "gift_gone", "sold_out"].includes(error.code)) Boo.refreshGifts().catch(() => {});
        throw error;
      }
    }
  };

  /* ---- the phone itself checks every roll against the hash it was shown before ---- */
  const hex = (buffer) => [...new Uint8Array(buffer)].map((value) => value.toString(16).padStart(2, "0")).join("");
  async function rollFrom(serverSeed, seed, index) {
    const encode = new TextEncoder(), secret = await crypto.subtle.importKey("raw", encode.encode(serverSeed), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return parseInt(hex(await crypto.subtle.sign("HMAC", secret, encode.encode(`${seed}:${index}`))).slice(0, 13), 16) / 2 ** 52;
  }
  /** Whether the upgrader pointer stops on green: the rule of gifts.lands_in_zone, in whole numbers. */
  Boo.landsInZone = (roll, chance, zones = 1, turn = 0) => {
    const unit = 2n ** 52n, full = unit * 20000n, share = BigInt(Math.round(chance * 10000));
    const point = BigInt(Math.round(roll * 2 ** 52)) * 20000n - share * unit - BigInt(turn) * 2n * unit;
    return ((point * BigInt(zones) + share * unit) % full + full) % full < share * 2n * unit;
  };
  async function checkProof(request, data) {
    const proof = data.proof, record = { ...proof, roll: data.roll, chance: data.chance, zones: request.zones, turn: request.turn, ok: null, time: new Date().toISOString() };
    Boo.lastProof = record;
    if (!window.crypto?.subtle) return;
    const same = proof.seed_hash === request.seed_hash && hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(proof.server_seed))) === proof.seed_hash;
    record.ok = same && (data.roll === undefined || Math.abs(await rollFrom(proof.server_seed, proof.client_seed, 0) - data.roll) < 1e-12);
    // In the upgrader the win must also follow from the zones exactly as this phone placed them.
    if (request.zones) record.ok = record.ok && data.zones === request.zones && data.turn === request.turn && data.win === Boo.landsInZone(data.roll, data.chance, request.zones, request.turn);
    if (!record.ok) Boo.toast(Boo.t("fair.bad"), "shield");
  }
  Boo.openFairness = () => {
    const last = Boo.lastProof;
    const sheet = Boo.sheet({
      label: Boo.t("fair.title"),
      html: `<h2 class="sheet-title">${Boo.t("fair.title")}</h2><p class="lead">${Boo.t("fair.text")}</p><ol class="steps"><li>${Boo.t("fair.step1")}</li><li>${Boo.t("fair.step2")}</li><li>${Boo.t("fair.step3")}</li></ol><section class="card inner"><button type="button" class="line" data-copy="${state.gifts.seed_hash}"><span><b>${Boo.t("fair.next")}</b><small class="mono">${state.gifts.seed_hash}</small></span>${Boo.icon("copy")}</button></section><label class="input"><span>${Boo.t("fair.seed")}</span><input maxlength="64" value="${escape(clientSeed())}" autocomplete="off" spellcheck="false"></label>${last ? `<div class="list-title">${Boo.t("fair.last")} ${last.ok === null ? "" : last.ok ? `<em class="good">${Boo.icon("check")}${Boo.t("fair.ok")}</em>` : `<em class="bad">${Boo.t("fair.bad")}</em>`}</div><section class="card inner"><button type="button" class="line" data-copy="${last.server_seed}"><span><b>${Boo.t("fair.revealed")}</b><small class="mono">${last.server_seed}</small></span>${Boo.icon("copy")}</button><button type="button" class="line" data-copy="${last.seed_hash}"><span><b>${Boo.t("fair.hash")}</b><small class="mono">${last.seed_hash}</small></span>${Boo.icon("copy")}</button>${last.roll === undefined ? "" : `<div class="line"><span><b>${Boo.t(last.zones > 1 || last.turn ? "fair.rollWheel" : "fair.roll")}</b><small class="mono">${(last.roll * 100).toFixed(4)} / ${(last.chance * 100).toFixed(2)}</small>${last.zones > 1 || last.turn ? `<small>${Boo.t("fair.layout", { n: last.zones, deg: Math.round(last.turn * 0.036) })}</small>` : ""}</span></div>`}</section>` : ""}`,
    });
    sheet.body.addEventListener("click", (event) => { const row = event.target.closest("[data-copy]"); if (row) Boo.copy(row.dataset.copy); });
    $("input", sheet.body).addEventListener("change", (event) => {
      const value = event.target.value.trim();
      if (/^[A-Za-z0-9_-]{1,64}$/.test(value)) { Boo.prefs.set("seed", value); Boo.toast(Boo.t("saved"), "check"); } else { event.target.value = clientSeed(); Boo.toast(Boo.t("fair.seedWrong")); }
    });
  };

  /* ---- grids ---- */
  Boo.giftGrid = (gifts) => `<div class="gift-grid">${gifts.map((gift) => `<button type="button" class="gift-cell" data-gift="${gift.id}">${Boo.cover(gift)}<span class="cell-name">${escape(gift.model ? Boo.modelName(gift.type, gift.model) : Boo.giftName(gift.type))}</span>${gift.lot ? Boo.icon("gavel", "corner sale") : gift.pinned ? Boo.icon("pin", "corner") : gift.hidden ? Boo.icon("eye_off", "corner") : gift.prepaid ? `<i class="corner free">${Boo.icon("upgrade")}</i>` : ""}</button>`).join("")}</div>`;

  const leftOf = (type) => { const supply = Boo.giftInfo(type).supply; return supply ? Math.max(0, supply - (state.gifts.sold[type] || 0)) : null; };
  Boo.leftOf = leftOf;

  /* ---- shop ---- */
  Boo.openShop = (person) => {
    let filter = "all";
    const sheet = Boo.sheet({ label: Boo.t("shop.title"), className: "tall shop", html: "" });
    const draw = () => {
      const list = Object.entries(state.catalog.gifts).filter(([, gift]) => filter === "all" || (filter === "limited" ? gift.supply : gift.price <= state.gifts.balance));
      sheet.body.innerHTML = `<div class="shop-head">${person ? `<div class="shop-person">${Boo.avatar(person, "big")}<h2>${Boo.t("shop.for", { name: escape(person.display_name) })}</h2></div>` : `<h2>${Boo.t("shop.title")}</h2><p>${Boo.t("shop.text")}</p>`}<button type="button" class="balance" data-wallet>${Boo.price(state.gifts.balance)}</button></div>
        <div class="chips" data-scroll-x>${["all", "affordable", "limited"].map((id) => `<button type="button" data-filter="${id}" class="${id === filter ? "active" : ""}">${Boo.t(`shop.${id}`)}</button>`).join("")}</div>
        ${list.length ? `<div class="shop-grid">${list.map(([type, gift]) => { const left = leftOf(type), out = left === 0; return `<button type="button" class="shop-cell ${out ? "sold-out" : ""}" data-type="${type}" ${out ? "disabled" : ""}><img src="${Boo.giftImage(type)}" alt="" loading="lazy" draggable="false"><b>${escape(Boo.giftName(type))}</b>${Boo.price(gift.price, gift.price > state.gifts.balance ? "short" : "")}${left === null ? "" : `<span class="ribbon">${out ? Boo.t("shop.soldOut") : Boo.t("shop.left", { n: Boo.number(left) })}</span>`}</button>`; }).join("")}</div>` : `<p class="hint">${Boo.t("shop.nothing")}</p>`}`;
    };
    draw();
    sheet.body.addEventListener("click", (event) => {
      const cell = event.target.closest("[data-type]"), chip = event.target.closest("[data-filter]");
      if (event.target.closest("[data-wallet]")) Boo.openWallet();
      if (chip) { filter = chip.dataset.filter; draw(); }
      if (cell) buySheet(cell.dataset.type, person, () => sheet.close());
    });
  };

  function buySheet(type, person, done) {
    const gift = Boo.giftInfo(type);
    const sheet = Boo.sheet({
      label: Boo.giftName(type), className: "buy",
      html: `<div class="gift-top"><div class="gift-model"></div><h2>${escape(Boo.giftName(type))}</h2><p>${Boo.t("buy.models", { n: Object.keys(gift.models).length })}</p></div><div class="model-strip" data-scroll-x>${Object.entries(gift.models).map(([id, model]) => `<button type="button" data-model="${id}" style="--t:${Boo.TIERS[model.tier]}"><img src="${Boo.giftImage(type, id)}" alt="" loading="lazy" draggable="false"><small>${Boo.share(model.weight)}</small></button>`).join("")}</div>${person ? `<label class="input"><span>${Boo.t("buy.note")}</span><textarea rows="2" maxlength="255"></textarea></label><section class="card inner"><label class="switch-line"><span>${Boo.t("buy.prepay")}<small>${Boo.t("buy.prepay.text", { name: escape(person.display_name) })}</small></span>${Boo.price(gift.mint_cost)}<input type="checkbox" data-prepay><i></i></label><label class="switch-line"><span>${Boo.t("buy.anonymous")}</span><input type="checkbox" data-anonymous><i></i></label></section>` : ""}<button type="button" class="big-button" data-buy></button>`,
    });
    const viewer = new Boo.Viewer($(".gift-model", sheet.body)).set(type, Object.keys(gift.models)[0]);
    const button = $("[data-buy]", sheet.body), total = () => gift.price + ($("[data-prepay]", sheet.body)?.checked ? gift.mint_cost : 0);
    const label = () => { button.innerHTML = `${Boo.t(person ? "buy.give" : "buy.self")} ${Boo.price(total())}`; };
    label();
    sheet.body.addEventListener("input", label);
    sheet.body.addEventListener("click", async (event) => {
      const model = event.target.closest("[data-model]");
      if (model) { viewer.set(type, model.dataset.model); viewer.spin(7); Boo.sound.pop(); for (const node of $$("[data-model]", sheet.body)) node.classList.toggle("active", node === model); }
      if (!event.target.closest("[data-buy]") || button.disabled) return;
      if (state.gifts.balance < total()) { Boo.openWallet(true); return; }
      button.disabled = true;
      try {
        const data = await Boo.giftAction("/api/gifts/buy", { type, ...(person ? { to: person.username, note: $("textarea", sheet.body).value, prepay: $("[data-prepay]", sheet.body).checked, anonymous: $("[data-anonymous]", sheet.body).checked } : {}) });
        Boo.sound.success(); Boo.buzz([20, 30, 40]);
        sheet.close(); done?.();
        if (person) { Boo.toast(Boo.t("buy.sent", { name: person.display_name }), "gift"); Boo.closeInfo(); if (!state.chats.has(data.conversation_id)) await Boo.refreshChats(); Boo.openChat(data.conversation_id); } else { setItem(data.gift); Boo.openGift(data.gift.id, data.gift); }
      } catch (error) { Boo.problem(error); button.disabled = false; }
    });
  }

  /* ---- gift page ---- */
  const tierChip = (tier, weight) => `<em class="chip" style="--t:${Boo.TIERS[tier]}">${Boo.share(weight)}</em>`;
  Boo.openGift = async (id, known) => {
    let gift = known;
    if (!gift || gift.mine) gift = state.gifts.items.find((item) => item.id === id) || gift;
    if (!gift) { try { gift = (await Boo.api(`/api/gifts/${id}`)).gift; } catch (error) { Boo.problem(error); return; } }
    const sheet = Boo.sheet({ label: Boo.giftTitle(gift), className: "tall gift-sheet", html: '<div class="gift-top"><div class="gift-model"></div></div><div class="gift-rest"></div>' });
    const top = $(".gift-top", sheet.body), rest = $(".gift-rest", sheet.body), viewer = new Boo.Viewer($(".gift-model", top));
    let busy = false, shownModel = "";
    // Upgraded gifts can be traded: the deal (price, bids, offers, history of owners) lives in its own two boxes.
    const deal = gift.model && gift.status === "active" ? new Boo.Deal({ kind: "gift", asset: id, sheet, onLoad: (page) => { gift = page.item; if (gift.mine) setItem(gift); draw(); } }) : null;
    const content = Boo.element("<div></div>");
    top.append(Boo.element('<div class="gift-heading"></div>'));
    rest.append(...(deal ? [deal.top, content, deal.more] : [content]));

    const draw = () => {
      const unique = Boolean(gift.model), info = Boo.giftInfo(gift.type), model = unique ? Boo.modelInfo(gift.type, gift.model) : null;
      top.classList.toggle("unique", unique);
      Boo.dress(top, unique && gift, 4);
      if (shownModel !== `${gift.model}`) { viewer.set(gift.type, gift.model || Object.keys(info.models)[0], gift.level); shownModel = `${gift.model}`; } else viewer.level = gift.level;
      $(".gift-heading", top).innerHTML = `<h2>${escape(Boo.giftTitle(gift))}${gift.level ? `<span class="level-chip" style="--l:${Boo.levelColor(gift.level)}">+${gift.level}</span>` : ""}</h2><p>${unique ? `${escape(Boo.modelName(gift.type, gift.model))}, ${Boo.tierName(model.tier).toLowerCase()}` : gift.sender ? Boo.t("gift.fromPerson", { name: escape(gift.sender.name) }) : gift.anonymous ? Boo.t("giftCard.anonymous") : Boo.t("gift.regular")}</p>`;
      content.innerHTML = gift.mine && gift.status === "active" ? (unique ? ownUnique(info, model) : ownRegular(info)) : foreign(info, model);
    };
    const actions = (list) => `<div class="gift-actions">${list.map(([act, icon, label, on]) => `<button type="button" data-act="${act}" class="${on ? "on" : ""}">${Boo.icon(icon)}<span>${label}</span></button>`).join("")}</div>`;
    const fact = (label, value) => (value ? `<div><dt>${label}</dt><dd>${value}</dd></div>` : "");
    const person = (user) => (user ? `<button type="button" class="link" data-person="${escape(user.username)}">${escape(user.name)}</button>` : "");
    const origin = () => (gift.sender?.username.startsWith("_") ? "Boogram" : gift.anonymous ? Boo.t("giftCard.anonymous") : person(gift.sender));
    const table = (info, model) => {
      const unique = Boolean(model), backdrop = unique && state.catalog.backdrops[gift.backdrop], symbol = unique && state.catalog.symbols[gift.symbol];
      const change = (part) => (gift.costs && !gift.lot ? `<button type="button" class="reroll" data-reroll="${part}" title="${Boo.t(`reroll.${part}`)}">${Boo.icon("refresh")}${Boo.number(gift.costs[part])}</button>` : "");
      return `<dl class="facts">${gift.note ? fact(Boo.t("gift.note"), `<q>${escape(gift.note)}</q>`) : ""}${fact(Boo.t("gift.owner"), gift.mine ? Boo.t("gift.you") : person(gift.owner))}${fact(Boo.t("gift.from"), origin())}${unique ? fact(Boo.t("attribute.model"), `${escape(Boo.modelName(gift.type, gift.model))} ${tierChip(model.tier, model.weight)}`) : ""}${unique ? fact(Boo.t("attribute.backdrop"), `${change("backdrop")}${escape(Boo.backdropName(gift.backdrop))} ${tierChip(backdrop.tier, backdrop.weight)}`) : ""}${unique ? fact(Boo.t("attribute.symbol"), `${change("symbol")}${escape(Boo.symbolName(gift.symbol))} ${tierChip(symbol.tier, symbol.weight)}`) : ""}${fact(Boo.t("gift.value"), Boo.price(gift.value))}${info.supply ? fact(Boo.t("gift.supply"), Boo.t("gift.supply.of", { n: Boo.number(state.gifts.sold[gift.type] || 0), all: Boo.number(info.supply) })) : ""}${fact(Boo.t("gift.date"), Boo.fullDate(gift.time))}</dl>`;
    };
    const ownRegular = (info) => {
      const values = Object.values(info.models).filter((model) => model.weight).map((model) => model.value);
      return `<section class="upgrade-offer"><h3>${Boo.t("mint.title")}</h3><ul><li>${Boo.icon("dice")}<span><b>${Boo.t("mint.look")}</b>${Boo.t("mint.look.text")}</span></li><li>${Boo.icon("rocket")}<span><b>${Boo.t("mint.level")}</b>${Boo.t("mint.level.text")}</span></li><li>${Boo.icon("wear")}<span><b>${Boo.t("mint.wear")}</b>${Boo.t("mint.wear.text")}</span></li></ul><p class="hint">${Boo.t("mint.values", { low: Boo.number(Math.min(...values)), high: Boo.number(Math.max(...values)) })}</p>${gift.sender && !gift.sender.username.startsWith("_") ? `<label class="check-row"><input type="checkbox" data-keep checked><i></i><span>${Boo.t("mint.keep")}</span></label>` : ""}<button type="button" class="big-button shine" data-act="mint">${gift.prepaid ? Boo.t("mint.free") : `${Boo.t("mint.button")} ${Boo.price(info.mint_cost)}`}</button></section>${actions([["pin", gift.pinned ? "unpin" : "pin", Boo.t(gift.pinned ? "gift.unpin" : "gift.pin"), gift.pinned], ["hide", gift.hidden ? "eye" : "eye_off", Boo.t(gift.hidden ? "gift.show" : "gift.hide"), gift.hidden], ["sell", "coin", Boo.t("gift.sell")]])}${table(info, null)}`;
    };
    const ownUnique = (info, model) => {
      const worn = state.me.worn?.id === gift.id, look = [["wear", "wear", Boo.t(worn ? "gift.takeOff" : "gift.wear"), worn], ["pin", gift.pinned ? "unpin" : "pin", Boo.t(gift.pinned ? "gift.unpin" : "gift.pin"), gift.pinned], ["hide", gift.hidden ? "eye" : "eye_off", Boo.t(gift.hidden ? "gift.show" : "gift.hide"), gift.hidden]];
      if (gift.lot) return `${actions(look)}${table(info, model)}`;
      return `${actions([["give", "swap", Boo.t("gift.transfer")], ...look, ["sell", "gavel", Boo.t("gift.sell")]])}${levels()}${table(info, model)}`;
    };
    const levels = () => {
      const rules = state.catalog.levels, level = gift.level, top_ = level >= rules.max, failed = rules.safe.includes(level) ? level : level - 1;
      const bar = `<div class="level-bar">${Array.from({ length: rules.max }, (_, index) => `<i class="${index < level ? "full" : ""} ${rules.safe.includes(index + 1) && index + 1 > 1 && (index + 1 === 3 || index + 1 === 7) ? "safe" : ""}" style="--l:${Boo.levelColor(index + 1)}"></i>`).join("")}</div>`;
      if (top_) return `<section class="level-panel maxed" style="--l:${Boo.levelColor(level)}"><h3>${Boo.t("level.title")}<b>+${level}</b></h3>${bar}<p class="hint">${Boo.t("level.max")}</p></section>`;
      const next = Math.floor(gift.value / rules.factor[level] * rules.factor[level + 1]);
      return `<section class="level-panel" style="--l:${Boo.levelColor(level + 1)}"><h3>${Boo.t("level.title")}<b style="color:${Boo.levelColor(level)}">+${level}</b></h3>${bar}<div class="level-info"><div><small>${Boo.t("level.chance")}</small><b>${Boo.percent(rules.chance[level])}</b></div><div><small>${Boo.t("level.value")}</small><b>${Boo.number(gift.value)} → ${Boo.number(next)}</b></div><div><small>${Boo.t("level.fail")}</small><b>${failed === level ? Boo.t("level.stays") : `+${failed}`}</b></div></div><button type="button" class="big-button level-button" data-act="level">${Boo.t("level.button", { n: level + 1 })} ${Boo.price(gift.costs.level)}</button><p class="hint">${Boo.t("level.hint")}</p></section>`;
    };
    const foreign = (info, model) => `${table(info, model)}${gift.status === "active" ? `<button type="button" class="big-button quiet" data-act="same">${Boo.t("gift.same")}</button>` : ""}`;

    draw();
    deal?.load();
    viewer.spin(5);
    const run = async (action) => { if (busy) return; busy = true; sheet.root.classList.add("busy"); try { await action(); } catch (error) { if (error.code === "not_enough") Boo.openWallet(true); else Boo.problem(error); const fresh = state.gifts.items.find((item) => item.id === id); if (fresh) { gift = fresh; draw(); } } finally { busy = false; sheet.root.classList.remove("busy"); } };
    const save = async (body) => { gift = (await Boo.post(`/api/gifts/${id}/settings`, body)).gift; setItem(gift); draw(); };

    sheet.body.addEventListener("click", (event) => {
      const act = event.target.closest("[data-act]")?.dataset.act, reroll = event.target.closest("[data-reroll]"), who = event.target.closest("[data-person]");
      if (who) { sheet.close(); Boo.openProfile(who.dataset.person); }
      if (act === "same") { const target = gift.owner; sheet.close(); Boo.openShop(target.username === state.me.username ? null : { username: target.username, display_name: target.name, initials: target.name[0].toUpperCase(), color: 0 }); }
      if (act === "pin") run(() => save({ pinned: !gift.pinned }));
      if (act === "hide") run(() => save({ hidden: !gift.hidden }));
      if (act === "wear") run(async () => { const worn = state.me.worn?.id === id; await save({ worn: !worn }); state.me.worn = worn ? null : { id, type: gift.type, model: gift.model, backdrop: gift.backdrop, symbol: gift.symbol, level: gift.level, number: gift.number }; draw(); Boo.emit("gifts"); Boo.sound.pop(); Boo.toast(Boo.t(worn ? "gift.takenOff" : "gift.worn"), "wear"); });
      if (act === "give") Boo.pickChat({ title: Boo.t("gift.transfer.title"), filter: (chat) => !chat.saved, onPick: (chat) => run(async () => {
        if (!await Boo.confirm({ title: Boo.t("gift.transfer.sure", { gift: Boo.giftTitle(gift) }), text: Boo.t("gift.transfer.text", { name: chat.user.display_name }), yes: Boo.t("gift.transfer") })) return;
        await Boo.giftAction(`/api/gifts/${id}/transfer`, { to: chat.username });
        if (state.me.worn?.id === id) state.me.worn = null;
        sheet.close(); dropItems([id]); Boo.openChat(chat.id);
      }) });
      if (act === "sell" && gift.model) { chooseSale(); return; }
      if (act === "sell") toShop();
      if (act === "mint") run(async () => {
        Boo.preloadGift(gift.type);
        const data = await Boo.giftAction(`/api/gifts/${id}/mint`, { keep_sender: $("[data-keep]", rest)?.checked ?? true });
        gift = data.gift;
        sheet.close(); setItem(gift);
        await Boo.reveal({ gift, title: Boo.t("mint.done"), roulette: true, actions: [{ label: Boo.t("mint.openIt"), main: true, run: () => Boo.openGift(gift.id, gift) }] });
      });
      if (act === "level") run(() => levelUp());
      if (reroll) run(async () => {
        const part = reroll.dataset.reroll;
        const data = await Boo.giftAction(`/api/gifts/${id}/reroll`, { part });
        const pool = Object.keys(part === "backdrop" ? state.catalog.backdrops : state.catalog.symbols), final = data.gift;
        for (let i = 0; i < (Boo.calm() ? 0 : 11); i += 1) { gift = { ...gift, [part]: pool[Math.floor(Math.random() * pool.length)] }; Boo.dress(top, gift, 4); Boo.sound.tick(0.9 + i / 14); await Boo.wait(50 + i * i * 1.8); }
        gift = final; setItem(gift); draw(); viewer.boost = 0.6; Boo.sound.success(); Boo.buzz(25);
        Boo.toast(part === "backdrop" ? Boo.backdropName(gift.backdrop) : Boo.symbolName(gift.symbol), "palette");
      });
    });

    const toShop = () => run(async () => {
      if (!await Boo.confirm({ title: Boo.t("gift.sell.sure", { gift: Boo.giftTitle(gift) }), text: Boo.t("gift.sell.text", { n: Boo.number(gift.sell) }), yes: Boo.t("gift.sell"), danger: true })) return;
      const { price } = await Boo.giftAction(`/api/gifts/${id}/sell`, { price: gift.sell });
      if (state.me.worn?.id === id) state.me.worn = null;
      sheet.close(); dropItems([id]); Boo.sound.pop(); Boo.toast(`+${Boo.number(price)} Boo`, "coin");
    });
    /** To people for any price, or to the shop at once for less. */
    function chooseSale() {
      const choice = Boo.sheet({ label: Boo.t("gift.sell"), html: `<h2 class="sheet-title">${Boo.t("sale.where")}</h2><button type="button" class="line card way" data-people><i class="tile" style="--tile:#0b9f93">${Boo.icon("gavel")}</i><span><b>${Boo.t("sale.people")}</b><small>${Boo.t("sale.people.text")}</small></span>${Boo.icon("forward_small", "go")}</button><button type="button" class="line card way" data-shop><i class="tile" style="--tile:#8a5cf5">${Boo.icon("coin")}</i><span><b>${Boo.t("sale.shop")}</b><small>${Boo.t("sale.shop.text")}</small></span><em class="good">+${Boo.number(gift.sell)}</em></button>` });
      choice.body.addEventListener("click", (event) => {
        if (event.target.closest("[data-people]")) { choice.close(); Boo.openSell(gift, () => deal.load()); }
        if (event.target.closest("[data-shop]")) { choice.close(); toShop(); }
      });
    }

    async function levelUp() {
      const request = Boo.giftAction(`/api/gifts/${id}/level`, { cost: gift.costs.level }), quick = Boo.calm();
      if (!quick) { Boo.sound.charge(0.85); top.classList.add("charging"); viewer.spin(16); viewer.boost = 1; }
      let data;
      try { [data] = await Promise.all([request, Boo.wait(quick ? 0 : 880)]); } finally { top.classList.remove("charging"); }
      gift = data.gift; setItem(gift); draw();
      const burst = Boo.element(`<div class="level-burst ${data.success ? "good" : "bad"}" style="--l:${Boo.levelColor(Math.max(1, data.success ? data.to : data.from))}"><i></i><b>${data.success ? `+${data.to}` : data.to === data.from ? Boo.t("level.noLuck") : `+${data.from} → +${data.to}`}</b></div>`);
      top.append(burst);
      setTimeout(() => burst.remove(), 1300);
      if (data.success) {
        const big = data.to >= 7;
        Boo.sound[big ? "jackpot" : "success"](); Boo.buzz(big ? [30, 40, 30, 40, 80] : [25, 30, 30]);
        viewer.boost = 1; viewer.spin(9);
        if (big) Boo.confetti(sheet.sheet, [Boo.levelColor(data.to), "#fff", "#ffd23f"], 110);
      } else { Boo.sound.fail(); Boo.buzz(120); top.classList.add("shake"); setTimeout(() => top.classList.remove("shake"), 450); }
    }
  };

  /* ---- daily bonus ---- */
  Boo.openDaily = () => {
    const daily = state.gifts.daily, today = daily.available ? daily.streak + 1 : daily.streak;
    const sheet = Boo.sheet({ label: Boo.t("daily.title"), html: `<div class="daily"><img src="${Boo.asset(`stickers/${daily.available ? "gift" : "sleep"}.webp`)}" alt=""><h2>${Boo.t("daily.title")}</h2><p>${Boo.t(daily.available ? "daily.text" : "daily.done")}</p><div class="days">${daily.amounts.map((amount, index) => { const day = index + 1, last = day === daily.amounts.length; const got = day < today || (!daily.available && day <= today), now = daily.available && (day === today || (last && today > day)); return `<div class="${got && !now ? "got" : ""} ${now ? "now" : ""}"><small>${Boo.t("daily.day", { n: day })}</small>${got && !now ? Boo.icon("check") : Boo.coin()}<b>${amount}</b></div>`; }).join("")}</div><button type="button" class="big-button ${daily.available ? "shine" : ""}" ${daily.available ? "" : "disabled"}>${daily.available ? `${Boo.t("daily.take")} ${Boo.price(daily.amount)}` : Boo.t("daily.tomorrow")}</button></div>` });
    $(".big-button", sheet.body).addEventListener("click", async (event) => {
      event.currentTarget.disabled = true;
      try {
        const data = await Boo.giftAction("/api/gifts/daily");
        state.gifts.daily = data.daily;
        Boo.sound.success(); Boo.buzz([20, 30, 40]);
        Boo.confetti(sheet.sheet, ["#ffd23f", "#8a5cf5", "#6fe3ff", "#ff6fae"], 100);
        Boo.toast(`+${data.amount} Boo`, "coin"); Boo.emit("gifts");
        setTimeout(() => sheet.close(), 1100);
      } catch (error) { Boo.problem(error); }
    });
  };
})(window.Boo = window.Boo || {});
