/* Usernames: the list of mine, the page of one name, and the upgrade that turns a name into a collectible. */
(function (Boo) {
  "use strict";
  const { $, escape, element, state } = Boo;
  const names = () => state.gifts.names || [];
  const SHAPE = /^[a-z][a-z0-9_]{2,24}$/;
  Boo.cleanName = (value) => String(value || "").trim().replace(/^@/, "").toLowerCase();
  Boo.myName = (name) => names().find((item) => item.name === name) || null;
  Boo.linkTo = (name) => (Boo.config.link ? Boo.config.link(name) : `${location.origin}/@${name}`);
  Boo.shareName = async (name) => {
    const url = Boo.linkTo(name);
    if (navigator.share) { try { await navigator.share({ title: `@${name}`, url }); } catch { /* cancelled */ } } else Boo.copy(url);
  };
  Boo.finishChip = (item) => { const info = Boo.modelInfo("name", item.model); return `<em class="chip" style="--t:${Boo.TIERS[info.tier]}">${Boo.share(info.weight, "name")}</em>`; };

  /** After a change of my usernames: the server answers with all of them. */
  const take = ({ names: list, user }) => {
    state.gifts.names = list; state.me = { ...user, online: true };
    Boo.emit("gifts");
    if (state.tab === "settings") Boo.renderSettings();
  };
  const put = (item) => {
    const list = names(), index = list.findIndex((other) => other.name === item.name);
    if (index >= 0) list[index] = item; else list.push(item);
    Boo.emit("gifts");
  };
  const change = (name, body) => Boo.post(`/api/names/${name}/settings`, body).then(take);

  /** Small card with the name in its own letters; plain names use the colour of the text. */
  Boo.plate = (item, className = "") => `<span class="plate ${item.model ? "unique" : ""} ${className}" style="${item.model ? Boo.backdropStyle(item.backdrop, item.symbol) : ""}">${Boo.picture(item)}</span>`;

  /* ---- all my usernames ---- */
  const place = (item) => Boo.t(item.main ? "names.main" : item.lot ? "names.onSale" : item.shown ? "names.shown" : "names.hidden");
  Boo.openNames = () => {
    const sheet = Boo.sheet({ label: Boo.t("names.title"), className: "tall names-sheet", html: "" });
    const draw = () => {
      if (sheet.closed) { off(); return; }
      const list = names(), main = list.find((item) => item.main) || { type: "name", name: state.me.username, model: null }, plain = list.find((item) => !item.model), top = sheet.body.scrollTop;
      sheet.body.innerHTML = `<div class="gift-top name-top ${main.model ? "unique" : ""}" style="${main.model ? Boo.backdropStyle(main.backdrop, main.symbol, 4) : ""}"><button type="button" class="name-model" data-name="${escape(main.name)}" aria-label="@${escape(main.name)}">${main.model ? "" : Boo.nameLine(main.name)}</button><h2>@${escape(main.name)}</h2><p>${Boo.t("names.main.text")}</p></div>
        ${main.model || !main.time ? "" : `<button type="button" class="big-button shine" data-name="${escape(main.name)}">${Boo.t("nameMint.open")}</button>`}
        <div class="list-title">${Boo.t("names.all")}</div>
        <section class="card inner">${list.map((item) => `<button type="button" class="line name-row" data-name="${escape(item.name)}">${Boo.plate(item)}<span><b>@${escape(item.name)}</b><small>${place(item)}</small></span>${item.model ? `<em>NFT ${item.number}</em>` : ""}${Boo.icon("forward_small", "go")}</button>`).join("")}</section>
        <p class="hint">${Boo.t("names.all.text")}</p>
        <section class="card inner"><button type="button" class="line" data-plain>${Boo.icon("edit", "accent")}<span><b>${Boo.t(plain ? "names.change" : "names.choose")}</b></span></button><button type="button" class="line" data-market>${Boo.icon("gavel", "accent")}<span><b>${Boo.t("names.find")}</b><small>${Boo.t("names.find.text")}</small></span></button></section>`;
      sheet.body.scrollTop = top;
      if (main.model) new Boo.Viewer($(".name-model", sheet.body), { interactive: false }).show(main);
    };
    const off = Boo.on("gifts", draw);
    draw();
    sheet.body.addEventListener("click", (event) => {
      const row = event.target.closest("[data-name]");
      if (row) Boo.openName(row.dataset.name);
      if (event.target.closest("[data-plain]")) Boo.editPlainName();
      if (event.target.closest("[data-market]")) Boo.openMarket();
    });
  };

  /* ---- the free username ---- */
  Boo.editPlainName = ({ main = false, onDone } = {}) => {
    const current = names().find((item) => !item.model)?.name || "";
    const sheet = Boo.sheet({
      label: Boo.t("names.free"),
      html: `<h2 class="sheet-title">${Boo.t(current ? "names.change" : "names.choose")}</h2><label class="input at-input"><span>${Boo.t("profile.username")}</span><i>@</i><input name="username" maxlength="25" value="${escape(current)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label><p class="name-check" role="status"></p><p class="hint">${Boo.t(current ? "names.free.swap" : "names.free.text", { name: escape(current) })}</p><button type="button" class="big-button" data-save disabled>${Boo.t("save")}</button>`,
    });
    const input = $("input", sheet.body), status = $(".name-check", sheet.body), save = $("[data-save]", sheet.body);
    const say = (mood, text, more = "") => { status.className = `name-check ${mood}`; status.innerHTML = `${mood === "good" ? Boo.icon("check") : ""}<span>${escape(text)}</span>${more}`; save.disabled = mood !== "good"; };
    const ask = Boo.debounce(async (name) => {
      try {
        const page = await Boo.api(`/api/market/name/${name}`);
        if (Boo.cleanName(input.value) !== name) return;
        if (page.state === "free" && page.free) say("good", Boo.t("names.isFree"));
        else if (page.state === "free") say("bad", Boo.t("names.short"), `<button type="button" class="text-button" data-look="${escape(name)}">${Boo.t("names.look")}</button>`);
        else if (page.state === "closed") say("bad", Boo.t(`names.closed.${page.reason}`));
        else say("bad", Boo.t(page.state === "lot" ? "names.isLot" : "names.isTaken"), page.state === "taken" ? "" : `<button type="button" class="text-button" data-look="${escape(name)}">${Boo.t("names.look")}</button>`);
      } catch (error) { say("bad", error.message); }
    }, 260);
    const check = () => {
      const name = Boo.cleanName(input.value);
      if (!name || name === current) { say(name && main ? "good" : "", name && main ? Boo.t("names.isYours") : ""); return; }
      if (!SHAPE.test(name)) { say("bad", Boo.t("names.shape")); return; }
      say("", Boo.t("names.checking")); ask(name);
    };
    input.addEventListener("input", check);
    check();
    sheet.body.addEventListener("click", async (event) => {
      const look = event.target.closest("[data-look]");
      if (look) { sheet.close(); Boo.openName(look.dataset.look); return; }
      if (!event.target.closest("[data-save]") || save.disabled) return;
      save.disabled = true;
      try {
        take(await Boo.post("/api/names/plain", { name: Boo.cleanName(input.value), main }));
        Boo.sound.success(); sheet.close();
        if (onDone) onDone(); else Boo.toast(Boo.t("saved"), "check");
      } catch (error) { say("bad", error.message); }
    });
    if (Boo.wide()) input.focus();
  };

  /** The main username cannot be given away, so another one has to take its place first. */
  function chooseMain(leaving, onDone) {
    const others = names().filter((item) => item.name !== leaving && !item.lot);
    const sheet = Boo.sheet({
      label: Boo.t("names.newMain"),
      html: `<h2 class="sheet-title">${Boo.t("names.newMain")}</h2><p class="lead">${Boo.t("names.newMain.text", { name: escape(leaving) })}</p><section class="card inner">${others.map((item) => `<button type="button" class="line name-row" data-main="${escape(item.name)}">${Boo.plate(item)}<span><b>@${escape(item.name)}</b></span></button>`).join("")}${others.some((item) => !item.model) ? "" : `<button type="button" class="line" data-free>${Boo.icon("plus", "accent")}<span><b>${Boo.t("names.choose")}</b></span></button>`}</section>`,
    });
    sheet.body.addEventListener("click", async (event) => {
      const pick = event.target.closest("[data-main]");
      if (pick) { try { await change(pick.dataset.main, { main: true }); sheet.close(); onDone(); } catch (error) { Boo.problem(error); } }
      if (event.target.closest("[data-free]")) { sheet.close(); Boo.editPlainName({ main: true, onDone }); }
    });
  }

  /* ---- the page of one name, mine or not ---- */
  Boo.openName = (raw, known = null) => {
    const name = Boo.cleanName(raw);
    let item = Boo.myName(name) || known, shown = "", viewer = null, busy = false;
    const sheet = Boo.sheet({ label: `@${name}`, className: "tall gift-sheet name-sheet", html: '<div class="gift-top name-top"><div class="name-model"></div><div class="gift-heading"></div></div><div class="gift-rest"></div>' });
    const top = $(".gift-top", sheet.body), rest = $(".gift-rest", sheet.body);
    const deal = new Boo.Deal({ kind: "name", asset: name, sheet, onLoad: (page) => { item = page.item; if (item?.mine) put(item); draw(); } });
    // The boxes stay in place and only their contents change, so a field in the deal keeps the keyboard open.
    const content = element("<div></div>"), note = element('<p class="hint"></p>');
    rest.append(deal.top, content, deal.more, note);
    const person = (user) => (user ? `<button type="button" class="link" data-person="${escape(user.username)}">${escape(user.name)}</button>` : Boo.t("names.secret"));
    const fact = (label, value) => (value ? `<div><dt>${label}</dt><dd>${value}</dd></div>` : "");
    const button = (act, icon, label, on) => `<button type="button" data-act="${act}" class="${on ? "on" : ""}" ${on === undefined ? "" : `aria-pressed="${Boolean(on)}"`}>${Boo.icon(icon)}<span>${label}</span></button>`;

    function draw() {
      const unique = Boolean(item?.model), look = unique ? `${item.model}` : item ? "plain" : "ghost";
      top.classList.toggle("unique", unique); top.classList.toggle("nobody", !item);
      Boo.dress(top, unique && item, 4);
      if (shown !== look) {
        shown = look; viewer?.destroy(); viewer = null;
        const old = $(".name-model", top), host = element('<div class="name-model"></div>');
        old.replaceWith(host);
        if (unique) { viewer = new Boo.Viewer(host).show(item); viewer.spin(4); } else host.innerHTML = Boo.nameLine(name, { ghost: !item });
      }
      const info = unique && Boo.modelInfo("name", item.model);
      $(".gift-heading", top).innerHTML = `<h2>@${escape(name)}${item?.number ? `<span class="number-chip">NFT ${item.number}</span>` : ""}</h2><p>${unique ? `${escape(Boo.modelName("name", item.model))}, ${Boo.tierName(info.tier, "name").toLowerCase()}` : item?.mine ? place(item) : ""}</p>`;
      content.innerHTML = `${item?.mine ? (unique ? (item.lot ? "" : own()) : offer()) : ""}${unique ? table(info) : ""}`;
      note.textContent = unique ? Boo.t("names.ledger") : "";
    }
    const own = () => `<div class="gift-actions">${button("main", "check", Boo.t("names.makeMain"), item.main)}${button("show", item.shown ? "eye" : "eye_off", Boo.t(item.shown ? "gift.hide" : "gift.show"), !item.shown)}${button("give", "swap", Boo.t("gift.transfer"))}${button("sell", "gavel", Boo.t("gift.sell"))}${button("link", "link", Boo.t("names.link"))}</div>`;
    const offer = () => `<section class="upgrade-offer"><h3>${Boo.t("nameMint.title")}</h3><ul><li>${Boo.icon("dice")}<span><b>${Boo.t("nameMint.look")}</b>${Boo.t("nameMint.look.text")}</span></li><li>${Boo.icon("gavel")}<span><b>${Boo.t("nameMint.sell")}</b>${Boo.t("nameMint.sell.text")}</span></li><li>${Boo.icon("at")}<span><b>${Boo.t("nameMint.keep")}</b>${Boo.t("nameMint.keep.text")}</span></li></ul><button type="button" class="big-button shine" data-act="mint">${Boo.t("nameMint.button")} ${Boo.price(item.price)}</button></section><div class="gift-actions">${item.main ? "" : button("main", "check", Boo.t("names.makeMain"), false)}${button("edit", "edit", Boo.t("names.edit"))}${button("link", "link", Boo.t("names.link"))}</div>`;
    const table = (info) => {
      const backdrop = state.catalog.backdrops[item.backdrop], symbol = state.catalog.symbols[item.symbol], chip = (thing) => `<em class="chip" style="--t:${Boo.TIERS[thing.tier]}">${Boo.share(thing.weight)}</em>`;
      return `<dl class="facts">${fact(Boo.t("gift.owner"), item.mine ? Boo.t("gift.you") : item.number ? person(item.owner) : Boo.t("names.nobody"))}${fact(Boo.t("attribute.finish"), `${escape(Boo.modelName("name", item.model))} ${Boo.finishChip(item)}`)}${fact(Boo.t("attribute.backdrop"), `${escape(Boo.backdropName(item.backdrop))} ${chip(backdrop)}`)}${fact(Boo.t("attribute.symbol"), `${escape(Boo.symbolName(item.symbol))} ${chip(symbol)}`)}${fact(Boo.t("names.estimate"), Boo.price(item.value))}</dl>`;
    };

    const run = async (action) => {
      if (busy) return;
      busy = true; sheet.root.classList.add("busy");
      try { await action(); } catch (error) { if (error.code === "not_enough") Boo.openWallet(true); else Boo.problem(error); } finally { busy = false; sheet.root.classList.remove("busy"); }
    };
    rest.addEventListener("click", (event) => {
      const act = event.target.closest("[data-act]")?.dataset.act, who = event.target.closest("[data-person]");
      if (who) { sheet.close(); Boo.openProfile(who.dataset.person); }
      if (act === "link") Boo.shareName(name);
      if (act === "edit") Boo.editPlainName({ onDone: () => { sheet.close(); Boo.toast(Boo.t("saved"), "check"); } });
      if (act === "main" && !item.main) run(async () => { await change(name, { main: true }); item = Boo.myName(name); draw(); Boo.sound.pop(); Boo.toast(Boo.t("names.mainNow"), "at"); });
      if (act === "show") run(async () => { if (item.main) { Boo.toast(Boo.t("names.mainShown"), "at"); return; } await change(name, { shown: !item.shown }); item = Boo.myName(name); draw(); Boo.toast(Boo.t(item.shown ? "names.nowShown" : "names.nowHidden"), item.shown ? "eye" : "eye_off"); });
      const free = (next) => (item.main ? chooseMain(name, () => { item = Boo.myName(name); draw(); next(); }) : next());
      if (act === "sell") free(() => Boo.openSell(item, () => deal.load()));
      if (act === "give") free(() => Boo.pickChat({ title: Boo.t("names.give"), filter: (chat) => !chat.saved, onPick: (chat) => run(async () => {
        if (!await Boo.confirm({ title: Boo.t("gift.transfer.sure", { gift: `@${name}` }), text: Boo.t("gift.transfer.text", { name: chat.user.display_name }), yes: Boo.t("gift.transfer") })) return;
        await Boo.giftAction(`/api/names/${name}/transfer`, { to: chat.username });
        sheet.close(); Boo.refreshGifts().catch(() => {}); Boo.openChat(chat.id);
      }) }));
      if (act === "mint") run(async () => {
        const { item: made } = await Boo.giftAction(`/api/names/${name}/mint`);
        sheet.close(); put(made);
        await Boo.reveal({ gift: made, title: Boo.t("nameMint.done"), roulette: true, note: Boo.t("nameMint.number", { n: made.number }), actions: [{ label: Boo.t("mint.openIt"), main: true, run: () => Boo.openName(name) }] });
      });
    });
    draw();
    deal.load();
  };
})(window.Boo = window.Boo || {});
