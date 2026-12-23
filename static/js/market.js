/* Boogment: the market of collectible gifts and usernames. Lots, bids, sales, offers and the history of owners. */
(function (Boo) {
  "use strict";
  const { $, $$, escape, element, state } = Boo;
  const rules = () => state.catalog.market;
  const payout = (price) => price - Math.ceil(price * rules().fee - 1e-9);
  const isMine = (lot) => lot.seller_id !== null && lot.seller_id === state.me.id;
  const isLeading = (lot) => lot.bidder_id !== null && lot.bidder_id === state.me.id;
  const priceOf = (lot) => lot.bid || lot.price;
  const lasting = (hours) => (hours < 1 ? Boo.t("sell.minutes", { n: Math.round(hours * 60) }) : hours <= 24 ? Boo.t("sell.h", { n: hours }) : Boo.t("sell.d", { n: hours / 24 }));
  const count = (number, unit) => `${Boo.number(number)} ${Boo.plural(number, unit)}`;
  /** Open the page of any thing a person can own. */
  Boo.openThing = (kind, asset, known) => (kind === "name" ? Boo.openName(asset, known) : Boo.openGift(asset, known));

  /* ---- countdowns: one timer for every clock on screen ---- */
  let ticking = 0;
  const finished = new Set();
  const isSoon = (iso) => new Date(iso) - Boo.serverNow() < 600000;
  function tick() {
    const clocks = $$("[data-ends]");
    if (!clocks.length) { clearInterval(ticking); ticking = 0; return; }
    for (const clock of clocks) {
      const iso = clock.dataset.ends, text = Boo.timeLeft(iso);
      if (clock.textContent !== text) clock.textContent = text;
      clock.classList.toggle("soon", isSoon(iso));
      if (new Date(iso) <= Boo.serverNow() && !finished.has(iso)) { finished.add(iso); setTimeout(() => Boo.emit("time-up"), 1300); }
    }
  }
  const countdown = (iso) => {
    if (!ticking) ticking = setInterval(tick, 500);
    return `<time class="${isSoon(iso) ? "soon" : ""}" data-ends="${iso}">${Boo.timeLeft(iso)}</time>`;
  };

  /* ---- amounts: a field with minus and plus that knows sensible steps ---- */
  const stepOf = (value) => (value < 100 ? 5 : value < 1000 ? 10 : value < 10000 ? 50 : 500);
  const amountField = (name, value, placeholder = "") => `<div class="amount" data-amount="${name}"><button type="button" class="round" data-step="-1" aria-label="${Boo.t("market.less")}">${Boo.icon("minus")}</button><label>${Boo.coin()}<input name="${name}" inputmode="numeric" maxlength="7" value="${value}" placeholder="${placeholder}" aria-label="${Boo.t("market.amount")}"></label><button type="button" class="round" data-step="1" aria-label="${Boo.t("market.more")}">${Boo.icon("plus")}</button></div>`;
  Boo.amountField = amountField;
  /** Wires every amount field inside `root`. `changed(name, value)` runs after each edit. */
  Boo.watchAmounts = (root, lowest, changed) => {
    const read = (input) => Number(input.value.replace(/\D/g, "")) || 0;
    root.addEventListener("input", (event) => { const input = event.target.closest(".amount input"); if (!input) return; input.value = input.value.replace(/\D/g, ""); changed(input.name, read(input)); });
    root.addEventListener("click", (event) => {
      const step = event.target.closest("[data-step]"), input = step && $("input", step.closest(".amount"));
      if (!input || step.closest("#chat-search-bar")) return;
      const value = read(input), size = stepOf(value), next = step.dataset.step === "1" ? Math.floor(value / size) * size + size : Math.ceil(value / size) * size - size;
      input.value = Boo.clamp(next, lowest(input.name), rules().max);
      Boo.sound.tick(1.1); changed(input.name, read(input));
    });
  };

  /* ---- a lot in a list ---- */
  const badge = (lot) => {
    const item = lot.item, mark = lot.status !== "open" ? "" : isMine(lot) ? `<em class="mark mine">${Boo.t("lot.mine")}</em>` : isLeading(lot) ? `<em class="mark lead">${Boo.t("lot.leading")}</em>` : "";
    return `${item.number ? `<span class="number-chip">${item.type === "name" ? "NFT " : "#"}${item.number}</span>` : ""}${item.level ? `<span class="level-chip" style="--l:${Boo.levelColor(item.level)}">+${item.level}</span>` : ""}${mark}`;
  };
  const lotTitle = (item) => (item.type === "name" ? `@${item.name}` : Boo.giftName(item.type));
  const lotNote = (lot) => (lot.status === "sold" ? Boo.shortDate(lot.closed_at) : lot.mode === "auction" ? count(lot.bids, "unit.bid") : Boo.t("lot.fixed"));
  const lotCard = (lot) => `<button type="button" class="lot ${lot.status}" data-kind="${lot.kind}" data-asset="${escape(lot.asset)}"><span class="lot-art" style="${Boo.backdropStyle(lot.item.backdrop, lot.item.symbol)}">${Boo.picture(lot.item)}${badge(lot)}${Boo.price(priceOf(lot), "tag")}</span><b>${escape(lotTitle(lot.item))}</b><small>${lotNote(lot)}${lot.status === "open" && lot.ends_at ? countdown(lot.ends_at) : ""}</small></button>`;
  /** A lot, bid or offer as a line in "Mine". */
  const thingRow = (item, kind, asset, note, right, className = "") => `<button type="button" class="line thing ${className}" data-kind="${kind}" data-asset="${escape(asset)}">${Boo.plate(item)}<span><b>${escape(item.type === "name" ? `@${item.name}` : Boo.giftTitle(item))}</b><small>${note}</small></span><em>${right}</em></button>`;

  /* ---- live changes of lots ---- */
  Boo.lotChanged = (lot) => Boo.emit("lot", lot);

  /** Fingerprint of one line of the history of owners: the same as market.deed_hash on the server. */
  Boo.deedPrint = async (before, kind, asset, { event, from_id, to_id, price, time }) => {
    const line = new TextEncoder().encode(JSON.stringify([before, kind, asset, event, from_id, to_id, price, time]));
    return [...new Uint8Array(await crypto.subtle.digest("SHA-256", line))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  };

  /* ---- the deal on the page of a gift or a username: what can be done with it right now ---- */
  Boo.Deal = class {
    constructor({ kind, asset, sheet, onLoad }) {
      Object.assign(this, { kind, asset, sheet, onLoad, page: null, amount: 0, busy: false });
      this.top = element('<div class="deal"></div>'); this.more = element('<div class="deal-more"></div>');
      const stop = [Boo.on("lot", (lot) => this.live(lot)), Boo.on("time-up", () => { if (this.page?.lot && new Date(this.page.lot.ends_at) <= Boo.serverNow()) this.load(); })];
      this.gone = () => { if (sheet.closed) stop.forEach((off) => off()); return sheet.closed; };
      Boo.watchAmounts(this.top, () => this.page.lot.next, (_, value) => { this.amount = value; this.label(); });
      for (const part of [this.top, this.more]) part.addEventListener("click", (event) => { const act = event.target.closest("[data-deal]"); if (act) this.act(act.dataset.deal, act.dataset); });
    }
    async load() {
      try {
        const page = await Boo.api(`/api/market/${this.kind}/${this.asset}`);
        if (this.gone()) return;
        Boo.syncClock(page.now);
        this.page = page;
        this.onLoad?.(page);
        this.draw();
      } catch (error) { if (!this.gone()) { this.top.innerHTML = ""; if (error.code !== "gift_gone") Boo.problem(error); } }
    }
    /** Somebody placed a bid or bought it while the page is open. */
    live(lot) {
      if (this.gone() || lot.kind !== this.kind || lot.asset !== this.asset || !this.page) return;
      if (lot.status === "open" && this.page.lot?.id === lot.id && lot.bid === this.page.lot.bid) return;
      if (!this.busy) this.load();
    }
    draw() {
      const { page } = this, { lot, item, state: where } = page, typing = $(".amount input:focus", this.top);
      const enough = (price) => (price > state.gifts.balance ? "poor" : "");
      let html = "";
      if (where === "lot" && lot.mode === "auction") {
        if (!typing) this.amount = Math.max(this.amount, lot.next);
        const leading = isLeading(lot);
        html = `<div class="deal-numbers"><div><small>${Boo.t(lot.bid ? "deal.bid" : "deal.start")}</small>${Boo.price(priceOf(lot))}</div><div><small>${Boo.t("deal.ends")}</small>${countdown(lot.ends_at)}</div></div>`;
        if (isMine(lot)) html += `<p class="deal-note">${Boo.t(lot.bids ? "deal.mineBids" : "deal.mineWaiting", { n: Boo.number(payout(priceOf(lot))) })}</p>${lot.bids ? "" : `<button type="button" class="big-button quiet" data-deal="cancel">${Boo.t("deal.cancel")}</button>`}`;
        else if (leading) html += `<p class="deal-note lead">${Boo.icon("check")}${Boo.t("deal.leading")}</p>`;
        else {
          const quick = [["deal.min", lot.next], ["+10%", Math.ceil(lot.next * 1.1)], ["+25%", Math.ceil(lot.next * 1.25)]].filter(([, value]) => !lot.buy_now || value < lot.buy_now || value === lot.next);
          html += `${amountField("bid", this.amount)}<div class="chips quick" data-scroll-x>${quick.map(([label, value]) => `<button type="button" data-deal="set" data-value="${value}">${label.startsWith("+") ? label : Boo.t(label)}</button>`).join("")}</div><button type="button" class="big-button brass" data-deal="bid"></button>${lot.buy_now ? `<button type="button" class="big-button quiet" data-deal="now">${Boo.t("deal.now")} ${Boo.price(lot.buy_now)}</button>` : ""}<p class="hint">${Boo.t("deal.bid.text", { n: rules().last_call / 60, unit: Boo.plural(rules().last_call / 60, "unit.minute") })}</p>`;
        }
      } else if (where === "lot") {
        html = `<div class="deal-numbers one"><div><small>${Boo.t("deal.price")}</small>${Boo.price(lot.price)}</div></div>${isMine(lot)
          ? `<p class="deal-note">${Boo.t("deal.mineSale", { n: Boo.number(payout(lot.price)) })}</p><button type="button" class="big-button quiet" data-deal="cancel">${Boo.t("deal.cancel")}</button>`
          : `<button type="button" class="big-button brass ${enough(lot.price)}" data-deal="buy">${Boo.t("deal.buy")} ${Boo.price(lot.price)}</button>`}`;
      } else if (where === "owned" && !item.mine) {
        const own = page.offers.find((offer) => offer.mine);
        html = own ? `<p class="deal-note">${Boo.t("offer.waiting", { n: Boo.number(own.amount) })}</p><button type="button" class="big-button quiet" data-deal="withdraw" data-id="${own.id}">${Boo.t("offer.withdraw")}</button>` : `<p class="deal-note">${Boo.t("offer.about")}</p><button type="button" class="big-button brass" data-deal="offer">${Boo.t("offer.make")}</button>`;
      } else if (where === "free") {
        html = `<p class="deal-note">${Boo.t(page.free && page.auction ? "free.both" : page.auction ? "free.short" : "free.only")}</p>${page.auction ? `<button type="button" class="big-button brass ${enough(page.price)}" data-deal="claim">${Boo.t("free.claim")} ${Boo.price(page.price)}</button>` : ""}${page.free ? `<button type="button" class="big-button quiet" data-deal="take">${Boo.t("free.take")}</button>` : ""}${page.auction ? `<p class="hint">${Boo.t("free.text", { time: lasting(rules().new_name_hours) })}</p>` : ""}`;
      } else if (where === "taken" && !item.mine) html = `<p class="deal-note">${Boo.t("taken.text")}</p><button type="button" class="big-button quiet" data-deal="profile">${Boo.t("taken.open")}</button>`;
      else if (where === "closed") html = `<p class="deal-note">${Boo.t(`names.closed.${page.reason}`)}</p>`;
      const offers = page.offers.filter((offer) => !offer.mine);
      if (item?.mine && offers.length) html += `<div class="list-title">${Boo.t("offer.incoming")}</div><section class="card inner">${offers.map((offer) => `<div class="line flat offer"><span><b>${escape(offer.name)}</b><small>${Boo.price(offer.amount)}</small></span><button type="button" class="pill quiet" data-deal="decline" data-id="${offer.id}">${Boo.t("offer.decline")}</button><button type="button" class="pill" data-deal="accept" data-id="${offer.id}" data-price="${offer.amount}">${Boo.t("offer.accept")}</button></div>`).join("")}</section>`;
      const panel = html ? element(`<section class="deal-panel">${html}</section>`) : null, field = panel && $(".amount", panel);
      if (typing && field) { // somebody was faster while I am typing: everything around the field changes, the field and the keyboard stay
        const kept = typing.closest(".amount"), nodes = [...panel.childNodes], place = nodes.indexOf(field);
        for (const node of [...kept.parentNode.childNodes]) if (node !== kept) node.remove();
        kept.before(...nodes.slice(0, place)); kept.after(...nodes.slice(place + 1));
      } else this.top.replaceChildren(...(panel ? [panel] : []));
      this.label();
      this.more.innerHTML = `${page.bids.length ? `<div class="list-title">${Boo.t("deal.bids")}</div><section class="card inner">${page.bids.map((bid, index) => `<div class="line flat"><span><b>${escape(bid.name)}</b><small>${Boo.moment(bid.time)}</small></span><em class="${index ? "" : "accent"}">${Boo.price(bid.amount)}</em></div>`).join("")}</section>` : ""}${page.deeds.length ? `<div class="list-title">${Boo.t("deeds.title")}<em data-chain></em></div><section class="card inner deeds">${[...page.deeds].reverse().map((deed) => `<div class="line flat"><i class="tile" style="--tile:${deed.price ? "#0b9f93" : "#7a5cf5"}">${Boo.icon({ mint: "dice", craft: "cauldron", upgrader: "upgrade", transfer: "swap", auction: "gavel" }[deed.event] || "coin")}</i><span><b>${Boo.t(`deed.${deed.event}`)}</b><small>${deed.from ? `${escape(deed.from.name)} → ` : ""}${escape(deed.to?.name || Boo.t("names.secret"))}, ${Boo.shortDate(deed.time)}</small></span>${deed.price ? `<em>${Boo.price(deed.price)}</em>` : ""}</div>`).join("")}</section>` : ""}`;
      this.check();
    }
    label() {
      const button = $('[data-deal="bid"]', this.top), lot = this.page?.lot;
      if (!button) return;
      const low = this.amount < lot.next;
      button.disabled = low || this.busy;
      button.classList.toggle("poor", this.amount > state.gifts.balance);
      button.innerHTML = low ? Boo.t("deal.least", { n: Boo.number(lot.next) }) : `${Boo.t("deal.place")} ${Boo.price(this.amount)}`;
    }
    /** The phone recomputes every line of the history and remembers the last one it saw. */
    async check() {
      const { page } = this, mark = $("[data-chain]", this.more);
      if (!mark || !window.crypto?.subtle) return;
      const seen = Boo.prefs.get("deeds", {}), id = `${page.kind}:${page.asset}`, prints = [];
      let before = "", fine = true;
      for (const deed of page.deeds) {
        before = await Boo.deedPrint(before, page.kind, page.asset, deed);
        fine = fine && before === deed.hash; prints.push(deed.hash);
      }
      if (seen[id] && !prints.includes(seen[id])) fine = false;
      if (fine) Boo.prefs.set("deeds", Object.fromEntries([...Object.entries(seen).filter(([key]) => key !== id).slice(-150), [id, before]]));
      mark.className = fine ? "good" : "bad";
      mark.innerHTML = fine ? `${Boo.icon("check")}${Boo.t("deeds.ok")}` : Boo.t("deeds.bad");
    }
    async act(what, data) {
      const { page } = this, { lot, item } = page;
      if (what === "set") { this.amount = Number(data.value); $(".amount input", this.top).value = this.amount; Boo.sound.tick(1.2); this.label(); return; }
      if (what === "profile") { this.sheet.close(); Boo.openProfile(this.asset); return; }
      if (what === "offer") { Boo.openOffer(page, () => this.load()); return; }
      if (what === "take") { this.sheet.close(); Boo.editPlainName(); return; }
      if (this.busy) return;
      const title = item ? Boo.giftTitle(item) : `@${this.asset}`, send = {
        bid: () => Boo.giftAction("/api/market/bid", { lot: lot.id, amount: this.amount }), now: () => Boo.giftAction("/api/market/bid", { lot: lot.id, amount: lot.buy_now }),
        buy: () => Boo.giftAction("/api/market/buy", { lot: lot.id, price: lot.price }), claim: () => Boo.giftAction("/api/market/claim", { name: this.asset, amount: page.price }),
        cancel: () => Boo.giftAction("/api/market/cancel", { lot: lot.id }), withdraw: () => Boo.giftAction(`/api/market/offers/${data.id}/cancel`),
        accept: () => Boo.giftAction(`/api/market/offers/${data.id}/accept`), decline: () => Boo.giftAction(`/api/market/offers/${data.id}/decline`),
      }[what];
      const cost = { bid: this.amount, now: lot?.buy_now, buy: lot?.price, claim: page.price }[what];
      if (cost > state.gifts.balance) { Boo.openWallet(true); return; }
      if (["buy", "now"].includes(what) && !await Boo.confirm({ title: Boo.t("deal.buy.sure", { thing: title }), text: Boo.t("deal.buy.text", { n: Boo.number(cost) }), yes: Boo.t("deal.buy") })) return;
      if (what === "accept" && !await Boo.confirm({ title: Boo.t("offer.accept.sure", { thing: title }), text: Boo.t("offer.accept.text", { n: Boo.number(payout(Number(data.price))) }), yes: Boo.t("offer.accept") })) return;
      this.busy = true; this.sheet.root.classList.add("busy");
      try {
        const answer = await send();
        Boo.refreshGifts().catch(() => {});
        if (answer.won) { this.sheet.close(); await Boo.celebrate(answer); return; }
        if (what === "accept") { this.sheet.close(); Boo.sound.jackpot(); Boo.toast(Boo.t("offer.sold", { n: Boo.number(answer.income) }), "coin"); return; }
        if (what === "bid" || what === "claim") { Boo.sound.success(); Boo.buzz([20, 30, 40]); Boo.toast(Boo.t(what === "claim" ? "free.started" : "deal.placed"), "gavel"); }
        if (what === "cancel") Boo.toast(Boo.t("deal.cancelled"), "check");
        this.amount = 0;
        await this.load();
      } catch (error) {
        if (error.code === "not_enough") Boo.openWallet(true); else Boo.problem(error);
        if (error.code !== "network") { this.amount = 0; await this.load(); }
      } finally { this.busy = false; this.sheet.root.classList.remove("busy"); if (this.page && !this.sheet.closed) this.label(); }
    }
  };
  /** A bought thing gets the same big scene as an upgrade. */
  Boo.celebrate = ({ item, price }) => Boo.reveal({ gift: item, title: Boo.t("market.yours"), note: Boo.t("market.yoursFor", { n: Boo.number(price) }), actions: [{ label: Boo.t("mint.openIt"), main: true, run: () => Boo.openThing(item.type === "name" ? "name" : "gift", item.type === "name" ? item.name : item.id, item) }] });

  /* ---- selling ---- */
  Boo.openSell = (item, onDone) => {
    const kind = item.type === "name" ? "name" : "gift", form = { mode: "sale", price: Math.max(rules().min, item.value), start: Math.max(rules().min, Math.round(item.value * 0.4 / 10) * 10), buy_now: 0, hours: 24 };
    const sheet = Boo.sheet({ label: Boo.t("sell.title"), className: "market-look", html: `<h2 class="sheet-title">${Boo.t("sell.title")}</h2><div class="sell-thing">${Boo.plate(item, "wide")}<span><b>${escape(Boo.giftTitle(item))}</b><small>${Boo.t("names.estimate")}: ${Boo.price(item.value)}</small></span></div><div class="tab-line">${["sale", "auction"].map((mode) => `<button type="button" data-mode="${mode}">${Boo.t(`sell.${mode}`)}</button>`).join("")}</div><div data-form></div><button type="button" class="big-button brass" data-sell></button><p class="hint" data-hint></p>` });
    const box = $("[data-form]", sheet.body), button = $("[data-sell]", sheet.body);
    const label = () => {
      const price = form.mode === "sale" ? form.price : form.start, wrong = price < rules().min || price > rules().max || (form.mode === "auction" && form.buy_now && form.buy_now <= form.start);
      button.disabled = wrong;
      button.innerHTML = wrong ? Boo.t("sell.wrong") : `${Boo.t(form.mode === "sale" ? "sell.put" : "sell.start")} ${Boo.price(price)}`;
      $("[data-hint]", sheet.body).textContent = form.mode === "sale" ? Boo.t("sell.get", { n: Boo.number(payout(form.price)), fee: Boo.percent(rules().fee) }) : Boo.t("sell.auction.text", { fee: Boo.percent(rules().fee) });
    };
    const draw = () => {
      for (const tab of $$("[data-mode]", sheet.body)) tab.classList.toggle("active", tab.dataset.mode === form.mode);
      box.innerHTML = form.mode === "sale" ? `<div class="list-title">${Boo.t("deal.price")}</div>${amountField("price", form.price)}`
        : `<div class="list-title">${Boo.t("deal.start")}</div>${amountField("start", form.start)}<div class="list-title">${Boo.t("sell.buyNow")}</div>${amountField("buy_now", form.buy_now || "", Boo.t("sell.noBuyNow"))}<div class="list-title">${Boo.t("sell.hours")}</div><div class="chips" data-scroll-x>${rules().hours.map((hours) => `<button type="button" data-hours="${hours}" class="${hours === form.hours ? "active" : ""}">${lasting(hours)}</button>`).join("")}</div>`;
      label();
    };
    Boo.watchAmounts(sheet.body, (name) => (name !== "buy_now" ? rules().min : form.buy_now ? form.start + 1 : Math.max(form.start * 2, item.value)), (name, value) => { form[name] = value; label(); });
    draw();
    sheet.body.addEventListener("click", async (event) => {
      const mode = event.target.closest("[data-mode]"), hours = event.target.closest("[data-hours]");
      if (mode) { form.mode = mode.dataset.mode; draw(); }
      if (hours) { form.hours = Number(hours.dataset.hours); draw(); }
      if (!event.target.closest("[data-sell]") || button.disabled) return;
      button.disabled = true;
      try {
        await Boo.giftAction("/api/market/sell", { kind, asset: kind === "name" ? item.name : item.id, mode: form.mode, price: form.mode === "sale" ? form.price : form.start, ...(form.mode === "auction" ? { hours: form.hours, ...(form.buy_now ? { buy_now: form.buy_now } : {}) } : {}) });
        await Boo.refreshGifts().catch(() => {});
        Boo.sound.success(); Boo.buzz([20, 30, 40]); Boo.toast(Boo.t("sell.done"), "gavel");
        sheet.close(); onDone?.();
      } catch (error) { Boo.problem(error); label(); }
    });
  };

  Boo.openOffer = (page, onDone) => {
    let amount = Math.max(page.lowest_offer, Math.round(page.item.value * 0.9));
    const sheet = Boo.sheet({ label: Boo.t("offer.make"), className: "market-look", html: `<h2 class="sheet-title">${Boo.t("offer.make")}</h2><div class="sell-thing">${Boo.plate(page.item, "wide")}<span><b>${escape(Boo.giftTitle(page.item))}</b><small>${Boo.t("names.estimate")}: ${Boo.price(page.item.value)}</small></span></div>${amountField("offer", amount)}<button type="button" class="big-button brass" data-send></button><p class="hint">${Boo.t("offer.text", { time: lasting(rules().offer_hours) })}</p>` });
    const button = $("[data-send]", sheet.body), label = () => { const low = amount < page.lowest_offer; button.disabled = low; button.innerHTML = low ? Boo.t("deal.least", { n: Boo.number(page.lowest_offer) }) : `${Boo.t("offer.send")} ${Boo.price(amount)}`; };
    Boo.watchAmounts(sheet.body, () => page.lowest_offer, (_, value) => { amount = value; label(); });
    label();
    button.addEventListener("click", async () => {
      if (amount > state.gifts.balance) { Boo.openWallet(true); return; }
      button.disabled = true;
      try { await Boo.giftAction("/api/market/offer", { kind: page.kind, asset: page.asset, amount }); Boo.refreshGifts().catch(() => {}); Boo.sound.success(); Boo.toast(Boo.t("offer.sent"), "hand"); sheet.close(); onDone?.(); } catch (error) { if (error.code === "not_enough") Boo.openWallet(true); else Boo.problem(error); label(); }
    });
  };

  /* ---- Boogment itself ---- */
  const SORTS = ["ending", "new", "cheap", "expensive"];
  let market = null;
  Boo.openMarket = ({ tab = "name" } = {}) => {
    if (market && market.sheet.root === $$("body > .layer").pop()) { market.show(tab); return; }
    market?.sheet.close(); // it is under another window: open it again on top
    const view = { tab, show: "all", sort: "ending", type: "", query: "", lots: [], more: false, featured: null, mine: null, asked: 0, loading: false, lost: false };
    const sheet = view.sheet = Boo.sheet({
      label: "Boogment", className: "tall market market-look", onClose: () => { stop.forEach((off) => off()); live?.destroy(); if (market?.sheet === sheet) market = null; },
      html: `<div class="stage"><header><button type="button" class="round" data-close aria-label="${Boo.t("close")}">${Boo.icon("close")}</button>${Boo.wordmark()}<button type="button" class="balance" data-wallet aria-label="${Boo.t("wallet.title")}"></button></header><div class="slides" data-scroll-x></div><div class="dots"></div><img class="host" src="${Boo.asset("stickers/sold.webp")}" alt=""></div>
        <div class="market-body"><div class="tab-line" role="tablist">${["name", "gift", "mine"].map((id) => `<button type="button" role="tab" data-tab="${id}">${Boo.t(`market.tab.${id}`)}</button>`).join("")}</div><label class="field market-search"><span>${Boo.icon("at")}</span><input type="search" placeholder="${Boo.t("market.search")}" maxlength="25" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></label><div class="chips kinds" data-scroll-x data-types></div><div class="market-tools"><div class="chips" data-scroll-x>${["all", "auction", "sale", "sold"].map((id) => `<button type="button" data-show="${id}">${Boo.t(`market.show.${id}`)}</button>`).join("")}</div><button type="button" class="round" data-sort aria-label="${Boo.t("market.sort")}">${Boo.icon("sort")}</button></div><div data-found></div><div class="lot-grid"></div><div data-mine></div><div data-end></div></div>`,
    });
    const { body } = sheet, slides = $(".slides", body), grid = $(".lot-grid", body), input = $("input", body);
    let live = null, slide = -1;

    /* the stage: the hottest auctions, one after another */
    const slideText = (lot) => Boo.t(isMine(lot) ? "lot.mine" : isLeading(lot) ? "lot.leading" : "lot.go");
    function drawStage() {
      const lots = view.featured;
      if (!lots) { slides.innerHTML = `<div class="slide none"><span class="slide-art"></span>${view.lost ? "" : '<i class="spinner"></i>'}</div>`; return; }
      slides.innerHTML = lots.length ? lots.map((lot) => `<button type="button" class="slide" data-kind="${lot.kind}" data-asset="${escape(lot.asset)}" aria-label="@${escape(lot.item.name)}" style="${Boo.backdropStyle(lot.item.backdrop, lot.item.symbol)}"><span class="slide-art">${Boo.picture(lot.item)}</span><span class="slide-info">${Boo.price(priceOf(lot))}${countdown(lot.ends_at)}</span><span class="slide-go">${slideText(lot)}</span></button>`).join("") : `<div class="slide none"><span class="slide-art">${Boo.nameLine("sold_out", { ghost: true })}</span><span class="slide-info"><b>${Boo.t("market.quiet")}</b><small>${Boo.t("market.quiet.text")}</small></span></div>`;
      $(".dots", body).innerHTML = lots.length > 1 ? lots.map((lot, index) => `<button type="button" data-slide="${index}" aria-label="@${escape(lot.item.name)}"></button>`).join("") : "";
      slide = -1; liven();
    }
    /** The slide in view turns in 3D, the others stay pictures. */
    function liven() {
      if (!view.featured?.length) return;
      const next = Math.min(view.featured.length - 1, Math.max(0, Math.round(slides.scrollLeft / (slides.clientWidth || 1))));
      if (next === slide) return;
      slide = next; live?.destroy(); $(".slide-live", slides)?.remove();
      $$(".dots button", body).forEach((dot, index) => dot.classList.toggle("on", index === slide));
      const art = $$(".slide-art", slides)[slide], host = element('<span class="slide-live"></span>');
      art.append(host);
      live = new Boo.Viewer(host, { interactive: false }).show(view.featured[slide].item);
    }

    function drawTools() {
      const names = view.tab === "name", mine = view.tab === "mine";
      for (const [attribute, value] of [["tab", view.tab], ["show", view.show]]) for (const node of $$(`.market-body [data-${attribute}]`, body)) { const on = node.dataset[attribute] === value; node.classList.toggle("active", on); if (attribute === "tab") node.setAttribute("aria-selected", String(on)); }
      $(".market-search", body).hidden = !names; $(".market-tools", body).hidden = mine; $("[data-types]", body).hidden = view.tab !== "gift";
      $("[data-found]", body).hidden = !names; grid.hidden = mine; $("[data-mine]", body).hidden = !mine; $("[data-end]", body).hidden = mine;
      $(".balance", body).innerHTML = Boo.price(state.gifts.balance);
      const types = $("[data-types]", body);
      if (view.tab === "gift" && !types.firstChild) types.innerHTML = `<button type="button" data-type="">${Boo.t("shop.all")}</button>${Object.keys(state.catalog.gifts).map((type) => `<button type="button" data-type="${type}" title="${escape(Boo.giftName(type))}"><img src="${Boo.giftImage(type)}" alt="${escape(Boo.giftName(type))}" loading="lazy" draggable="false"></button>`).join("")}`;
      for (const node of $$("[data-type]", types)) node.classList.toggle("active", node.dataset.type === view.type);
    }
    /** Without a network there is nothing to show, and that is not the same as an empty market. */
    const lostNote = () => `<div class="empty"><img src="${Boo.asset("stickers/sleep.webp")}" alt=""><b>${Boo.t("market.lost")}</b><p>${Boo.t("market.lost.text")}</p></div>`;
    function drawLots() {
      const rows = view.lots.map((lot) => ({ key: lot.id, html: lotCard(lot) }));
      const searched = view.tab === "name" && view.query; // the line above the grid already says what is known about this name
      if (!rows.length && !view.loading && view.lost) rows.push({ key: "lost", html: lostNote() });
      else if (!rows.length && !view.loading && !searched) rows.push({ key: `none-${view.tab}-${view.show}`, html: `<div class="empty"><img src="${Boo.asset("stickers/sleep.webp")}" alt=""><b>${Boo.t("market.empty")}</b><p>${Boo.t(view.tab === "gift" ? "market.empty.gift" : "market.empty.name")}</p></div>` });
      Boo.reconcile(grid, rows);
      $("[data-end]", body).innerHTML = view.loading || view.more ? '<div class="older"><i class="spinner"></i></div>' : "";
    }
    async function load(more = false) {
      const asked = view.asked += 1, offset = more ? view.lots.length : 0;
      view.loading = true; if (!more) drawLots();
      try {
        const data = await Boo.api(`/api/market?${new URLSearchParams({ kind: view.tab === "gift" ? "gift" : "name", show: view.show, sort: view.sort, q: view.tab === "name" ? view.query : "", type: view.tab === "gift" ? view.type : "", offset })}`);
        if (sheet.closed || asked !== view.asked) return;
        Boo.syncClock(data.now);
        view.lots = more ? [...view.lots, ...data.lots.filter((lot) => !view.lots.some((known) => known.id === lot.id))] : data.lots;
        view.more = data.more; view.lost = false;
        if (data.featured) feature(data.featured);
      } catch (error) {
        if (error.code === "network" && !view.lots.length) { view.lost = true; if (!sheet.closed && !view.featured) drawStage(); } else if (!sheet.closed) Boo.problem(error);
      } finally { if (asked === view.asked && !sheet.closed) { view.loading = false; drawLots(); } }
    }
    /** The same auctions in another order stay where they are; new ones do not take away the slide in view. */
    function feature(lots) {
      const before = view.featured, current = before?.[slide]?.id;
      if (before?.length && before.length === lots.length && before.every((known) => lots.some((lot) => lot.id === known.id))) { view.featured = before.map((known) => lots.find((lot) => lot.id === known.id)); refreshStage(); return; }
      view.featured = lots; drawStage();
      const index = lots.findIndex((lot) => lot.id === current);
      if (index > 0) { slides.scrollLeft = index * slides.clientWidth; liven(); }
    }
    /** New prices without disturbing the turning letters. */
    function refreshStage() {
      view.featured.forEach((lot, index) => { const info = $$(".slide-info", slides)[index]; if (info) info.innerHTML = `${Boo.price(priceOf(lot))}${countdown(lot.ends_at)}`; const go = $$(".slide-go", slides)[index]; if (go) go.textContent = slideText(lot); });
    }

    const find = Boo.debounce(async () => {
      const name = view.query, box = $("[data-found]", body);
      if (!/^[a-z][a-z0-9_]{2,24}$/.test(name)) { box.innerHTML = name ? `<p class="hint">${Boo.t("names.shape")}</p>` : ""; return; }
      const page = await Boo.api(`/api/market/name/${name}`).catch(() => null);
      if (!page || name !== view.query || sheet.closed) return;
      if (page.state === "lot" && view.show === "all") { box.innerHTML = ""; return; } // it is in the grid below
      const text = page.state === "free" ? Boo.t(page.auction ? (page.free ? "found.both" : "found.free") : "found.plain", { n: Boo.number(page.price) }) : page.state === "closed" ? Boo.t("found.closed") : Boo.t(page.item.mine ? "found.mine" : `found.${page.state}`);
      box.innerHTML = `<section class="card inner found"><button type="button" class="line" data-kind="name" data-asset="${escape(name)}"><span class="plate ${page.item?.model ? "unique" : ""}" style="${page.item?.model ? Boo.backdropStyle(page.item.backdrop, page.item.symbol) : ""}">${page.item ? Boo.picture(page.item) : Boo.nameLine(name, { ghost: true })}</span><span><b>@${escape(name)}</b><small>${text}</small></span>${Boo.icon("forward_small", "go")}</button></section>`;
    }, 240);

    /* my things on the market */
    async function loadMine() {
      const box = $("[data-mine]", body);
      if (!view.mine) box.innerHTML = '<div class="older"><i class="spinner"></i></div>';
      try { view.mine = await Boo.api("/api/market/mine"); Boo.syncClock(view.mine.now); view.lost = false; } catch (error) {
        if (error.code === "network" && !view.mine && !sheet.closed) { view.lost = true; box.innerHTML = lostNote(); if (!view.featured) drawStage(); } else Boo.problem(error);
        return;
      }
      if (sheet.closed) return;
      const { lots, bids, offers, offered } = view.mine, open = lots.filter((lot) => lot.status === "open"), done = lots.filter((lot) => lot.status === "sold");
      const section = (title, rows) => (rows.length ? `<div class="list-title">${Boo.t(title)}</div><section class="card inner">${rows.join("")}</section>` : "");
      const clock = (lot) => (lot.ends_at ? countdown(lot.ends_at) : "");
      const sellable = [...(state.gifts.names || []).filter((item) => item.model && !item.lot && !item.main), ...state.gifts.items.filter((item) => item.model && !item.lot)].sort((a, b) => b.value - a.value).slice(0, 24);
      box.innerHTML = `${state.gifts.held ? `<p class="deal-note held">${Boo.icon("lock")}${Boo.t("mine.held", { n: Boo.number(state.gifts.held) })}</p>` : ""}
        ${section("mine.offered", offered.map((offer) => thingRow(offer.item, offer.kind, offer.asset, Boo.t("mine.offeredBy", { name: escape(offer.name) }), Boo.price(offer.amount), "hot")))}
        ${section("mine.bids", bids.map((lot) => thingRow(lot.item, lot.kind, lot.asset, lot.status === "open" ? `<i class="${isLeading(lot) ? "good" : "bad"}">${Boo.t(isLeading(lot) ? "mine.leading" : "mine.outbid")}</i> ${clock(lot)}` : Boo.t(isLeading(lot) ? "mine.won" : "mine.lost"), Boo.price(priceOf(lot)))))}
        ${section("mine.lots", open.map((lot) => thingRow(lot.item, lot.kind, lot.asset, `${lotNote(lot)} ${clock(lot)}`, Boo.price(priceOf(lot)))))}
        ${section("mine.offers", offers.map((offer) => thingRow(offer.item, offer.kind, offer.asset, `${Boo.t("mine.waiting")} ${countdown(offer.ends_at)}`, Boo.price(offer.amount))))}
        <div class="list-title">${Boo.t("mine.sell")}</div>${sellable.length ? `<div class="sell-strip" data-scroll-x>${sellable.map((item) => `<button type="button" data-kind="${item.type === "name" ? "name" : "gift"}" data-asset="${escape(item.type === "name" ? item.name : item.id)}">${Boo.plate(item)}<b>${escape(lotTitle(item))}</b>${Boo.price(item.value)}</button>`).join("")}</div>` : `<div class="empty"><img src="${Boo.asset("stickers/gift.webp")}" alt=""><b>${Boo.t("mine.nothing")}</b><p>${Boo.t("mine.nothing.text")}</p></div>`}
        ${section("mine.done", done.map((lot) => thingRow(lot.item, lot.kind, lot.asset, Boo.moment(lot.closed_at), `<span class="good">+${Boo.number(payout(priceOf(lot)))}</span>`)))}`;
    }

    const refresh = () => {
      drawTools();
      if (view.tab !== "mine") { load(); return; }
      loadMine();
      if (!view.featured) Boo.api("/api/market").then((data) => { if (!sheet.closed) feature(data.featured); }).catch(() => {});
    };
    const again = Boo.debounce(() => { if (!sheet.closed) { if (view.tab === "mine") loadMine(); else if (body.scrollTop < 900 && !view.loading) load(); } }, 900);
    const turnTo = (id) => { view.tab = id; view.lots = []; refresh(); };
    const stop = [
      Boo.on("lot", (lot) => {
        const index = view.lots.findIndex((known) => known.id === lot.id), hot = (view.featured || []).findIndex((known) => known.id === lot.id);
        if (hot >= 0 && lot.status === "open") { view.featured[hot] = { ...view.featured[hot], ...lot, item: view.featured[hot].item }; refreshStage(); }
        if (index >= 0) {
          if (lot.status === "open") view.lots[index] = { ...lot, item: view.lots[index].item }; else if (view.show !== "sold") view.lots.splice(index, 1);
          if (view.tab !== "mine") { drawLots(); const card = $$(".lot", grid)[index]; if (lot.status === "open" && lot.bid) card?.classList.add("bumped"); }
        } else if (view.tab === "mine") { if ([...(view.mine?.lots || []), ...(view.mine?.bids || [])].some((known) => known.id === lot.id)) again(); } else if (lot.status !== "open" || !lot.bids) again(); // a new lot, or one place less; bids on lots further down do not matter
        if (lot.status !== "open" && hot >= 0) again();
      }),
      Boo.on("network", () => { if (view.lost) refresh(); }), Boo.on("time-up", again), Boo.on("gifts", () => { drawTools(); if (view.tab === "mine") again(); }), Boo.on("wallet", drawTools),
    ];
    market = { sheet, show: turnTo };
    slides.addEventListener("scroll", Boo.debounce(liven, 90), { passive: true });
    body.addEventListener("scroll", () => { if (view.more && !view.loading && view.tab !== "mine" && body.scrollHeight - body.scrollTop - body.clientHeight < 700) load(true); }, { passive: true });
    // The eyes in the name follow the finger.
    const eyes = $(".wordmark", body);
    body.addEventListener("pointermove", (event) => { const box = eyes.getBoundingClientRect(), x = event.clientX - box.left - box.width * 0.24, y = event.clientY - box.top - box.height / 2, far = Math.hypot(x, y) || 1; eyes.style.setProperty("--x", (x / far * 1.3).toFixed(2)); eyes.style.setProperty("--y", (y / far * 1.3).toFixed(2)); }, { passive: true });
    const search = Boo.debounce(() => { if (!sheet.closed) load(); }, 220);
    input.addEventListener("input", () => { view.query = Boo.cleanName(input.value); find(); search(); });
    body.addEventListener("click", (event) => {
      const at = (selector) => event.target.closest(selector), tab = at(".tab-line [data-tab]"), show = at("[data-show]"), type = at("[data-type]"), thing = at("[data-asset]");
      if (at("[data-wallet]")) { Boo.openWallet(); return; }
      if (at("[data-slide]")) { slides.scrollTo({ left: Number(at("[data-slide]").dataset.slide) * slides.clientWidth, behavior: Boo.calm() ? "auto" : "smooth" }); return; }
      if (tab) { turnTo(tab.dataset.tab); return; }
      if (show) { view.show = show.dataset.show; view.lots = []; refresh(); return; }
      if (type) { view.type = type.dataset.type; view.lots = []; refresh(); return; }
      if (at("[data-sort]")) { Boo.menu({ x: event.clientX - 180, y: event.clientY + 10, items: SORTS.map((id) => ({ icon: view.sort === id ? "check" : { ending: "clock", new: "history", cheap: "coin", expensive: "coin" }[id], label: Boo.t(`market.sort.${id}`), action: () => { view.sort = id; view.lots = []; refresh(); } })) }); return; }
      if (thing) { const lot = [...view.lots, ...(view.featured || [])].find((item) => item.asset === thing.dataset.asset); Boo.openThing(thing.dataset.kind, thing.dataset.asset, lot?.item); }
    });
    drawStage(); refresh();
  };

  /* ---- cards in chats: Boo, usernames and news from the market ---- */
  const newsTitle = (meta) => Boo.t(`news.${meta.event}`, { n: Boo.number(meta.price || 0) });
  Boo.dealCard = (message) => {
    const { meta, kind } = message, mine = message.from === "me", who = escape(message.author || "");
    if (kind === "boo") return `<button type="button" class="gift-card boo-card" data-boo-card>${Boo.coin("giant")}<span class="gift-card-from">${mine ? Boo.t("booCard.sent") : Boo.t("booCard.got", { name: who })}</span><b class="boo-amount">${Boo.number(meta.amount)} Boo</b>${message.text ? `<span class="gift-card-note">${escape(message.text)}</span>` : ""}<span class="gift-card-button">${Boo.t("booCard.open")}</span></button>`;
    const { item } = meta, thing = item.type === "name" ? "name" : "gift", asset = thing === "name" ? item.name : item.id;
    const words = kind === "name" ? [Boo.t(mine ? "nameCard.sent" : "nameCard.got", { name: who }), ""] : [newsTitle(meta), Boo.t(`news.${meta.event}.text`, { n: Boo.number(meta.price || 0), income: Boo.number(meta.income || 0), name: escape(meta.person?.name || "") })];
    return `<button type="button" class="gift-card deal-card" data-kind="${thing}" data-asset="${escape(asset)}"><span class="lot-art" style="${Boo.backdropStyle(item.backdrop, item.symbol)}">${Boo.picture(item)}${item.number ? `<span class="number-chip">${thing === "name" ? "NFT " : "#"}${item.number}</span>` : ""}</span><span class="gift-card-from">${words[0]}</span><b>${escape(lotTitle(item))}</b>${words[1] ? `<span class="gift-card-note">${words[1]}</span>` : ""}<span class="gift-card-button">${Boo.t("giftCard.open")}</span></button>`;
  };
  Boo.newsText = (meta) => `${newsTitle(meta)}: ${lotTitle(meta.item)}`;
})(window.Boo = window.Boo || {});
