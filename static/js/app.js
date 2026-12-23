/* Start-up, sign-in, tabs and the live connection. */
(function (Boo) {
  "use strict";
  const { $, $$, escape, state } = Boo;

  /* ---- tabs and the right-hand stage ---- */
  Boo.showTab = (tab) => {
    if (tab === state.tab && !(tab === "chats" && Boo.wide())) {
      const page = { chats: "#chat-list", contacts: "#contact-list", settings: "#settings-page", profile: "#profile-page", upgrade: "#work-scroll" }[tab];
      $(page)?.scrollTo({ top: 0, behavior: "smooth" });
      if (tab !== "upgrade") return;
    }
    if (state.tab === "upgrade" && tab !== "upgrade") Boo.pauseWorkshop();
    state.tab = tab;
    document.body.dataset.tab = tab;
    $$("#tabs [data-tab]").forEach((button) => { const on = button.dataset.tab === tab; button.classList.toggle("active", on); button.setAttribute("aria-current", on ? "page" : "false"); });
    // On wide screens the workshop opens on the right and the left column keeps the last list.
    if (tab !== "upgrade" || !Boo.wide()) for (const view of $$("#side > .view")) view.hidden = view.id !== `view-${tab}`;
    $("#view-upgrade").hidden = tab !== "upgrade";
    if (!Boo.wide() && state.chatId) Boo.closeChat();
    if (tab === "contacts") Boo.renderContacts();
    if (tab === "settings") Boo.renderSettings();
    if (tab === "profile") Boo.renderProfile();
    if (tab === "upgrade") Boo.renderWorkshop();
    showEmpty();
  };
  const showEmpty = () => {
    if (!state.chatId && !Boo.wide()) return; // on phones the closed chat stays drawn while it slides away
    $("#stage-empty").hidden = Boolean(state.chatId); $("#view-chat").hidden = !state.chatId;
  };
  Boo.showStage = (what) => {
    document.body.classList.toggle("chat-open", what === "chat");
    if (what === "chat" && state.tab === "upgrade" && Boo.wide()) Boo.showTab("chats");
    showEmpty();
  };

  /* ---- live connection ---- */
  Boo.waitingText = () => Boo.t(navigator.onLine === false ? "state.waiting" : "state.connecting");
  function connection(on) {
    state.connected = on;
    $("#list-title").textContent = on ? Boo.t("tab.chats") : Boo.waitingText();
    $("#list-title").classList.toggle("waiting", !on);
    Boo.renderChatHeader();
  }
  for (const name of ["online", "offline"]) window.addEventListener(name, () => {
    if (!state.me || Boo.config.local) return;
    if (name === "online") Boo.emit("network"); // open screens may ask again for what they could not load
    if (!state.connected) connection(false);
    if (name === "online" && state.socket && !state.connected) state.socket.connect?.();
  });
  /** The page may have opened without a network, and then the script of the live connection is missing. */
  function loadSocket() {
    const script = document.createElement("script");
    script.src = Boo.config.socket;
    script.onload = connect;
    script.onerror = () => { script.remove(); setTimeout(loadSocket, 5000); };
    document.head.append(script);
  }
  /** After a start without a network: is it still the same account, and what has changed since? */
  async function catchUp() {
    const { user, csrf_token: token } = await Boo.api("/api/me");
    if (user?.id !== state.me.id) { await Boo.store.forget(); location.reload(); await new Promise(() => {}); }
    state.csrf = token;
    apply(await Boo.post("/api/bootstrap", { language: Boo.lang }));
    state.stale = false;
    Boo.renderChats(); Boo.emit("gifts"); Boo.emit("arcade");
  }
  function connect() {
    if (!window.io) { loadSocket(); return; }
    const socket = state.socket = window.io({ transports: ["websocket", "polling"], tryAllTransports: true });
    let first = !state.stale;
    socket.on("connect", async () => {
      connection(true);
      if (!first) { try { if (state.stale) await catchUp(); else { await Boo.refreshChats(); await Boo.refreshGifts(); } await Boo.reloadChat(); } catch { /* the next reconnect tries again */ } }
      first = false;
      Boo.flush(); Boo.emit("connected"); Boo.emit("network");
      setTimeout(Boo.prepareChats, 4000);
    });
    socket.on("disconnect", () => connection(false));
    socket.on("connect_error", () => { connection(false); if (state.stale) catchUp().catch(() => {}); }); // refused: perhaps this account has been signed out
    socket.on("presence", ({ user_id: id, online, last_seen: seen }) => {
      let touched = false;
      for (const chat of state.chats.values()) if (chat.user.id === id) { chat.online = chat.user.online = online; if (seen) chat.user.last_seen = seen; touched = true; }
      if (touched) { Boo.renderChats(); Boo.renderChatHeader(); }
    });
    socket.on("person_updated", ({ user }) => {
      if (user.id === state.me.id) { state.me = { ...user, online: true }; if (state.tab === "settings") Boo.renderSettings(); if (state.tab === "profile") Boo.renderProfile(); }
      for (const chat of state.chats.values()) if (chat.user.id === user.id) { chat.user = user; chat.name = user.display_name; chat.username = user.username; }
      Boo.renderChats(); Boo.renderChatHeader(); Boo.renderMessages();
    });
    socket.on("new_message", Boo.takeMessage);
    socket.on("message_updated", Boo.updateMessage);
    socket.on("message_deleted", Boo.removeMessage);
    socket.on("messages_read", Boo.markRead);
    socket.on("typing", Boo.showTyping);
    socket.on("message_pinned", ({ conversation_id: id, message_id: message }) => { const chat = state.chats.get(id); if (chat) { chat.pinned_message = message; if (state.chatId === id) Boo.renderChatHeader(); } });
    socket.on("conversation_updated", () => Boo.refreshChats().then(() => Boo.renderChatHeader()).catch(() => {}));
    socket.on("conversation_cleared", ({ conversation_id: id }) => { const data = state.messages.get(id); if (data) { data.list = []; data.more = false; } if (state.chatId === id) Boo.renderMessages(); Boo.refreshChats().catch(() => {}); });
    socket.on("gifts_changed", Boo.giftsChanged);
    socket.on("gift_updated", Boo.giftUpdated);
    socket.on("gift_feed", Boo.addToFeed);
    socket.on("market_lot", Boo.lotChanged);
    socket.on("gift_sold", ({ type, sold }) => { state.gifts.sold[type] = sold; });
    for (const name of ["city_joined", "city_left", "city_moved", "city_acted"]) socket.on(name, (data) => Boo.emit(name, data));
  }

  /* ---- signing in ---- */
  function drawAuth(mode = "login", error = "") {
    const create = mode === "register";
    $("#app").hidden = true;
    const box = $("#auth");
    box.hidden = false;
    box.innerHTML = `<form class="auth-card" novalidate><img src="${Boo.asset("stickers/hi.webp")}" alt=""><h1>Boogram</h1><p>${Boo.t(create ? "auth.create.text" : "auth.login.text")}</p>
      ${create ? `<label class="input"><span>${Boo.t("auth.name")}</span><input name="display_name" placeholder="${Boo.t("auth.name")}" maxlength="48" autocomplete="name" required></label>` : ""}
      <label class="input"><span>${Boo.t("auth.username")}</span><input name="username" placeholder="${Boo.t("auth.username")}" ${create ? 'minlength="5"' : ""} maxlength="25" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" required></label>
      <label class="input"><span>${Boo.t("auth.password")}</span><input name="password" type="password" placeholder="${Boo.t("auth.password")}" maxlength="256" autocomplete="${create ? "new-password" : "current-password"}" required><button type="button" class="peek" aria-label="${Boo.t("auth.show")}">${Boo.icon("eye")}</button></label>
      ${create ? `<p class="hint">${Boo.t("auth.rules")}</p>` : ""}
      <p class="auth-error" role="alert">${escape(error)}</p>
      <button class="big-button">${Boo.t(create ? "auth.create" : "auth.login")}</button>
      <button type="button" class="text-button" data-switch>${Boo.t(create ? "auth.haveAccount" : "auth.noAccount")}</button>
      <button type="button" class="alone" data-alone><img src="${Boo.asset("games/city.webp")}" alt=""><span><b>${Boo.t("alone.button")}</b><small>${Boo.t("alone.text")}</small></span>${Boo.icon("forward_small")}</button>
      <div class="auth-languages">${Object.entries(Boo.LANGUAGES).map(([id, name]) => `<button type="button" data-language="${id}" class="${id === Boo.lang ? "active" : ""}">${name}</button>`).join("")}</div></form>`;
    const form = $("form", box), fail = (text) => { $(".auth-error", box).textContent = text; form.classList.remove("shake"); form.getBoundingClientRect(); form.classList.add("shake"); };
    box.onclick = (event) => {
      if (event.target.closest("[data-switch]")) drawAuth(create ? "login" : "register");
      const alone = event.target.closest("[data-alone]");
      if (alone && !alone.disabled) { alone.disabled = true; Boo.sound.unlock(); Boo.playAlone().then(() => Boo.prefs.set("mode", "local")).catch((problem) => { console.error(problem); alone.disabled = false; fail(problem.message); }); }
      const language = event.target.closest("[data-language]");
      if (language) { Boo.setLanguage(language.dataset.language, true); drawAuth(mode); }
      if (event.target.closest(".peek")) { const field = $('[name="password"]', box); field.type = field.type === "password" ? "text" : "password"; }
    };
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(form).entries()), button = $(".big-button", form);
      if (create && !data.display_name.trim()) { fail(Boo.t("auth.needName")); return; }
      if (create && !/^[A-Za-z][A-Za-z0-9_]{4,24}$/.test(data.username)) { fail(Boo.t("auth.badUsername")); return; }
      if (create && data.password.length < 10) { fail(Boo.t("auth.shortPassword")); return; }
      button.disabled = true;
      try {
        const answer = await Boo.post(create ? "/api/register" : "/api/login", data);
        state.csrf = answer.csrf_token; state.me = answer.user;
        await enter();
      } catch (problem) { fail(problem.message); button.disabled = false; }
    });
    if (Boo.wide()) $("input", form).focus();
  }

  Boo.signOut = async () => {
    try { await Boo.post("/api/logout"); } catch (error) { if (error.code === "network") { Boo.problem(error); return; } }
    state.me = null; await Boo.store.forget();
    location.reload();
  };
  Boo.on("signed-out", async () => { if (!state.me) return; state.me = null; await Boo.store.forget(); location.reload(); });

  function apply(data) {
    state.me = { ...data.user, online: true };
    state.catalog = data.catalog; state.gifts = data.gifts; state.payments = data.payments_available; Boo.games.take(data.arcade);
    state.chats = new Map(data.conversations.map((chat) => [chat.id, chat]));
  }
  /** Show the app. `kept`: what this phone remembers, when the server cannot be reached. */
  async function enter(kept = null) {
    apply(kept || await Boo.post("/api/bootstrap", { language: Boo.lang }));
    state.stale = Boolean(kept);
    if (kept) for (const chat of state.chats.values()) chat.online = chat.user.online = false;
    $("#auth").hidden = true; $("#auth").innerHTML = "";
    $("#app").hidden = false;
    document.body.dataset.tab = "chats";
    Boo.setupChats(); Boo.setupChat(); Boo.setupProfile(); Boo.setupWorkshop();
    $("#tabs").addEventListener("click", (event) => { const button = event.target.closest("[data-tab]"); if (button) Boo.showTab(button.dataset.tab); });
    const wallet = () => { if (state.tab === "settings") Boo.renderSettings(); if (state.tab === "upgrade") $("#work-balance").innerHTML = Boo.price(state.gifts.balance); };
    const gifts = () => { wallet(); if (state.tab === "profile") Boo.renderProfile(); Boo.renderWorkshop(); bonus(); };
    const bonus = () => { $("#bonus-dot").hidden = !state.gifts.daily.available; };
    Boo.on("wallet", wallet); Boo.on("gifts", gifts);
    bonus();
    $("#bonus-button").addEventListener("click", Boo.openDaily);
    connection(false); showEmpty();
    await Boo.restoreOutbox();
    Boo.renderChats(); connect();
    document.addEventListener("pointerdown", () => Boo.sound.unlock(), { once: true });
    if (!Boo.config.demo) { try { history.replaceState({ boogram: 0 }, ""); } catch { /* not allowed here */ } }
    Boo.emit("ready");
    if (!kept) followLink();
  }
  /** A link like /@anna opens that profile, /@anna?boo offers to send Boo. */
  async function followLink() {
    const name = decodeURIComponent(location.pathname).match(/^\/@([A-Za-z][A-Za-z0-9_]{2,24})$/)?.[1];
    if (!name) return;
    const pay = location.search === "?boo";
    history.replaceState(history.state, "", "/");
    if (!pay || Boo.myName(name.toLowerCase())) { Boo.openProfile(name); return; }
    try { Boo.openSend((await Boo.api(`/api/users/${name}`)).user); } catch (error) { Boo.problem(error); }
  }

  /* ---- language ---- */
  Boo.setLanguage = (language, quiet) => {
    Boo.prefs.set("language", language);
    if (quiet) { Boo.lang = language; Boo.localize(); return; }
    location.reload();
  };

  const unreachable = (error) => error.code === "network" || error.status >= 500;
  const tooLate = (ms) => new Promise((_, reject) => { setTimeout(() => reject(Object.assign(new Error(Boo.t("error.network")), { code: "network" })), ms); });
  /** Play on this phone alone, without an account and without a network (see local.js). */
  Boo.playAlone = async () => { await Boo.load("local"); await Boo.startLocal(enter); };
  Boo.start = async () => {
    Boo.applyTheme(); Boo.localize();
    if (Boo.config.local || Boo.prefs.get("mode", "") === "local") {
      try { await Boo.playAlone(); } catch (error) { console.error(error); Boo.prefs.set("mode", ""); drawAuth("login", error.message); }
    } else {
      const kept = await Boo.store.get("snapshot");
      try {
        const data = await (kept ? Promise.race([Boo.api("/api/me"), tooLate(4500)]) : Boo.api("/api/me"));
        state.csrf = data.csrf_token; state.me = data.user;
        if (kept && kept.user.id !== data.user?.id) await Boo.store.forget(); // somebody else has signed in on this phone
        if (data.user) await enter(); else drawAuth("login");
      } catch (error) {
        if (kept && unreachable(error)) { state.csrf = ""; await enter(kept); } else { state.me = null; drawAuth("login", error.message); }
      }
    }
    document.body.classList.add("ready");
    setTimeout(Boo.keepApp, 1500);
  };
})(window.Boo = window.Boo || {});
