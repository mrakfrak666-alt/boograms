/* Checks of the page scripts that need no browser: node tests/test_frontend.js */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const template = read("templates/index.html");
const scripts = JSON.parse(template.match(/for script in (\[[^\]]+\])/)[1]);
const lazy = [...new Set([...read("static/js/core.js").match(/Boo\.PARTS = \{([\s\S]*?)\};/)[1].matchAll(/"([\w-]+)"/g)].map((found) => found[1]))]; // parts that load when they are first needed
const everything = [...scripts, ...lazy];
const python = (code, input = null) => JSON.parse(execFileSync("python3", ["-c", `import json,sys,gifts,market,offline,games\n${code}`], { cwd: ROOT, input: JSON.stringify(input) }));
const catalog = JSON.parse(read("gifts_catalog.json")), finishes = Object.keys(JSON.parse(read("names_catalog.json")).finishes);

const plain = (value) => JSON.parse(JSON.stringify(value)); // things made inside the page have prototypes of their own
const same = (actual, expected, note) => assert.deepEqual(plain(actual), plain(expected), note);

/* ---- just enough of a page for the scripts to run ---- */
class FakeElement {
  constructor() {
    Object.assign(this, { listeners: {}, dataset: {}, parts: new Map(), names: new Set(), hidden: false, value: "", innerHTML: "", textContent: "", scrollTop: 0, scrollHeight: 0, clientHeight: 0, offsetHeight: 0 });
    this.style = { setProperty() {} };
    this.classList = {
      add: (...names) => names.forEach((name) => this.names.add(name)), remove: (...names) => names.forEach((name) => this.names.delete(name)),
      contains: (name) => this.names.has(name), toggle: (name, on = !this.names.has(name)) => { if (on) this.names.add(name); else this.names.delete(name); return on; },
    };
  }
  addEventListener(name, handler) { (this.listeners[name] ||= []).push(handler); }
  fire(name, event = {}) { for (const handler of this.listeners[name] || []) handler({ target: this, currentTarget: this, preventDefault() {}, ...event }); }
  querySelector(selector) { if (!this.parts.has(selector)) this.parts.set(selector, new FakeElement()); return this.parts.get(selector); }
  querySelectorAll() { return []; }
  closest() { return null; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
}
for (const name of ["focus", "blur", "remove", "append", "scrollTo", "setAttribute", "insertAdjacentHTML", "click"]) FakeElement.prototype[name] = () => {};

function openPage({ language = "ru", answer = () => ({}) } = {}) {
  const storage = new Map(), document = new FakeElement(), requests = [];
  Object.assign(document, { documentElement: new FakeElement(), body: new FakeElement(), createElement: () => ({ content: { firstElementChild: new FakeElement() } }), hidden: false });
  const page = {
    document, console, setTimeout, clearTimeout, setInterval, clearInterval, URL, Intl, TextEncoder, Uint8Array, crypto: crypto.webcrypto, structuredClone,
    localStorage: { getItem: (key) => (storage.has(key) ? storage.get(key) : null), setItem: (key, value) => storage.set(key, value) },
    navigator: { languages: [language], language }, location: { origin: "https://boogram.test", href: "https://boogram.test/" },
    history: { state: null, pushState() {}, replaceState() {}, go() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    innerWidth: 390, innerHeight: 844, addEventListener() {}, requestAnimationFrame: (step) => setTimeout(() => step(0), 0),
    ResizeObserver: class { observe() {} }, getComputedStyle: () => ({ paddingTop: "0px" }),
    fetch: async (url, options = {}) => { const body = options.body ? JSON.parse(options.body) : null; requests.push({ url, body }); const data = answer(url, body); return { ok: true, status: 200, json: async () => data }; },
  };
  page.window = page; page.requests = requests; page.addEventListener = () => {};
  vm.createContext(page);
  page.run = (name) => vm.runInContext(read(`static/js/${name}.js`), page, { filename: `${name}.js` });
  for (const name of ["icons", "core", "i18n", "offline", "letters", "qr", "ui", "giftview", "chats", "chat", "gifts", "market", "names", "wallet", "games"]) page.run(name);
  return page;
}

const checks = {
  "every script in the page exists and parses"() {
    assert.ok(scripts.length >= 14, "the page must list its scripts");
    assert.ok(lazy.includes("world") && lazy.includes("local") && !lazy.some((name) => scripts.includes(name)), "parts for later");
    for (const name of everything) new vm.Script(read(`static/js/${name}.js`), { filename: `${name}.js` });
  },

  "every text exists in three languages and is used"() {
    const { Boo } = openPage(), sources = [template, ...everything.map((name) => read(`static/js/${name}.js`))].join("\n");
    for (const [key, texts] of Object.entries(Boo.TEXTS)) {
      assert.equal(texts.length, 3, key);
      const slots = texts.map((text) => { assert.ok(text.trim(), key); return [...new Set(text.match(/\{\w+\}/g) || [])].sort().join(); });
      assert.ok(slots[1] === slots[0] || key === "deleteChat.both", `${key}: different placeholders`);
    }
    for (const [, key] of sources.matchAll(/(?:Boo\.t\("|data-t(?:-label|-placeholder)?=")([a-zA-Z.]+)"/g)) assert.ok(Boo.TEXTS[key], `no text for ${key}`);
    const code = sources.replace(read("static/js/i18n.js"), ""), endings = [...code.matchAll(/`([a-zA-Z.]*)\$\{[^`}]*\}([a-zA-Z.]*)`/g)].map(([, start, end]) => [start, end]).filter(([start, end]) => /\./.test(start + end));
    const unused = Object.keys(Boo.TEXTS).filter((key) => !code.includes(`"${key}"`) && !endings.some(([start, end]) => key.startsWith(start) && key.endsWith(end)));
    assert.deepEqual(unused, [], "texts nobody shows");
  },

  "every icon that is asked for is drawn"() {
    const { Boo } = openPage(), code = [template, ...everything.map((name) => read(`static/js/${name}.js`))].join("\n");
    const asked = new Set([...code.matchAll(/(?:Boo\.icon\("|data-i=")([a-z_]+)"/g)].map((found) => found[1]));
    assert.ok(asked.size > 40);
    for (const name of asked) assert.ok(/<(?:path|circle|rect|g)/.test(Boo.icon(name)) && Boo.icon(name) !== Boo.icon("no_such_icon"), name);
  },

  "every gift model and sticker has a picture"() {
    for (const [type, gift] of Object.entries(catalog.gifts)) for (const model of Object.keys(gift.models)) assert.ok(fs.existsSync(path.join(ROOT, `static/gifts/${type}-${model}.webp`)), `${type}-${model}`);
    for (const name of Object.keys(openPage().Boo.STICKER_EMOJI)) assert.ok(fs.existsSync(path.join(ROOT, `static/stickers/${name}.webp`)), name);
  },

  "every reason in the history of the wallet and every event of a thing has a name"() {
    const { Boo } = openPage(), server = ["app.py", "gift_api.py", "market_api.py", "games_api.py"].map(read).join("\n"), called = (pattern) => [...new Set([...server.matchAll(pattern)].map((found) => found[1]))];
    const reasons = called(/op\.(?:pay|credit)\(.*?, "([a-z_]+)"/g), events = called(/op\.record\("\w+", .*?, "([a-z]+)", /g), news = called(/(?:notice\(op, .*?|return_offer\(op, offer, "\w+"), "([a-z_]+)"[,)]/g);
    assert.ok(reasons.length >= 14 && events.length >= 3 && news.length >= 6, `${reasons} / ${events} / ${news}`);
    for (const reason of [...reasons, ...python("print(json.dumps(['game_' + game for game in games.GAMES]))")]) assert.ok(Boo.TEXTS[`reason.${reason}`], reason);
    for (const event of [...events, "sale", "auction", "offer"]) assert.ok(Boo.TEXTS[`deed.${event}`], event);
    for (const event of [...news, "offer_back"]) assert.ok(Boo.TEXTS[`news.${event}`] && Boo.TEXTS[`news.${event}.text`], event);
  },

  "usernames are drawn with letters of our own, in every finish"() {
    const { Boo } = openPage(), letters = [..."abcdefghijklmnopqrstuvwxyz0123456789_@"];
    assert.equal(new Set(letters.map((letter) => Boo.namePath(Boo.layoutName(letter)))).size, letters.length, "two letters look the same");
    assert.equal(new Set(finishes.map((finish) => Boo.nameImage("boo", finish))).size, finishes.length, "a finish has no colours of its own");
    const models = read("static/js/gift3d.js");
    for (const finish of finishes) assert.ok(new RegExp(`\\b${finish}\\b`).test(models), `no 3D material for ${finish}`);
    for (const name of ["moon", "nobodyhere", "boo_the_ghost", "averyveryverylongname_2026"]) {
      const { box } = Boo.layoutName(name), field = Boo.nameField(name);
      assert.ok(box.w / box.h < 9, `${name} is too wide`);
      assert.equal(field.data.length, field.cols * field.rows);
      assert.ok(field.data.every((value) => value >= -0.1 && Number.isFinite(value)), name);
    }
  },

  "the code to receive Boo stays the same"() {
    // This code was read back with OpenCV when the generator was written.
    const rows = openPage().Boo.qr("https://boogram.test/@moon?boo");
    assert.equal(rows.length, 29);
    assert.equal(crypto.createHash("sha256").update(rows.map((row) => row.map(Number).join("")).join("/")).digest("hex"), "491560353e40b7aebbe54e12e18323117db8d799be30ea9f19d8dde499959221");
  },

  async "the phone checks the history of owners by itself"() {
    // The same two lines are in tests/test_market.py, so both sides must keep the same formula.
    const { Boo } = openPage(), first = await Boo.deedPrint("", "name", "moon", { event: "mint", from_id: null, to_id: 7, price: null, time: "2026-12-22T20:00:00+00:00" });
    assert.equal(first, "0c9080b098a2c0527ba9d863e5e8432dd642a3663cbbb33834463cfa2784d699");
    assert.equal(await Boo.deedPrint(first, "name", "moon", { event: "auction", from_id: 7, to_id: 12, price: 1250, time: "2026-12-23T20:00:00+00:00" }), "515e2d64a5b83c8848ba337aa5858b317a9b4e1ce80ab70d4936f36e461a7fb0");
  },

  "message text cannot bring its own markup"() {
    const { Boo } = openPage(), show = Boo.formatText;
    assert.equal(show("<img src=x onerror=alert(1)>"), "&lt;img src=x onerror=alert(1)&gt;");
    assert.equal(show("**жирный** __курсив__ ~~нет~~"), "<b>жирный</b> <em>курсив</em> <s>нет</s>");
    assert.match(show("https://a.test/?a=1&b=2."), /^<a href="https:\/\/a\.test\/\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer nofollow">.*<\/a>\.$/);
    assert.ok(!/<a /.test(show("javascript:alert(1)")));
    assert.equal(show('https://a.test/"onclick="alert(1)').match(/<a [^>]*>/)[0].includes('"onclick'), false);
    assert.equal(show("`**код**`"), "<code>**код**</code>");
    assert.equal(Boo.plain("**а** ||б||"), "а б");
  },

  async "the phone checks every roll by itself"() {
    // The numbers come from gifts.Roller, so both sides must keep the same formula.
    const server = "b414c754fa87f9ccc34da3c11754e4372d0066903e72c3c2b1ddb7f70f817ea7", hash = "f6c7f90ebf7d4b41a4a5989f5cf85bd150507df16f4a2ea1bf07c92028e1da05", roll = 0.11704776821855578;
    let shown = roll;
    const page = openPage({ answer: (url, body) => ({ balance: 5, seed_hash: "next", roll: shown, chance: 0.5, proof: { server_seed: server, seed_hash: hash, client_seed: body.client_seed } }) });
    const { Boo } = page, settled = async () => { for (let i = 0; i < 50 && Boo.lastProof?.ok === null; i += 1) await new Promise((done) => setTimeout(done, 5)); return Boo.lastProof.ok; };
    Boo.prefs.set("seed", "f1f7307c60e54e80"); Boo.state.gifts.seed_hash = hash;
    await Boo.giftAction("/api/gifts/upgrader");
    assert.equal(await settled(), true);
    assert.equal(Boo.state.gifts.seed_hash, "next");
    shown = roll / 2; Boo.state.gifts.seed_hash = hash;
    await Boo.giftAction("/api/gifts/upgrader");
    assert.equal(await settled(), false, "a changed roll must be noticed");
  },

  async "the phone checks the zones of the upgrader by the same rule as the server"() {
    const cases = [];
    for (let i = 0; i < 4000; i += 1) {
      const chance = (100 + crypto.randomInt(7901)) / 10000, zones = 1 + crypto.randomInt(5), turn = crypto.randomInt(10000);
      let roll = crypto.randomInt(2 ** 47) / 2 ** 47;
      if (i % 2) roll = (((turn / 10000 + crypto.randomInt(zones) / zones + chance / 2 + (i % 4 > 1 ? 1 : -1) * chance / (2 * zones)) % 1) + 1) % 1; // on the very edge of a zone
      cases.push([roll, chance, zones, turn]);
    }
    const server = execFileSync("python3", ["-c", "import json,sys,gifts; print(json.dumps([gifts.lands_in_zone(*case) for case in json.load(sys.stdin)]))"], { cwd: ROOT, input: JSON.stringify(cases) });
    const { Boo } = openPage(), phone = cases.map((one) => Boo.landsInZone(...one));
    assert.deepEqual(phone, JSON.parse(server));

    const secret = "b414c754fa87f9ccc34da3c11754e4372d0066903e72c3c2b1ddb7f70f817ea7", hash = "f6c7f90ebf7d4b41a4a5989f5cf85bd150507df16f4a2ea1bf07c92028e1da05", roll = 0.11704776821855578;
    let lie = false;
    const page = openPage({ answer: (url, body) => ({ balance: 5, seed_hash: "next", roll, chance: 0.5, zones: body.zones, turn: body.turn, win: page.Boo.landsInZone(roll, 0.5, body.zones, body.turn) !== lie, proof: { server_seed: secret, seed_hash: hash, client_seed: body.client_seed } }) });
    const settled = async () => { for (let i = 0; i < 50 && page.Boo.lastProof?.ok === null; i += 1) await new Promise((done) => setTimeout(done, 5)); return page.Boo.lastProof.ok; };
    page.Boo.prefs.set("seed", "f1f7307c60e54e80");
    for (const wrong of [false, true]) {
      lie = wrong; page.Boo.state.gifts.seed_hash = hash;
      await page.Boo.giftAction("/api/gifts/upgrader", { zones: 3, turn: 7500 });
      assert.equal(await settled(), !wrong, wrong ? "a changed outcome must be noticed" : "an honest outcome must pass");
    }
  },

  async "messages wait for the connection, keep their order and are never sent twice under different keys"() {
    const { Boo, document } = openPage(), { state } = Boo, sent = [];
    Object.assign(Boo, { renderChats() {}, renderChatHeader() {}, reconcile: () => [], ticks: () => "", wait: () => Promise.resolve(), sound: { sent() {}, message() {} }, calm: () => true, wide: () => false, symbol: () => "", Wallpaper: class { paint() {} step() {} } });
    state.me = { id: 1, username: "me", display_name: "Me" };
    state.chats.set(7, { id: 7, user: { id: 2, display_name: "Друг", color: 1 }, last: null });
    state.messages.set(7, { list: [], more: false, loaded: true });
    state.chatId = 7;
    Boo.setupChat();
    const field = document.querySelector("#message-input"), form = document.querySelector("#composer"), list = () => state.messages.get(7).list, turn = () => new Promise((done) => setTimeout(done, 5));
    const write = (text) => { field.value = text; form.fire("submit"); };
    const accept = (request, id) => request.reply(null, { ok: true, message: { id, conversation_id: 7, sender_id: 1, from: "me", kind: "text", text: request.data.text, time: "2026-01-01T00:00:00Z", reactions: [], meta: {}, key: request.data.idempotency_key } });

    write("первое"); write("второе");
    assert.equal(field.value, "");
    assert.deepEqual(list().map((message) => [message.text, message.pending]), [["первое", true], ["второе", true]]);

    state.socket = { emit() {}, timeout: () => ({ emit: (name, data, reply) => sent.push({ name, data, reply }) }) };
    state.connected = true;
    Boo.flush(); await turn();
    assert.equal(sent.length, 0, "a page that opened without a network waits until the account is known again");
    state.csrf = "token"; Boo.flush(); await turn();
    assert.equal(sent.length, 1, "the second message waits for the first");
    sent[0].reply(new Error("timeout")); await turn();
    assert.equal(sent.length, 2);
    assert.equal(sent[1].data.idempotency_key, sent[0].data.idempotency_key, "a retry keeps its key");
    accept(sent[1], 100); await turn();
    assert.equal(sent[2].data.text, "второе");
    sent[2].reply(null, { ok: false, code: "bad_request", error: "No" }); await turn();
    assert.deepEqual(list().map((message) => [message.id, Boolean(message.failed)]).map(([id, failed]) => [typeof id, failed]), [["number", false], ["string", true]]);

    const failed = list()[1], retry = { closest: (selector) => ({ "[data-retry]": {}, ".row": { dataset: { id: String(failed.id) } } })[selector] || null };
    document.querySelector("#log").fire("click", { target: retry }); await turn();
    assert.equal(sent[3].data.idempotency_key, sent[2].data.idempotency_key);
    accept(sent[3], 102); await turn();
    Boo.takeMessage({ id: 101, conversation_id: 7, sender_id: 2, from: "them", kind: "text", text: "между", time: "2026-01-01T00:00:00Z", reactions: [], meta: {} });
    assert.deepEqual(list().map((message) => message.id), [100, 101, 102]);
  },

  async "unsent messages and drafts survive a restart without a network"() {
    const open = () => {
      const page = openPage(), { Boo } = page, { state } = Boo;
      Object.assign(Boo, { renderChats() {}, renderChatHeader() {}, reconcile: () => [], ticks: () => "", calm: () => true, wide: () => false, symbol: () => "", sound: { sent() {} }, Wallpaper: class { paint() {} step() {} } });
      state.me = { id: 1, username: "me", display_name: "Me" }; state.csrf = "";
      for (const id of [7, 8]) state.chats.set(id, { id, user: { id: id + 10, display_name: "Друг", color: 1 }, last: null });
      state.messages.set(7, { list: [], more: false, loaded: true });
      return page;
    };
    const before = open(), write = (text) => { before.document.querySelector("#message-input").value = text; before.document.querySelector("#composer").fire("submit"); };
    before.Boo.state.chatId = 7; before.Boo.setupChat();
    write("в самолёте"); write("ещё лечу"); before.Boo.state.drafts.set(8, "недописанное");
    write("садимся");
    const kept = await before.Boo.store.get("outbox");
    assert.equal(kept.map((message) => message.text).join(), "в самолёте,ещё лечу,садимся");

    const after = open(), { Boo } = after;
    for (const name of ["outbox", "drafts"]) await Boo.store.set(name, structuredClone(await before.Boo.store.get(name)));
    await Boo.restoreOutbox(); await Boo.restoreOutbox();
    const list = Boo.state.messages.get(7).list;
    same(list.map((message) => [message.text, message.pending, message.key]), kept.map((message) => [message.text, true, message.key]));
    assert.equal(Boo.state.drafts.get(8), "недописанное");
    assert.equal(Boo.state.chats.get(7).last.text, "садимся");
    const other = open(); other.Boo.state.me.id = 2; await other.Boo.store.set("outbox", kept); await other.Boo.restoreOutbox();
    assert.equal(other.Boo.state.messages.get(7).list.length, 0, "somebody else has signed in");
  },

  async "a round played without a network is handed over later"() {
    let online = false; const page = openPage({ answer: (url, body) => {
      if (!online) throw new Error("offline");
      return { balance: 325, results: body.results.map(({ key }) => ({ key, reward: 25, status: "counted" })), earned: 25, arcade: { left: 75, daily: 100, store: 200, rules: { run: { rate: 40, most: 40 } }, best: { run: { best: 1000, week: 1000 } } } };
    } }), { Boo } = page;
    Object.assign(Boo.state, { me: { id: 1 }, csrf: "token", gifts: { ...Boo.state.gifts, balance: 300 } });
    Boo.games.take({ left: 100, daily: 100, store: 200, rules: { run: { rate: 40, most: 40 }, tower: { rate: 12, most: 40 } }, best: {} });
    const round = Boo.games.finish("run", { score: 1000.6, seconds: 60.2 });
    assert.deepEqual([round.reward, round.record, await round.sent, Boo.games.waiting(), Boo.games.left()], [25, false, false, 1, 75]);
    assert.equal(Boo.games.finish("tower", { score: 5, seconds: 9 }).reward, 0, "too few points");
    assert.equal(Boo.games.finish("tower", { score: 0, seconds: 1 }).reward, 0);
    await Boo.games.sync();
    assert.equal(Boo.games.waiting(), 2, "a round without a point is not worth a word");
    online = true; Boo.state.csrf = ""; const asked = page.requests.length;
    assert.equal(await Boo.games.sync(), false, "not before the account is known again");
    assert.deepEqual([page.requests.length, Boo.games.waiting()], [asked, 2]);
    Boo.state.csrf = "token"; assert.equal(await Boo.games.sync(), true);
    const { body } = page.requests.at(-1);
    assert.deepEqual(body.results.map(({ game, score, seconds }) => [game, score, seconds]), [["run", 1000, 60], ["tower", 5, 9]]);
    assert.deepEqual([Boo.games.waiting(), Boo.games.left(), Boo.state.gifts.balance], [0, 75, 325]);
    for (let i = 0; i < 9; i += 1) Boo.games.finish("run", { score: 4000, seconds: 60 });
    assert.equal(Boo.games.left(), 0, "never more than the allowance is promised");
  },

  async "the phone alone plays by the rules of the server"() {
    const rules = python("names, trade = market.public_rules()\nprint(json.dumps(offline.rules({**gifts.public_catalog(), 'names': names, 'market': trade}, {'BOO_DAILY': (25, 35), 'BOO_WELCOME': 500000, 'BOO_GAMES_DAILY': 100})))");
    const page = openPage({ answer: () => rules }), { Boo } = page, { state } = Boo;
    page.setTimeout = (action, delay, ...rest) => setTimeout(action, delay > 300 ? delay : 0, ...rest); // the pauses of a real network are not needed here
    page.run("local"); await Boo.startLocal(async () => { const data = await Boo.post("/api/bootstrap"); Object.assign(state, { catalog: data.catalog, gifts: data.gifts }); Boo.games.take(data.arcade); assert.equal(data.conversations.length, 3); });
    const act = async (url, body) => { const data = await Boo.giftAction(url, body); for (let i = 0; i < 50 && Boo.lastProof?.ok === null; i += 1) await new Promise((done) => setTimeout(done, 2)); assert.notEqual(Boo.lastProof?.ok, false, url); return data; };
    assert.deepEqual([state.gifts.balance, state.gifts.items.length, state.gifts.items[0].prepaid], [500000, 1, true]);

    // Buy, upgrade, level and redraw, then let the server count the same things.
    for (const type of Object.keys(rules.catalog.gifts)) for (let i = 0; i < 2; i += 1) {
      if (rules.catalog.gifts[type].supply === 0) continue;
      const { gift } = await act("/api/gifts/buy", { type }); await act(`/api/gifts/${gift.id}/mint`, {});
      for (let level = 0; level < (i ? 6 : 2); level += 1) await act(`/api/gifts/${gift.id}/level`, {});
      await act(`/api/gifts/${gift.id}/reroll`, { part: i ? "symbol" : "backdrop" });
    }
    const items = (await Boo.api("/api/gifts")).items, unique = items.filter((gift) => gift.model);
    assert.ok(unique.length >= 20 && new Set(unique.map((gift) => gift.level)).size >= 3);
    const asRow = (gift) => ({ gift_type: gift.type, model: gift.model, backdrop: gift.backdrop, symbol: gift.symbol, level: gift.level });
    const counted = python("print(json.dumps([[gifts.gift_value(item), gifts.sell_price(item), item['model'] and gifts.reroll_cost(item, 'backdrop'), item['model'] and gifts.reroll_cost(item, 'symbol'), item['model'] and item['level'] < 10 and gifts.level_cost(item)] for item in json.load(sys.stdin)]))", items.map(asRow));
    same(items.map((gift) => [gift.value, gift.sell, gift.model && gift.costs.backdrop, gift.model && gift.costs.symbol, gift.model && gift.level < 10 && gift.costs.level]), counted);

    // The cauldron and the upgrader promise the same chances.
    const sets = [unique.slice(0, 3), unique.slice(3, 9), unique.slice(9, 19)], odds = [];
    for (const set of sets) odds.push(await Boo.post("/api/gifts/craft/odds", { ids: set.map((gift) => gift.id) }));
    const cooked = python("print(json.dumps([[[entry['tier'], entry['chance'], entry['value']] for entry in gifts.craft_outcomes(items)] for items in json.load(sys.stdin)]))", sets.map((set) => set.map(asRow)));
    cooked.forEach((entries, index) => {
      const tiers = {}; for (const [tier, chance] of entries) tiers[tier] = (tiers[tier] || 0) + chance;
      for (const [tier, chance] of Object.entries(tiers)) assert.ok(Math.abs(odds[index].tiers[tier] - chance) < 1e-9, tier);
      assert.equal(odds[index].average, Math.floor(entries.reduce((sum, [, chance, value]) => sum + chance * value, 0)));
    });
    const { upgrader } = rules.catalog, targets = Object.entries(rules.catalog.gifts).flatMap(([type, gift]) => Object.entries(gift.models).filter(([, info]) => info.weight).map(([model, info]) => [type, model, info.value])), tries = [];
    for (const gift of unique.slice(19)) {
      const [type, model] = targets.find(([, , value]) => upgrader.return * (gift.value + 7) / value < upgrader.max && upgrader.return * (gift.value + 7) / value > 0.1) || [];
      if (type) tries.push([await act("/api/gifts/upgrader", { ids: [gift.id], boo: 7, target: { type, model }, zones: 3, turn: 1234 }), type, model]);
    }
    assert.ok(tries.length >= 3);
    same(tries.map(([result]) => result.chance), python("print(json.dumps([gifts.upgrader_chance(stake, gifts.upgrader_target_value(*target)) for stake, *target in json.load(sys.stdin)]))", tries.map(([result, type, model]) => [result.stake, type, model])));

    // Games: the same reward, the same allowance, the characters in the table of records.
    const before = (await Boo.api("/api/gifts")).balance, round = Boo.games.finish("match", { score: 4000, seconds: 75 });
    assert.deepEqual([round.reward, await round.sent, Boo.games.left(), state.gifts.balance - before], [python("print(games.reward('match', 4000))"), true, 75, 25]);
    const board = await Boo.api("/api/games/top?game=match&who=week");
    assert.equal(board.top.length, 9); assert.ok(board.top.every((row, index) => row.place === index + 1 && (!index || board.top[index - 1].score >= row.score))); assert.equal(board.mine.score, 4000);

    // Boogment works as well: buy a username, send it away with some Boo.
    const lots = (await Boo.api("/api/market?kind=name&show=sale")).lots, lot = lots[0];
    await act("/api/market/buy", { lot: lot.id, price: lot.price });
    assert.ok((await Boo.api("/api/gifts")).names.some((name) => name.name === lot.item.name));
    const rich = (await Boo.api("/api/gifts")).balance; await act("/api/wallet/send", { to: "sonya", amount: 100, note: "" });
    assert.equal((await Boo.api("/api/gifts")).balance, rich - 100);
    const limit = rules.catalog.market.send_limit; let left = rich - 100;
    for (; left > limit; left -= limit) await act("/api/wallet/send", { to: "sonya", amount: limit });
    await assert.rejects(Boo.post("/api/wallet/send", { to: "sonya", amount: limit + 1 }), { code: "price_range" });
    if (left < limit) await assert.rejects(Boo.post("/api/wallet/send", { to: "sonya", amount: left + 1 }), { code: "not_enough" });
  },

  async "a message that arrives while the chat is being loaded again is not lost"() {
    const message = (id) => ({ id, conversation_id: 7, sender_id: 2, from: "them", kind: "text", text: `№${id}`, time: "2026-01-01T00:00:00Z", reactions: [], meta: {} });
    let open;
    const { Boo } = openPage({ answer: () => ({ messages: [message(1), message(2)], more: false }) }), { state } = Boo, api = Boo.api;
    Object.assign(Boo, { renderChats() {}, renderChatHeader() {}, reconcile: () => [], ticks: () => "", calm: () => true, wide: () => false, symbol: () => "", sound: { message() {} }, Wallpaper: class { paint() {} step() {} } });
    state.me = { id: 1, username: "me", display_name: "Me" };
    state.chats.set(7, { id: 7, user: { id: 2, display_name: "Друг", color: 1 }, last: null });
    state.messages.set(7, { list: [message(1)], more: false, loaded: true });
    state.chatId = 7;
    Boo.setupChat();
    Boo.api = async (...request) => { const data = await api(...request); await new Promise((done) => { open = done; }); return data; }; // the answer is written, but still on its way
    const loading = Boo.reloadChat();
    await new Promise((done) => setTimeout(done, 5));
    Boo.takeMessage(message(2)); Boo.takeMessage(message(3)); Boo.takeMessage(message(4)); Boo.removeMessage({ conversation_id: 7, id: 4 });
    open(); await loading;
    assert.equal(state.messages.get(7).list.map((item) => item.id).join(), "1,2,3");
  },
};

(async () => {
  let failed = 0;
  for (const [name, check] of Object.entries(checks)) {
    try { await check(); console.log("ok  ", name); } catch (error) { failed += 1; console.error("FAIL", name, "\n", error); }
  }
  process.exit(failed ? 1 : 0); // the characters of the offline mode would go on trading forever
})();
