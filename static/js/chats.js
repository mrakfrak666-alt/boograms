/* Chat list, folders, search and contacts. */
(function (Boo) {
  "use strict";
  const { $, $$, escape, state } = Boo;
  let folder = "all", query = "", found = null;

  Boo.STICKER_EMOJI = { hi: "👋", love: "😍", lol: "😂", cry: "😭", sleep: "😴", cool: "😎", angry: "😡", wow: "😮", party: "🥳", gift: "🎁", think: "🤔", heart: "❤️", sold: "🔨", rich: "🤑" };

  /** One-line description of a message for lists, replies and notifications. */
  Boo.preview = (message) => {
    if (!message) return { label: "", text: "" };
    const text = Boo.plain(message.text || "");
    if (message.kind === "photo") return { label: `🖼 ${text ? "" : Boo.t("preview.photo")}`.trim(), text };
    if (message.kind === "voice") return { label: `🎤 ${Boo.t("preview.voice")}`, text: "" };
    if (message.kind === "sticker") return { label: `${Boo.STICKER_EMOJI[message.meta.sticker] || ""} ${Boo.t("preview.sticker")}`, text: "" };
    if (message.kind === "gift") return { label: `🎁 ${Boo.t("preview.gift")}`, text: "" };
    if (message.kind === "boo") return { label: `👻 ${Boo.number(message.meta.amount)} Boo`, text };
    if (message.kind === "name") return { label: `🏷 @${message.meta.item.name}`, text: "" };
    if (message.kind === "market") return { label: "🔨", text: Boo.newsText(message.meta) };
    return { label: "", text };
  };
  const previewHtml = (message) => {
    const { label, text } = Boo.preview(message);
    return `${label ? `<i>${escape(label)}</i>${text ? " " : ""}` : ""}${escape(text)}`;
  };

  Boo.ticks = (message) => {
    if (message.failed) return `<span class="tick failed">!</span>`;
    if (message.pending) return '<svg class="tick wait" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><path d="M8 4.600V8l2.300 1.500"/></svg>';
    return message.read
      ? '<svg class="tick" viewBox="0 0 20 16"><path d="M1.800 8.600 5.300 12 12 4.600M9.300 11.600l.4.400L16.500 4.600"/></svg>'
      : '<svg class="tick" viewBox="0 0 20 16"><path d="M4.800 8.600 8.300 12 15 4.600"/></svg>';
  };

  Boo.typingText = (chatId) => {
    const typing = state.typing.get(chatId);
    return typing ? `<span class="typing">${Boo.t(`typing.${typing}`)}<i></i><i></i><i></i></span>` : "";
  };

  function chatRow(chat) {
    const last = chat.last, mine = last && last.sender_id === state.me.id;
    const draft = chat.id !== state.chatId && state.drafts.get(chat.id);
    const typing = Boo.typingText(chat.id);
    const text = typing || (draft ? `<b class="draft">${Boo.t("draft")}</b> ${escape(draft)}` : last ? `${mine && !chat.saved ? `<b>${Boo.t("you")}</b> ` : ""}${previewHtml(last)}` : `<i>${Boo.t("chats.start")}</i>`);
    return `<button type="button" class="chat-row ${chat.id === state.chatId ? "active" : ""} ${chat.pinned ? "pinned" : ""}" data-chat="${chat.id}">
      ${Boo.avatar(chat.user, "", "dot")}
      <span class="chat-main"><span class="chat-line"><b class="chat-name">${escape(Boo.personName(chat.user))}</b>${Boo.badge(chat.user)}${chat.muted ? Boo.icon("mute", "muted") : ""}<span class="chat-time">${mine && !draft && !chat.saved ? Boo.ticks(last) : ""}${last ? Boo.shortDate(chat.time) : ""}</span></span>
      <span class="chat-line"><span class="chat-text">${text}</span>${chat.unread ? `<span class="unread ${chat.muted ? "quiet" : ""}">${chat.unread > 999 ? "999+" : chat.unread}</span>` : chat.pinned ? Boo.icon("pin", "pinned-icon") : ""}</span></span></button>`;
  }

  const sorted = () => [...state.chats.values()].sort((a, b) => (b.pinned - a.pinned) || b.time.localeCompare(a.time) || b.id - a.id);
  Boo.sortedChats = sorted;

  Boo.renderChats = () => {
    const chats = sorted(), unread = chats.filter((chat) => chat.unread && !chat.muted).reduce((sum, chat) => sum + chat.unread, 0);
    const waiting = chats.filter((chat) => chat.unread).length;
    $("#folder-unread").textContent = waiting || "";
    $("#tab-unread").textContent = unread > 99 ? "99+" : unread || "";
    document.title = unread ? `(${unread}) Boogram` : "Boogram";
    const list = $("#chat-list");
    if (query) { renderSearch(list); return; }
    const shown = chats.filter((chat) => folder === "all" || (folder === "unread" ? chat.unread : chat.online));
    const rows = shown.map((chat) => ({ key: `c${chat.id}`, html: chatRow(chat) }));
    if (!rows.length) rows.push({ key: `empty-${folder}`, html: `<div class="empty"><img src="${Boo.asset(`stickers/${folder === "all" ? "hi" : "cool"}.webp`)}" alt=""><b>${Boo.t(`chats.empty.${folder}`)}</b><p>${Boo.t(`chats.empty.${folder}.text`)}</p>${folder === "all" ? `<button type="button" class="big-button" data-new-chat>${Boo.t("chats.new")}</button>` : ""}</div>` });
    Boo.reconcile(list, rows);
    Boo.keepScreen();
    if (state.tab === "contacts") Boo.renderContacts();
  };

  /* ---- search: chats, people and messages at once ---- */
  const personRow = (user, extra = "") => `<button type="button" class="chat-row compact" data-person="${escape(user.username)}">${Boo.avatar(user, "", "dot")}<span class="chat-main"><span class="chat-line"><b class="chat-name">${escape(user.display_name)}</b>${Boo.badge(user)}</span><span class="chat-line"><span class="chat-text">${extra || `@${escape(user.username)} · ${escape(Boo.seenText(user))}`}</span></span></span></button>`;
  Boo.personRow = personRow;

  function renderSearch(list) {
    const text = query.toLowerCase(), rows = [];
    const section = (id, title, items) => { if (items.length) rows.push({ key: `h-${id}`, html: `<div class="list-title">${title}</div>` }, ...items); };
    const chats = sorted().filter((chat) => `${Boo.personName(chat.user)} ${chat.username}`.toLowerCase().includes(text));
    section("chats", Boo.t("search.chats"), chats.map((chat) => ({ key: `c${chat.id}`, html: chatRow(chat) })));
    const known = new Set(chats.map((chat) => chat.username));
    section("people", Boo.t("search.people"), (found?.users || []).filter((user) => !known.has(user.username)).map((user) => ({ key: `u${user.id}`, html: personRow(user) })));
    section("messages", Boo.t("search.messages"), (found?.messages || []).flatMap((message) => {
      const chat = state.chats.get(message.conversation_id);
      if (!chat) return [];
      const plain = Boo.plain(message.text), at = Math.max(0, plain.toLowerCase().indexOf(text) - 24);
      return [{ key: `m${message.id}`, html: `<button type="button" class="chat-row compact" data-chat="${chat.id}" data-message="${message.id}">${Boo.avatar(chat.user)}<span class="chat-main"><span class="chat-line"><b class="chat-name">${escape(Boo.personName(chat.user))}</b><span class="chat-time">${Boo.shortDate(message.time)}</span></span><span class="chat-line"><span class="chat-text">${at ? "…" : ""}${highlight(plain.slice(at, at + 90), text)}</span></span></span></button>` }];
    }));
    if (!rows.length) rows.push({ key: "nothing", html: `<div class="empty"><img src="${Boo.asset("stickers/think.webp")}" alt=""><b>${found ? Boo.t("search.nothing") : Boo.t("search.wait")}</b></div>` });
    Boo.reconcile(list, rows);
  }
  const highlight = (plain, part) => {
    const at = plain.toLowerCase().indexOf(part);
    return at < 0 ? escape(plain) : `${escape(plain.slice(0, at))}<mark>${escape(plain.slice(at, at + part.length))}</mark>${escape(plain.slice(at + part.length))}`;
  };
  const search = Boo.debounce(async () => {
    const asked = query;
    if (asked.length < 2) { found = { users: [], messages: [] }; Boo.renderChats(); return; }
    try {
      const [people, messages] = await Promise.all([Boo.api(`/api/users?q=${encodeURIComponent(asked)}`), Boo.api(`/api/search?q=${encodeURIComponent(asked)}`)]);
      if (asked !== query) return;
      found = { users: people.users, messages: messages.messages };
      Boo.renderChats();
    } catch (error) { Boo.problem(error); }
  }, 220);
  const endSearch = () => { query = ""; found = null; $("#chat-search").value = ""; $("#view-chats").classList.remove("searching"); Boo.renderChats(); };

  /* ---- actions on a chat ---- */
  Boo.chatMenu = (chat, x, y) => {
    const change = (body) => Boo.post(`/api/conversations/${chat.id}/prefs`, body).then(({ conversation }) => { Boo.putChat(conversation); }).catch(Boo.problem);
    const items = [
      { icon: chat.pinned ? "unpin" : "pin", label: Boo.t(chat.pinned ? "menu.unpin" : "menu.pin"), action: () => change({ pinned: !chat.pinned }) },
      { icon: chat.muted ? "bell" : "mute", label: Boo.t(chat.muted ? "menu.unmute" : "menu.mute"), action: () => change({ muted: !chat.muted }) },
      { icon: "trash", label: Boo.t("menu.deleteChat"), danger: true, action: () => Boo.deleteChat(chat) },
    ];
    if (chat.unread && chat.last) items.unshift({ icon: "check", label: Boo.t("menu.read"), action: () => { state.socket?.emit("mark_read", { conversation_id: chat.id, up_to: chat.last.id }); chat.unread = 0; Boo.renderChats(); } });
    Boo.menu({ x, y, items });
  };
  Boo.deleteChat = async (chat) => {
    const both = !chat.saved && !chat.read_only;
    const answer = await Boo.confirm({ title: Boo.t("deleteChat.title"), text: Boo.t("deleteChat.text"), yes: Boo.t("delete"), danger: true, option: both ? Boo.t("deleteChat.both", { name: chat.user.display_name }) : "" });
    if (!answer) return;
    try {
      await Boo.post(`/api/conversations/${chat.id}/clear`, { for_both: answer.option });
      if (answer.option) await Boo.post(`/api/conversations/${chat.id}/clear`);
      if (state.chatId === chat.id) Boo.closeChat();
      state.chats.delete(chat.id); state.messages.delete(chat.id);
      Boo.renderChats();
    } catch (error) { Boo.problem(error); }
  };
  Boo.putChat = (chat) => {
    state.chats.set(chat.id, chat);
    Boo.renderChats();
    if (chat.id === state.chatId) Boo.renderChatHeader();
  };
  Boo.refreshChats = async () => {
    const { conversations } = await Boo.api("/api/conversations");
    state.chats = new Map(conversations.map((chat) => [chat.id, chat]));
    Boo.renderChats();
  };
  /** Open (or start) a chat with a person by username. */
  Boo.openPerson = async (username) => {
    const known = [...state.chats.values()].find((chat) => chat.username === username);
    if (known) { Boo.openChat(known.id); return known; }
    try {
      const { conversation } = await Boo.post(username === "_saved" ? "/api/conversations/saved" : "/api/conversations", { username });
      Boo.putChat(conversation);
      Boo.openChat(conversation.id);
      return conversation;
    } catch (error) { Boo.problem(error); return null; }
  };

  /* ---- new chat ---- */
  const savedRow = (attribute) => `<button type="button" class="chat-row compact" ${attribute}><span class="avatar saved">${Boo.icon("bookmark")}</span><span class="chat-main"><span class="chat-line"><b class="chat-name">${Boo.t("saved.title")}</b></span><span class="chat-line"><span class="chat-text">${Boo.t("saved.text")}</span></span></span></button>`;
  Boo.newChat = () => {
    const sheet = Boo.sheet({
      label: Boo.t("chats.new"), className: "tall",
      html: `<h2 class="sheet-title">${Boo.t("chats.new")}</h2><label class="field search"><span>${Boo.icon("search")}</span><input type="search" placeholder="${Boo.t("newChat.placeholder")}" autocomplete="off" autocapitalize="off" spellcheck="false"></label><div class="results"></div>`,
    });
    const input = $("input", sheet.body), results = $(".results", sheet.body);
    const show = async () => {
      const text = input.value.trim().replace(/^@/, "");
      const people = sorted().filter((chat) => !chat.user.system).map((chat) => chat.user);
      if (text.length < 2) {
        results.innerHTML = `${savedRow('data-person="_saved"')}${people.length ? `<div class="list-title">${Boo.t("contacts.title")}</div>${people.map((user) => personRow(user)).join("")}` : `<p class="hint">${Boo.t("newChat.hint")}</p>`}`;
        return;
      }
      try {
        const { users } = await Boo.api(`/api/users?q=${encodeURIComponent(text)}`);
        if (input.value.trim().replace(/^@/, "") !== text) return;
        results.innerHTML = users.length ? users.map((user) => personRow(user)).join("") : `<div class="empty"><img src="${Boo.asset("stickers/think.webp")}" alt=""><b>${Boo.t("search.nobody")}</b><p>${Boo.t("search.nobody.text")}</p></div>`;
      } catch (error) { Boo.problem(error); }
    };
    input.addEventListener("input", Boo.debounce(show, 200));
    results.addEventListener("click", (event) => {
      const row = event.target.closest("[data-person]");
      if (row) { sheet.close(); Boo.openPerson(row.dataset.person); }
    });
    show();
    if (Boo.wide()) input.focus();
  };

  /** Pick one chat (used for forwarding and passing gifts on). */
  Boo.pickChat = ({ title, filter = () => true, saved = false, onPick }) => {
    const chats = sorted().filter((chat) => !chat.read_only && filter(chat)), offerSaved = saved && !chats.some((chat) => chat.saved);
    const sheet = Boo.sheet({
      label: title, className: "tall",
      html: `<h2 class="sheet-title">${escape(title)}</h2><label class="field search"><span>${Boo.icon("search")}</span><input type="search" placeholder="${Boo.t("search.placeholder")}" autocomplete="off"></label><div class="results"></div>`,
    });
    const input = $("input", sheet.body), results = $(".results", sheet.body);
    const show = () => {
      const text = input.value.trim().toLowerCase();
      const rows = chats.filter((chat) => `${Boo.personName(chat.user)} ${chat.username}`.toLowerCase().includes(text));
      results.innerHTML = (offerSaved && Boo.t("saved.title").toLowerCase().includes(text) ? savedRow('data-pick="saved"') : "") + rows.map((chat) => `<button type="button" class="chat-row compact" data-pick="${chat.id}">${Boo.avatar(chat.user, "", "dot")}<span class="chat-main"><span class="chat-line"><b class="chat-name">${escape(Boo.personName(chat.user))}</b>${Boo.badge(chat.user)}</span><span class="chat-line"><span class="chat-text">${chat.saved ? Boo.t("saved.text") : escape(Boo.seenText(chat.user))}</span></span></span></button>`).join("") || `<p class="hint">${Boo.t("search.nothing")}</p>`;
    };
    input.addEventListener("input", show);
    results.addEventListener("click", (event) => {
      const row = event.target.closest("[data-pick]");
      if (!row) return;
      sheet.close();
      if (row.dataset.pick !== "saved") { onPick(state.chats.get(Number(row.dataset.pick))); return; }
      Boo.post("/api/conversations/saved").then(({ conversation }) => { Boo.putChat(conversation); onPick(conversation); }).catch(Boo.problem);
    });
    show();
  };

  /* ---- contacts: everyone you have a chat with, most recently seen first ---- */
  Boo.renderContacts = () => {
    const people = sorted().filter((chat) => !chat.user.system).map((chat) => chat.user)
      .sort((a, b) => (b.online - a.online) || String(b.last_seen || "").localeCompare(String(a.last_seen || "")));
    const rows = people.map((user) => ({ key: `u${user.id}`, html: personRow(user, escape(Boo.seenText(user))) }));
    if (!rows.length) rows.push({ key: "empty", html: `<div class="empty"><img src="${Boo.asset("stickers/heart.webp")}" alt=""><b>${Boo.t("contacts.empty")}</b><p>${Boo.t("contacts.empty.text")}</p></div>` });
    Boo.reconcile($("#contact-list"), rows);
  };
  Boo.invite = async () => {
    const text = Boo.t("invite.text", { username: state.me.username }), url = Boo.linkTo(state.me.username);
    if (navigator.share) { try { await navigator.share({ title: "Boogram", text, url }); } catch { /* cancelled */ } } else Boo.copy(`${text} ${url}`);
  };

  Boo.setupChats = () => {
    const list = $("#chat-list"), input = $("#chat-search");
    list.addEventListener("click", (event) => {
      if (event.target.closest("[data-new-chat]")) { Boo.newChat(); return; }
      const row = event.target.closest(".chat-row");
      if (!row) return;
      if (row.dataset.person) { endSearch(); Boo.openPerson(row.dataset.person); return; }
      const messageId = Number(row.dataset.message) || null;
      Boo.openChat(Number(row.dataset.chat), messageId);
    });
    Boo.onHold(list, "[data-chat]", (row, x, y) => { if (!row.dataset.message) Boo.chatMenu(state.chats.get(Number(row.dataset.chat)), x, y); });
    $("#folders").addEventListener("click", (event) => {
      const tab = event.target.closest("[data-folder]");
      if (!tab) return;
      folder = tab.dataset.folder;
      for (const item of $$("[data-folder]")) { item.classList.toggle("active", item === tab); item.setAttribute("aria-selected", String(item === tab)); }
      Boo.renderChats();
    });
    input.addEventListener("focus", () => $("#view-chats").classList.add("searching"));
    input.addEventListener("input", () => { query = input.value.trim(); found = query.length < 2 ? { users: [], messages: [] } : null; Boo.renderChats(); search(); });
    $("#search-cancel").addEventListener("click", () => { endSearch(); input.blur(); });
    $("#new-chat").addEventListener("click", Boo.newChat);
    $("#contact-list").addEventListener("click", (event) => {
      const row = event.target.closest("[data-person]");
      if (row) Boo.openPerson(row.dataset.person);
    });
    $("#contact-actions [data-invite]").hidden = Boolean(Boo.config.local && !Boo.config.demo); // a link into this phone leads nowhere
    $("#contact-actions").addEventListener("click", (event) => {
      if (event.target.closest("[data-find]")) Boo.newChat();
      if (event.target.closest("[data-invite]")) Boo.invite();
      if (event.target.closest("[data-saved]")) Boo.openPerson("_saved");
    });
  };
})(window.Boo = window.Boo || {});
