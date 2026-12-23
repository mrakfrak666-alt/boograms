/* Profiles (yours and other people's) and settings. */
(function (Boo) {
  "use strict";
  const { $, $$, escape, element, state } = Boo;

  /** Coloured header: with a worn gift the whole page takes its backdrop and symbols. */
  function hero(user, buttons) {
    const worn = user.worn;
    return `<header class="hero ${worn ? "dressed" : ""}" style="${worn ? Boo.backdropStyle(worn.backdrop, worn.symbol, 8) : ""}">
      ${Boo.avatar(user, "huge")}<h2>${escape(Boo.personName(user))}${worn ? `<button type="button" class="worn-big" data-gift="${worn.id}"><img src="${Boo.giftImage(worn.type, worn.model)}" alt="${escape(Boo.giftName(worn.type))}"></button>` : Boo.badge(user)}</h2>
      <p>${escape(Boo.seenText(user))}</p>
      <div class="hero-buttons">${buttons.map(([id, icon, label]) => `<button type="button" data-act="${id}">${Boo.icon(icon)}<span>${label}</span></button>`).join("")}</div></header>`;
  }
  /** `names`: every username the person shows; the collectible ones open their own page. */
  const facts = (user, names, act) => {
    const others = names.filter((item) => item.name !== user.username.toLowerCase() && (item.shown || item.mine));
    return `<section class="card facts-card">${user.bio ? `<div><b>${escape(user.bio)}</b><small>${Boo.t("profile.bio")}</small></div>` : ""}<button type="button" data-act="${act}"><b class="link">@${escape(user.username)}</b><small>${Boo.t("profile.username")}</small></button>${others.length ? `<div><span class="name-chips">${others.map((item) => (item.model ? `<button type="button" data-name="${escape(item.name)}" style="${Boo.backdropStyle(item.backdrop, item.symbol)}">${Boo.picture(item)}</button>` : `<b class="link">@${escape(item.name)}</b>`)).join("")}</span><small>${Boo.t("profile.moreNames")}</small></div>` : ""}</section>`;
  };

  /* ---- someone else's profile ---- */
  let info = null;
  Boo.closeInfo = () => info?.close();
  Boo.openInfo = async (user) => {
    if (info) return;
    const layer = element(`<div class="layer side-layer"><div class="shade"></div><section class="info"><div class="top-bar"><button type="button" class="glass round" data-back aria-label="${Boo.t("back")}">${Boo.icon("back")}</button><b></b><button type="button" class="glass round" data-more aria-label="${Boo.t("menu.more")}">${Boo.icon("more")}</button></div><div class="info-scroll"></div></section></div>`);
    let closed = false, release = () => {}, tab = "gifts", gifts = null, media = {}, names = [];
    const body = $(".info-scroll", layer), chat = () => [...state.chats.values()].find((item) => item.username === user.username);
    const close = (fromHistory) => {
      if (closed) return;
      closed = true; info = null;
      if (fromHistory !== true) release();
      layer.classList.remove("open");
      setTimeout(() => layer.remove(), 300);
    };
    release = Boo.pushLayer(close);
    info = { close };

    const content = () => {
      if (tab === "gifts") {
        if (!gifts) return '<div class="older"><i class="spinner"></i></div>';
        return gifts.length ? Boo.giftGrid(gifts) : `<div class="empty"><img src="${Boo.asset("stickers/gift.webp")}" alt=""><b>${Boo.t("profile.noGifts")}</b><p>${Boo.t("profile.noGifts.text")}</p><button type="button" class="big-button" data-act="gift">${Boo.t("profile.giveFirst")}</button></div>`;
      }
      const list = media[tab];
      if (!list) return '<div class="older"><i class="spinner"></i></div>';
      if (!list.length) return `<p class="hint">${Boo.t("profile.noMedia")}</p>`;
      return tab === "photo"
        ? `<div class="media-grid">${list.map((item) => `<button type="button" data-photo="${escape(Boo.mediaUrl(`/media/${item.meta.media}`))}"><img src="${escape(Boo.mediaUrl(`/media/${item.meta.media}`))}" alt="" loading="lazy"></button>`).join("")}</div>`
        : `<div class="card">${list.map((item) => `<button type="button" class="line" data-jump="${item.id}">${Boo.icon("mic")}<span><b>${Boo.duration(item.meta.duration)}</b><small>${Boo.fullDate(item.time)}</small></span></button>`).join("")}</div>`;
    };
    const draw = () => {
      const current = chat(), scroll = body.scrollTop;
      const buttons = [["chat", "chats", Boo.t("profile.chat")]];
      if (current) buttons.push(["mute", current.muted ? "bell" : "mute", Boo.t(current.muted ? "profile.unmute" : "profile.mute")]);
      if (!user.system) buttons.push(["gift", "gift", Boo.t("profile.gift")], ["boo", "coin", Boo.t("profile.boo")]);
      if (current) buttons.push(["search", "search", Boo.t("profile.search")]);
      body.innerHTML = `${hero(user, buttons)}${user.system ? `<section class="card facts-card"><div><b>${Boo.t("service.about")}</b><small>${Boo.t("profile.bio")}</small></div></section>` : `${facts(user, names, "copy-name")}<div class="tab-line">${["gifts", ...(current ? ["photo", "voice"] : [])].map((id) => `<button type="button" data-tab="${id}" class="${id === tab ? "active" : ""}">${Boo.t(`profile.tab.${id}`)}${id === "gifts" && gifts?.length ? ` <em>${gifts.length}</em>` : ""}</button>`).join("")}</div><div class="info-content">${content()}</div>`}`;
      body.scrollTop = scroll;
    };
    draw();
    document.body.append(layer);
    layer.getBoundingClientRect();
    layer.classList.add("open");
    body.addEventListener("scroll", () => { layer.classList.toggle("scrolled", body.scrollTop > 150); }, { passive: true });
    $(".top-bar b", layer).textContent = Boo.personName(user);

    layer.addEventListener("click", async (event) => {
      if (event.target.closest(".shade, [data-back]")) { close(); return; }
      const act = event.target.closest("[data-act]")?.dataset.act, current = chat();
      if (act === "copy-name") Boo.copy(`@${user.username}`);
      if (act === "chat") { close(); Boo.openPerson(user.username); }
      if (act === "gift") Boo.openShop(user);
      if (act === "boo") Boo.openSend(user);
      const name = event.target.closest("[data-name]");
      if (name) Boo.openName(name.dataset.name);
      if (act === "search") { close(); Boo.openChat(current.id); Boo.searchInChat(); }
      if (act === "mute") Boo.post(`/api/conversations/${current.id}/prefs`, { muted: !current.muted }).then(({ conversation }) => { Boo.putChat(conversation); draw(); }).catch(Boo.problem);
      if (event.target.closest("[data-more]")) {
        const items = [{ icon: "copy", label: Boo.t("menu.copyName"), action: () => Boo.copy(`@${user.username}`) }];
        if (current) items.push({ icon: "trash", label: Boo.t("menu.deleteChat"), danger: true, action: () => { close(); Boo.deleteChat(current); } });
        Boo.menu({ x: event.clientX - 200, y: event.clientY + 8, items });
      }
      const next = event.target.closest("[data-tab]");
      if (next) {
        tab = next.dataset.tab; draw();
        if (tab !== "gifts" && !media[tab]) { media[tab] = (await Boo.api(`/api/conversations/${current.id}/media?kind=${tab}`).catch(() => ({ media: [] }))).media; draw(); }
      }
      const gift = event.target.closest("[data-gift]"), photo = event.target.closest("[data-photo]"), jump = event.target.closest("[data-jump]");
      if (gift) Boo.openGift(gift.dataset.gift, gifts?.find((item) => item.id === gift.dataset.gift));
      if (photo) Boo.lightbox(photo.dataset.photo);
      if (jump) { close(); Boo.openChat(current.id, Number(jump.dataset.jump)); }
    });
    if (!user.system) {
      try {
        const [fresh, list] = await Promise.all([Boo.api(`/api/users/${user.username}`), Boo.api(`/api/users/${user.username}/gifts`)]);
        user = fresh.user; names = fresh.names; gifts = list.gifts;
      } catch { gifts = []; }
      if (!closed) draw();
    }
  };
  Boo.openProfile = async (username) => {
    if (Boo.myName(username.toLowerCase())) { Boo.closeLayers(); Boo.showTab("profile"); return; }
    try { Boo.openInfo((await Boo.api(`/api/users/${username}`)).user); } catch (error) { if (error.status === 404) Boo.openName(username); else Boo.problem(error); }
  };

  /* ---- your own profile ---- */
  let filter = "all";
  Boo.renderProfile = () => {
    const page = $("#profile-page"), me = state.me, items = state.gifts.items;
    const shown = items.filter((gift) => filter === "all" || (filter === "unique" ? gift.model : !gift.model));
    const worth = items.reduce((sum, gift) => sum + gift.value, 0);
    page.innerHTML = `${hero(me, [["edit", "edit", Boo.t("profile.edit")], ["wallet", "wallet", Boo.t("wallet.title")], ["market", "gavel", "Boogment"], ["shop", "gift", Boo.t("profile.shop")]])}${facts(me, state.gifts.names, "names")}
      <div class="list-title gifts-title">${Boo.t("profile.tab.gifts")}${items.length ? ` · ${items.length}` : ""}<span>${Boo.price(worth)}</span></div>
      <div class="tab-line">${["all", "unique", "regular"].map((id) => `<button type="button" data-filter="${id}" class="${id === filter ? "active" : ""}">${Boo.t(`gifts.filter.${id}`)}</button>`).join("")}</div>
      ${shown.length ? Boo.giftGrid(shown) : `<div class="empty"><img src="${Boo.asset("stickers/gift.webp")}" alt=""><b>${Boo.t("gifts.empty")}</b><p>${Boo.t("gifts.empty.text")}</p><button type="button" class="big-button" data-act="shop">${Boo.t("shop.open")}</button></div>`}`;
  };

  Boo.editProfile = () => {
    const me = state.me;
    const sheet = Boo.sheet({
      label: Boo.t("profile.edit"),
      html: `<h2 class="sheet-title">${Boo.t("profile.edit")}</h2><button type="button" class="avatar-edit">${Boo.avatar(me, "huge")}<i>${Boo.icon("camera")}</i></button>${me.avatar ? `<button type="button" class="text-button danger" data-no-photo>${Boo.t("profile.removePhoto")}</button>` : ""}<input type="file" accept="image/*" hidden><label class="input"><span>${Boo.t("auth.name")}</span><input name="display_name" maxlength="48" value="${escape(me.display_name)}"></label><label class="input"><span>${Boo.t("profile.bio")}</span><textarea name="bio" maxlength="140" rows="2">${escape(me.bio)}</textarea></label><p class="hint">${Boo.t("profile.bio.hint")}</p><button type="button" class="big-button" data-save>${Boo.t("save")}</button>`,
    });
    let avatar;
    const file = $('input[type="file"]', sheet.body), picture = $(".avatar-edit", sheet.body);
    picture.addEventListener("click", () => file.click());
    file.addEventListener("change", async () => {
      if (!file.files[0]) return;
      try {
        const source = await createImageBitmap(file.files[0]).catch(() => { throw new Error(Boo.t("photo.wrong")); }), side = Math.min(source.width, source.height), canvas = document.createElement("canvas");
        canvas.width = canvas.height = 400;
        canvas.getContext("2d").drawImage(source, (source.width - side) / 2, (source.height - side) / 2, side, side, 0, 0, 400, 400);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
        $(".avatar", picture).innerHTML = `<img src="${URL.createObjectURL(blob)}" alt="">`;
        avatar = (await Boo.upload(blob, "avatar")).id;
      } catch (error) { Boo.problem(error); }
    });
    sheet.body.addEventListener("click", async (event) => {
      if (event.target.closest("[data-no-photo]")) { avatar = null; $(".avatar", picture).innerHTML = `<b>${escape(me.initials)}</b>`; event.target.remove(); }
      if (!event.target.closest("[data-save]")) return;
      const body = { display_name: $('[name="display_name"]', sheet.body).value, bio: $('[name="bio"]', sheet.body).value };
      if (avatar !== undefined) body.avatar = avatar;
      try { state.me = (await Boo.api("/api/me", { method: "PATCH", body })).user; sheet.close(); Boo.renderProfile(); Boo.renderSettings(); } catch (error) { Boo.problem(error); }
    });
  };

  /* ---- settings ---- */
  const line = (id, icon, color, label, value = "") => `<button type="button" class="line" data-open="${id}"><i class="tile" style="--tile:${color}">${Boo.icon(icon)}</i><span><b>${label}</b></span>${value ? `<em>${value}</em>` : ""}${Boo.icon("forward_small", "go")}</button>`;
  Boo.renderSettings = () => {
    const me = state.me, theme = Boo.t(`theme.${Boo.prefs.get("theme", "auto")}`), alone = Boo.config.local && !Boo.config.demo, site = Boo.config.serverless; // without an account; without any server at all
    $("#settings-page").innerHTML = `<button type="button" class="card me" data-open="profile">${Boo.avatar(me, "big")}<span><b>${escape(me.display_name)}${Boo.badge(me)}</b><small>@${escape(me.username)}</small></span>${Boo.icon("forward_small", "go")}</button>
      <section class="card">${line("wallet", "wallet", "#8a5cf5", Boo.t("wallet.title"), Boo.number(state.gifts.balance))}${line("names", "at", "#2f8ff0", Boo.t("names.title"), state.gifts.names.length > 1 ? state.gifts.names.length : "")}${line("market", "gavel", "#0b9f93", "Boogment")}</section>
      <section class="card">${line("saved", "bookmark", "#2f8ff0", Boo.t("saved.title"))}${line("daily", "gift", "#f0802f", Boo.t("daily.title"), state.gifts.daily.available ? `<u>${Boo.t("daily.ready")}</u>` : "")}${line("shop", "wear", "#ec4f8b", Boo.t("shop.title"))}</section>
      <section class="card">${line("look", "palette", "#12a5c4", Boo.t("look.title"), theme)}${line("sounds", "bell", "#e5484d", Boo.t("sounds.title"))}${line("language", "globe", "#6b5cf5", Boo.t("language.title"), Boo.LANGUAGES[Boo.lang])}</section>
      <section class="card">${Boo.config.demo ? "" : line("install", "phone", "#7a5cf5", Boo.t("install.title"))}${line("fair", "shield", "#23a86b", Boo.t("fair.title"))}${alone ? "" : line("invite", "share", "#2f8ff0", Boo.t("invite.title"))}${line("about", "info", "#8b98ad", Boo.t("about.title"))}</section>
      ${alone ? `<p class="hint">${Boo.t(site ? "alone.about.site" : "alone.about")}</p>` : ""}<section class="card"><button type="button" class="line ${alone && !site ? "" : "danger"}" data-open="logout"><i class="tile" style="--tile:${alone && !site ? "#2f8ff0" : "#e5484d"}">${Boo.icon(site ? "trash" : "logout")}</i><span><b>${Boo.t(site ? "alone.wipe" : alone ? "alone.leave" : "logout")}</b></span></button></section>`;
  };

  function lookSheet() {
    const draw = () => {
      const theme = Boo.prefs.get("theme", "auto"), accent = Boo.prefs.get("accent", "blue"), paper = Boo.prefs.get("wallpaper", "meadow"), size = Boo.prefs.get("textSize", 16);
      return `<h2 class="sheet-title">${Boo.t("look.title")}</h2><div class="look-demo"><div class="wallpaper"></div><div class="row in first last"><div class="bubble"><div class="text">${Boo.t("look.sampleIn")}<i class="pad"></i></div><span class="meta">12:01</span></div></div><div class="row out first last"><div class="bubble"><div class="text">${Boo.t("look.sampleOut")}<i class="pad"></i></div><span class="meta">12:02${Boo.ticks({ read: true })}</span></div></div></div>
        <div class="list-title">${Boo.t("look.theme")}</div><div class="choice">${["auto", "light", "dark"].map((id) => `<button type="button" data-theme-set="${id}" class="${id === theme ? "active" : ""}">${Boo.icon({ auto: "phone", light: "sun", dark: "moon" }[id])}${Boo.t(`theme.${id}`)}</button>`).join("")}</div>
        <div class="list-title">${Boo.t("look.accent")}</div><div class="swatches">${Object.entries(Boo.ACCENTS).map(([id, color]) => `<button type="button" data-accent="${id}" style="--s:${color}" class="${id === accent ? "active" : ""}" aria-label="${id}"></button>`).join("")}</div>
        <div class="list-title">${Boo.t("look.wallpaper")}</div><div class="papers">${Object.entries(Boo.WALLPAPERS).map(([id, set]) => { const c = set[Boo.isDark() ? "dark" : "light"]; return `<button type="button" data-paper="${id}" class="${id === paper ? "active" : ""}" style="background:linear-gradient(135deg,${c[0]},${c[1]} 40%,${c[2]} 70%,${c[3]})" aria-label="${id}"></button>`; }).join("")}</div>
        <div class="list-title">${Boo.t("look.size")}</div><label class="slider"><small>A</small><input type="range" min="13" max="21" step="1" value="${size}" style="--fill:${(size - 13) / 8 * 100}%"><big>A</big></label>
        <label class="switch-line"><span>${Boo.t("look.calm")}</span><input type="checkbox" data-pref="calm" ${Boo.prefs.get("calm", false) ? "checked" : ""}><i></i></label>`;
    };
    const sheet = Boo.sheet({ label: Boo.t("look.title"), html: draw() });
    const refresh = () => { const top = sheet.body.scrollTop; sheet.body.innerHTML = draw(); sheet.body.scrollTop = top; new Boo.Wallpaper($(".wallpaper", sheet.body)).paint(0); };
    refresh();
    sheet.body.addEventListener("click", (event) => {
      const theme = event.target.closest("[data-theme-set]"), accent = event.target.closest("[data-accent]"), paper = event.target.closest("[data-paper]");
      if (theme) Boo.prefs.set("theme", theme.dataset.themeSet);
      if (accent) Boo.prefs.set("accent", accent.dataset.accent);
      if (paper) Boo.prefs.set("wallpaper", paper.dataset.paper);
      if (theme || accent || paper) { Boo.applyTheme(); refresh(); Boo.renderSettings(); }
    });
    sheet.body.addEventListener("input", (event) => {
      if (event.target.type === "range") { const size = Number(event.target.value); event.target.style.setProperty("--fill", `${(size - 13) / 8 * 100}%`); Boo.prefs.set("textSize", size); Boo.applyTheme(); }
      if (event.target.dataset.pref) Boo.prefs.set(event.target.dataset.pref, event.target.checked);
    });
  }
  function soundsSheet() {
    const allowed = window.Notification?.permission;
    const row = (id, label, on) => `<label class="switch-line"><span>${label}</span><input type="checkbox" data-pref="${id}" ${on ? "checked" : ""}><i></i></label>`;
    const sheet = Boo.sheet({ label: Boo.t("sounds.title"), html: `<h2 class="sheet-title">${Boo.t("sounds.title")}</h2><section class="card inner">${row("sounds", Boo.t("sounds.sounds"), Boo.prefs.get("sounds", true))}${navigator.vibrate ? row("haptics", Boo.t("sounds.haptics"), Boo.prefs.get("haptics", true)) : ""}${allowed ? `<label class="switch-line"><span>${Boo.t("sounds.notify")}</span><input type="checkbox" data-notify ${allowed === "granted" ? "checked disabled" : ""}><i></i></label>` : ""}</section>${allowed ? `<p class="hint">${Boo.t(allowed === "denied" ? "sounds.denied" : "sounds.hint")}</p>` : ""}` });
    sheet.body.addEventListener("input", async (event) => {
      if (event.target.dataset.pref) { Boo.prefs.set(event.target.dataset.pref, event.target.checked); if (event.target.dataset.pref === "sounds" && event.target.checked) Boo.sound.message(); }
      if ("notify" in event.target.dataset) { const answer = await Notification.requestPermission(); event.target.checked = answer === "granted"; if (answer !== "granted") Boo.toast(Boo.t("sounds.denied"), "bell"); }
    });
  }
  function languageSheet() {
    const sheet = Boo.sheet({ label: Boo.t("language.title"), html: `<h2 class="sheet-title">${Boo.t("language.title")}</h2><section class="card inner">${Object.entries(Boo.LANGUAGES).map(([id, name]) => `<button type="button" class="line" data-lang="${id}"><span><b>${name}</b></span>${id === Boo.lang ? Boo.icon("check", "accent") : ""}</button>`).join("")}</section>` });
    sheet.body.addEventListener("click", (event) => {
      const row = event.target.closest("[data-lang]");
      if (row) { sheet.close(); Boo.setLanguage(row.dataset.lang); }
    });
  }
  Boo.openSetting = async (id) => {
    if (id === "profile") Boo.showTab("profile");
    if (id === "saved") Boo.openPerson("_saved");
    if (id === "wallet") Boo.openWallet();
    if (id === "names") Boo.openNames();
    if (id === "market") Boo.openMarket();
    if (id === "daily") Boo.openDaily();
    if (id === "shop") Boo.openShop(null);
    if (id === "look") lookSheet();
    if (id === "sounds") soundsSheet();
    if (id === "language") languageSheet();
    if (id === "fair") Boo.openFairness();
    if (id === "invite") Boo.invite();
    if (id === "install") Boo.openInstall();
    if (id === "about") Boo.sheet({ label: Boo.t("about.title"), html: `<div class="about"><img src="${Boo.asset("icons/icon-192.png")}" alt=""><h2>Boogram</h2><p>${Boo.t("about.text")}</p><p class="hint">${Boo.t(Boo.config.serverless ? "alone.about.site" : Boo.config.local && !Boo.config.demo ? "alone.about" : "about.privacy")}</p></div>` });
    if (id === "logout" && Boo.config.local && !Boo.config.demo) Boo.leaveLocal();
    else if (id === "logout" && await Boo.confirm({ title: Boo.t("logout.title"), yes: Boo.t("logout"), danger: true })) Boo.signOut();
  };

  Boo.setupProfile = () => {
    $("#settings-page").addEventListener("click", (event) => { const row = event.target.closest("[data-open]"); if (row) Boo.openSetting(row.dataset.open); });
    $("#profile-page").addEventListener("click", (event) => {
      const act = event.target.closest("[data-act]")?.dataset.act, gift = event.target.closest("[data-gift]"), tab = event.target.closest("[data-filter]");
      if (act === "edit") Boo.editProfile();
      const name = event.target.closest("[data-name]");
      if (act === "shop") Boo.openShop(null);
      if (act === "wallet") Boo.openWallet();
      if (act === "market") Boo.openMarket();
      if (act === "names") Boo.openNames();
      if (name) Boo.openName(name.dataset.name);
      if (tab) { filter = tab.dataset.filter; Boo.renderProfile(); }
      if (gift) Boo.openGift(gift.dataset.gift, state.gifts.items.find((item) => item.id === gift.dataset.gift));
    });
    $$("[data-scroll-top]").forEach((node) => node.addEventListener("click", () => $(node.dataset.scrollTop).scrollTo({ top: 0, behavior: "smooth" })));
  };
})(window.Boo = window.Boo || {});
