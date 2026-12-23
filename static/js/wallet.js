/* The wallet: a pocket with cards, sending and receiving Boo, what it all consists of, and the history. */
(function (Boo) {
  "use strict";
  const { $, $$, escape, state } = Boo;
  const names = () => state.gifts.names || [];
  // Colours checked for both themes and for colour-blind readers; neighbours in the bar stay in this order.
  const PARTS = [["boo", "coin"], ["gifts", "gift"], ["held", "gavel"], ["names", "at"]];
  const REASONS = { welcome: "gift", daily: "gift", gift: "gift", mint: "dice", level: "upgrade", reroll: "refresh", sell: "coin", upgrader: "rocket", purchase: "plus", bid: "gavel", bid_back: "gavel", lot_buy: "market", lot_sold: "market", name_mint: "at", send: "send", receive: "coin", offer: "hand", offer_back: "hand" };
  const sum = (list) => list.reduce((total, item) => total + item.value, 0);
  const worth = () => ({ boo: state.gifts.balance, gifts: sum(state.gifts.items), held: state.gifts.held || 0, names: sum(names()) });
  /** Money in Boogram's own digits. */
  const digits = (value) => Boo.nameLine(Boo.number(value).replace(/\s/g, " "), { wrap: false, className: "digits" });

  Boo.openWallet = async (short = false) => {
    const sheet = Boo.sheet({ label: Boo.t("wallet.title"), className: "tall wallet", html: `<header class="wallet-head"><button type="button" class="glass round" data-close aria-label="${Boo.t("close")}">${Boo.icon("close")}</button><h2>${Boo.t("wallet.title")}</h2><button type="button" class="glass round" data-names aria-label="${Boo.t("names.title")}">${Boo.icon("at")}</button></header><div data-purse></div><div data-ways></div><div data-parts></div><div data-history><div class="older"><i class="spinner"></i></div></div>` });
    const { body } = sheet, purse = $("[data-purse]", body);
    const link = () => { const address = Boo.linkTo(state.me.username); return address && !Boo.config.link ? `${address}?boo` : address; }; // empty without a network
    const play = () => { Boo.closeLayers(); Boo.showWorkshop("games"); };
    let flipped = false, shown = null;

    function drawPurse() {
      const mine = names().filter((item) => item.model).sort((a, b) => b.value - a.value), cards = mine.slice(0, 3).reverse(), main = names().find((item) => item.main), skin = main?.model ? main : null, parts = worth(), total = Object.values(parts).reduce((all, value) => all + value, 0);
      const strips = cards.length || 1;
      purse.innerHTML = `<div class="purse ${flipped ? "flipped" : ""}" style="--strips:${strips}">
        ${cards.length ? cards.map((item, index) => `<button type="button" class="purse-name" data-name="${escape(item.name)}" style="--at:${index};${Boo.backdropStyle(item.backdrop, item.symbol)}">${Boo.picture(item)}<span>${index === 0 && mine.length > 3 ? Boo.t("wallet.moreNames", { n: mine.length - 3 }) : `NFT ${item.number}`}</span></button>`).join("") : `<button type="button" class="purse-name vacant" data-names style="--at:0"><b>${Boo.t("wallet.firstName")}</b>${Boo.icon("forward_small")}</button>`}
        <div class="purse-card" style="${skin ? Boo.backdropStyle(skin.backdrop, skin.symbol) : `--c:#9a78ff;--e:#4c5fe6;--p:${escape(Boo.patternUrl("ghost", "#ffffff"))}`}">
          <button type="button" class="face front" data-flip aria-label="${Boo.t("wallet.receive")}"><span class="card-row">${Boo.nameLine("boo", { className: "card-brand" })}${Boo.coin("card-coin")}</span><span class="card-sum">${digits(state.gifts.balance)}</span><span class="card-row"><b>@${escape(state.me.username)}</b>${parts.held ? `<span>${Boo.t("wallet.held", { n: Boo.number(parts.held) })}</span>` : ""}</span></button>
          <div class="face back" ${flipped ? "" : "inert"}><button type="button" class="card-qr" data-flip aria-label="${Boo.t("back")}">${Boo.qrSvg(link() || "boogram")}</button><span><b>@${escape(state.me.username)}</b><small>${Boo.t("wallet.receive.text")}</small><button type="button" class="pill" data-link>${Boo.icon("link")}${Boo.t("names.link")}</button></span></div>
        </div>
        <button type="button" class="purse-pocket" data-inside><svg viewBox="0 0 343 118" preserveAspectRatio="none" aria-hidden="true"><linearGradient id="leather" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#9d7bff"/><stop offset=".3" stop-color="#7a55f0"/><stop offset="1" stop-color="#5433c4"/></linearGradient><path class="leather" d="M0 26C0 10 10 0 26 0h78c14 0 18 13 30 18 23 9 52 9 75 0 12-5 16-18 30-18h78c16 0 26 10 26 26v66c0 16-10 26-26 26H26C10 118 0 108 0 92Z"/><path class="stitch" d="M9 28c0-12 6-19 18-19h74c12 0 16 13 28 18 27 11 58 11 85 0 12-5 16-18 28-18h74c12 0 18 7 18 19v62c0 12-6 19-18 19H27c-12 0-18-7-18-19Z"/></svg><i class="snap">${Boo.symbol("ghost")}</i><span><small>${Boo.t("wallet.total")}</small><b data-total>${Boo.number(shown ?? total)}</b></span></button></div>
        <div class="purse-actions">${[["send", "send", "wallet.send"], ["flip", "qr", "wallet.receive"], ["fill", "plus", "wallet.fill"], ["market", "gavel", "wallet.market"]].map(([id, icon, text]) => `<button type="button" data-${id}><i>${Boo.icon(icon)}</i><span>${Boo.t(text)}</span></button>`).join("")}</div>`;
      if (shown !== null && shown !== total) Boo.countTo($("[data-total]", purse), shown, total);
      shown = total;
    }
    function drawParts() {
      const parts = worth(), total = Object.values(parts).reduce((all, value) => all + value, 0);
      $("[data-parts]", body).innerHTML = `<div class="list-title">${Boo.t("wallet.inside")}</div><section class="card inner parts">${total ? `<div class="parts-bar" role="img" aria-label="${PARTS.map(([id]) => `${Boo.t(`wallet.part.${id}`)}: ${Boo.number(parts[id])}`).join(", ")}">${PARTS.filter(([id]) => parts[id]).map(([id]) => `<i class="part-${id}" data-part="${id}" style="flex:${Math.max(parts[id] / total, 0.012)}" title="${Boo.t(`wallet.part.${id}`)}: ${Boo.number(parts[id])}"></i>`).join("")}</div>` : ""}${PARTS.filter(([id]) => id !== "held" || parts.held).map(([id]) => `<button type="button" class="line" data-part="${id}"><i class="key part-${id}"></i><span><b>${Boo.t(`wallet.part.${id}`)}</b></span><em>${Boo.number(parts[id])}</em>${id === "boo" ? "<i></i>" : Boo.icon("forward_small", "go")}</button>`).join("")}</section>`;
    }
    function drawWays(payments) {
      const { daily } = state.gifts;
      $("[data-ways]", body).innerHTML = `${short ? `<p class="deal-note short">${Boo.t("wallet.short")}</p>` : ""}${short || daily.available ? `<button type="button" class="line card way" data-daily><i class="tile" style="--tile:#f0802f">${Boo.icon("gift")}</i><span><b>${Boo.t("daily.title")}</b><small>${daily.available ? `+${daily.amount} Boo` : Boo.t("daily.tomorrow")}</small></span>${Boo.icon("forward_small", "go")}</button>` : ""}${short || Boo.games.left() ? `<button type="button" class="line card way" data-play-games><i class="tile" style="--tile:#7a5cf5">${Boo.icon("gamepad")}</i><span><b>${Boo.t("wallet.play")}</b><small>${Boo.games.left() ? Boo.t("wallet.play.text", { n: Boo.number(Boo.games.left()) }) : Boo.t("games.done")}</small></span>${Boo.icon("forward_small", "go")}</button>` : ""}${short ? `<button type="button" class="line card way" data-sell><i class="tile" style="--tile:#0b9f93">${Boo.icon("gavel")}</i><span><b>${Boo.t("wallet.sell")}</b><small>${Boo.t("wallet.sell.text")}</small></span>${Boo.icon("forward_small", "go")}</button>` : ""}${payments ? `<form class="card inner pay"><label class="input"><span>${Boo.t("wallet.amount")}</span><input type="number" min="1" max="10000" step="1" value="100" inputmode="numeric" required></label><button class="big-button">${Boo.t("wallet.buy")}</button><p class="hint">${Boo.t("wallet.buy.text")}</p></form>` : ""}`;
    }
    const draw = () => { if (sheet.closed) { off.forEach((stop) => stop()); return; } drawPurse(); drawParts(); };
    const off = [Boo.on("gifts", draw), Boo.on("wallet", draw)];
    draw(); drawWays(false);

    /** The card tips towards the finger, and the light runs across it. */
    purse.addEventListener("pointermove", (event) => {
      const card = $(".purse-card", purse), box = card?.getBoundingClientRect();
      if (!box || Boo.calm()) return;
      const x = Boo.clamp((event.clientX - box.left) / box.width, 0, 1), y = Boo.clamp((event.clientY - box.top) / box.height, 0, 1);
      card.style.setProperty("--tilt-x", `${((0.5 - y) * 9).toFixed(1)}deg`); card.style.setProperty("--tilt-y", `${((x - 0.5) * 12).toFixed(1)}deg`); card.style.setProperty("--light", `${(x * 100).toFixed(0)}%`);
    }, { passive: true });
    purse.addEventListener("pointerleave", () => { const card = $(".purse-card", purse); for (const name of ["--tilt-x", "--tilt-y", "--light"]) card?.style.removeProperty(name); });

    body.addEventListener("click", (event) => {
      const at = (selector) => event.target.closest(selector), part = at("[data-part]")?.dataset.part;
      if (at("[data-link]")) { Boo.shareName(state.me.username); return; }
      if (at("[data-flip]") && !link()) { Boo.toast(Boo.t("alone.noLinks"), "link"); return; }
      if (at("[data-flip]")) { flipped = !flipped; const box = $(".purse", purse); box.classList.toggle("flipped", flipped); $(".back", box).inert = !flipped; body.scrollTo({ top: 0, behavior: "smooth" }); Boo.sound.pop(); Boo.buzz(12); return; }
      if (at("[data-name]")) Boo.openName(at("[data-name]").dataset.name);
      if (at("[data-names]") || part === "names") Boo.openNames();
      if (at("[data-send]")) Boo.openSend();
      if (at("[data-fill]")) { const form = $(".pay", body); if (form) form.scrollIntoView({ block: "center", behavior: "smooth" }); else if (Boo.games.left()) play(); else Boo.openDaily(); }
      if (at("[data-play-games]")) play();
      if (at("[data-market]")) Boo.openMarket();
      if (at("[data-inside]")) $("[data-parts]", body).scrollIntoView({ block: "start", behavior: "smooth" });
      if (at("[data-daily]")) Boo.openDaily();
      if (at("[data-sell]") || part === "held") Boo.openMarket({ tab: "mine" });
      if (part === "gifts") { Boo.closeLayers(); Boo.showTab("profile"); }
    });
    body.addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        const order = await Boo.post("/api/boo/checkout", { amount: Number($("input", event.target).value) });
        const form = Boo.element(`<form method="POST" action="${escape(order.checkout_url)}" hidden><input name="data" value="${escape(order.data)}"><input name="signature" value="${escape(order.signature)}"></form>`);
        document.body.append(form); form.submit();
      } catch (error) { Boo.problem(error); }
    });

    const history = async () => {
      try {
        const data = await Boo.api("/api/boo");
        if (sheet.closed) return;
        drawWays(data.payments_available);
        let day = "";
        $("[data-history]", body).innerHTML = data.history.length ? data.history.map((row) => {
          const own = Boo.dayName(row.created_at), title = own === day ? "" : `${day ? "</section>" : ""}<div class="list-title">${own}</div><section class="card inner">`, note = state.catalog.gifts[row.note] ? Boo.giftName(row.note) : row.note;
          day = own;
          return `${title}<div class="line flat"><i class="tile ${row.delta > 0 ? "plus" : ""}">${Boo.icon(REASONS[row.reason] || (row.reason.startsWith("game_") ? "gamepad" : "coin"))}</i><span><b>${Boo.t(`reason.${row.reason}`)}</b><small>${note ? `${escape(note)}, ` : ""}${Boo.clock(row.created_at)}</small></span><em class="${row.delta > 0 ? "good" : ""}">${row.delta > 0 ? "+" : "−"}${Boo.number(Math.abs(row.delta))}</em></div>`;
        }).join("") + "</section>" : "";
      } catch (error) {
        if (sheet.closed) return;
        if (error.code === "network") $("[data-history]", body).innerHTML = `<p class="hint">${Boo.t("wallet.lost")}</p>`; else Boo.problem(error);
      }
    };
    const again = Boo.debounce(() => { if (!sheet.closed) history(); }, 500);
    off.push(Boo.on("wallet", again), Boo.on("gifts", again), Boo.on("network", again));
    await history();
  };

  /* ---- sending Boo ---- */
  /** Pick anyone: people I talk to, or anybody by username. */
  Boo.pickPerson = ({ title, onPick }) => {
    const sheet = Boo.sheet({ label: title, className: "tall", html: `<h2 class="sheet-title">${escape(title)}</h2><label class="field search"><span>${Boo.icon("at")}</span><input type="search" placeholder="${Boo.t("newChat.placeholder")}" autocomplete="off" autocapitalize="off" spellcheck="false"></label><div class="results"></div>` });
    const input = $("input", sheet.body), results = $(".results", sheet.body), known = Boo.sortedChats().filter((chat) => !chat.user.system).map((chat) => chat.user);
    let found = known;
    const show = async () => {
      const text = Boo.cleanName(input.value);
      found = known.filter((user) => `${user.username} ${user.display_name}`.toLowerCase().includes(text));
      if (text.length > 1) { const data = await Boo.api(`/api/users?q=${encodeURIComponent(text)}`).catch(() => ({ users: [] })); if (Boo.cleanName(input.value) !== text) return; found = [...found, ...data.users.filter((user) => !found.some((other) => other.id === user.id))]; }
      results.innerHTML = found.length ? found.map((user) => Boo.personRow(user)).join("") : `<div class="empty"><img src="${Boo.asset("stickers/think.webp")}" alt=""><b>${Boo.t(text ? "search.nobody" : "contacts.empty")}</b><p>${Boo.t(text ? "search.nobody.text" : "wallet.send.find")}</p></div>`;
    };
    input.addEventListener("input", Boo.debounce(show, 180));
    results.addEventListener("click", (event) => { const row = event.target.closest("[data-person]"); if (row) { sheet.close(); onPick(found.find((user) => user.username === row.dataset.person)); } });
    show();
    if (Boo.wide()) input.focus();
  };
  Boo.openSend = (user = null) => {
    if (!user) { Boo.pickPerson({ title: Boo.t("wallet.send.to"), onPick: Boo.openSend }); return; }
    let amount = Math.min(100, state.gifts.balance);
    const sheet = Boo.sheet({ label: Boo.t("wallet.send"), html: `<div class="send-top">${Boo.avatar(user, "big")}<h2>${escape(user.display_name)}</h2><p>@${escape(user.username)}</p></div>${Boo.amountField("amount", amount)}<div class="chips quick" data-scroll-x>${[50, 100, 500, 1000, 5000].map((value) => `<button type="button" data-value="${value}">${Boo.number(value)}</button>`).join("")}</div><label class="input"><span>${Boo.t("wallet.send.note")}</span><input name="note" maxlength="120" autocomplete="off"></label><button type="button" class="big-button" data-go></button>` });
    const button = $("[data-go]", sheet.body), field = $(".amount input", sheet.body);
    const label = () => { button.disabled = amount < 1; button.classList.toggle("poor", amount > state.gifts.balance); button.innerHTML = `${Boo.t("send")} ${Boo.price(amount)}`; for (const chip of $$("[data-value]", sheet.body)) chip.classList.toggle("active", Number(chip.dataset.value) === amount); };
    Boo.watchAmounts(sheet.body, () => 1, (_, value) => { amount = value; label(); });
    label();
    sheet.body.addEventListener("click", async (event) => {
      const chip = event.target.closest("[data-value]");
      if (chip) { amount = Number(chip.dataset.value); field.value = amount; Boo.sound.tick(1.2); label(); }
      if (!event.target.closest("[data-go]") || button.disabled) return;
      if (amount > state.gifts.balance) { Boo.openWallet(true); return; }
      button.disabled = true;
      try {
        const data = await Boo.giftAction("/api/wallet/send", { to: user.username, amount, note: $('[name="note"]', sheet.body).value });
        Boo.sound.success(); Boo.buzz([20, 30, 40]); sheet.close();
        if (!state.chats.has(data.conversation_id)) await Boo.refreshChats();
        // From a chat or a profile: show the card in the chat. From the wallet: stay there.
        if ($(".wallet")) Boo.toast(Boo.t("wallet.sent", { n: Boo.number(amount), name: user.display_name }), "coin"); else { Boo.closeInfo(); Boo.openChat(data.conversation_id); }
      } catch (error) { if (error.code === "not_enough") Boo.openWallet(true); else Boo.problem(error); label(); }
    });
  };
})(window.Boo = window.Boo || {});
