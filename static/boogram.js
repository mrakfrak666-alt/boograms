(() => {
  const $ = (selector) => document.querySelector(selector);
  const shell = $("#app-shell");
  const authScreen = $("#auth-screen");
  const chatList = $("#chat-list");
  const messageScroll = $("#message-scroll");
  const messageInput = $("#message-input");
  const registrationUsername = $("#register-form [name=username]");
  const dialog = $("#new-chat-dialog");
  let csrfToken = "";
  let currentUser = null;
  let chats = [];
  let activeId = null;
  let activeMessages = [];
  let activeFilter = "all";
  let searchTerm = "";
  let toastTimer;
  let searchTimer;
  let socket;
  let sendingMessage = false;
  const pendingMessages = new Map();
  const pendingGifts = new Map();

  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[character]);

  function initialsFor(name) {
    return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
  }

  function initials(user) {
    return user.initials || initialsFor(user.name || user.display_name || "?");
  }

  function avatar(user, extra = "") {
    const color = user.color || "#508d81";
    return `<div class="avatar ${extra}" style="--avatar-bg:${escapeHtml(color)}">${escapeHtml(initials(user))}${user.online ? '<span class="online-dot"></span>' : ""}</div>`;
  }

  async function api(url, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    const headers = { ...(options.headers || {}) };
    if (options.body && typeof options.body !== "string") {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(options.body);
    }
    if (method !== "GET" && csrfToken) headers["X-CSRF-Token"] = csrfToken;
    const response = await fetch(url, { ...options, method, headers, credentials: "same-origin" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const language = document.documentElement.lang.toLowerCase().split("-")[0];
      throw new Error(language === "ru" ? data.error_ru || data.error : data.error || "Something went wrong. Please try again.");
    }
    return data;
  }

  function registrationUsernameError() {
    return document.documentElement.lang.toLowerCase().startsWith("ru")
      ? "Имя пользователя: 5–25 символов, первая — английская буква; далее только английские буквы, цифры и _ ."
      : "Username must be 5–25 characters, start with an English letter, and use only English letters, numbers, and _.";
  }

  function validateRegistrationUsername() {
    const valid = /^[A-Za-z][A-Za-z0-9_]{4,24}$/.test(registrationUsername.value);
    registrationUsername.setCustomValidity(registrationUsername.value && !valid ? registrationUsernameError() : "");
  }

  registrationUsername.addEventListener("input", validateRegistrationUsername);
  registrationUsername.addEventListener("invalid", () => {
    if (!registrationUsername.validity.valid) registrationUsername.setCustomValidity(registrationUsernameError());
  });

  function notify(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  function showAuth(mode = "login", error = "") {
    authScreen.hidden = false;
    shell.hidden = true;
    const registering = mode === "register";
    $("#login-form").hidden = registering;
    $("#register-form").hidden = !registering;
    $("#auth-title").textContent = registering ? "Make yourself at home." : "Your people, right here.";
    $("#auth-copy").textContent = registering
      ? "Create an account to start private conversations."
      : "Sign in to pick up where your conversations left off.";
    $("#auth-switch").innerHTML = registering
      ? 'Already on Boogram? <button class="text-button" id="show-login" type="button">Sign in</button>'
      : 'New to Boogram? <button class="text-button" id="show-register" type="button">Create an account</button>';
    $("#auth-error").textContent = error;
    $("#show-register")?.addEventListener("click", () => showAuth("register"));
    $("#show-login")?.addEventListener("click", () => showAuth("login"));
  }

  function formatTime(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const today = new Date();
    if (date.toDateString() === today.toDateString()) {
      return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }
    return date.toLocaleDateString([], { month: "short", day: "numeric" });
  }

  function dayLabel(value) {
    const date = new Date(value);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return "Today";
    if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
    return date.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  }

  function activeChat() {
    return chats.find((chat) => chat.id === activeId) || null;
  }

  function createIdempotencyKey() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  function updateComposerState() {
    const sendButton = $(".send-button");
    const hasConversation = Boolean(activeChat());
    messageInput.disabled = !hasConversation || sendingMessage;
    sendButton.disabled = !hasConversation || !socket?.connected || sendingMessage;
    sendButton.setAttribute("aria-busy", String(sendingMessage));
    sendButton.textContent = sendingMessage ? "…" : "➤";
    sendButton.title = sendingMessage ? "Sending message" : "Send message";
  }

  function appendMessage(message) {
    if (!activeChat() || Number(message.conversation_id) !== Number(activeId)) return;
    if (activeMessages.some((item) => String(item.id) === String(message.id))) return;
    activeMessages.push({
      ...message,
      from: Number(message.sender_id) === Number(currentUser.id) ? "me" : "them",
    });
    renderMessages();
  }

  function sendCurrentMessage() {
    if (sendingMessage) return;
    const text = messageInput.value.trim();
    if (!text || !activeChat()) return;
    if (!socket?.connected) { notify("Reconnecting before sending. Please try again."); return; }

    const pendingKey = `${activeId}\u0000${text}`;
    if (!pendingMessages.has(pendingKey)) {
      pendingMessages.set(pendingKey, { idempotencyKey: createIdempotencyKey() });
    }
    const request = {
      conversation_id: activeId,
      text,
      csrf_token: csrfToken,
      idempotency_key: pendingMessages.get(pendingKey).idempotencyKey,
    };
    sendingMessage = true;
    updateComposerState();

    socket.timeout(10000).emit("send_message", request, (error, result) => {
      sendingMessage = false;
      updateComposerState();
      if (error || !result?.ok) {
        notify(result?.error || "Message could not be confirmed. Retry safely using the same message.");
        return;
      }
      if (result.message) appendMessage(result.message);
      pendingMessages.delete(pendingKey);
      if (messageInput.value.trim() === text) {
        messageInput.value = "";
        messageInput.style.height = "auto";
      }
      messageInput.focus();
    });
  }

  function renderChats() {
    const filtered = chats.filter((chat) => activeFilter !== "unread" || chat.unread > 0)
      .filter((chat) => activeFilter !== "online" || chat.online)
      .filter((chat) => !searchTerm || `${chat.name} ${chat.username} ${chat.preview}`.toLowerCase().includes(searchTerm));
    $("#chat-count").textContent = filtered.length ? String(filtered.length) : "";
    chatList.innerHTML = filtered.length ? filtered.map((chat, index) => {
      const preview = chat.preview ? `${chat.last_sender_id === currentUser.id ? "You: " : ""}${chat.preview}` : "Start a conversation";
      return `<button class="chat-row ${chat.id === activeId ? "selected" : ""}" type="button" role="listitem" data-chat-id="${chat.id}" style="animation-delay:${index * 35}ms">${avatar(chat)}<span class="chat-copy"><span class="chat-heading"><span class="chat-name">${escapeHtml(chat.name)}</span><span class="chat-time">${escapeHtml(formatTime(chat.time))}</span></span><span class="chat-bottom"><span class="chat-preview">${escapeHtml(preview)}</span>${chat.unread ? `<span class="unread">${chat.unread}</span>` : ""}</span></span></button>`;
    }).join("") : `<p class="empty-list">${activeFilter === "unread" ? "You're all caught up." : activeFilter === "online" ? "Nobody is online right now." : "No conversations found.<br>Start one with the + button."}</p>`;
  }

  function renderDetails() {
    const chat = activeChat();
    if (!chat) {
      $("#details-inner").innerHTML = '<div class="details-head"><h2>Conversation info</h2></div><p class="details-section">Choose a conversation to see details.</p>';
      return;
    }
    $("#details-inner").innerHTML = `<div class="details-head"><h2>Conversation info</h2><button class="icon-button" id="details-close" type="button" title="Close details" aria-label="Close details">×</button></div><div class="details-person">${avatar(chat)}<h3>${escapeHtml(chat.name)}</h3><p>${chat.online ? "Online now" : "Offline"}</p><div class="details-actions"><div class="details-action"><button class="icon-button" type="button" aria-label="Mute chat">♩</button>Mute</div><div class="details-action"><button class="icon-button" type="button" aria-label="Search messages">⌕</button>Search</div><div class="details-action"><button class="icon-button" type="button" aria-label="More options">···</button>More</div></div></div><section class="details-section"><h4>Boogram username</h4><p>@${escapeHtml(chat.username)}</p></section><section class="details-section"><h4>Shared media</h4><div class="shared-link"><span>▧</span><span>No shared media yet</span></div></section><section class="details-section"><h4>Privacy</h4><p>Only participants can access this conversation in Boogram.</p></section>`;
    $("#details-close").addEventListener("click", () => shell.classList.remove("details-open"));
  }

  function renderMessages() {
    const chat = activeChat();
    $("#header-avatar").innerHTML = chat ? avatar(chat, "small") : "";
    $("#header-name").textContent = chat ? chat.name : "Your conversations";
    $("#header-state").innerHTML = chat
      ? chat.online ? '<span class="presence"></span><span>Online now</span>' : '<span>Offline</span>'
      : "<span>Start a private conversation</span>";
    messageInput.disabled = !chat;
    updateComposerState();
    if (!chat) {
      messageScroll.innerHTML = '<div class="empty-list">Choose a conversation or start a new one to say hello.</div>';
      renderDetails();
      return;
    }
    let previousDay = "";
    const content = activeMessages.map((message, index) => {
      const day = dayLabel(message.time);
      const separator = day === previousDay ? "" : `<div class="day-divider">${escapeHtml(day)}</div>`;
      previousDay = day;
      const outgoing = message.from === "me";
      const sender = outgoing
        ? `<div class="avatar" style="--avatar-bg:#d97762">${escapeHtml(currentUser.initials)}</div>`
        : avatar(chat);
      return `${separator}<article class="message ${outgoing ? "outgoing" : ""}" style="animation-delay:${Math.min(index * 25, 200)}ms">${sender}<div class="message-content"><div class="bubble">${escapeHtml(message.text)}</div><div class="message-meta"><time>${escapeHtml(formatTime(message.time))}</time>${outgoing ? '<span class="read-mark" aria-label="Sent">✓</span>' : ""}</div></div></article>`;
    }).join("");
    messageScroll.innerHTML = content || '<div class="empty-list">This is the beginning of your conversation.</div>';
    renderDetails();
    messageScroll.scrollTop = messageScroll.scrollHeight;
  }

  async function refreshConversations() {
    const data = await api("/api/conversations");
    chats = data.conversations;
    if (!chats.some((chat) => chat.id === activeId)) {
      activeId = chats[0]?.id || null;
      activeMessages = [];
      if (activeId) await loadMessages(activeId, false);
    }
    renderChats();
    renderMessages();
  }

  async function loadMessages(conversationId, refreshList = true) {
    const data = await api(`/api/conversations/${conversationId}/messages`);
    if (activeId !== conversationId) return;
    activeMessages = data.messages;
    if (socket?.connected) socket.emit("join_conversation", { conversation_id: conversationId });
    renderMessages();
    if (refreshList) {
      const list = await api("/api/conversations");
      chats = list.conversations;
      renderChats();
      renderMessages();
    }
  }

  async function selectChat(id, openOnMobile = true) {
    activeId = id;
    activeMessages = [];
    if (openOnMobile) shell.classList.add("mobile-chat-open");
    renderChats();
    renderMessages();
    try { await loadMessages(id); } catch (error) { notify(error.message); }
  }

  function connectSocket() {
    socket = window.io({ transports: ["websocket", "polling"] });
    socket.on("connect", () => {
      updateComposerState();
      if (activeId) socket.emit("join_conversation", { conversation_id: activeId });
      refreshConversations().catch((error) => notify(error.message));
    });
    socket.on("disconnect", updateComposerState);
    socket.on("connect_error", () => notify("Connection lost. Boogram is trying to reconnect."));
    socket.on("presence", ({ user_id: userId, online }) => {
      chats = chats.map((chat) => chat.user.id === userId ? { ...chat, online } : chat);
      renderChats();
      renderMessages();
    });
    socket.on("new_message", (message) => {
      const conversationId = Number(message.conversation_id);
      if (activeId === conversationId) {
        appendMessage(message);
        if (message.sender_id !== currentUser.id) loadMessages(conversationId).catch((error) => notify(error.message));
      }
      refreshConversations().catch((error) => notify(error.message));
    });
    socket.on("conversation_updated", () => refreshConversations().catch((error) => notify(error.message)));
    socket.on("gift_received", () => notify(document.documentElement.lang === "ru" ? "Вам отправили подарок! Откройте Boo и подарки." : "You received a gift! Open Boo & gifts."));
  }

  async function enterApp(authData) {
    currentUser = authData.user;
    csrfToken = authData.csrf_token;
    authScreen.hidden = true;
    shell.hidden = false;
    $("#profile-name").textContent = currentUser.display_name;
    $("#profile-handle").textContent = `@${currentUser.username}`;
    $("#profile-avatar").textContent = currentUser.initials;
    await refreshConversations();
    if (!socket) connectSocket();
  }

  async function authenticate(form, endpoint) {
    const fields = Object.fromEntries(new FormData(form).entries());
    $("#auth-error").textContent = "";
    try {
      if (endpoint === "/api/register") {
        const validation = await api("/api/username/check", { method: "POST", body: { username: fields.username } });
        if (!validation.valid) {
          const language = document.documentElement.lang.toLowerCase().split("-")[0];
          throw new Error(language === "ru" ? validation.error_ru || validation.error : validation.error);
        }
      }
      const data = await api(endpoint, { method: "POST", body: fields });
      await enterApp(data);
      form.reset();
    } catch (error) {
      $("#auth-error").textContent = error.message;
    }
  }

  async function createConversation(username) {
    try {
      const data = await api("/api/conversations", { method: "POST", body: { username } });
      dialog.close();
      $("#contact-name").value = "";
      $("#user-results").innerHTML = "";
      await refreshConversations();
      await selectChat(data.conversation.id);
      messageInput.focus();
    } catch (error) {
      $("#contact-hint").textContent = error.message;
    }
  }

  async function searchUsers(query) {
    const results = $("#user-results");
    if (query.trim().length < 2) { results.innerHTML = ""; return; }
    try {
      const data = await api(`/api/users?q=${encodeURIComponent(query.trim())}`);
      results.innerHTML = data.users.map((user) => `<button class="user-result" type="button" data-username="${escapeHtml(user.username)}">${avatar(user)}<span class="user-result-copy"><strong>${escapeHtml(user.display_name)}</strong><small>@${escapeHtml(user.username)} · ${user.online ? "online" : "offline"}</small></span></button>`).join("");
    } catch (error) { notify(error.message); }
  }

  chatList.addEventListener("click", (event) => {
    const row = event.target.closest("[data-chat-id]");
    if (row) selectChat(Number(row.dataset.chatId));
  });

  $(".filter-tabs").addEventListener("click", (event) => {
    const tab = event.target.closest("[data-filter]");
    if (!tab) return;
    activeFilter = tab.dataset.filter;
    const selected = $(".filter-tab.active");
    selected?.classList.remove("active");
    selected?.setAttribute("aria-selected", "false");
    tab.classList.add("active");
    tab.setAttribute("aria-selected", "true");
    renderChats();
  });

  $("#chat-search").addEventListener("input", (event) => {
    searchTerm = event.target.value.trim().toLowerCase();
    renderChats();
  });

  $("#composer-form").addEventListener("submit", (event) => {
    event.preventDefault();
    sendCurrentMessage();
  });

  messageInput.addEventListener("input", () => {
    messageInput.style.height = "auto";
    messageInput.style.height = `${Math.min(messageInput.scrollHeight, 120)}px`;
  });
  messageInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); $("#composer-form").requestSubmit(); }
  });
  $("#emoji-button").addEventListener("click", () => { messageInput.value += "☺"; messageInput.focus(); });
  $("#attach-button").addEventListener("click", () => notify("File attachments aren't available yet."));

  $("#new-chat-button").addEventListener("click", () => {
    $("#contact-hint").textContent = "Search existing members, or enter their exact username.";
    dialog.showModal();
    $("#contact-name").focus();
  });
  $("#close-dialog").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  $("#contact-name").addEventListener("input", (event) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => searchUsers(event.target.value), 180);
  });
  $("#user-results").addEventListener("click", (event) => {
    const result = event.target.closest("[data-username]");
    if (result) createConversation(result.dataset.username);
  });
  $("#new-chat-form").addEventListener("submit", (event) => {
    event.preventDefault();
    createConversation($("#contact-name").value.trim());
  });

  $("#details-toggle").addEventListener("click", () => shell.classList.toggle("details-open"));
  $("#back-button").addEventListener("click", () => shell.classList.remove("mobile-chat-open"));
  $("#search-in-chat").addEventListener("click", () => {
    const search = $("#chat-search");
    search.value = activeChat()?.name || "";
    searchTerm = search.value.toLowerCase();
    renderChats();
    shell.classList.remove("mobile-chat-open");
    search.focus();
  });

  $("#profile-menu").addEventListener("click", async () => {
    socket?.disconnect();
    sendingMessage = false;
    pendingMessages.clear();
    pendingGifts.clear();
    try { await api("/api/logout", { method: "POST" }); } catch (error) { notify(error.message); }
    socket = null;
    currentUser = null;
    chats = [];
    activeId = null;
    activeMessages = [];
    csrfToken = "";
    const session = await api("/api/me").catch(() => ({ csrf_token: "" }));
    csrfToken = session.csrf_token;
    showAuth("login");
  });

  const booDialog = $("#boo-dialog");
  const isRussian = () => document.documentElement.lang.toLowerCase().startsWith("ru");
  const booText = (en, ru) => isRussian() ? ru : en;
  let booData;

  async function loadBoo() {
    booData = await api("/api/boo");
    $("#boo-title").textContent = booText("Boo & gifts", "Boo и подарки");
    $("#boo-balance").textContent = `${booData.balance} Boo`;
    $("#boo-description").textContent = booData.payments_available
      ? booText("1 Boo = 1 UAH. Payment is processed by LiqPay.", "1 Boo = 1 грн. Оплату обрабатывает LiqPay.")
      : booText("Purchases are not configured yet.", "Покупка валюты пока не настроена.");
    $("#boo-amount-label").textContent = booText("Amount in Boo", "Количество Boo");
    $("#boo-checkout").textContent = booText("Buy Boo", "Купить Boo");
    $("#boo-checkout").disabled = !booData.payments_available;
    $("#boo-amount").disabled = !booData.payments_available;
    $("#gift-shop-title").textContent = booText("Gift shop", "Магазин подарков");
    $("#gift-hint").textContent = activeChat()
      ? booText(`Send a gift to ${activeChat().name}`, `Подарок для ${activeChat().name}`)
      : booText("Open a conversation to send a gift.", "Откройте чат, чтобы отправить подарок.");
    $("#gift-shop").innerHTML = Object.entries(booData.gifts).map(([id, gift]) =>
      `<div class="gift-row"><img src="/static/gifts/${escapeHtml(id)}.svg" alt=""><span class="gift-copy"><strong>${escapeHtml(isRussian() ? gift.name_ru : gift.name)}</strong><small>${gift.price} Boo</small></span><button class="gift-send" data-gift="${escapeHtml(id)}" type="button" ${!activeChat() ? "disabled" : ""}>${booText("Send", "Отправить")}</button></div>`
    ).join("");
    $("#gift-collection-title").textContent = booText("Your collection", "Ваша коллекция");
    $("#gift-collection").innerHTML = booData.received.length
      ? booData.received.map((gift) => {
        const info = booData.gifts[gift.gift_type];
        if (!info) return "";
        return `<div class="gift-row"><img src="/static/gifts/${escapeHtml(gift.gift_type)}.svg" alt=""><span class="gift-copy"><strong>${escapeHtml(isRussian() ? info.name_ru : info.name)}</strong><small>${booText("From", "От")} ${escapeHtml(gift.display_name)} (@${escapeHtml(gift.username)})</small></span></div>`;
      }).join("")
      : `<p class="boo-copy">${booText("No gifts yet.", "Пока нет подарков.")}</p>`;
    $("#boo-history-title").textContent = booText("Recent purchases", "Последние покупки");
    const statusLabels = {
      pending: booText("Awaiting payment", "Ожидает оплаты"),
      paid: booText("Credited", "Зачислено"),
      review: booText("Contact support", "Обратитесь в поддержку"),
    };
    $("#boo-history").innerHTML = booData.payments.length
      ? booData.payments.map((payment) => `<div class="gift-row"><span class="gift-copy"><strong>${payment.amount} Boo · ${escapeHtml(statusLabels[payment.status] || payment.status)}</strong><small>${escapeHtml(payment.id)} · ${escapeHtml(formatTime(payment.created_at))}</small></span></div>`).join("")
      : `<p class="boo-copy">${booText("No purchases yet.", "Покупок пока нет.")}</p>`;
  }

  $("#boo-button").addEventListener("click", async () => {
    try { await loadBoo(); booDialog.showModal(); } catch (error) { notify(error.message); }
  });
  $("#boo-close").addEventListener("click", () => booDialog.close());
  $("#boo-checkout-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("#boo-checkout");
    button.disabled = true;
    try {
      const checkout = await api("/api/boo/checkout", { method: "POST", body: { amount: Number($("#boo-amount").value) } });
      const form = document.createElement("form");
      form.method = "POST";
      form.action = checkout.checkout_url;
      for (const name of ["data", "signature"]) {
        const field = document.createElement("input");
        field.type = "hidden"; field.name = name; field.value = checkout[name]; form.appendChild(field);
      }
      document.body.appendChild(form);
      form.submit();
    } catch (error) {
      notify(error.message);
      button.disabled = false;
    }
  });
  $("#gift-shop").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-gift]");
    const chat = activeChat();
    if (!button || !chat) return;
    const key = `${chat.id}:${button.dataset.gift}`;
    if (!pendingGifts.has(key)) pendingGifts.set(key, createIdempotencyKey());
    button.disabled = true;
    try {
      await api(`/api/conversations/${chat.id}/gifts`, { method: "POST", body: {
        gift_type: button.dataset.gift, idempotency_key: pendingGifts.get(key),
      } });
      pendingGifts.delete(key);
      notify(booText("Gift sent!", "Подарок отправлен!"));
      await loadBoo();
    } catch (error) {
      notify(error.message);
      button.disabled = false;
    }
  });

  $("#login-form").addEventListener("submit", (event) => { event.preventDefault(); authenticate(event.currentTarget, "/api/login"); });
  $("#register-form").addEventListener("submit", (event) => { event.preventDefault(); return authenticate(event.currentTarget, "/api/register"); });

  api("/api/me").then((data) => {
    csrfToken = data.csrf_token;
    if (data.user) return enterApp(data);
    showAuth("login");
  }).catch((error) => showAuth("login", error.message));
})();