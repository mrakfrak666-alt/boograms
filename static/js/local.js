/* Boogram on one phone, without a server and without a network: this file answers instead of the server.
   The people are characters of the game, the rules of gifts, the market and the games are the real ones
   (they come from /offline.json, see offline.py). Nothing leaves the phone. */
(function (Boo) {
  "use strict";
  const ME = 1, HOST = 2, SAVED = 3, MINUTE = 60000, HOUR = 3600000, DAY = 86400000;
  const { state } = Boo, DEMO = Boo.config.demo; // the demo starts with a big collection and ready chats
  const own3 = (texts) => (Array.isArray(texts) ? texts[["ru", "uk", "en"].indexOf(Boo.lang)] : texts); // [Russian, Ukrainian, English]
  const files = {}, blobs = new Map(), handlers = {}, queues = {};
  let db, cat, extra, errors;

  /* ---- helpers ---- */
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
  const oneOf = (list) => list[Math.floor(random() * list.length)];
  const iso = (ago = 0) => new Date(Date.now() - ago).toISOString();
  const hex = (buffer) => [...new Uint8Array(buffer)].map((value) => value.toString(16).padStart(2, "0")).join("");
  const sha = async (text) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const newSeed = () => hex(crypto.getRandomValues(new Uint8Array(32)));
  const problem = (code, status = 400) => Object.assign(new Error(code), { code, status });
  const keep = (blob, id = Boo.key()) => { const url = URL.createObjectURL(blob); files[id] = url; blobs.set(url, blob); return id; };

  /* ---- gift rules, the same as gifts.py ---- */
  const kind = (type) => cat.gifts[type];
  const paid = (type) => kind(type).price + kind(type).mint_cost;
  const modelValue = (type, model) => paid(type) * extra.model_factor[Object.keys(kind(type).models).indexOf(model)];
  const lookFactor = (gift) => extra.backdrop_factor[cat.backdrops[gift.backdrop].tier] * extra.symbol_factor[cat.symbols[gift.symbol].tier];
  const baseValue = (gift) => modelValue(gift.type, gift.model) * lookFactor(gift);
  const giftValue = (gift) => (gift.model ? Math.max(1, Math.floor(baseValue(gift) * cat.levels.factor[gift.level])) : kind(gift.type).price);
  const sellPrice = (gift) => Math.max(1, Math.floor(giftValue(gift) * (gift.model ? extra.sell_collectible : extra.sell_regular)));
  const levelCost = (gift) => Math.max(5, Math.ceil(baseValue(gift) * extra.level_fee[gift.level]));
  const rerollCost = (gift, part) => Math.max(5, Math.round(paid(gift.type) * (part === "backdrop" ? 0.2 : 0.12)));
  const rarity = (type, model) => kind(type).models[model].tier;

  function craftOutcomes(items) {
    const total = items.reduce((sum, gift) => sum + giftValue(gift), 0), mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
    const looks = mean(items.map((gift) => extra.backdrop_factor[cat.backdrops[gift.backdrop].tier])) * mean(items.map((gift) => extra.symbol_factor[cat.symbols[gift.symbol].tier]));
    const pool = [...new Set(items.map((gift) => gift.type))].sort().flatMap((type) => {
      const share = items.filter((gift) => gift.type === type).length / items.length;
      return Object.entries(kind(type).models).map(([model, info]) => ({ type, model, tier: info.tier, weight: share * (info.weight || extra.mythic_weight), value: modelValue(type, model) * looks }));
    });
    const unit = mean(pool.map((entry) => entry.value)), target = cat.craft.return * total;
    const spread = (tilt) => { const weights = pool.map((entry) => entry.weight * (entry.value / unit) ** tilt), sum = weights.reduce((all, weight) => all + weight, 0); return weights.map((weight) => weight / sum); };
    let low = -12, high = 12;
    for (let step = 0; step < 60; step += 1) {
      const middle = (low + high) / 2, average = spread(middle).reduce((sum, chance, index) => sum + chance * pool[index].value, 0);
      if (average < target) low = middle; else high = middle;
    }
    return spread(low).map((chance, index) => ({ ...pool[index], chance, value: Math.floor(pool[index].value) }));
  }
  /** Same formula as gifts.Roller: HMAC-SHA256(server seed, "client seed:number"). */
  async function roller(body) {
    const seed = db.seed, client = body.client_seed || "demo", encode = new TextEncoder();
    const secret = await crypto.subtle.importKey("raw", encode.encode(seed), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    let index = 0;
    db.seed = newSeed();
    const next = async () => parseInt(hex(await crypto.subtle.sign("HMAC", secret, encode.encode(`${client}:${index++}`))).slice(0, 13), 16) / 2 ** 52;
    const pick = async (options) => { let point = await next() * options.reduce((sum, [, weight]) => sum + weight, 0); for (const [value, weight] of options) { point -= weight; if (point < 0) return value; } return options[options.length - 1][0]; };
    const weights = (list, except) => Object.entries(list).filter(([name, info]) => info.weight && name !== except).map(([name, info]) => [name, info.weight]);
    return { next, pick, model: (type) => pick(weights(kind(type).models)), backdrop: (except) => pick(weights(cat.backdrops, except)), symbol: (except) => pick(weights(cat.symbols, except)), proof: { server_seed: seed, seed_hash: await sha(seed), client_seed: client } };
  }

  /* ---- what the server would answer ---- */
  const person = (id) => db.users[id], nameOf = (id) => own3(person(id).name);
  const giftById = (id) => db.gifts.find((gift) => gift.id === id);
  function userCard(id) {
    const user = person(id), worn = user.worn && giftById(user.worn);
    return {
      id, username: user.username, display_name: own3(user.name), initials: own3(user.name).split(/\s+/).slice(0, 2).map((part) => [...part][0]).join("").toUpperCase(), color: id % 7,
      system: user.username.startsWith("_"), character: !DEMO && id > SAVED, bio: own3(user.bio) || "", avatar: user.avatar ? `/media/${user.avatar}` : null, last_seen: user.seen || iso(), online: Boolean(user.online),
      worn: worn && worn.owner === id && worn.status === "active" ? { id: worn.id, type: worn.type, model: worn.model, backdrop: worn.backdrop, symbol: worn.symbol, level: worn.level, number: worn.number } : null,
    };
  }
  function giftCard(gift, viewer = ME) {
    const mine = gift.owner === viewer, name = (id) => ({ username: person(id).username, name: nameOf(id) });
    const card = { id: gift.id, type: gift.type, price: kind(gift.type).price, note: gift.note || "", number: gift.number || null, model: gift.model || null, backdrop: gift.backdrop || null, symbol: gift.symbol || null, level: gift.level || 0, origin: gift.origin || "shop", status: gift.status, time: gift.time, lot: gift.lot || null, hidden: Boolean(gift.hidden), pinned: Boolean(gift.pinned), prepaid: Boolean(gift.prepaid), value: giftValue(gift), mine, anonymous: Boolean(gift.anonymous), sender: gift.sender && !gift.anonymous ? name(gift.sender) : null, owner: name(gift.owner) };
    if (mine && gift.status === "active") {
      card.sell = sellPrice(gift);
      if (gift.model) card.costs = { backdrop: rerollCost(gift, "backdrop"), symbol: rerollCost(gift, "symbol"), level: gift.level < cat.levels.max ? levelCost(gift) : null };
    }
    return card;
  }
  function messageCard(message) {
    const chat = db.chats[message.chat], mine = message.from === ME, source = message.reply_to && db.messages.find((item) => item.id === message.reply_to), gift = message.meta?.gift && giftById(message.meta.gift);
    return {
      id: message.id, conversation_id: message.chat, sender_id: message.from, from: mine ? "me" : "them", kind: message.kind, text: message.text, time: message.time, edited: Boolean(message.edited),
      read: chat.user === SAVED || !mine || message.id <= chat.theySaw, reply_to: message.reply_to || null,
      reply: source ? { id: source.id, sender_id: source.from, kind: source.kind, text: source.text.slice(0, 160), meta: source.meta || {} } : null,
      reactions: message.reactions || [], meta: message.meta || {}, gift: gift ? giftCard(gift) : null,
    };
  }
  const visible = (chat) => db.messages.filter((message) => message.chat === chat.id && message.id > (chat.cleared || 0));
  function chatCard(chat) {
    const list = visible(chat), last = list[list.length - 1], user = userCard(chat.user);
    return {
      id: chat.id, user, name: user.display_name, username: user.username, online: user.online, time: last?.time || chat.time, last: last ? messageCard(last) : null,
      unread: list.filter((message) => message.from !== ME && message.id > chat.iSaw).length, pinned: Boolean(chat.pinned), muted: Boolean(chat.muted), pinned_message: chat.pinnedMessage || null, read_only: chat.user === HOST, saved: chat.user === SAVED,
    };
  }
  const chatCards = () => Object.values(db.chats).filter((chat) => visible(chat).length || !chat.cleared).map(chatCard);
  const chatWith = (id) => Object.values(db.chats).find((chat) => chat.user === id) || (() => { const chat = { id: db.nextChat++, user: id, iSaw: 0, theySaw: 0, time: iso() }; db.chats[chat.id] = chat; return chat; })();
  const ownChat = (id) => { const chat = db.chats[id]; if (!chat) throw problem("conversation_not_found", 404); return chat; };
  /** By any username a person shows. */
  const findUser = (name) => { const wanted = String(name || "").replace(/^@/, "").toLowerCase(); return Number(Object.keys(db.users).find((id) => person(id).username.toLowerCase() === wanted)) || db.names.find((row) => row.name === wanted && row.owner && !row.hidden)?.owner || null; };
  const today = () => new Date().toDateString(), yesterday = () => new Date(Date.now() - DAY).toDateString();
  function daily() {
    const taken = db.daily.day === today(), streak = taken || db.daily.day === yesterday() ? db.daily.streak : 0, midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    return { available: !taken, streak, amounts: extra.daily, amount: extra.daily[Math.min(Math.max(taken ? streak : streak + 1, 1), extra.daily.length) - 1], next_at: midnight.toISOString() };
  }
  const wallet = async () => ({ balance: db.balance, seed_hash: await sha(db.seed) });
  const giftState = async () => ({ ...await wallet(), names: namesOf(ME), held: held(), daily: daily(), sold: { ...db.sold }, feed: db.feed.slice(0, 15), items: db.gifts.filter((gift) => gift.owner === ME && gift.status === "active").sort((a, b) => Boolean(b.pinned) - Boolean(a.pinned) || b.time.localeCompare(a.time)).map((gift) => giftCard(gift)) });

  function post(chat, from, text, options = {}) {
    const message = { id: db.nextMessage++, chat: chat.id, from, kind: "text", text, time: iso(), meta: {}, reactions: [], ...options };
    db.messages.push(message);
    if (from === ME) chat.iSaw = message.id;
    return message;
  }
  const tell = (name, data) => setTimeout(() => { for (const handler of handlers[name] || []) handler(data); }, 0);
  const show = (message, event = "new_message") => { tell(event, messageCard(message)); save(); };

  /* ---- gift actions ---- */
  const history = (type, data) => { db.history.unshift({ kind: type, time: iso(), ...data }); db.history.length = Math.min(db.history.length, 30); };
  const money = (delta, reason, note = "") => { if (db.balance + delta < 0) throw problem("not_enough"); db.balance += delta; db.ledger.unshift({ delta, reason, note, created_at: iso() }); db.ledger.length = Math.min(db.ledger.length, 40); };
  const own = (id, unique, listed = false) => { const gift = giftById(id); if (!gift || gift.owner !== ME || gift.status !== "active") throw problem("gift_gone", 404); if (gift.lot && !listed) throw problem("on_sale", 409); if (unique === true && !gift.model) throw problem("gift_regular"); if (unique === false && gift.model) throw problem("gift_unique"); return gift; };
  const spend = (items, status) => { for (const gift of items) Object.assign(gift, { status, hidden: false, pinned: false }); };
  const create = (type, data) => { const gift = { id: Boo.key(), type, owner: ME, sender: null, level: 0, status: "active", time: iso(), ...data }; db.gifts.push(gift); return gift; };
  const nextNumber = (type) => (db.minted[type] = (db.minted[type] || 0) + 1);
  const sell = (type) => { const supply = kind(type).supply; if (!supply) return; if ((db.sold[type] || 0) >= supply) throw problem("sold_out"); db.sold[type] = (db.sold[type] || 0) + 1; tell("gift_sold", { type, sold: db.sold[type] }); };
  const news = (type, id, gift, chance) => { const win = { kind: type, type: gift.type, model: gift.model, backdrop: gift.backdrop, symbol: gift.symbol, chance, value: giftValue(gift), time: iso(), username: person(id).username, name: nameOf(id) }; db.feed.unshift(win); db.feed.length = Math.min(db.feed.length, 15); tell("gift_feed", win); };
  const fresh = async (type, roll) => ({ model: await roll.model(type), backdrop: await roll.backdrop(), symbol: await roll.symbol(), number: nextNumber(type) });

  const actions = {
    async daily() { const now = daily(); if (!now.available) throw problem("bonus_taken", 409); money(now.amount, "daily"); db.daily = { day: today(), streak: now.streak + 1 }; return { amount: now.amount, daily: daily() }; },
    async buy(body) {
      const type = body.type, to = body.to ? findUser(body.to) : null, prepaid = Boolean(to && body.prepay);
      money(-(kind(type).price + (prepaid ? kind(type).mint_cost : 0)), "gift", type);
      sell(type);
      const gift = create(type, { owner: to || ME, sender: to ? ME : null, note: to ? String(body.note || "").trim().slice(0, 255) : "", anonymous: Boolean(to && body.anonymous), prepaid });
      if (!to) return { gift: giftCard(gift), conversation_id: null };
      const chat = chatWith(to), message = post(chat, ME, "", { kind: "gift", meta: { gift: gift.id, action: "sent" } });
      show(message); answerLater(chat, message);
      return { gift: giftCard(gift), conversation_id: chat.id };
    },
    async mint(body, id) {
      const gift = own(id, false), cost = gift.prepaid ? 0 : kind(gift.type).mint_cost;
      if (cost) money(-cost, "mint", gift.type);
      const roll = await roller(body);
      Object.assign(gift, await fresh(gift.type, roll), { prepaid: false }, body.keep_sender === false ? { sender: null, note: "", anonymous: false } : {});
      await record("gift", id, "mint", null, ME);
      history("mint", { gift: giftCard(gift), cost });
      if (["epic", "legendary"].includes(rarity(gift.type, gift.model))) news("mint", ME, gift, kind(gift.type).models[gift.model].weight / 1000);
      return { gift: giftCard(gift), cost, proof: roll.proof };
    },
    async level(body, id) {
      const gift = own(id, true), from = gift.level, chance = cat.levels.chance[from], cost = levelCost(gift);
      if (from >= cat.levels.max) throw problem("gift_max");
      money(-cost, "level", gift.type);
      const roll = await roller(body), value = await roll.next(), success = value < chance;
      gift.level = success ? from + 1 : cat.levels.safe.includes(from) ? from : from - 1;
      if (success && gift.level >= 8) news("level", ME, gift, chance);
      history("level", { gift: giftCard(gift), success, from, to: gift.level });
      return { gift: giftCard(gift), success, roll: value, chance, from, to: gift.level, cost, proof: roll.proof };
    },
    async reroll(body, id) {
      const gift = own(id, true), before = gift[body.part];
      money(-rerollCost(gift, body.part), "reroll", gift.type);
      const roll = await roller(body);
      gift[body.part] = await roll[body.part](before);
      history("reroll", { gift: giftCard(gift), part: body.part });
      return { gift: giftCard(gift), part: body.part, before, proof: roll.proof };
    },
    async sell(body, id) { const gift = own(id), price = sellPrice(gift); spend([gift], "sold"); money(price, "sell", gift.type); return { sold: id, price }; },
    async transfer(body, id) {
      const gift = own(id, true), to = findUser(body.to);
      if (!to || to === ME) throw problem("user_not_found", 404);
      Object.assign(gift, { owner: to, sender: ME, note: "", anonymous: false, hidden: false, pinned: false });
      await record("gift", id, "transfer", ME, to);
      const chat = chatWith(to), message = post(chat, ME, "", { kind: "gift", meta: { gift: id, action: "transfer" } });
      show(message); answerLater(chat, message);
      return { transferred: id, conversation_id: chat.id };
    },
    async craft(body) {
      const items = body.ids.map((id) => own(id, true)), roll = await roller(body), outcome = await roll.pick(craftOutcomes(items).map((entry) => [entry, entry.chance]));
      const backdrop = items[Math.floor(await roll.next() * items.length)].backdrop, symbol = items[Math.floor(await roll.next() * items.length)].symbol, number = items.find((gift) => gift.type === outcome.type).number;
      spend(items, "melted");
      const gift = create(outcome.type, { model: outcome.model, backdrop, symbol, number, origin: "craft" });
      await record("gift", gift.id, "craft", null, ME);
      if (["epic", "legendary", "mythic"].includes(outcome.tier)) news("craft", ME, gift, outcome.chance);
      history("craft", { gift: giftCard(gift), tier: outcome.tier });
      return { gift: giftCard(gift), tier: outcome.tier, chance: outcome.chance, used: body.ids, proof: roll.proof };
    },
    async upgrader(body) {
      const items = body.ids.map((id) => own(id)), { type, model } = body.target, boo = body.boo || 0;
      const stake = items.reduce((sum, gift) => sum + giftValue(gift), 0) + boo, value = model ? Math.floor(modelValue(type, model)) : kind(type).price;
      const chance = Math.floor(Math.min(1, cat.upgrader.return * stake / value) * 10000 + 1e-9) / 10000;
      if (chance > cat.upgrader.max) throw problem("target_cheap");
      if (chance < cat.upgrader.min) throw problem("target_far");
      if (boo) money(-boo, "upgrader", type);
      const zones = body.zones || 1, turn = body.turn || 0;
      const roll = await roller(body), point = await roll.next(), win = window.Boo.landsInZone(point, chance, zones, turn);
      let gift = null;
      if (win) { sell(type); gift = create(type, { origin: "upgrader", ...(model ? await fresh(type, { ...roll, model: async () => model }) : {}) }); if (model) { news("upgrader", ME, gift, chance); await record("gift", gift.id, "upgrader", null, ME); } }
      spend(items, "burned");
      const result = { win, roll: point, chance, zones, turn, stake, value, target: { type, model: model || null }, used: body.ids, boo, gift: gift && giftCard(gift) };
      history("upgrader", result);
      return { ...result, proof: roll.proof };
    },
  };

  /* ---- usernames, sending Boo and Boogment: the same rules as market.py and market_api.py ---- */
  let turn = Promise.resolve();
  /** Deals wait for each other, like behind the shared row in the database. */
  const inTurn = (step) => { const run = turn.then(step); turn = run.catch(() => {}); return run; };
  const later = (hours) => new Date(Date.now() + hours * HOUR).toISOString();
  const nameRow = (name) => db.names.find((row) => row.name === name);
  const namePrice = (name) => cat.names.prices[name.length] || cat.names.prices.long;
  const nameValue = (row) => Math.max(1, Math.floor(namePrice(row.name) * cat.names.factor[row.model] * lookFactor(row)));
  const thingRow = (sort, asset) => (sort === "name" ? nameRow(asset) : giftById(asset));
  const thingValue = (sort, row) => (sort === "name" ? nameValue(row) : giftValue(row));
  const thingCard = (sort, row, viewer = ME) => (sort === "name" ? nameCard(row, viewer) : giftCard(row, viewer));
  const label = (sort, row) => (sort === "name" ? `@${row.name}` : row.type);
  const who = (id) => (id ? { username: person(id).username, name: nameOf(id) } : null);
  const snapshot = (sort, row) => ({ type: sort === "name" ? "name" : row.type, ...(sort === "name" ? { name: row.name } : { id: row.id, level: row.level || 0 }), model: row.model, backdrop: row.backdrop, symbol: row.symbol, number: row.number || null });
  function nameCard(row, viewer = ME) {
    const mine = row.owner === viewer, main = Boolean(row.owner) && person(row.owner).username === row.name;
    return { type: "name", name: row.name, number: row.number || null, model: row.model || null, backdrop: row.backdrop || null, symbol: row.symbol || null, level: 0, shown: !row.hidden, lot: row.lot || null, time: row.time, mine, main, price: namePrice(row.name), value: row.model ? nameValue(row) : 0, owner: row.owner && (mine || !row.hidden) ? who(row.owner) : null };
  }
  const namesOf = (id, viewer = ME) => db.names.filter((row) => row.owner === id && (id === viewer || !row.hidden)).map((row) => nameCard(row, viewer)).sort((a, b) => b.main - a.main || b.shown - a.shown || (a.number || 0) - (b.number || 0));
  const held = () => db.lots.filter((lot) => lot.status === "open" && lot.bidder === ME).reduce((sum, lot) => sum + lot.bid, 0) + db.offers.filter((offer) => offer.status === "open" && offer.user === ME).reduce((sum, offer) => sum + offer.amount, 0);

  const weighted = (list) => { let point = random() * list.reduce((sum, [, weight]) => sum + weight, 0); for (const [value, weight] of list) { point -= weight; if (point < 0) return value; } return list[0][0]; };
  const chancesOf = (list, mythic = 0) => Object.entries(list).map(([id, info]) => [id, info.weight || mythic]).filter(([, weight]) => weight);
  const randomLook = () => ({ model: weighted(chancesOf(cat.names.models, 4)), backdrop: weighted(chancesOf(cat.backdrops)), symbol: weighted(chancesOf(cat.symbols)) });
  const houseLook = () => { const [a, b] = [randomLook(), randomLook()]; return cat.names.models[a.model].weight < cat.names.models[b.model].weight ? a : b; };

  const nextBid = (lot) => { if (!lot.bid) return lot.price; const next = lot.bid + Math.max(1, Math.ceil(lot.bid * cat.market.step - 1e-9)); return lot.buy_now ? Math.min(next, lot.buy_now) : next; };
  const lowestOffer = (value) => Math.max(cat.market.min, Math.ceil(value * cat.market.offer_share - 1e-9));
  const sellerGets = (price) => price - Math.ceil(price * cat.market.fee - 1e-9);
  const lotCard = (lot, viewer = ME) => ({ id: lot.id, kind: lot.kind, asset: lot.asset, mode: lot.mode, price: lot.price, buy_now: lot.buy_now || null, bid: lot.bid || null, bids: lot.log.length, status: lot.status, opened_at: lot.opened_at, ends_at: lot.ends_at || null, closed_at: lot.closed_at || null, next: lot.mode === "auction" && lot.status === "open" ? nextBid(lot) : null, seller_id: lot.seller || null, bidder_id: lot.bidder || null, seller: who(lot.seller), bidder: who(lot.bidder), item: thingCard(lot.kind, thingRow(lot.kind, lot.asset), viewer) });
  const shout = (lot) => { if (thingRow(lot.kind, lot.asset)) tell("market_lot", lotCard(lot, 0)); };
  const openLot = (id) => { const lot = db.lots.find((item) => item.id === id); if (!lot || lot.status !== "open" || (lot.ends_at && lot.ends_at <= iso())) throw problem("lot_closed", 409); return lot; };
  const addLot = (sort, asset, data) => { const lot = { id: Boo.key(), kind: sort, asset, seller: null, mode: "auction", price: 10, bid: null, bidder: null, log: [], status: "open", opened_at: iso(), ...data }; db.lots.push(lot); thingRow(sort, asset).lot = lot.id; return lot; };
  const notice = (event, item, more = {}) => { const chat = chatWith(HOST); show(post(chat, HOST, "", { kind: "market", meta: { event, item, ...more } })); };
  const mineChanged = () => tell("gifts_changed", { key: "" });

  /** One more line in the history of a thing; its fingerprint covers the line before. */
  async function record(sort, asset, event, from, to, price = null, time = iso()) {
    const last = db.deeds.filter((deed) => deed.kind === sort && deed.asset === asset).pop();
    db.deeds.push({ kind: sort, asset, event, from_id: from, to_id: to, price, time, hash: await sha(JSON.stringify([last?.hash || "", sort, asset, event, from, to, price, time])) });
  }
  function returnOffer(offer, status, event) {
    offer.status = status;
    if (offer.user !== ME) return;
    const row = thingRow(offer.kind, offer.asset);
    money(offer.amount, "offer_back", row ? label(offer.kind, row) : "");
    if (event && row) notice(event, snapshot(offer.kind, row), { price: offer.amount });
    mineChanged();
  }
  const openOffers = (sort, asset) => db.offers.filter((offer) => offer.status === "open" && offer.kind === sort && offer.asset === asset);
  async function deliver(sort, asset, winner, price, event) {
    const row = thingRow(sort, asset), seller = row.owner || null;
    if (sort === "name") Object.assign(row, { owner: winner, number: row.number || (db.nameNumber += 1), hidden: false, lot: null }); else Object.assign(row, { owner: winner, sender: null, note: "", anonymous: false, hidden: false, pinned: false, lot: null });
    if (seller && person(seller).worn === asset) { person(seller).worn = null; tell("person_updated", { user: userCard(seller) }); }
    const item = snapshot(sort, row);
    if (seller === ME) { money(sellerGets(price), "lot_sold", label(sort, row)); notice("sold", item, { price, income: sellerGets(price), person: who(winner) }); }
    await record(sort, asset, event, seller, winner, price);
    for (const offer of openOffers(sort, asset)) returnOffer(offer, "returned", "offer_back");
    if (seller === ME || winner === ME) mineChanged();
    return item;
  }
  const close = (lot, status) => { Object.assign(lot, { status, closed_at: iso() }); shout(lot); };
  async function finishAuction(lot) {
    const row = thingRow(lot.kind, lot.asset);
    if (lot.bidder) {
      const item = await deliver(lot.kind, lot.asset, lot.bidder, lot.bid, "auction");
      close(lot, "sold");
      if (lot.bidder === ME) notice("won", item, { price: lot.bid });
    } else if (lot.seller) {
      row.lot = null; close(lot, "ended");
      if (lot.seller === ME) { notice("unsold", snapshot(lot.kind, row)); mineChanged(); }
    } else { db.names = db.names.filter((item) => item !== row); db.lots = db.lots.filter((item) => item !== lot); }
  }
  async function placeBid(lot, bidder, amount) {
    if (lot.mode !== "auction") throw problem("lot_closed", 409);
    if (lot.seller === bidder) throw problem("own_lot");
    if (lot.bidder === bidder) throw problem("bid_leading");
    if (!Number.isInteger(amount) || amount > cat.market.max) throw problem("price_range");
    if (amount < nextBid(lot)) throw problem("bid_low", 409);
    const row = thingRow(lot.kind, lot.asset), bid = lot.buy_now ? Math.min(amount, lot.buy_now) : amount;
    if (bidder === ME) money(-bid, "bid", label(lot.kind, row));
    if (lot.bidder === ME) { money(lot.bid, "bid_back", label(lot.kind, row)); notice("outbid", snapshot(lot.kind, row), { price: bid }); mineChanged(); }
    const last = new Date(Date.now() + cat.market.last_call * 1000).toISOString();
    Object.assign(lot, { bid, bidder, ends_at: lot.ends_at > last ? lot.ends_at : last });
    lot.log.unshift({ user: bidder, amount: bid, time: iso() });
    shout(lot);
    if (lot.buy_now && bid >= lot.buy_now) await finishAuction(lot);
  }
  /** Close what is over, return old offers and keep names of the house on sale. */
  async function settle() {
    const now = iso();
    for (const lot of db.lots.filter((item) => item.status === "open" && item.ends_at && item.ends_at <= now).sort((a, b) => a.ends_at.localeCompare(b.ends_at))) await finishAuction(lot);
    for (const offer of db.offers.filter((item) => item.status === "open" && (item.ends_at <= now || (item.kind === "gift" && giftById(item.asset)?.status !== "active")))) returnOffer(offer, "expired", "offer_back");
    const free = extra.house_names.filter((name) => !nameRow(name));
    while (db.lots.filter((lot) => lot.status === "open" && !lot.seller).length < 8 && free.length) {
      const [name] = free.splice(Math.floor(random() * free.length), 1);
      db.names.push({ name, owner: null, time: now, ...houseLook() });
      shout(addLot("name", name, { price: Math.max(cat.market.min, Math.round(namePrice(name) * 0.4 / 10) * 10), ends_at: later(oneOf([0.1, 0.4, 2, 6, 16, 28]) + random()) }));
    }
    db.lots = [...db.lots.filter((lot) => lot.status === "open"), ...db.lots.filter((lot) => lot.status !== "open").slice(-60)];
  }

  const RESERVED = /^(admin|administrator|support|moderator|official|boogram|boogment|security|system|root|help|service|staff)(_|$|\d)/;
  const closedName = (name, free) => (!/^[a-z][a-z0-9_]{2,24}$/.test(name) || (free && name.length < cat.names.free_length) ? "invalid_username" : RESERVED.test(name) ? "reserved_username" : null);
  const ownName = (name, unique) => {
    const row = nameRow(Boo.cleanName(name));
    if (!row || row.owner !== ME) throw problem("name_gone", 404);
    if (row.lot) throw problem("on_sale", 409);
    if (unique === true && !row.number) throw problem("name_plain");
    if (unique === false && row.number) throw problem("name_minted");
    return row;
  };
  const myNames = () => { tell("person_updated", { user: userCard(ME) }); return { names: namesOf(ME), user: userCard(ME) }; };
  const setMain = (name) => { person(ME).username = name; };
  const price = (value, low = cat.market.min) => { if (!Number.isInteger(value) || value < low || value > cat.market.max) throw problem("price_range"); return value; };
  const ownThing = (sort, asset) => { if (sort === "gift") return own(asset, true); const row = ownName(asset, true); if (person(ME).username === row.name) throw problem("name_main"); return row; };
  const bought = (lot) => ({ lot: lot.id, won: lot.status === "sold" && lot.bidder === ME, item: thingCard(lot.kind, thingRow(lot.kind, lot.asset)), price: lot.bid });
  const offerOf = (id) => { const offer = db.offers.find((item) => item.id === id && item.status === "open"); if (!offer) throw problem("offer_gone", 409); return offer; };
  const offerCard = (offer, withItem) => ({ id: offer.id, kind: offer.kind, asset: offer.asset, amount: offer.amount, time: offer.time, ends_at: offer.ends_at, mine: offer.user === ME, username: person(offer.user).username, name: nameOf(offer.user), ...(withItem ? { item: thingCard(offer.kind, thingRow(offer.kind, offer.asset)) } : {}) });
  async function makeOffer(user, sort, asset, amount) {
    const row = thingRow(sort, asset);
    if (!row?.owner || !row.number || row.status === "sold") throw problem(sort === "gift" ? "gift_gone" : "name_gone", 404);
    if (row.owner === user) throw problem("own_lot");
    if (row.lot) throw problem("on_sale", 409);
    price(amount);
    if (amount < lowestOffer(thingValue(sort, row))) throw problem("offer_low");
    for (const old of openOffers(sort, asset)) if (old.user === user) returnOffer(old, "replaced");
    if (user === ME) money(-amount, "offer", label(sort, row));
    const offer = { id: Boo.key(), kind: sort, asset, user, amount, value: thingValue(sort, row), status: "open", time: iso(), ends_at: later(cat.market.offer_hours) };
    db.offers.push(offer);
    if (row.owner === ME) { notice("offer", snapshot(sort, row), { price: amount, person: who(user) }); mineChanged(); }
    return offer;
  }
  async function acceptOffer(offer) {
    const seller = thingRow(offer.kind, offer.asset).owner;
    offer.status = "accepted";
    const item = await deliver(offer.kind, offer.asset, offer.user, offer.amount, "offer");
    const lot = { id: Boo.key(), kind: offer.kind, asset: offer.asset, seller, mode: "offer", price: offer.amount, bid: offer.amount, bidder: offer.user, log: [{ user: offer.user, amount: offer.amount, time: offer.time }], opened_at: offer.time };
    db.lots.push(lot); close(lot, "sold");
    if (offer.user === ME) notice("offer_accepted", item, { price: offer.amount });
  }

  Object.assign(actions, {
    async nameMint(body, name) {
      const row = ownName(name, false), cost = namePrice(row.name);
      if (closedName(row.name)) throw problem("name_closed");
      money(-cost, "name_mint", `@${row.name}`);
      const roll = await roller(body);
      Object.assign(row, { model: await roll.pick(chancesOf(cat.names.models)), backdrop: await roll.backdrop(), symbol: await roll.symbol(), number: (db.nameNumber += 1), time: iso() });
      await record("name", row.name, "mint", null, ME);
      return { item: nameCard(row), cost, proof: roll.proof };
    },
    async nameTransfer(body, name) {
      const row = ownName(name, true), to = findUser(body.to);
      if (person(ME).username === row.name) throw problem("name_main");
      if (!to || to === ME) throw problem("user_not_found", 404);
      Object.assign(row, { owner: to, hidden: false });
      await record("name", row.name, "transfer", ME, to);
      const chat = chatWith(to), message = post(chat, ME, "", { kind: "name", meta: { item: snapshot("name", row) } });
      show(message); answerLater(chat, message);
      return { transferred: row.name, conversation_id: chat.id };
    },
    async send(body) {
      const to = findUser(body.to), amount = body.amount;
      if (!to || to === ME) throw problem("user_not_found", 404);
      if (!Number.isInteger(amount) || amount < 1 || amount > cat.market.send_limit) throw problem("price_range");
      money(-amount, "send", `@${person(to).username}`);
      const chat = chatWith(to), message = post(chat, ME, String(body.note || "").trim().slice(0, 120), { kind: "boo", meta: { amount } });
      show(message); answerLater(chat, message);
      return { sent: amount, conversation_id: chat.id };
    },
    async sellThing(body) {
      const row = ownThing(body.kind, body.asset), start = price(body.price), auction = body.mode === "auction";
      const lot = addLot(body.kind, body.asset, { seller: ME, mode: auction ? "auction" : "sale", price: start, ...(auction ? { ends_at: later(body.hours), ...(body.buy_now ? { buy_now: price(body.buy_now, start + 1) } : {}) } : {}) });
      row.lot = lot.id; shout(lot);
      return { lot: lot.id };
    },
    async cancelLot(body) { const lot = openLot(body.lot); if (lot.seller !== ME) throw problem("lot_closed", 409); if (lot.log.length) throw problem("lot_has_bids", 409); thingRow(lot.kind, lot.asset).lot = null; close(lot, "cancelled"); return { lot: lot.id }; },
    async buyLot(body) {
      const lot = openLot(body.lot);
      if (lot.mode !== "sale") throw problem("lot_closed", 409);
      if (lot.seller === ME) throw problem("own_lot");
      if (body.price !== lot.price) throw problem("price_changed", 409);
      money(-lot.price, "lot_buy", label(lot.kind, thingRow(lot.kind, lot.asset)));
      Object.assign(lot, { bid: lot.price, bidder: ME });
      await deliver(lot.kind, lot.asset, ME, lot.price, "sale"); close(lot, "sold");
      return bought(lot);
    },
    async bid(body) { const lot = openLot(body.lot); await placeBid(lot, ME, body.amount); return bought(lot); },
    async claim(body) {
      const name = Boo.cleanName(body.name), start = namePrice(name);
      if (closedName(name)) throw problem("name_closed");
      if (nameRow(name)) throw problem("username_taken", 409);
      if (db.balance < Math.max(start, body.amount)) throw problem("not_enough");
      db.names.push({ name, owner: null, time: iso(), ...randomLook() });
      const lot = addLot("name", name, { price: start, ends_at: later(cat.market.new_name_hours) });
      await placeBid(lot, ME, body.amount);
      return bought(lot);
    },
    async offer(body) { return { offer: (await makeOffer(ME, body.kind, body.asset, body.amount)).id }; },
    async offerAccept(body, id) { const offer = offerOf(id); ownThing(offer.kind, offer.asset); if (thingValue(offer.kind, thingRow(offer.kind, offer.asset)) < offer.value) throw problem("offer_stale", 409); await acceptOffer(offer); return { sold: offer.asset, price: offer.amount, income: sellerGets(offer.amount) }; },
    async offerDecline(body, id) { const offer = offerOf(id); if (thingRow(offer.kind, offer.asset)?.owner !== ME) throw problem("offer_gone", 409); returnOffer(offer, "declined"); return { offer: id }; },
    async offerCancel(body, id) { const offer = offerOf(id); if (offer.user !== ME) throw problem("offer_gone", 409); returnOffer(offer, "cancelled"); return { offer: id }; },
  });

  /* ---- people of the demo trade too: they bid, buy, sell and answer offers ---- */
  const TRADERS = [4, 5, 6, 7, 8, 9, 10, 11];
  const others = (...ids) => TRADERS.filter((id) => !ids.includes(id));
  /** How much people are ready to pay for this lot: the same for the whole life of the lot. */
  const ceiling = (lot) => thingValue(lot.kind, thingRow(lot.kind, lot.asset)) * (0.8 + (parseInt(lot.id.replace(/\W/g, "").slice(0, 4), 16) % 100) / 130);
  const age = (moment) => Date.now() - new Date(moment);
  async function trade() {
    const open = db.lots.filter((lot) => lot.status === "open"), auctions = open.filter((lot) => lot.mode === "auction" && new Date(lot.ends_at) - Date.now() > 4000), mine = open.filter((lot) => lot.seller === ME);
    const raise = (lot) => { const low = nextBid(lot), high = Math.min(ceiling(lot), low * 1.12); return high >= low ? placeBid(lot, oneOf(others(lot.seller, lot.bidder)), low < 100 ? low : Math.round((low + (high - low) * random()) / 5) * 5 || low) : null; };
    // 1. My offers get an answer.
    const asked = db.offers.find((offer) => offer.status === "open" && offer.user === ME && age(offer.time) > 7000);
    if (asked) { if (asked.amount >= asked.value * (0.8 + random() * 0.35)) await acceptOffer(asked); else returnOffer(asked, "declined", "offer_declined"); return; }
    // 2. My lots find buyers when the price is reasonable.
    const lot = mine.length && random() < 0.75 ? oneOf(mine) : null;
    if (lot?.mode === "sale" && age(lot.opened_at) > 9000 && lot.price <= ceiling(lot) * 1.25) { const buyer = oneOf(others()); Object.assign(lot, { bid: lot.price, bidder: buyer }); await deliver(lot.kind, lot.asset, buyer, lot.price, "sale"); close(lot, "sold"); return; }
    if (lot?.mode === "auction" && nextBid(lot) <= ceiling(lot) * 1.1) { await placeBid(lot, oneOf(others(lot.bidder)), nextBid(lot)); return; }
    // 3. Someone may want what I lead, but nobody bids forever.
    const led = auctions.filter((item) => item.bidder === ME && nextBid(item) <= ceiling(item) && item.log.filter((bid) => bid.user !== ME).length < 5);
    if (led.length && random() < 0.4) { await raise(oneOf(led)); return; }
    // 4. Or make an offer for something of mine.
    const things = [...db.names.filter((row) => row.owner === ME && row.number && !row.lot && row.name !== person(ME).username).map((row) => ["name", row.name, row]), ...db.gifts.filter((gift) => gift.owner === ME && gift.status === "active" && gift.model && !gift.lot && !gift.hidden).map((gift) => ["gift", gift.id, gift])].filter(([sort, asset]) => !openOffers(sort, asset).length);
    if (things.length && random() < 0.05 && db.offers.filter((offer) => offer.status === "open" && offer.user !== ME).length < 3) { const [sort, asset, row] = oneOf(things), value = thingValue(sort, row); await makeOffer(oneOf(others()), sort, asset, Math.max(lowestOffer(value), cat.market.min, Math.round(value * (0.7 + random() * 0.7) / 5) * 5)); return; }
    // 5. Life goes on without me.
    const calm = auctions.filter((item) => item.bidder !== ME && item.seller !== ME);
    if (calm.length && random() < 0.6) { await raise(oneOf(calm)); return; }
    if (open.filter((item) => item.kind === "gift" && item.seller !== ME).length < 7) {
      const type = oneOf(Object.keys(cat.gifts).slice(0, 14)), models = Object.keys(kind(type).models), owner = oneOf(others()), gift = create(type, { owner, model: oneOf(models.slice(0, 9)), backdrop: oneOf(Object.keys(cat.backdrops)), symbol: oneOf(Object.keys(cat.symbols)), number: nextNumber(type) });
      await record("gift", gift.id, "mint", null, owner);
      shout(addLot("gift", gift.id, random() < 0.5 ? { seller: owner, mode: "sale", price: Math.max(10, Math.round(giftValue(gift) * (0.9 + random() * 0.4))) } : { seller: owner, price: Math.max(10, Math.round(giftValue(gift) * 0.4)), ends_at: later(1 + random() * 20) }));
    }
  }
  async function traders() {
    for (;;) {
      await wait(4500 + random() * 5500);
      if (document.hidden) continue;
      await inTurn(async () => { await settle(); await trade(); }).catch((error) => { if (!error.code) console.error(error); });
      save();
    }
  }

  /** What is on the market when the demo starts. */
  async function openTheMarket() { // called once, for a new game
    Object.assign(db, { names: [], lots: [], offers: [], deeds: [], nameNumber: 412 });
    for (const [id, user] of Object.entries(db.users)) if (Number(id) > SAVED || Number(id) === ME) db.names.push({ name: user.username, owner: Number(id), time: iso(90 * DAY) });
    const unique = async (name, owner, model, backdrop, symbol, number, sales = [], hidden = false) => {
      const row = { name, owner, model, backdrop, symbol, number, hidden, time: iso(60 * DAY) };
      db.names.push(row);
      const first = sales.length ? sales[0][0] : owner;
      if (first) await record("name", name, "mint", null, first, null, iso(60 * DAY));
      for (const [index, [from, paid, days, event]] of sales.entries()) await record("name", name, event || "sale", from, sales[index + 1]?.[0] || owner, paid, iso(days * DAY));
      return row;
    };
    const [first, second] = DEMO ? [ME, ME] : [7, 9]; // the demo starts with two collectible usernames of one's own
    await unique("lunar", first, "foil", "midnight", "moon", 117, [[10, 820, 9, "auction"]]); await unique("kotik", second, "gum", "rose", "paw", 254);
    await unique("sonya", 4, "gold", "ruby", "heart", 31); await unique("x25", 5, "lava", "onyx", "flame", 77, [[6, 2100, 31], [8, 3900, 12, "auction"]]); await unique("taras", 8, "copper", "ocean", "anchor", 58); await unique("orbit", 10, "galaxy", "midnight", "star", 9, [[7, 700, 20]]); await unique("snow", 11, "holo", "azure", "snow", 4, [[4, 1650, 25, "auction"]]);
    await unique("pixel", 6, "neon", "graphite", "gem", 143); await unique("meow", 7, "jelly", "lavender", "paw", 190); await unique("night_owl", 9, "foil", "onyx", "eye", 305);
    const house = async (name, look, bid, hours, bids = []) => {
      db.names.push({ name, owner: null, time: iso(), model: look[0], backdrop: look[1], symbol: look[2] });
      const lot = addLot("name", name, { price: Math.max(10, Math.round(namePrice(name) * 0.4 / 10) * 10), opened_at: iso(20 * HOUR), ends_at: later(hours) });
      bids.forEach(([user, amount], index) => lot.log.unshift({ user, amount, time: iso((bids.length - index) * 1.7 * HOUR) }));
      if (bids.length) Object.assign(lot, { bid: bids[bids.length - 1][1], bidder: bids[bids.length - 1][0] });
    };
    await house("moon", ["holo", "amethyst", "star"], 0, 5.4, [[5, 400], [10, 640], [4, 900], [10, 1250]]); await house("king", ["gold", "ruby", "crown"], 0, 11.2, [[8, 400], [5, 700], [8, 980]]); await house("neon", ["neon", "midnight", "bolt"], 0, 0.065, [[6, 400], [11, 520]]);
    await house("fox", ["lava", "forest", "flame"], 0, 21.6, [[7, 1200], [4, 1500]]); await house("candy", ["cane", "mint", "heart"], 0, 2.3, [[4, 160]]); await house("spook", ["ecto", "onyx", "ghost"], 0, 26.8, [[8, 160], [5, 300], [8, 450]]); await house("jam", ["jelly", "cherry", "drop"], 0, 30.4); await house("cloud", ["glass", "cherry", "leaf"], 0, 15.7);
    const put = (sort, asset, data) => addLot(sort, asset, { opened_at: iso(random() * 20 * HOUR), ...data });
    put("name", "pixel", { seller: 6, mode: "sale", price: 690 }); put("name", "meow", { seller: 7, mode: "sale", price: 780 }); put("name", "orbit", { seller: 10, price: 900, buy_now: 3200, ends_at: later(8.4), bid: 1100, bidder: 5, log: [{ user: 5, amount: 1100, time: iso(2 * HOUR) }, { user: 8, amount: 900, time: iso(5 * HOUR) }] });
    const thing = async (owner, type, model, backdrop, symbol, level, number, data) => { const gift = create(type, { owner, model, backdrop, symbol, level, number, time: iso(9 * DAY) }); await record("gift", gift.id, "mint", null, owner, null, iso(9 * DAY)); put("gift", gift.id, { seller: owner, ...data(giftValue(gift)) }); };
    const around = (share) => (value) => ({ mode: "sale", price: Math.max(10, Math.round(value * share / 5) * 5) }), hammer = (share, hours, buy) => (value) => ({ price: Math.max(10, Math.round(value * share / 5) * 5), ends_at: later(hours), ...(buy ? { buy_now: Math.round(value * buy / 5) * 5 } : {}) });
    await thing(7, "heart", "ice", "azure", "snow", 2, 402, hammer(0.45, 3.6)); await thing(8, "planet", "frost", "aurora", "star", 0, 1210, around(0.95)); await thing(5, "crown", "midnight", "gold", "crown", 1, 318, hammer(0.5, 12, 1.4)); await thing(9, "loaf", "boss", "sunset", "paw", 0, 911, around(1.1)); await thing(6, "console", "wood", "cocoa", "note", 0, 640, around(1.05)); await thing(11, "storm", "bluefire", "graphite", "bolt", 3, 377, hammer(0.4, 6.9)); await thing(10, "ufo", "copper", "lime", "eye", 0, 520, around(1)); await thing(4, "shroom", "firefly", "forest", "leaf", 0, 88, around(1.2));
    for (const [name, look, seller, buyer, amount, hours] of [["comet", ["gold", "sky", "star"], null, 10, 860, 3], ["velvet", ["gum", "cherry", "heart"], null, 4, 240, 8], ["zen", ["chalk", "sand", "leaf"], null, 7, 1900, 15], ["robot", ["foil", "azure", "gem"], null, 6, 510, 26]]) {
      db.names.push({ name, owner: buyer, number: (db.nameNumber += 1), time: iso(hours * HOUR), model: look[0], backdrop: look[1], symbol: look[2] });
      db.lots.push({ id: Boo.key(), kind: "name", asset: name, seller, mode: "auction", price: amount, bid: amount, bidder: buyer, log: [{ user: buyer, amount, time: iso((hours + 2) * HOUR) }], status: "sold", opened_at: iso((hours + 24) * HOUR), ends_at: iso(hours * HOUR), closed_at: iso(hours * HOUR) });
      await record("name", name, "auction", null, buyer, amount, iso(hours * HOUR));
    }
    if (DEMO) await makeOffer(8, "name", "kotik", Math.round(nameValue(nameRow("kotik")) * 1.3 / 5) * 5);
  }

  /* ---- mini-games: the same limits as games.py, but the phone keeps the count ---- */
  const MILLI = 1000;
  function weekOf(moment) { // the ISO week, as on the server
    const day = new Date(Date.UTC(moment.getUTCFullYear(), moment.getUTCMonth(), moment.getUTCDate())), shift = (day.getUTCDay() + 6) % 7;
    day.setUTCDate(day.getUTCDate() - shift + 3);
    const first = new Date(Date.UTC(day.getUTCFullYear(), 0, 4));
    return `${day.getUTCFullYear()}-W${String(1 + Math.round(((day - first) / DAY - 3 + (first.getUTCDay() + 6) % 7) / 7)).padStart(2, "0")}`;
  }
  function allowance() {
    const now = Date.now(), box = db.arcade ||= { amount: extra.games_daily * MILLI, filled: now, scores: {} };
    box.amount = Math.min(extra.games_daily * 2 * MILLI, box.amount + Math.max(0, now - box.filled) / DAY * extra.games_daily * MILLI); box.filled = now;
    return box;
  }
  const arcade = () => {
    const box = allowance(), week = weekOf(new Date()), best = {};
    for (const [game, list] of Object.entries(box.scores)) best[game] = { best: list.all, ...(list[week] ? { week: list[week] } : {}) };
    return { left: Math.floor(box.amount / MILLI), daily: extra.games_daily, store: extra.games_daily * 2, rules: extra.games, best };
  };
  /** What the characters have scored: the same for a whole week, a little more with every day of it. */
  const SCORES = { run: [420, 5200], jar: [600, 6400], tower: [90, 1100], match: [1500, 9000] };
  function characterScore(id, game, week) {
    const [low, high] = SCORES[game], print = [...`${id * 7919}${game}${week}`].reduce((sum, letter) => (sum * 131 + letter.charCodeAt(0)) % 99991, 7) / 99991;
    const day = week === "all" ? 1 : 0.55 + 0.45 * ((new Date().getUTCDay() + 6) % 7) / 6;
    return Math.round(low * (high / low) ** (print * (week === "all" ? 1 : 0.86)) * day);
  }
  function takeResults(results) {
    const box = allowance(), answers = [], week = weekOf(new Date()); let earned = 0;
    for (const { key, game, score } of results) {
      if (!extra.games[game]) continue;
      const rule = extra.games[game], reward = Math.min(rule.most, Math.floor(score / rule.rate), Math.floor(box.amount / MILLI));
      if (reward > 0) { box.amount -= reward * MILLI; money(reward, `game_${game}`); earned += reward; }
      if (SCORES[game]) {
        const list = box.scores[game] ||= {}, before = list.all || 0;
        for (const name of ["all", week]) list[name] = Math.max(list[name] || 0, score);
        if (before && score > before && random() < 0.6) cheer(game, score);
      }
      answers.push({ key, reward, status: "counted" });
    }
    return { results: answers, earned, arcade: arcade() };
  }
  /** Sometimes a character notices a new record. */
  async function cheer(game, score) {
    const id = oneOf(TRADERS), theirs = characterScore(id, game, "all"), title = Boo.t(`game.${game}`), n = Boo.number(score), m = Boo.number(theirs);
    await wait(5000 + random() * 9000);
    await say(chatWith(id), [own3(theirs > score
      ? oneOf([[`Видел твой рекорд в игре «${title}»: ${n}! У меня ${m}, догоняй 😎`, `Бачив твій рекорд у грі «${title}»: ${n}! У мене ${m}, наздоганяй 😎`, `Saw your record in “${title}”: ${n}! Mine is ${m}, catch up 😎`], [`${n} в игре «${title}», неплохо! До моих ${m} ещё чуть-чуть 😏`, `${n} у грі «${title}», непогано! До моїх ${m} ще трошки 😏`, `${n} in “${title}”, not bad! Only a little more to my ${m} 😏`]])
      : oneOf([[`Что?! ${n} в игре «${title}»? У меня всего ${m} 😱`, `Що?! ${n} у грі «${title}»? У мене лише ${m} 😱`, `What?! ${n} in “${title}”? I only have ${m} 😱`], [`Ты обошёл меня в игре «${title}»! Требую реванш 🔥`, `Ти обійшов мене у грі «${title}»! Вимагаю реванш 🔥`, `You beat me at “${title}”! I want a rematch 🔥`]]))]);
  }
  /** The characters out for a walk, each with a few gifts of their own. */
  const strollers = () => TRADERS.map((id) => {
    const title = db.names.find((row) => row.owner === id && row.number && !row.hidden);
    return { ...userCard(id), bot: true, title: title ? { name: title.name, model: title.model } : null, pets: db.gifts.filter((gift) => gift.owner === id && gift.status === "active" && gift.model).sort((a, b) => giftValue(b) - giftValue(a)).slice(0, 1 + id % 3).map(({ id: key, type, model, backdrop, symbol, level, number }) => ({ id: key, type, model, backdrop, symbol, level: level || 0, number })) };
  });

  /* ---- routes ---- */
  const routes = [];
  const on = (method, path, action) => routes.push([method, new RegExp(`^${path}$`), action]);
  on("GET", "/api/me", () => ({ user: userCard(ME), csrf_token: "demo" }));
  on("PATCH", "/api/me", ({ body }) => {
    const me = person(ME);
    if ("display_name" in body) { if (!String(body.display_name).trim()) throw problem("display_name"); me.name = String(body.display_name).trim().slice(0, 48); }
    if ("bio" in body) me.bio = String(body.bio || "").trim().slice(0, 140);
    if ("avatar" in body) me.avatar = body.avatar || null;
    tell("person_updated", { user: userCard(ME) });
    return { user: userCard(ME) };
  });
  on("POST", "/api/bootstrap", async () => ({ user: userCard(ME), conversations: chatCards(), gifts: await giftState(), arcade: arcade(), catalog: cat, payments_available: false }));
  on("POST", "/api/games/results", async ({ body }) => ({ ...takeResults(body.results), ...await wallet() }));
  on("GET", "/api/games/top", ({ query }) => {
    const game = query.get("game"), week = query.get("who") === "all" ? "all" : weekOf(new Date()), mine = allowance().scores[game]?.[week] || 0;
    const rows = [...TRADERS.map((id) => ({ user: userCard(id), score: characterScore(id, game, week), me: false })), ...(mine ? [{ user: userCard(ME), score: mine, me: true }] : [])].sort((a, b) => b.score - a.score).map((row, index) => ({ ...row, place: index + 1 }));
    return { top: rows, mine: rows.find((row) => row.me) || null };
  });
  on("GET", "/api/users", ({ query }) => {
    const text = (query.get("q") || "").replace(/^@/, "").toLowerCase();
    return { users: Object.keys(db.users).map(Number).filter((id) => id > SAVED && `${person(id).username} ${nameOf(id)} ${namesOf(id).map((item) => item.name).join(" ")}`.toLowerCase().includes(text)).map(userCard) };
  });
  on("GET", "/api/users/(\\w+)", ({ part }) => { const id = findUser(part[0]); if (!id) throw problem("not_found", 404); return { user: userCard(id), names: namesOf(id) }; });
  on("GET", "/api/users/(\\w+)/gifts", ({ part }) => { const id = findUser(part[0]); return { gifts: db.gifts.filter((gift) => gift.owner === id && gift.status === "active" && (id === ME || !gift.hidden)).sort((a, b) => Boolean(b.pinned) - Boolean(a.pinned) || giftValue(b) - giftValue(a)).map((gift) => giftCard(gift)) }; });
  on("GET", "/api/conversations", () => ({ conversations: chatCards() }));
  on("POST", "/api/conversations", ({ body }) => { const id = findUser(body.username); if (!id || id === ME) throw problem("user_not_found", 404); return { conversation: chatCard(chatWith(id)) }; });
  on("POST", "/api/conversations/saved", () => ({ conversation: chatCard(chatWith(SAVED)) }));
  on("GET", "/api/conversations/(\\d+)/messages", ({ part, query }) => {
    const chat = ownChat(part[0]), before = Number(query.get("before")), list = visible(chat).filter((message) => !before || message.id < before);
    if (!before && list.length) chat.iSaw = list[list.length - 1].id;
    return { messages: list.slice(-60).map(messageCard), more: list.length > 60 };
  });
  on("GET", "/api/conversations/(\\d+)/media", ({ part, query }) => ({ media: visible(ownChat(part[0])).filter((message) => message.kind === query.get("kind")).reverse().map((message) => ({ id: message.id, sender_id: message.from, meta: message.meta, time: message.time })) }));
  on("POST", "/api/conversations/(\\d+)/prefs", ({ part, body }) => { const chat = ownChat(part[0]); for (const name of ["pinned", "muted"]) if (typeof body[name] === "boolean") chat[name] = body[name]; return { conversation: chatCard(chat) }; });
  on("POST", "/api/conversations/(\\d+)/clear", ({ part }) => { const chat = ownChat(part[0]), list = visible(chat); chat.cleared = list.length ? list[list.length - 1].id : db.nextMessage; chat.pinned = false; chat.pinnedMessage = null; tell("conversation_cleared", { conversation_id: chat.id }); return { ok: true }; });
  on("POST", "/api/conversations/(\\d+)/pin", ({ part, body }) => { const chat = ownChat(part[0]); chat.pinnedMessage = body.message_id || null; tell("message_pinned", { conversation_id: chat.id, message_id: chat.pinnedMessage }); return { ok: true }; });
  on("GET", "/api/search", ({ query }) => {
    const text = query.get("q").toLowerCase(), only = Number(query.get("conversation_id"));
    return { messages: db.messages.filter((message) => (!only || message.chat === only) && message.id > (db.chats[message.chat].cleared || 0) && message.text.toLowerCase().includes(text)).reverse().slice(0, 40).map((message) => ({ id: message.id, conversation_id: message.chat, sender_id: message.from, text: message.text, kind: message.kind, time: message.time })) };
  });
  const oneMessage = (id) => { const message = db.messages.find((item) => item.id === Number(id)); if (!message) throw problem("not_found", 404); return message; };
  on("PATCH", "/api/messages/(\\d+)", ({ part, body }) => { const message = oneMessage(part[0]); message.text = String(body.text).trim(); message.edited = true; show(message, "message_updated"); return { ok: true }; });
  on("DELETE", "/api/messages/(\\d+)", ({ part }) => { const message = oneMessage(part[0]), chat = db.chats[message.chat]; db.messages = db.messages.filter((item) => item !== message); if (chat.pinnedMessage === message.id) chat.pinnedMessage = null; tell("message_deleted", { conversation_id: chat.id, id: message.id }); return { ok: true }; });
  on("POST", "/api/messages/(\\d+)/reaction", ({ part, body }) => { const message = oneMessage(part[0]); message.reactions = [...(message.reactions || []).filter((item) => item.user_id !== ME), ...(body.emoji ? [{ user_id: ME, emoji: body.emoji }] : [])]; show(message, "message_updated"); return { ok: true }; });
  on("POST", "/api/messages/(\\d+)/forward", ({ part, body }) => { const source = oneMessage(part[0]); for (const id of body.to) show(post(ownChat(id), ME, source.text, { kind: source.kind, meta: { fwd: nameOf(source.from), ...source.meta } })); return { ok: true, sent: body.to.length }; });
  on("POST", "/api/media", async ({ body }) => { const id = keep(body); await Boo.store.set(`local:file:${id}`, body); return { id }; });
  on("GET", "/api/boo", () => ({ balance: db.balance, payments: [], history: db.ledger, payments_available: false }));
  on("GET", "/api/gifts", () => giftState());
  on("GET", "/api/gifts/history", () => ({ history: db.history }));
  on("GET", "/api/gifts/([\\w-]+)", ({ part }) => { const gift = giftById(part[0]); if (!gift) throw problem("gift_gone", 404); return { gift: giftCard(gift) }; });
  on("POST", "/api/gifts/craft/odds", ({ body }) => {
    const items = body.ids.map((id) => own(id, true)), outcomes = craftOutcomes(items), tiers = {}, stake = items.reduce((sum, gift) => sum + giftValue(gift), 0), average = outcomes.reduce((sum, entry) => sum + entry.chance * entry.value, 0);
    for (const entry of outcomes) tiers[entry.tier] = (tiers[entry.tier] || 0) + entry.chance;
    return { stake, average: Math.floor(average), tiers, wasteful: average < 0.85 * stake };
  });
  on("POST", "/api/gifts/([\\w-]+)/settings", ({ part, body }) => {
    const gift = own(part[0], undefined, true);
    if ("hidden" in body) { gift.hidden = body.hidden; if (body.hidden) gift.pinned = false; }
    if ("pinned" in body) { gift.pinned = body.pinned; if (body.pinned) gift.hidden = false; }
    if ("worn" in body) { person(ME).worn = body.worn ? gift.id : null; tell("person_updated", { user: userCard(ME) }); }
    return { gift: giftCard(gift) };
  });
  const act = (name) => async ({ body, part }) => {
    const result = await actions[name](body, part[0]);
    for (const id of [part[0], ...(body.ids || [])]) { const gift = id && giftById(id); if (gift) tell("gift_updated", { gift: giftCard(gift) }); }
    return { ...result, ...await wallet() };
  };
  for (const name of ["daily", "buy", "craft", "upgrader"]) on("POST", `/api/gifts/${name}`, act(name));
  for (const name of ["mint", "level", "reroll", "sell", "transfer"]) on("POST", `/api/gifts/([\\w-]+)/${name}`, act(name));

  const deal = (name) => ({ body, part }) => inTurn(async () => { await settle(); return { ...await actions[name](body, part[0]), ...await wallet() }; });
  on("POST", "/api/wallet/send", deal("send"));
  on("POST", "/api/names/plain", ({ body }) => inTurn(() => {
    const name = Boo.cleanName(body.name), issue = closedName(name, true), old = db.names.find((row) => row.owner === ME && !row.number), taken = nameRow(name);
    if (issue) throw problem(issue);
    if (taken && taken !== old) throw problem("username_taken", 409);
    if (!taken) { if (old) db.names = db.names.filter((row) => row !== old); db.names.push({ name, owner: ME, time: iso() }); }
    if (body.main === true || (old && old.name === person(ME).username)) setMain(name);
    return myNames();
  }));
  on("POST", "/api/names/(\\w+)/settings", ({ part, body }) => inTurn(() => {
    const row = nameRow(part[0]), main = person(ME).username === part[0];
    if (!row || row.owner !== ME) throw problem("name_gone", 404);
    if (body.main === true && !main) { if (row.lot) throw problem("on_sale", 409); row.hidden = false; setMain(row.name); } else if (typeof body.shown === "boolean") { if (main) throw problem("name_main"); row.hidden = !body.shown; }
    return myNames();
  }));
  on("POST", "/api/names/(\\w+)/mint", deal("nameMint")); on("POST", "/api/names/(\\w+)/transfer", deal("nameTransfer"));
  for (const [path, name] of Object.entries({ sell: "sellThing", cancel: "cancelLot", buy: "buyLot", bid: "bid", claim: "claim", offer: "offer" })) on("POST", `/api/market/${path}`, deal(name));
  for (const [path, name] of Object.entries({ accept: "offerAccept", decline: "offerDecline", cancel: "offerCancel" })) on("POST", `/api/market/offers/([\\w-]+)/${path}`, deal(name));
  const byEnd = (a, b) => (a.ends_at || "9").localeCompare(b.ends_at || "9"), cost = (lot) => lot.bid || lot.price, SORTS = { ending: byEnd, cheap: (a, b) => cost(a) - cost(b), expensive: (a, b) => cost(b) - cost(a), new: (a, b) => b.opened_at.localeCompare(a.opened_at) }, newest = (a, b) => (b.closed_at || "").localeCompare(a.closed_at || "");
  on("GET", "/api/market", ({ query }) => inTurn(async () => {
    await settle();
    const sort = query.get("kind") === "gift" ? "gift" : "name", view = query.get("show") || "all", text = Boo.cleanName(query.get("q")), type = query.get("type"), offset = Number(query.get("offset")) || 0;
    const list = db.lots.filter((lot) => lot.kind === sort && (view === "sold" ? lot.status === "sold" : lot.status === "open" && (!["auction", "sale"].includes(view) || lot.mode === view)) && (sort === "gift" || lot.asset.includes(text)) && (!type || giftById(lot.asset)?.type === type)).sort(view === "sold" ? newest : SORTS[query.get("sort")] || byEnd);
    const featured = db.lots.filter((lot) => lot.status === "open" && lot.mode === "auction" && lot.kind === "name").sort((a, b) => b.log.length - a.log.length || cost(b) - cost(a)).slice(0, 5);
    return { now: iso(), lots: list.slice(offset, offset + 30).map((lot) => lotCard(lot)), more: list.length > offset + 30, ...(offset ? {} : { featured: featured.map((lot) => lotCard(lot)) }) };
  }));
  on("GET", "/api/market/mine", () => inTurn(async () => {
    await settle();
    const first = (a, b) => (b.status === "open") - (a.status === "open") || newest(a, b) || byEnd(a, b);
    return { now: iso(), lots: db.lots.filter((lot) => lot.seller === ME && lot.status !== "cancelled").sort(first).map((lot) => lotCard(lot)), bids: db.lots.filter((lot) => ["open", "sold"].includes(lot.status) && lot.log.some((bid) => bid.user === ME)).sort(first).map((lot) => lotCard(lot)), offers: db.offers.filter((offer) => offer.status === "open" && offer.user === ME).map((offer) => offerCard(offer, true)), offered: db.offers.filter((offer) => offer.status === "open" && thingRow(offer.kind, offer.asset)?.owner === ME).map((offer) => offerCard(offer, true)) };
  }));
  on("GET", "/api/market/(name|gift)/([\\w-]+)", ({ part }) => inTurn(async () => {
    await settle();
    const [sort, raw] = part, asset = sort === "name" ? Boo.cleanName(raw) : raw, row = thingRow(sort, asset), answer = { now: iso(), kind: sort, asset, item: null, lot: null, bids: [], offers: [], deeds: [] };
    if (!row && sort === "name") { const free = closedName(asset, true), auction = closedName(asset); return { ...answer, state: free && auction ? "closed" : "free", reason: auction || free, price: namePrice(asset), free: !free, auction: !auction }; }
    if (!row || (sort === "gift" && (!row.model || row.status !== "active" || (row.hidden && row.owner !== ME && !row.lot)))) throw problem("gift_gone", 404);
    const lot = row.lot && db.lots.find((item) => item.id === row.lot), where = lot ? "lot" : sort === "name" && !row.number ? "taken" : "owned";
    Object.assign(answer, { item: thingCard(sort, row), state: where });
    if (lot) Object.assign(answer, { lot: lotCard(lot), bids: lot.log.slice(0, 20).map((bid) => ({ amount: bid.amount, time: bid.time, username: person(bid.user).username, name: nameOf(bid.user) })) });
    if (where !== "taken") Object.assign(answer, { lowest_offer: lowestOffer(answer.item.value), offers: openOffers(sort, asset).sort((a, b) => b.amount - a.amount).map((offer) => offerCard(offer)), deeds: db.deeds.filter((deed) => deed.kind === sort && deed.asset === asset).map((deed) => ({ ...deed, from: who(deed.from_id), to: who(deed.to_id) })) });
    return answer;
  }));

  const realFetch = window.fetch.bind(window);
  const answer_ = async (address, options = {}) => {
    if (blobs.has(address)) return { ok: true, status: 200, blob: async () => blobs.get(address) };
    if (!String(address).startsWith("/api/")) return realFetch(address, options);
    const url = new URL(address, "https://demo.invalid"), method = options.method || "GET", reply = (status, data) => ({ ok: status < 400, status, json: async () => JSON.parse(JSON.stringify(data)) });
    await wait(40 + random() * 60);
    try {
      for (const [verb, pattern, action] of routes) {
        const found = verb === method && url.pathname.match(pattern);
        if (!found) continue;
        const data = await action({ part: found.slice(1), query: url.searchParams, body: typeof options.body === "string" ? JSON.parse(options.body) : options.body || {} });
        save();
        return reply(200, data);
      }
      throw problem("not_found", 404);
    } catch (error) {
      if (!errors[error.code]) console.error(error);
      const [english, russian, ukrainian] = errors[error.code] || errors.bad_request;
      return reply(error.status || 500, { code: error.code, error: english, error_ru: russian, error_uk: ukrainian });
    }
  };

  /* ---- live events and friends who answer ---- */
  function listen(name, data, reply) {
    if (name === "city_enter") setTimeout(() => reply?.({ ok: true, people: strollers() }), 0);
    if (name === "mark_read") { const chat = db.chats[data.conversation_id]; if (chat) chat.iSaw = Math.max(chat.iSaw, data.up_to); save(); }
    if (name !== "send_message") return;
    const chat = db.chats[data.conversation_id], message = post(chat, ME, data.text, { kind: data.kind, meta: data.meta || {}, reply_to: data.reply_to });
    save();
    setTimeout(() => reply?.({ ok: true, message: { ...messageCard(message), key: data.idempotency_key } }), 160);
    answerLater(chat, message);
  }
  const line = () => {
    const socket = { on(name, handler) { (handlers[name] ||= []).push(handler); return socket; }, emit: listen, timeout: () => ({ emit: (name, data, reply) => listen(name, data, (result) => reply(null, result)) }), disconnect() {} };
    tell("connect");
    return socket;
  };

  const TALK = [
    [/прив|хай|здаров|добр(ый|ое|ого)|\bhi\b|hello|вітаю/i, [["Привет! 👋", "Привіт! 👋", "Hi! 👋"], ["О, привет! Как ты?", "О, привіт! Як ти?", "Oh, hi! How are you?"], ["Здарова 😎", "Здоров 😎", "Hey there 😎"], ["Приветик ✨", "Привітик ✨", "Hello ✨"]]],
    [/как (дела|ты|сам)|як (справи|ти)|how are/i, [["Супер! Качаю корону до +10 😅", "Супер! Качаю корону до +10 😅", "Great! Levelling my crown to +10 😅"], ["Отлично, только котёл всё съел 🫠", "Чудово, тільки казан усе з'їв 🫠", "Fine, except the cauldron ate everything 🫠"], ["Нормас. Ты уже видел «Чёрную дыру» в магазине?", "Нормас. Ти вже бачив «Чорну діру» в магазині?", "Not bad. Have you seen the black hole in the shop?"]]],
    [/игр|забег|банк|башн|город|бутаун|гуля|гра\b|грат|забіг|веж|міст|прогул|game|run|jar|tower|town|walk/i, [["В «Забеге» по крышам автобусов идти выгоднее всего 😉", "У «Забігу» найвигідніше бігти дахами автобусів 😉", "In The Run the roofs of buses pay off best 😉"], ["Пойдём в Бутаун? Я обычно у фонтана", "Ходімо в Бутаун? Я зазвичай біля фонтана", "Coming to Bootown? I am usually by the fountain"], ["В «Банке» держи большие подарки внизу, тогда места хватит", "У «Банці» тримай великі подарунки внизу, тоді місця вистачить", "In The Jar keep the big gifts at the bottom and there will be room"], ["Я вчера нашёл все три тайника за утро 🎁", "Я вчора знайшов усі три схованки за ранок 🎁", "I found all three hidden boxes in one morning yesterday 🎁"]]],
    [/апгрейд|upgrade|шанс|кот[её]л|казан|улучш|покращ|cauldron|chance/i, [["Вчера с 4% зашло, руки тряслись 😱", "Учора з 4% зайшло, руки тремтіли 😱", "Won at 4% yesterday, my hands were shaking 😱"], ["На +3 и +7 бояться нечего, ниже не упадёт", "На +3 і +7 боятися нічого, нижче не впаде", "+3 and +7 are safe, it cannot fall below them"], ["Мифические бывают только из котла, запомни", "Міфічні бувають лише з казана, запам'ятай", "Mythic ones only come out of the cauldron, remember"], ["Закинь два подарка сразу, шанс вырастет", "Закинь два подарунки одразу, шанс зросте", "Put in two gifts at once and the chance grows"]]],
    [/подар|gift|бу\b|boo|коллекц|колекц|модел|collect/i, [["Обожаю подарки 🎁 Покажи свои!", "Обожнюю подарунки 🎁 Покажи свої!", "I love gifts 🎁 Show me yours!"], ["Улучшай: вдруг выпадет золотая модель", "Покращуй: раптом випаде золота модель", "Upgrade it, you may get a golden model"], ["Открой мой профиль, там вся коллекция", "Відкрий мій профіль, там уся колекція", "Open my profile, my whole collection is there"]]],
    [/юзер|ник\b|нік\b|boogment|бугмент|нфт|nft|аукцион|аукціон|ставк|username|auction|bid/i, [["Я на Boogment каждый вечер, там юзернеймы из неона и лавы 🔥", "Я на Boogment щовечора, там юзернейми з неону й лави 🔥", "I am on Boogment every evening, usernames of neon and lava 🔥"], ["Свой юзернейм можно превратить в NFT: зайди в настройки", "Свій юзернейм можна перетворити на NFT: зайди в налаштування", "You can turn your username into an NFT: look in the settings"], ["Следи за последними минутами аукциона, там самая драка", "Стеж за останніми хвилинами аукціону, там найгарячіше", "Watch the last minutes of an auction, that is where the fight is"]]],
    [/спасиб|дяк|thx|thank/i, [["Не за что 💙", "Нема за що 💙", "No problem 💙"], ["Всегда пожалуйста!", "Завжди будь ласка!", "Any time!"], ["Обращайся 😉", "Звертайся 😉", "You are welcome 😉"]]],
    [/люблю|обожаю|обожн|love|❤|💜|😍/i, [["🥰", "🥰", "🥰"], ["Взаимно 💜", "Навзаєм 💜", "Same here 💜"]]],
    [/\?\s*$/, [["Хороший вопрос 🤔", "Гарне питання 🤔", "Good question 🤔"], ["Думаю, да", "Думаю, так", "I think so"], ["Давай проверим!", "Давай перевіримо!", "Let's find out!"], ["Честно, не знаю 😄", "Чесно, не знаю 😄", "Honestly, no idea 😄"]]],
  ];
  const SMALL = [["Сто процентов", "Сто відсотків", "A hundred percent"], ["Ахаха 😂", "Ахаха 😂", "Hahaha 😂"], ["Вот это поворот", "Оце так поворот", "What a twist"], ["Погнали!", "Погнали!", "Let's go!"], ["Ничего себе 😮", "Нічого собі 😮", "Wow 😮"], ["Кинь что-нибудь в апгрейдер на удачу 🍀", "Кинь щось в апгрейдер на удачу 🍀", "Throw something into the upgrader for luck 🍀"], ["Звучит как план", "Звучить як план", "Sounds like a plan"], ["👍", "👍", "👍"], ["Кстати, зажми любое сообщение: там реакции и меню", "До речі, затисни будь-яке повідомлення: там реакції та меню", "By the way, hold any message: reactions and a menu"]];
  const REPLIES = {
    gift: [["Вааау, спасибо!!! 😍", "Вааау, дякую!!! 😍", "Wooow, thank you!!! 😍"]], name: [["Какой юзернейм!!! Теперь он мой 😍", "Який юзернейм!!! Тепер він мій 😍", "What a username!!! Now it is mine 😍"]],
    boo: [["Ого, спасибо! Сразу несу на Boogment 🤑", "Ого, дякую! Одразу несу на Boogment 🤑", "Whoa, thanks! Straight to Boogment 🤑"], ["Вот это щедрость 💜", "Оце щедрість 💜", "How generous 💜"], ["Спасибо!! Как раз не хватало на ставку", "Дякую!! Якраз не вистачало на ставку", "Thank you!! Just what I needed for a bid"]],
    photo: [["Классное фото! 😍", "Класне фото! 😍", "Great photo! 😍"], ["Огонь кадр 🔥", "Вогонь кадр 🔥", "What a shot 🔥"], ["Вау, где это?", "Вау, де це?", "Wow, where is that?"]], voice: [["Принято, поддерживаю 👍", "Прийнято, підтримую 👍", "Got it, I agree 👍"], ["Голос супер 😄", "Голос супер 😄", "Nice voice 😄"]],
  };
  function linesFor(message) {
    if (REPLIES[message.kind]) return [own3(oneOf(REPLIES[message.kind]))];
    for (const [pattern, lines] of TALK) if (pattern.test(message.text)) return [own3(oneOf(lines))];
    return [own3(oneOf(SMALL))];
  }
  function answerLater(chat, message) {
    if (person(chat.user).username.startsWith("_")) return;
    queues[chat.id] = (queues[chat.id] || Promise.resolve()).then(() => answer(chat, message)).catch(console.error);
  }
  async function answer(chat, message) {
    const id = chat.user, latest = () => visible(chat).filter((item) => item.from === ME).pop()?.id === message.id;
    await wait(700 + random() * 700);
    if (!person(id).online) { person(id).online = true; tell("presence", { user_id: id, online: true }); }
    chat.theySaw = Math.max(chat.theySaw, message.id);
    tell("messages_read", { conversation_id: chat.id, reader_id: id, up_to: message.id });
    if (!latest() || !db.messages.includes(message)) return;
    if (message.kind === "gift" || random() < 0.3) { await wait(500); message.reactions = [...(message.reactions || []), { user_id: id, emoji: message.kind === "gift" ? "❤️" : oneOf(["🔥", "❤️", "😂", "👍"]) }]; show(message, "message_updated"); }
    if (message.kind === "sticker") { await wait(900); show(post(chat, id, "", { kind: "sticker", meta: { sticker: oneOf(cat.stickers) } })); return; }
    await say(chat, linesFor(message));
    const gift = message.kind === "gift" && giftById(message.meta.gift);
    if (gift && !gift.model && gift.prepaid && gift.owner === id) {
      await wait(1600);
      const roll = await roller({ client_seed: "friend" });
      Object.assign(gift, await fresh(gift.type, roll), { prepaid: false });
      show(message, "message_updated");
      const model = Boo.modelName(gift.type, gift.model);
      await say(chat, [own3([`Улучшение готово! Выпало «${model}» 🎉`, `Покращення готове! Випало «${model}» 🎉`, `The upgrade is done! I got “${model}” 🎉`])]);
    } else if (gift || message.kind === "name") { await wait(700); show(post(chat, id, "", { kind: "sticker", meta: { sticker: "love" } })); } else if (message.kind === "boo") { await wait(700); show(post(chat, id, "", { kind: "sticker", meta: { sticker: "rich" } })); }
  }
  async function say(chat, lines) {
    for (const text of lines) {
      tell("typing", { conversation_id: chat.id, action: "typing" });
      await wait(800 + Math.min(text.length, 60) * 38);
      show(post(chat, chat.user, text));
    }
  }

  /* ---- the characters, their gifts and the first messages ---- */
  const PEOPLE = [
    [4, "sonya_moon", ["Соня", "Соня", "Sonya"], ["Луна, кофе и плюшевые призраки 🌙", "Місяць, кава й плюшеві привиди 🌙", "The moon, coffee and plush ghosts 🌙"], 1, 0], [5, "mark_x25", ["Марк", "Марк", "Mark"], ["×25 или ничего", "×25 або нічого", "×25 or nothing"], 1, 0],
    [6, "lexa_dev", ["Лёша", "Льоша", "Alex"], ["Пишу код, играю в консоль", "Пишу код, граю в консоль", "I write code and play my console"], 0, 14 * MINUTE], [7, "vika_art", ["Вика", "Віка", "Vika"], ["Рисую. Коты приветствуются", "Малюю. Коти вітаються", "I draw. Cats welcome"], 0, 3 * HOUR],
    [8, "taras_ua", ["Тарас", "Тарас", "Taras"], ["Собираю мифические модели", "Збираю міфічні моделі", "Collecting mythic models"], 1, 0], [9, "olya_cat", ["Оля", "Оля", "Olya"], "", 0, 2 * DAY], [10, "max_orbit", ["Макс", "Макс", "Max"], ["Планеты и дыры", "Планети й діри", "Planets and holes"], 1, 0], [11, "kate_snow", ["Катя", "Катя", "Kate"], "", 0, 5 * HOUR],
  ];
  const newChat = (user, data = {}) => { const made = { id: db.nextChat++, user, iSaw: 0, theySaw: 1e9, time: iso(), ...data }; db.chats[made.id] = made; return made; };
  const give = (owner, type, model, backdrop, symbol, level, number, days, more = {}) => { const gift = { id: Boo.key(), type, owner, sender: null, model, backdrop, symbol, level, number, status: "active", time: iso(days * DAY + number * 1000), ...more }; db.gifts.push(gift); return gift; };
  async function build() {
    const balance = DEMO ? DEMO.balance : extra.welcome;
    db = { users: {}, chats: {}, messages: [], gifts: [], balance, ledger: [{ delta: balance, reason: "welcome", note: "", created_at: iso() }], sold: {}, minted: {}, feed: [], history: [], daily: { day: "", streak: 0 }, seed: newSeed(), nextMessage: 1, nextChat: 1 };
    db.users[ME] = { username: "my_boo", name: ["Игрок", "Гравець", "Player"], bio: "", online: true };
    db.users[HOST] = { username: "_boogram", name: "Boogram", bio: "" }; db.users[SAVED] = { username: "_saved", name: "Saved Messages", bio: "" };
    for (const [id, username, name, bio, online, ago] of PEOPLE) db.users[id] = { username, name, bio, online: Boolean(online), seen: iso(ago) };
    Object.assign(db.sold, { hole: 317, diamond: 742, crown: 1388, egg: 1904, sword: 2611, heart: 3870, console: 4412, ufo: 5023 });
    for (const type of Object.keys(cat.gifts)) db.minted[type] = Math.floor((db.sold[type] || 10500) * 0.6);
    db.users[4].worn = give(4, "heart", "opal", "ruby", "crown", 4, 77, 20).id; give(4, "boo", "king", "mint", "ghost", 6, 13, 21); give(4, "loaf", "cotton", "rose", "paw", 0, 803, 22); give(4, "planet", "gold", "onyx", "star", 0, 41, 23); give(4, "shroom", "cosmos", "midnight", "moon", 2, 5, 24);
    db.users[5].worn = give(5, "hole", "duo", "onyx", "eye", 8, 25, 12).id; give(5, "crown", "inferno", "lava", "crown", 10, 3, 13); give(5, "diamond", "ruby", "graphite", "gem", 0, 190, 14); give(5, "sword", "dawn", "gold", "bolt", 5, 11, 15); give(5, "ufo", "phase", "aurora", "star", 0, 7, 16);
    db.users[6].worn = give(6, "console", "neon", "azure", "bolt", 3, 101, 30).id; give(6, "console", "glitch", "midnight", "skull", 0, 9, 31); give(6, "lamp", "toxic", "lime", "drop", 0, 640, 32);
    db.users[7].worn = give(7, "loaf", "cosmo", "aurora", "paw", 1, 1, 40).id; give(7, "cactus", "candy", "rose", "heart", 0, 300, 41); give(7, "storm", "rose", "cherry", "leaf", 0, 210, 42);
    db.users[8].worn = give(8, "egg", "sapphire", "ocean", "key", 6, 66, 50).id; give(8, "pumpkin", "spirit", "onyx", "ghost", 4, 2, 51); give(8, "lamp", "gold", "gold", "flame", 0, 17, 52);
    give(9, "boo", "imp", "cherry", "heart", 0, 402, 33); give(9, "cactus", "neon", "graphite", "note", 1, 77, 34); give(11, "planet", "frost", "azure", "snow", 2, 160, 35); give(11, "heart", "ice", "sky", "snow", 0, 91, 36);
    db.users[10].worn = give(10, "planet", "quasar", "midnight", "star", 9, 1, 60).id; give(10, "hole", "acid", "lime", "eye", 0, 88, 61);
    if (DEMO) DEMO.fill({ db, ME, HOST, SAVED, MINUTE, HOUR, DAY, iso, give, newChat, post });
    else {
      const add = (chat, ago, text, more = {}) => post(chat, chat.user, text, { time: iso(ago), ...more });
      const mark = newChat(5), sonya = newChat(4), host = newChat(HOST), record = Boo.number(characterScore(5, "run", "all"));
      add(mark, 3 * MINUTE, own3([`Мой рекорд в «Забеге»: ${record}. Побьёшь? 😏`, `Мій рекорд у «Забігу»: ${record}. Поб'єш? 😏`, `My record in The Run is ${record}. Can you beat it? 😏`]));
      add(sonya, 2 * MINUTE, own3(["Привет! Я Соня 🌙 Пойдём гулять в Бутаун? Он во вкладке «Игры»", "Привіт! Я Соня 🌙 Ходімо гуляти в Бутаун? Він у вкладці «Ігри»", "Hi! I am Sonya 🌙 Shall we take a walk in Bootown? It is in the Games tab"])); add(sonya, 2 * MINUTE - 1000, "", { kind: "sticker", meta: { sticker: "hi" } });
      add(host, MINUTE, own3(["Привет! Это Boogram без интернета 👻\n\nВсё происходит на вашем телефоне. Собеседники здесь персонажи, а подарки, маркет и игры работают по настоящим правилам.", "Привіт! Це Boogram без інтернету 👻\n\nУсе відбувається на вашому телефоні. Співрозмовники тут персонажі, а подарунки, маркет та ігри працюють за справжніми правилами.", "Hi! This is Boogram without internet 👻\n\nEverything happens on your phone. The people here are characters, while gifts, the market and the games follow the real rules."]));
      add(host, MINUTE - 1000, "", { kind: "gift", meta: { gift: give(ME, "boo", null, null, null, 0, null, 0, { sender: HOST, prepaid: true, origin: "welcome", time: iso() }).id, action: "sent" } });
      add(host, MINUTE - 2000, own3(["А это подарок на старт. Нажмите на него и улучшите бесплатно, и он сможет гулять с вами по городу. Больше Boo ждёт во вкладке «Игры».", "А це подарунок на старт. Торкніться його й покращте безкоштовно, і він зможе гуляти з вами містом. Більше Boo чекає у вкладці «Ігри».", "And here is a gift to start with. Tap it and upgrade it for free, and it can walk around the town with you. More Boo is waiting in the Games tab."]));
    }
    const wins = [[5, "upgrader", "hole", "duo", "onyx", "eye", 0.04], [8, "craft", "pumpkin", "spirit", "onyx", "ghost", 0.025], [4, "mint", "heart", "opal", "ruby", "crown", 0.025], [10, "level", "planet", "quasar", "midnight", "star", 0.4], [6, "upgrader", "console", "neon", "azure", "bolt", 0.12], [7, "craft", "loaf", "cosmo", "aurora", "paw", 0.018]];
    db.feed = wins.map(([id, type, gift, model, backdrop, symbol, chance], index) => ({ kind: type, type: gift, model, backdrop, symbol, chance, value: giftValue({ type: gift, model, backdrop, symbol, level: 0 }), time: iso((index + 1) * 17 * MINUTE), username: person(id).username, name: nameOf(id) }));
    await openTheMarket();
  }

  /* ---- progress stays on this phone: one record for the game, one for each photo and voice message ---- */
  const GAME = "local:game", whole = (saved) => saved?.users && saved?.gifts && saved?.messages && saved?.lots;
  let saving = 0;
  const write = () => { clearTimeout(saving); saving = 0; const used = new Set(db.messages.slice(-900).map((message) => message.meta?.media).filter(Boolean)); return Boo.store.set(GAME, JSON.parse(JSON.stringify({ ...db, messages: db.messages.slice(-900), files: [...used, person(ME).avatar].filter(Boolean) }))); };
  function save() { if (db) saving ||= setTimeout(write, 500); }
  document.addEventListener("visibilitychange", () => { if (document.hidden && saving) write(); });
  async function restore() {
    const saved = await Boo.store.get(GAME);
    if (!whole(saved)) return false;
    db = saved;
    for (const id of saved.files || []) { const blob = await Boo.store.get(`local:file:${id}`); if (blob) keep(blob, id); }
    return true;
  }
  async function wipe() { clearTimeout(saving); saving = -1; for (const id of db?.files || []) await Boo.store.delete(`local:file:${id}`); await Boo.store.delete(GAME); await Boo.store.delete("local:results"); }
  /** Back to the page where one signs in, or, where there is no server at all, a fresh start. */
  Boo.leaveLocal = async () => {
    const alone = Boo.config.serverless, answer = await Boo.confirm(alone ? { title: Boo.t("alone.wipe.title"), text: Boo.t("alone.wipe.text"), yes: Boo.t("alone.wipe"), danger: true } : { title: Boo.t("alone.leave.title"), text: Boo.t("alone.leave.text"), yes: Boo.t("alone.leave"), option: Boo.t("alone.wipe") });
    if (!answer) return;
    if (alone || answer.option) { await wipe(); Boo.prefs.set("results-local", []); Boo.prefs.set("boxes-local", null); } else await write();
    Boo.prefs.set("mode", "");
    location.reload();
  };

  /** Other characters win something now and then. */
  async function lively() {
    await wait(9000);
    const mark = Object.values(db.chats).find((chat) => chat.user === 5);
    if (mark && !db.greeted) { db.greeted = true; await say(mark, [own3(["Кстати, в котле мне сейчас мифическая светилась 👀", "До речі, в казані мені щойно міфічна світилася 👀", "By the way, a mythic one was glowing in my cauldron just now 👀"])]); }
    for (;;) {
      await wait(16000 + random() * 16000);
      if (document.hidden) continue;
      const id = oneOf([4, 5, 6, 7, 8, 10]), type = oneOf(Object.keys(cat.gifts)), models = Object.keys(kind(type).models), way = oneOf(["upgrader", "upgrader", "mint", "craft"]);
      const model = way === "craft" ? oneOf(models.slice(7)) : oneOf(models.slice(5, 10));
      news(way, id, { type, model, backdrop: oneOf(Object.keys(cat.backdrops)), symbol: oneOf(Object.keys(cat.symbols)), level: 0 }, way === "mint" ? kind(type).models[model].weight / 1000 : 0.02 + random() * 0.3);
    }
  }

  /** Take the place of the server and show the app. */
  Boo.startLocal = async (enter) => {
    ({ catalog: cat, extra, errors } = await (await realFetch(Boo.config.rules || "/offline.json")).json());
    Boo.config.local = true;
    if (!DEMO) cat.market = { ...cat.market, hours: [1 / 30, 1, 6, 24, 72], last_call: 120, new_name_hours: 0.05 }; // the characters are always awake, so deals may be quick
    Boo.config.media = (path) => files[path.replace("/media/", "")] || path;
    window.fetch = answer_; window.io = line;
    if (!DEMO) { Boo.config.link = () => ""; Boo.invite = Boo.shareName = () => Boo.toast(Boo.t("alone.noLinks"), "link"); }
    if (DEMO) await DEMO.prepare({ keep });
    if (!await restore()) { await build(); save(); }
    state.csrf = "local"; state.me = userCard(ME);
    await enter();
    DEMO?.ready?.({ restart: async () => { Boo.closeChat(); await wipe(); saving = 0; await build(); save(); return { me: { ...userCard(ME), online: true }, chats: new Map(chatCards().map((chat) => [chat.id, chat])), gifts: await giftState(), arcade: arcade() }; } });
    lively(); traders();
  };
})(window.Boo = window.Boo || {});
