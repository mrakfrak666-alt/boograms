/* The open conversation: messages, composer, reactions, stickers, photos and voice. */
(function (Boo) {
  "use strict";
  const { $, $$, escape, element, state } = Boo;
  const REACTIONS = ["❤️", "👍", "🔥", "😂", "😮", "😢", "👎", "🎉"];
  const EMOJI = {
    smile: "😀 😃 😄 😁 😆 😅 😂 🤣 🥲 ☺️ 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🥸 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 ☹️ 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🫣 🤭 🫡 🤫 🤥 😶 😐 😑 😬 🫠 🙄 😯 😦 😧 😮 😲 🥱 😴 🤤 😪 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👿 👹 👺 🤡 💩 👻 💀 ☠️ 👽 👾 🤖 🎃 😺 😸 😹 😻 😼 😽 🙀 😿 😾",
    hand: "👋 🤚 🖐 ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 🖕 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🦾 👀 👁 🧠 🫀 👅 👄 👶 🧒 👦 👧 🧑 👱 👨 🧔 👩 🧓 👴 👵 🙅 🙆 💁 🙋 🙇 🤦 🤷 👮 🥷 🤴 👸 🎅 🧙 🧛 🧟 🧜 🧚 👼 💃 🕺 🏃 🚶 🧘 👫 👨‍👩‍👧",
    paw: "🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🐤 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🐛 🦋 🐌 🐞 🐜 🕷 🦂 🐢 🐍 🦎 🐙 🦑 🦀 🐡 🐠 🐟 🐬 🐳 🦈 🐊 🐅 🦓 🦍 🐘 🦒 🐎 🐑 🦙 🐐 🦌 🐕 🐈 🐓 🦜 🐇 🦝 🦔 🐾 🌵 🎄 🌲 🌴 🌱 🌿 ☘️ 🍀 🍁 🍂 🍄 🌾 💐 🌷 🌹 🌺 🌸 🌼 🌻 🌞 🌝 🌚 🌙 ⭐️ 🌟 ✨ ⚡️ 🔥 🌈 ☀️ ⛅️ ☁️ 🌧 ⛈ ❄️ ☃️ 💨 💧 🌊",
    food: "🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🍆 🥔 🥕 🌽 🌶 🥒 🥦 🧄 🧅 🥐 🍞 🥨 🧀 🥚 🍳 🥞 🧇 🥓 🥩 🍗 🌭 🍔 🍟 🍕 🥪 🌮 🌯 🥗 🍝 🍜 🍲 🍣 🥟 🍤 🍚 🍡 🍧 🍨 🍦 🥧 🧁 🍰 🎂 🍮 🍭 🍬 🍫 🍿 🍩 🍪 🍯 🥛 ☕️ 🍵 🧃 🥤 🧋 🍺 🍻 🥂 🍷 🥃 🍸 🍹 🍾",
    ball: "⚽️ 🏀 🏈 ⚾️ 🎾 🏐 🏉 🎱 🏓 🏸 🥅 ⛳️ 🎣 🥊 🥋 🛹 ⛸ 🎿 🏂 🏆 🥇 🥈 🥉 🏅 🎖 🎫 🎟 🎪 🎭 🎨 🎬 🎤 🎧 🎹 🥁 🎷 🎺 🎸 🎻 🎲 ♟ 🎯 🎳 🎮 🎰 🧩 🚗 🚕 🚌 🏎 🚓 🚑 🚒 🚜 🛵 🏍 🚲 ✈️ 🚀 🛸 🚁 ⛵️ 🚤 🚢 ⚓️ 🗺 🗽 🏰 🎡 🎢 ⛲️ 🏖 🏝 🌋 ⛰ 🏕 🏠 🏢 🏥 🏦 🏫 ⛪️ 🌃 🌆 🌉",
    bulb: "⌚️ 📱 💻 ⌨️ 🖥 🖨 🖱 💾 💿 📷 📹 🎥 📞 ☎️ 📺 📻 ⏰ ⌛️ 🔋 🔌 💡 🔦 🕯 💸 💵 💳 💎 ⚖️ 🔧 🔨 ⚙️ 🧲 💣 🔪 🛡 🚬 ⚰️ 🔮 💈 🔬 🔭 💊 💉 🧬 🧪 🌡 🧹 🧻 🚽 🛁 🧼 🔑 🚪 🛋 🛏 🧸 🖼 🛍 🎁 🎈 🎀 🎊 🎉 ✉️ 📦 📜 📄 📊 📅 📌 📍 📎 ✂️ 📝 ✏️ 🔍 🔒 🔓 📚 📖",
    heart: "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❤️‍🔥 ❤️‍🩹 💕 💞 💓 💗 💖 💘 💝 💟 ☮️ ✝️ ☪️ 🕉 ☯️ 🆘 ❌ ⭕️ 🛑 ⛔️ 🚫 💯 💢 ❗️ ❓ ‼️ ⁉️ ⚠️ ♻️ ✅ ❎ 🌐 💤 🆗 🆒 🆕 🆓 0️⃣ 1️⃣ 2️⃣ 3️⃣ ▶️ ⏸ ⏩ 🔀 🔁 🎵 🎶 ➕ ➖ ✔️ ☑️ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫️ ⚪️ 🏁 🏴‍☠️ 🇺🇦",
  };
  const ICON_OF = { recent: "history", smile: "smile", hand: "people", paw: "moon", food: "coin", ball: "dice", bulb: "sun", heart: "wear" };

  /* ---- text formatting: **bold** __italic__ ~~strike~~ `code` ||spoiler||, links, @names ---- */
  Boo.plain = (text) => String(text).replace(/\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\|\|(.+?)\|\||```([\s\S]+?)```|`(.+?)`/g, (all, ...groups) => groups.slice(0, 6).find((group) => group !== undefined) ?? all).replace(/\s+/g, " ");
  Boo.formatText = (text) => {
    const kept = [];
    const keep = (html) => `\u0001${kept.push(html) - 1}\u0002`;
    let html = escape(text)
      .replace(/```([\s\S]+?)```/g, (_, code) => keep(`<pre>${code.trim()}</pre>`))
      .replace(/`([^`\n]+)`/g, (_, code) => keep(`<code>${code}</code>`))
      .replace(/\b(https?:\/\/[^\s<\u0001]+|www\.[^\s<\u0001]+)/gi, (link) => {
        const tail = link.match(/(?:[.,!?;:)]|&quot;|&#39;|&gt;)+$/)?.[0] || "", clean = tail ? link.slice(0, -tail.length) : link;
        return keep(`<a href="${clean.startsWith("http") ? clean : `https://${clean}`}" target="_blank" rel="noopener noreferrer nofollow">${clean}</a>`) + tail;
      })
      .replace(/(^|[\s(])@([A-Za-z][A-Za-z0-9_]{2,24})\b/g, (_, before, name) => `${before}${keep(`<a href="#" data-mention="${name}">@${name}</a>`)}`)
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/__(.+?)__/g, "<em>$1</em>").replace(/~~(.+?)~~/g, "<s>$1</s>")
      .replace(/\|\|(.+?)\|\|/g, '<span class="spoiler" data-spoiler>$1</span>');
    for (let depth = 0; depth < 3; depth += 1) html = html.replace(/\u0001(\d+)\u0002/g, (_, index) => kept[index]);
    return html;
  };
  const onlyEmoji = (text) => {
    if (text.length > 40 || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(text)) return 0;
    if (/[^\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0f\s]/u.test(text)) return 0;
    const count = window.Intl?.Segmenter ? [...new Intl.Segmenter().segment(text.replace(/\s/g, ""))].length : [...text.replace(/[\s\u200d\ufe0f]/g, "")].length;
    return count <= 3 ? count : 0;
  };

  /* ---- one message ---- */
  const TAIL = '<svg class="tail" viewBox="0 0 14 17" aria-hidden="true"><path d="M6 0c0 7.500 2.300 12.700 7.500 15.500.800.500.600 1.500-.300 1.500H0V0Z"/></svg>';
  const chat = () => state.chats.get(state.chatId);
  const store = (id = state.chatId) => {
    if (!state.messages.has(id)) state.messages.set(id, { list: [], more: false, loaded: false });
    return state.messages.get(id);
  };
  /** The newest messages of a chat. Anything that arrives live while the answer is on its way may be missing in it, so it is kept aside and added. */
  async function fetchNewest(id, query = "") {
    const cached = store(id), late = cached.late ||= new Map();
    cached.loading = (cached.loading || 0) + 1;
    try {
      const data = await Boo.api(`/api/conversations/${id}/messages${query}`), known = new Set(data.messages.map((message) => message.id));
      const list = [...data.messages, ...[...late.values()].filter((message) => !known.has(message.id))], keys = new Set(list.map((message) => message.key).filter(Boolean));
      return { more: data.more, list: [...list, ...cached.list.filter((message) => (message.pending || message.failed) && !keys.has(message.key))] };
    } finally { cached.loading -= 1; if (!cached.loading) cached.late = null; }
  }
  /** Server order; messages that are still on their way stay at the end. */
  const inOrder = (list) => list.sort((a, b) => (typeof a.id === "number" ? 0 : 1) - (typeof b.id === "number" ? 0 : 1) || (typeof a.id === "number" ? a.id - b.id : 0));
  const author = (senderId) => (senderId === state.me.id ? state.me : chat()?.user);
  const wavePath = (wave) => (wave?.length ? wave : [4, 8, 14, 9, 18, 24, 12, 20, 28, 16, 9, 14, 22, 11, 6]).map((value, index) => { const h = 3 + value * 0.62; return `M${index * 3 + 1.5} ${(23 - h) / 2 + 0.5}v${h.toFixed(1)}`; }).join("");
  const mediaSource = (message) => (message.local ? message.local.url : Boo.mediaUrl(`/media/${message.meta.media}`));

  function giftCard(message) {
    const gift = message.gift;
    if (!gift) return `<div class="gift-card gone">${Boo.icon("gift")}<p>${Boo.t("gift.lost")}</p></div>`;
    const mine = message.from === "me", moved = message.meta.action === "transfer", unique = Boolean(gift.model), gone = gift.status !== "active";
    const from = mine ? Boo.t(moved ? "giftCard.youPassed" : "giftCard.youSent") : gift.anonymous ? Boo.t("giftCard.anonymous") : Boo.t(moved ? "giftCard.passed" : "giftCard.from", { name: author(message.sender_id)?.display_name || "" });
    const button = gone ? Boo.t(`giftCard.${gift.status}`) : gift.mine && !unique ? Boo.t(gift.prepaid ? "giftCard.upgradeFree" : "giftCard.open") : Boo.t("giftCard.open");
    const details = unique ? `<dl><dt>${Boo.t("attribute.model")}</dt><dd>${escape(Boo.modelName(gift.type, gift.model))}</dd><dt>${Boo.t("attribute.backdrop")}</dt><dd>${escape(Boo.backdropName(gift.backdrop))}</dd><dt>${Boo.t("attribute.symbol")}</dt><dd>${escape(Boo.symbolName(gift.symbol))}</dd></dl>` : "";
    return `<button type="button" class="gift-card ${unique ? "unique" : ""} ${gone ? "used" : ""}" data-gift="${gift.id}" style="${unique ? Boo.backdropStyle(gift.backdrop, gift.symbol) : ""}"><img src="${Boo.giftImage(gift.type, gift.model)}" alt="" draggable="false">${gift.level ? `<span class="level-chip" style="--l:${Boo.levelColor(gift.level)}">+${gift.level}</span>` : ""}<span class="gift-card-from">${escape(from)}</span><b>${escape(Boo.giftTitle(gift))}</b>${gift.note ? `<span class="gift-card-note">${escape(gift.note)}</span>` : ""}${details}<span class="gift-card-button">${button}</span></button>`;
  }

  const CARDS = ["gift", "boo", "name", "market"]; // stand in the middle of the chat, cannot be forwarded or edited
  const isCard = (message) => CARDS.includes(message.kind);
  function messageHtml(message, first, last) {
    const mine = message.from === "me", kind = message.kind;
    if (isCard(message)) return `<div class="row service" data-id="${message.id}">${kind === "gift" ? giftCard(message) : Boo.dealCard({ ...message, author: author(message.sender_id)?.display_name })}<span class="service-time">${Boo.clock(message.time)}</span></div>`;
    const big = kind === "text" && !message.reply_to && !message.meta.fwd ? onlyEmoji(message.text) : 0, bare = kind === "sticker" || big > 0;
    const meta = `<span class="meta">${message.edited ? `<em>${Boo.t("edited")}</em>` : ""}${Boo.clock(message.time)}${mine ? Boo.ticks(message) : ""}</span>`;
    const reply = message.reply_to ? (message.reply
      ? `<button type="button" class="quote tone-${(author(message.reply.sender_id)?.color ?? 0) % 7}" data-jump="${message.reply.id}"><b>${escape(author(message.reply.sender_id)?.display_name || "")}</b><span>${escape(Object.values(Boo.preview(message.reply)).join(" ").trim())}</span></button>`
      : `<div class="quote"><span>${Boo.t("reply.deleted")}</span></div>`) : "";
    const forwarded = message.meta.fwd ? `<div class="forwarded">${Boo.t("forwarded", { name: `<b>${escape(message.meta.fwd)}</b>` })}</div>` : "";
    const reactions = message.reactions.length ? `<div class="reactions">${Object.entries(message.reactions.reduce((groups, item) => ({ ...groups, [item.emoji]: [...(groups[item.emoji] || []), item.user_id] }), {})).map(([emoji, people]) => `<button type="button" class="reaction ${people.includes(state.me.id) ? "mine" : ""}" data-react="${escape(emoji)}"><span>${escape(emoji)}</span>${people.map((id) => Boo.avatar(author(id) || state.me, "tiny")).join("")}</button>`).join("")}</div>` : "";
    let body = "";
    if (kind === "sticker") body = `<img class="sticker" src="${Boo.asset(`stickers/${message.meta.sticker}.webp`)}" alt="${Boo.STICKER_EMOJI[message.meta.sticker] || ""}" draggable="false">${meta}`;
    else if (big) body = `<span class="big-emoji n${big}">${escape(message.text)}</span>${meta}`;
    else if (kind === "photo") {
      const ratio = Boo.clamp(message.meta.w / message.meta.h, 0.56, 1.9);
      body = `<button type="button" class="photo" data-photo style="aspect-ratio:${ratio.toFixed(3)}"><img src="${escape(mediaSource(message))}" alt="${Boo.t("preview.photo")}" loading="lazy" draggable="false">${message.pending ? '<i class="spinner"></i>' : ""}</button>${message.text ? `<div class="text">${Boo.formatText(message.text)}<i class="pad"></i></div>` : ""}${meta}`;
    } else if (kind === "voice") {
      const bars = `<path d="${wavePath(message.meta.wave)}"/>`, width = (message.meta.wave?.length || 15) * 3;
      body = `<div class="voice" data-voice="${message.id}"><button type="button" class="play" aria-label="${Boo.t("voice.play")}">${Boo.icon("play", "a")}${Boo.icon("pause", "b")}</button><span class="wave" data-seek><svg viewBox="0 0 ${width} 24" preserveAspectRatio="none">${bars}</svg><svg class="played" viewBox="0 0 ${width} 24" preserveAspectRatio="none">${bars}</svg></span><small>${Boo.duration(message.meta.duration || 0)}</small></div>${meta}`;
    } else body = `<div class="text">${Boo.formatText(message.text)}<i class="pad"></i></div>${meta}`;
    const photoOnly = kind === "photo" && !message.text;
    return `<div class="row ${mine ? "out" : "in"} ${first ? "first" : ""} ${last ? "last" : ""}" data-id="${message.id}"><span class="swipe-icon">${Boo.icon("reply")}</span><div class="bubble ${bare ? "bare" : ""} ${kind === "photo" ? "with-photo" : ""} ${photoOnly ? "photo-only" : ""} ${reactions ? "has-reactions" : ""} ${message.edited ? "edited" : ""}">${forwarded}${reply}${body}${reactions}${last && !bare ? TAIL : ""}</div>${message.failed ? `<button type="button" class="retry" data-retry aria-label="${Boo.t("retry")}">!</button>` : ""}</div>`;
  }

  /* ---- drawing the conversation ---- */
  let wallpaper, scroller, log, unreadFrom = null, newBelow = 0, loadingOlder = false, reply = null, editing = null;
  const nearBottom = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 130;
  const toBottom = (smooth) => scroller.scrollTo({ top: scroller.scrollHeight, behavior: smooth && !Boo.calm() ? "smooth" : "auto" });

  Boo.renderMessages = ({ stick, live } = {}) => {
    if (!state.chatId) return;
    const { list, loaded, more } = store(), items = [], follow = stick ?? nearBottom();
    let day = "", previous = null;
    if (more) items.push({ key: "older", html: '<div class="older"><i class="spinner"></i></div>' });
    list.forEach((message, index) => {
      const own = new Date(message.time).toDateString(), next = list[index + 1];
      if (own !== day) { items.push({ key: `d${own}`, html: `<div class="day"><span>${Boo.dayName(message.time)}</span></div>` }); day = own; previous = null; }
      if (message.id === unreadFrom) { items.push({ key: "unread", html: `<div class="unread-line"><span>${Boo.t("chat.unread")}</span></div>` }); previous = null; }
      const joins = (a, b) => a && b && !isCard(a) && !isCard(b) && a.sender_id === b.sender_id && Math.abs(new Date(b.time) - new Date(a.time)) < 600000 && new Date(a.time).toDateString() === new Date(b.time).toDateString();
      items.push({ key: message.key || `m${message.id}`, html: messageHtml(message, !joins(previous, message), !(joins(message, next) && next.id !== unreadFrom)) });
      previous = message;
    });
    if (loaded && !list.length) {
      const current = chat();
      items.push({ key: "hello", html: current.saved
        ? `<div class="hello"><img src="${Boo.asset("stickers/heart.webp")}" alt=""><b>${Boo.t("saved.title")}</b><p>${Boo.t("saved.empty")}</p></div>`
        : `<button type="button" class="hello" data-hello><b>${Boo.t("chat.empty")}</b><p>${Boo.t("chat.empty.text")}</p><img src="${Boo.asset("stickers/hi.webp")}" alt=""></button>` });
    }
    const fresh = Boo.reconcile(log, items);
    if (live) for (const node of fresh) if (node.classList.contains("row")) node.classList.add("pop");
    if (follow) toBottom(live);
    updateDown();
    syncVoice();
    Boo.keepChat(state.chatId);
  };
  function updateDown() {
    const button = $("#to-bottom"), show = !nearBottom();
    button.classList.toggle("shown", show);
    if (!show) newBelow = 0;
    $("span", button).textContent = newBelow || "";
  }

  Boo.renderChatHeader = () => {
    const current = chat();
    if (!current) return;
    const status = Boo.typingText(current.id) || (!state.connected ? `<span class="waiting">${Boo.waitingText()}</span>` : current.saved ? Boo.t("saved.text") : escape(Boo.seenText(current.user)));
    $("#chat-title").innerHTML = `<span class="title-line"><b>${escape(Boo.personName(current.user))}</b>${Boo.badge(current.user)}</span><small class="${current.online && !state.typing.get(current.id) && state.connected ? "on" : ""}">${status}</small>`;
    $("#chat-avatar").innerHTML = Boo.avatar(current.user, "head");
    const others = [...state.chats.values()].filter((item) => item.id !== current.id && item.unread && !item.muted).length;
    $("#back-count").textContent = others || "";
    $("#composer").hidden = current.read_only;
    $("#read-only").hidden = !current.read_only;
    $("#read-only").innerHTML = `${Boo.icon(current.muted ? "bell" : "mute")}${Boo.t(current.muted ? "menu.unmute" : "menu.mute")}`;
    renderPinned();
  };
  function renderPinned() {
    const current = chat(), bar = $("#pinned-bar"), message = current?.pinned_message && store().list.find((item) => item.id === current.pinned_message);
    bar.hidden = !current?.pinned_message;
    if (bar.hidden) return;
    $("span", bar).innerHTML = `<b>${Boo.t("pinned.title")}</b><em>${escape(message ? Object.values(Boo.preview(message)).join(" ").trim() : Boo.t("pinned.open"))}</em>`;
  }

  /* ---- opening, closing, loading ---- */
  /** Without a network the title already says so; there is no need to repeat it at every step. */
  const readLater = new Map();
  Boo.on("connected", () => { for (const [id, last] of readLater) state.socket?.emit("mark_read", { conversation_id: id, up_to: last }); readLater.clear(); });
  const quietly = (error) => { if (error.code !== "network" || state.connected) Boo.problem(error); };
  Boo.openChat = async (id, messageId = null) => {
    const current = state.chats.get(id);
    if (!current) return;
    if (state.chatId === id && !messageId) { Boo.showStage("chat"); return; }
    if (state.chatId !== id) {
      if (state.chatId) leave();
      state.chatId = id;
      reply = null; editing = null; newBelow = 0; unreadFrom = null;
      log.booNodes = null; log.innerHTML = "";
      $("#message-input").value = state.drafts.get(id) || "";
      $("#chat-search-bar").hidden = true;
      closePanel(); renderBar(); grow();
      if (!Boo.wide() && !Boo.releaseChat) Boo.releaseChat = Boo.pushLayer(() => { Boo.releaseChat = null; Boo.closeChat(); });
    }
    $(".banner")?.remove();
    Boo.showStage("chat");
    Boo.renderChatHeader(); Boo.renderChats();
    const cached = store(id), unread = current.unread;
    if (cached.loaded) Boo.renderMessages({ stick: true });
    else {
      log.innerHTML = '<div class="older"><i class="spinner"></i></div>';
      const kept = await Boo.keptChat(id); // what this phone already has is shown at once
      if (state.chatId !== id) return;
      if (kept && !cached.loaded) { Object.assign(cached, { more: kept.more, list: inOrder([...kept.list, ...cached.list.filter((message) => typeof message.id !== "number")]) }); log.innerHTML = ""; Boo.renderMessages({ stick: true }); }
    }
    try {
      const data = await fetchNewest(id, messageId ? `?around=${messageId}` : "");
      if (state.chatId !== id) return;
      Object.assign(cached, data, { loaded: true });
      const incoming = cached.list.filter((message) => message.from === "them");
      unreadFrom = unread > 0 ? incoming[Math.max(0, incoming.length - unread)]?.id ?? null : null;
      current.unread = 0;
      if (log.firstChild?.classList?.contains("older")) log.innerHTML = "";
      Boo.renderMessages({ stick: !messageId && !(unreadFrom && unread > 6) });
      Boo.renderChats(); Boo.renderChatHeader();
      if (messageId) jump(messageId);
      else if (unreadFrom && unread > 6) $(".unread-line", log)?.scrollIntoView({ block: "center" });
    } catch (error) {
      quietly(error);
      const last = cached.list.filter((message) => typeof message.id === "number").pop();
      if (state.chatId === id && error.code === "network" && last && current.unread) { current.unread = 0; readLater.set(id, last.id); Boo.renderChats(); } // the others will learn about it later
      if (state.chatId === id && log.firstChild?.classList?.contains("older") && !cached.list.length) log.innerHTML = `<div class="hello"><img src="${Boo.asset("stickers/sleep.webp")}" alt=""><b>${Boo.t("chat.notKept")}</b><p>${Boo.t("chat.notKept.text")}</p></div>`;
    }
    if (Boo.wide()) $("#message-input").focus({ preventScroll: true });
  };
  function leave() {
    const text = $("#message-input").value.trim(), id = state.chatId;
    if (text && !editing) state.drafts.set(id, text); else state.drafts.delete(id);
    keepDrafts();
    stopRecording(true);
    typingSent = 0;
  }
  Boo.closeChat = () => {
    if (!state.chatId) return;
    leave();
    state.chatId = null;
    if (Boo.releaseChat) { const release = Boo.releaseChat; Boo.releaseChat = null; release(); }
    $("#message-input").blur();
    closePanel();
    Boo.closeInfo?.();
    Boo.showStage(null);
    Boo.renderChats();
  };
  /** After a lost connection: fetch what was missed in the open chat, forget other cached chats. */
  Boo.reloadChat = async () => {
    for (const [id, data] of state.messages) if (id !== state.chatId) data.loaded = false;
    const id = state.chatId;
    if (!id) return;
    const data = await fetchNewest(id);
    if (state.chatId !== id) return;
    Object.assign(store(id), data, { loaded: true });
    const current = state.chats.get(id);
    if (current) current.unread = 0;
    Boo.renderMessages(); Boo.renderChatHeader(); Boo.renderChats();
  };
  async function loadOlder() {
    const id = state.chatId, data = store();
    if (loadingOlder || !data.more || !data.list.length) return;
    loadingOlder = true;
    try {
      const page = await Boo.api(`/api/conversations/${id}/messages?before=${data.list.find((message) => typeof message.id === "number").id}`);
      if (state.chatId !== id) return;
      const height = scroller.scrollHeight, top = scroller.scrollTop;
      data.list = [...page.messages, ...data.list]; data.more = page.more;
      Boo.renderMessages({ stick: false });
      scroller.scrollTop = top + scroller.scrollHeight - height;
    } catch (error) { quietly(error); } finally { loadingOlder = false; }
  }
  async function jump(messageId) {
    let node = $(`[data-id="${messageId}"]`, log);
    if (!node) {
      const id = state.chatId, data = await Boo.api(`/api/conversations/${id}/messages?around=${messageId}`).catch(() => null);
      if (!data || state.chatId !== id) return;
      Object.assign(store(id), { list: data.messages, more: data.more });
      Boo.renderMessages({ stick: false });
      node = $(`[data-id="${messageId}"]`, log);
    }
    if (!node) { Boo.toast(Boo.t("reply.deleted")); return; }
    node.scrollIntoView({ block: "center", behavior: Boo.calm() ? "auto" : "smooth" });
    node.classList.add("flash");
    setTimeout(() => node.classList.remove("flash"), 1500);
  }

  /* ---- changes that arrive from the server ---- */
  Boo.takeMessage = (message) => {
    const id = message.conversation_id, data = state.messages.get(id), current = state.chats.get(id);
    data?.late?.set(message.id, message);
    if (data?.loaded) {
      const local = message.key && data.list.findIndex((item) => item.key === message.key);
      if (local >= 0 && message.key) data.list[local] = { ...message, local: data.list[local].local };
      else if (!data.list.some((item) => item.id === message.id)) data.list.push(message);
      inOrder(data.list);
    }
    if (!current) { Boo.refreshChats().catch(Boo.problem); return; }
    current.last = message; current.time = message.time;
    const visible = state.chatId === id && !document.hidden, mine = message.from === "me";
    if (!mine) {
      state.typing.delete(id);
      if (visible) state.socket?.emit("mark_read", { conversation_id: id, up_to: message.id }); else current.unread += 1;
      if (!current.muted && !visible) {
        Boo.sound.message();
        const { label, text } = Boo.preview(message);
        if (state.chatId !== id && !document.hidden) Boo.banner({ user: current.user, title: Boo.personName(current.user), text: `${label} ${text}`.trim(), onOpen: () => Boo.openChat(id) });
        else if (document.hidden && window.Notification?.permission === "granted") {
          const note = new Notification(Boo.personName(current.user), { body: `${label} ${text}`.trim(), icon: Boo.asset("icons/icon-192.png"), tag: `chat-${id}` });
          note.onclick = () => { window.focus(); Boo.openChat(id); note.close(); };
        }
      }
    }
    if (state.chatId === id) {
      const near = nearBottom();
      if (!near && !mine) newBelow += 1;
      Boo.renderMessages({ stick: near || mine, live: true });
      Boo.renderChatHeader();
    }
    Boo.renderChats();
  };
  Boo.updateMessage = (message) => {
    const data = state.messages.get(message.conversation_id), index = data ? data.list.findIndex((item) => item.id === message.id) : -1;
    if (index >= 0) { data.list[index] = { ...message, key: data.list[index].key, local: data.list[index].local }; if (state.chatId === message.conversation_id) Boo.renderMessages(); }
    const current = state.chats.get(message.conversation_id);
    if (current?.last?.id === message.id) { current.last = message; Boo.renderChats(); }
  };
  /** A gift shown in a chat was upgraded, sold or passed on. Waits until open sheets close, so the card never gives the result away. */
  const redrawn = new Map();
  let redrawing = 0;
  Boo.giftUpdated = ({ gift }) => { redrawn.set(gift.id, gift); redrawCards(); };
  function redrawCards() {
    clearTimeout(redrawing);
    if ($(".layer")) { redrawing = setTimeout(redrawCards, 250); return; }
    for (const [id, data] of state.messages) {
      const cards = data.list.filter((message) => redrawn.has(message.meta?.gift));
      for (const message of cards) message.gift = redrawn.get(message.meta.gift);
      if (cards.length && id === state.chatId) Boo.renderMessages();
    }
    redrawn.clear();
  }
  Boo.removeMessage = ({ conversation_id: id, id: messageId }) => {
    const data = state.messages.get(id), current = state.chats.get(id);
    if (data) {
      data.late?.delete(messageId);
      data.list = data.list.filter((message) => message.id !== messageId).map((message) => (message.reply_to === messageId ? { ...message, reply: null } : message));
      if (state.chatId === id) Boo.renderMessages();
    }
    if (current?.pinned_message === messageId) current.pinned_message = null;
    if (current?.last?.id === messageId) Boo.refreshChats().catch(() => {});
    if (state.chatId === id) Boo.renderChatHeader();
  };
  Boo.markRead = ({ conversation_id: id, reader_id: reader, up_to: upTo }) => {
    const data = state.messages.get(id), current = state.chats.get(id), mine = reader === state.me.id;
    if (!mine) {
      if (data) for (const message of data.list) if (message.from === "me" && message.id <= upTo) message.read = true;
      if (current?.last && current.last.sender_id === state.me.id && current.last.id <= upTo) current.last.read = true;
      if (state.chatId === id) Boo.renderMessages();
    } else if (current && current.last && current.last.id <= upTo) current.unread = 0;
    Boo.renderChats();
  };
  const typingTimers = new Map();
  Boo.showTyping = ({ conversation_id: id, action }) => {
    clearTimeout(typingTimers.get(id));
    if (action === "stop") state.typing.delete(id); else {
      state.typing.set(id, action);
      typingTimers.set(id, setTimeout(() => { state.typing.delete(id); refresh(); }, 5500));
    }
    const refresh = () => { Boo.renderChats(); if (state.chatId === id) Boo.renderChatHeader(); };
    refresh();
  };

  /* ---- sending. A message appears at once with a clock and is retried with the same key until the server confirms it. ---- */
  const outbox = [];
  let sending = false;
  const keepOutbox = () => { if (!Boo.config.local) Boo.store.set("outbox", outbox.map(({ local, ...message }) => message)); };
  const keepDrafts = () => { if (!Boo.config.local) Boo.store.set("drafts", [...state.drafts]); };
  /** Messages that were still waiting when the app was closed. */
  Boo.restoreOutbox = async () => {
    if (Boo.config.local) return;
    for (const [id, text] of await Boo.store.get("drafts") || []) if (state.chats.has(id)) state.drafts.set(id, text);
    const kept = (await Boo.store.get("outbox") || []).filter((message) => message.sender_id === state.me.id && state.chats.has(message.conversation_id) && !outbox.some((item) => item.key === message.key));
    for (const message of kept) {
      if (message.file) message.local = { url: URL.createObjectURL(message.file.blob) };
      outbox.push(message); store(message.conversation_id).list.push(message);
      const current = state.chats.get(message.conversation_id);
      if (!current.last || message.time >= current.last.time) { current.last = message; current.time = message.time; }
    }
    if (kept.length || state.drafts.size) Boo.renderChats();
  };
  /** `file`: a photo or a voice message, { blob, kind }, that is uploaded right before sending. */
  function enqueue(message, file) {
    const id = state.chatId, key = Boo.key();
    const local = {
      id: `local-${key}`, key, conversation_id: id, sender_id: state.me.id, from: "me", kind: "text", text: "", time: new Date().toISOString(), edited: false, read: false,
      pending: true, ...(file ? { file } : {}), reply_to: reply?.id || null, reply: reply ? { id: reply.id, sender_id: reply.sender_id, kind: reply.kind, text: reply.text, meta: reply.meta } : null, reactions: [], meta: {}, gift: null, ...message,
    };
    store(id).list.push(local);
    outbox.push(local); keepOutbox();
    reply = null; renderBar();
    wallpaper.step(); Boo.sound.sent();
    unreadFrom = null;
    Boo.renderMessages({ stick: true, live: true });
    const current = state.chats.get(id);
    current.last = local; current.time = local.time;
    Boo.renderChats();
    Boo.flush();
  }
  Boo.flush = async () => {
    if (sending || !state.connected || !state.csrf) return;
    sending = true;
    while (outbox.length && state.connected) {
      const local = outbox[0];
      try {
        if (local.file && !local.meta.media) { local.meta.media = (await Boo.upload(local.file.blob, local.file.kind, local.conversation_id)).id; keepOutbox(); }
        const answer = await new Promise((resolve, reject) => {
          state.socket.timeout(12000).emit("send_message", {
            conversation_id: local.conversation_id, kind: local.kind, text: local.text, meta: local.meta, reply_to: local.reply_to, csrf_token: state.csrf, idempotency_key: local.key,
          }, (error, result) => (error ? reject(Object.assign(new Error("timeout"), { code: "network" })) : resolve(result)));
        });
        if (!answer?.ok) throw Object.assign(new Error(Boo.errorText(answer || {})), { code: answer ? answer.code : "network" });
        outbox.shift(); keepOutbox();
        settle(local, answer.message);
      } catch (error) {
        if (error.code === "network") { await Boo.wait(1500); if (!state.connected) break; continue; }
        outbox.shift(); keepOutbox();
        local.pending = false; local.failed = true;
        Boo.problem(error);
        if (state.chatId === local.conversation_id) Boo.renderMessages();
        Boo.renderChats();
      }
    }
    sending = false;
  };
  function settle(local, message) {
    const data = store(local.conversation_id), index = data.list.findIndex((item) => item.key === local.key);
    if (index >= 0) data.list[index] = { ...message, read: message.read || data.list[index].read, key: local.key, local: local.local };
    inOrder(data.list);
    const current = state.chats.get(local.conversation_id);
    if (current?.last?.key === local.key || current?.last?.id === message.id) current.last = message;
    if (state.chatId === local.conversation_id) Boo.renderMessages();
    Boo.renderChats();
  }

  /* ---- composer ---- */
  const input = () => $("#message-input");
  let typingSent = 0;
  function grow() {
    const field = input();
    field.style.height = "44px";
    field.style.height = `${Boo.clamp(field.scrollHeight, 44, 150)}px`;
    $("#composer").classList.toggle("filled", Boolean(field.value.trim()) || Boolean(editing));
  }
  function announce(action) {
    if (chat()?.saved || Date.now() - typingSent < 3000) return;
    typingSent = Date.now();
    state.socket?.emit("typing", { conversation_id: state.chatId, action });
  }
  function submit() {
    const field = input(), text = field.value.trim();
    if (editing) {
      const target = editing;
      if (!text && target.kind === "text") return;
      editing = null; field.value = state.drafts.get(state.chatId) || ""; renderBar(); grow();
      if (text !== target.text) Boo.api(`/api/messages/${target.id}`, { method: "PATCH", body: { text } }).catch(Boo.problem);
      return;
    }
    if (!text) return;
    field.value = ""; state.drafts.delete(state.chatId); keepDrafts(); grow();
    for (let at = 0; at < text.length; at += 2000) enqueue({ text: text.slice(at, at + 2000) });
    typingSent = 0;
    field.focus({ preventScroll: true });
  }
  function renderBar() {
    const bar = $("#reply-bar"), target = editing || reply;
    bar.hidden = !target;
    if (!target) return;
    const who = editing ? Boo.t("edit.title") : Boo.t("reply.to", { name: author(target.sender_id)?.display_name || "" });
    $(".bar-icon", bar).innerHTML = Boo.icon(editing ? "edit" : "reply");
    $(".bar-text", bar).innerHTML = `<b>${escape(who)}</b><em>${escape(Object.values(Boo.preview(target)).join(" ").trim())}</em>`;
  }
  const startReply = (message) => { if (typeof message.id !== "number") return; editing = null; reply = message; renderBar(); input().focus({ preventScroll: true }); };
  const startEdit = (message) => { reply = null; editing = message; input().value = message.text; renderBar(); grow(); input().focus({ preventScroll: true }); };

  /* ---- emoji and stickers ---- */
  function closePanel() { $("#emoji-panel").hidden = true; $("#emoji-button").innerHTML = Boo.icon("smile"); }
  function togglePanel() {
    const panel = $("#emoji-panel"), button = $("#emoji-button");
    if (!panel.hidden) { closePanel(); input().focus({ preventScroll: true }); return; }
    input().blur();
    if (!panel.firstChild) drawPanel(Boo.prefs.get("panel", "stickers"));
    panel.hidden = false;
    button.innerHTML = Boo.icon("keyboard");
    if (nearBottom()) requestAnimationFrame(() => toBottom());
  }
  function drawPanel(part) {
    const panel = $("#emoji-panel"), recent = Boo.prefs.get("emoji", []);
    Boo.prefs.set("panel", part);
    panel.innerHTML = `<div class="panel-tabs"><button type="button" data-part="emoji" class="${part === "emoji" ? "active" : ""}">${Boo.t("panel.emoji")}</button><button type="button" data-part="stickers" class="${part === "stickers" ? "active" : ""}">${Boo.t("panel.stickers")}</button></div>${part === "stickers"
      ? `<div class="panel-body stickers"><p class="panel-title">${Boo.t("panel.pack")}</p>${state.catalog.stickers.map((id) => `<button type="button" data-sticker="${id}"><img src="${Boo.asset(`stickers/${id}.webp`)}" alt="${Boo.STICKER_EMOJI[id]}" loading="lazy" draggable="false"></button>`).join("")}</div>`
      : `<div class="panel-jump">${["recent", ...Object.keys(EMOJI)].map((id) => `<button type="button" data-group="${id}">${id === "paw" ? Boo.symbol("paw") : id === "food" ? Boo.symbol("shroom") : id === "heart" ? Boo.symbol("heart") : Boo.icon(ICON_OF[id])}</button>`).join("")}</div><div class="panel-body emoji">${recent.length ? `<p class="panel-title" id="group-recent">${Boo.t("panel.recent")}</p>${recent.map((value) => `<button type="button" data-emoji>${value}</button>`).join("")}` : ""}${Object.entries(EMOJI).map(([id, list]) => `<p class="panel-title" id="group-${id}">${Boo.t(`panel.${id}`)}</p>${list.split(" ").map((value) => `<button type="button" data-emoji>${value}</button>`).join("")}`).join("")}</div>`}`;
  }
  const remember = (value) => Boo.prefs.set("emoji", [value, ...Boo.prefs.get("emoji", []).filter((item) => item !== value)].slice(0, 24));
  const sendSticker = (id) => enqueue({ kind: "sticker", meta: { sticker: id } });

  /* ---- photos ---- */
  async function shrink(file) {
    if (!file.type.startsWith("image/")) throw new Error(Boo.t("photo.wrong"));
    const picture = await createImageBitmap(file).catch(() => { throw new Error(Boo.t("photo.wrong")); });
    const scale = Math.min(1, 1600 / Math.max(picture.width, picture.height)), canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale); canvas.height = Math.round(picture.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.83));
    return { blob, w: canvas.width, h: canvas.height, url: URL.createObjectURL(blob) };
  }
  Boo.shrink = shrink;
  Boo.upload = (blob, kind, chatId) => Boo.api(`/api/media?kind=${kind}${chatId ? `&conversation_id=${chatId}` : ""}`, { method: "POST", raw: blob });
  async function offerPhotos(files) {
    const id = state.chatId;
    let pictures;
    try { pictures = await Promise.all([...files].slice(0, 10).map(shrink)); } catch (error) { Boo.problem(error); return; }
    if (!pictures.length || state.chatId !== id) return;
    const sheet = Boo.sheet({
      label: Boo.t("photo.send"),
      html: `<h2 class="sheet-title">${pictures.length > 1 ? Boo.t("photo.many", { n: pictures.length }) : Boo.t("photo.one")}</h2><div class="photo-preview n${Math.min(pictures.length, 4)}">${pictures.map((picture) => `<img src="${picture.url}" alt="">`).join("")}</div><div class="caption-row"><textarea rows="1" maxlength="1000" placeholder="${Boo.t("photo.caption")}"></textarea><button type="button" class="send-round" aria-label="${Boo.t("send")}">${Boo.icon("send")}</button></div>`,
    });
    $(".send-round", sheet.body).addEventListener("click", () => {
      const caption = $("textarea", sheet.body).value.trim();
      sheet.close();
      pictures.forEach((picture, index) => enqueue(
        { kind: "photo", text: index === pictures.length - 1 ? caption : "", meta: { w: picture.w, h: picture.h }, local: { url: picture.url } },
        { blob: picture.blob, kind: "photo" },
      ));
    });
  }

  Boo.offerPhotos = offerPhotos;

  /* ---- voice messages ---- */
  let recorder = null;
  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { Boo.toast(Boo.t("voice.unsupported"), "mic"); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch { Boo.toast(Boo.t("voice.denied"), "mic"); return; }
    const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((name) => MediaRecorder.isTypeSupported(name));
    const media = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 28000 }), parts = [], levels = [];
    const sound = new (window.AudioContext || window.webkitAudioContext)(), analyser = sound.createAnalyser(), data = new Uint8Array(256), started = Date.now();
    analyser.fftSize = 512; sound.createMediaStreamSource(stream).connect(analyser);
    const id = state.chatId;
    media.ondataavailable = (event) => { if (event.data.size) parts.push(event.data); };
    media.start(500);
    $("#composer").classList.add("recording"); Boo.buzz(15);
    typingSent = 0; announce("voice");
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(data);
      const loud = Math.min(1, Math.sqrt(data.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / data.length) * 4.5);
      levels.push(loud);
      $("#record-time").textContent = Boo.duration((Date.now() - started) / 1000);
      $("#record-dot").style.transform = `scale(${1 + loud * 1.6})`;
      announce("voice");
      if (Date.now() - started > 300000) stopRecording(false);
    }, 90);
    recorder = {
      finish(cancelled) {
        clearInterval(timer);
        const seconds = (Date.now() - started) / 1000;
        media.onstop = () => {
          for (const track of stream.getTracks()) track.stop();
          sound.close();
          if (cancelled || seconds < 0.7 || state.chatId !== id) { if (!cancelled && seconds < 0.7) Boo.toast(Boo.t("voice.short"), "mic"); return; }
          const blob = new Blob(parts, { type: media.mimeType || "audio/webm" }), bars = Math.round(Boo.clamp(18 + seconds * 2.2, 18, 46));
          const wave = Array.from({ length: bars }, (_, index) => { const from = Math.floor(index * levels.length / bars), to = Math.max(from + 1, Math.floor((index + 1) * levels.length / bars)); return Math.round(Math.max(...levels.slice(from, to), 0.03) * 31); });
          enqueue({ kind: "voice", meta: { duration: Math.round(seconds * 10) / 10, wave }, local: { url: URL.createObjectURL(blob) } }, { blob, kind: "voice" });
        };
        media.stop();
      },
    };
  }
  function stopRecording(cancelled) {
    if (!recorder) return;
    const active = recorder;
    recorder = null;
    $("#composer").classList.remove("recording");
    active.finish(cancelled);
  }
  const voice = { audio: null, id: null, cache: new Map() };
  async function playVoice(messageId) {
    const message = store().list.find((item) => String(item.id) === String(messageId));
    if (!message) return;
    if (voice.id === messageId && voice.audio) { if (voice.audio.paused) voice.audio.play(); else voice.audio.pause(); syncVoice(); return; }
    voice.audio?.pause();
    voice.id = messageId;
    try {
      let url = message.local?.url || voice.cache.get(message.meta.media);
      if (!url) {
        const answer = await fetch(mediaSource(message), { credentials: "same-origin" });
        if (!answer.ok) throw new Error(Boo.t("error.generic"));
        url = URL.createObjectURL(await answer.blob());
        voice.cache.set(message.meta.media, url);
      }
      const audio = new Audio(url);
      voice.audio = audio; voice.length = message.meta.duration;
      audio.onplay = audio.onpause = syncVoice;
      audio.onended = () => { voice.id = null; voice.audio = null; syncVoice(); };
      await audio.play();
      const follow = () => { if (voice.audio === audio) { syncVoice(); if (!audio.paused) requestAnimationFrame(follow); } };
      follow();
    } catch { voice.id = null; voice.audio = null; Boo.toast(Boo.t("voice.failed"), "mic"); syncVoice(); }
  }
  function syncVoice() {
    for (const node of $$(".voice", log)) {
      const active = node.dataset.voice === String(voice.id) && voice.audio;
      node.classList.toggle("playing", Boolean(active && !voice.audio.paused));
      const share = active ? voice.audio.currentTime / (Number.isFinite(voice.audio.duration) && voice.audio.duration ? voice.audio.duration : voice.length || 1) : 0;
      node.style.setProperty("--played", `${Math.min(100, share * 100)}%`);
    }
  }

  /* ---- message menu, reactions, forwarding ---- */
  const byNode = (node) => store().list.find((message) => String(message.id) === node?.closest(".row")?.dataset.id);
  const react = (message, emoji) => {
    if (typeof message.id !== "number") return;
    const mine = message.reactions.find((item) => item.user_id === state.me.id), next = mine?.emoji === emoji ? null : emoji;
    message.reactions = [...message.reactions.filter((item) => item !== mine), ...(next ? [{ user_id: state.me.id, emoji: next }] : [])];
    Boo.renderMessages();
    if (next) { Boo.buzz(10); burst(message.id, next); }
    Boo.post(`/api/messages/${message.id}/reaction`, { emoji: next }).catch(Boo.problem);
  };
  function burst(id, emoji) {
    const target = $(`[data-id="${id}"] .bubble`, log);
    if (!target || Boo.calm()) return;
    const box = target.getBoundingClientRect();
    const node = element(`<div class="burst" style="left:${box.left + box.width / 2}px;top:${box.bottom - 16}px">${Array.from({ length: 7 }, (_, index) => `<i style="--a:${index * 51 - 90}deg;--d:${34 + index % 3 * 14}px">${emoji}</i>`).join("")}</div>`);
    document.body.append(node);
    setTimeout(() => node.remove(), 800);
  }
  function openMenu(row, x, y) {
    const message = byNode(row);
    if (!message || typeof message.id !== "number") return;
    const mine = message.from === "me", current = chat(), text = message.text, items = [];
    if (!current.read_only) items.push({ icon: "reply", label: Boo.t("menu.reply"), action: () => startReply(message) });
    if (text) items.push({ icon: "copy", label: Boo.t("menu.copy"), action: () => Boo.copy(text) });
    if (mine && ["text", "photo"].includes(message.kind) && !message.meta.fwd) items.push({ icon: "edit", label: Boo.t("menu.edit"), action: () => startEdit(message) });
    if (!current.read_only) {
      const pinned = current.pinned_message === message.id;
      items.push({ icon: pinned ? "unpin" : "pin", label: Boo.t(pinned ? "menu.unpin" : "menu.pin"), action: () => Boo.post(`/api/conversations/${current.id}/pin`, { message_id: pinned ? null : message.id }).catch(Boo.problem) });
    }
    if (message.kind === "gift" && message.gift?.status === "active") items.push({ icon: "gift", label: Boo.t("giftCard.open"), action: () => Boo.openGift(message.gift.id) });
    if (!isCard(message)) items.push({ icon: "forward", label: Boo.t("menu.forward"), action: () => forward(message) });
    items.push({ icon: "trash", label: Boo.t("delete"), danger: true, action: () => remove(message) });
    const own = message.reactions.find((item) => item.user_id === state.me.id)?.emoji;
    const bar = `<div class="reaction-bar">${REACTIONS.map((emoji) => `<button type="button" data-top="${emoji}" class="${own === emoji ? "mine" : ""}">${emoji}</button>`).join("")}</div>`;
    Boo.menu({ x, y, items, top: bar, lift: row, onTop: (emoji) => react(message, emoji) });
  }
  const forward = (message) => Boo.pickChat({
    title: Boo.t("forward.title"), saved: true,
    onPick: (target) => Boo.post(`/api/messages/${message.id}/forward`, { key: Boo.key(), to: [target.id] }).then(() => { Boo.toast(Boo.t("forward.done", { name: Boo.personName(target.user) }), "forward"); }).catch(Boo.problem),
  });
  async function remove(message) {
    const both = !chat().saved && !chat().read_only;
    if (!await Boo.confirm({ title: Boo.t("deleteMessage.title"), text: both ? Boo.t("deleteMessage.text") : "", yes: Boo.t("delete"), danger: true })) return;
    Boo.api(`/api/messages/${message.id}`, { method: "DELETE" }).catch(Boo.problem);
  }

  /* ---- search inside the chat ---- */
  const hunt = { hits: [], at: 0 };
  Boo.searchInChat = () => { const bar = $("#chat-search-bar"); bar.hidden = false; hunt.hits = []; $("input", bar).value = ""; $("small", bar).textContent = ""; $("input", bar).focus(); };
  const showHit = () => { $("#chat-search-bar small").textContent = hunt.hits.length ? `${hunt.at + 1} / ${hunt.hits.length}` : Boo.t("search.nothing"); if (hunt.hits.length) jump(hunt.hits[hunt.at].id); };

  /* ---- swipes: right to go back, left on a message to answer it ---- */
  function setupSwipes() {
    const stage = $("#stage");
    let x = 0, y = 0, mode = "", row = null, shift = 0, moment = 0;
    stage.addEventListener("touchstart", (event) => {
      settle(false); // a second finger, or a gesture whose end never came
      mode = event.touches.length > 1 || event.target.closest("[data-scroll-x], .wave, input, textarea, #emoji-panel, .info") ? "off" : "";
      x = event.touches[0].clientX; y = event.touches[0].clientY; shift = 0; moment = Date.now();
      row = event.target.closest(".row:not(.service)");
      // A message redrawn under the finger leaves the page, and its events no longer reach the stage.
      event.target.addEventListener("touchend", end, { passive: true });
      event.target.addEventListener("touchcancel", cancel, { passive: true });
    }, { passive: true });
    stage.addEventListener("touchmove", (event) => {
      if (mode === "off" || $(".menu-layer")) return;
      const dx = event.touches[0].clientX - x, dy = event.touches[0].clientY - y;
      if (!mode) {
        if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx)) { mode = "off"; return; }
        if (dx > 14 && !Boo.wide()) { mode = "back"; stage.classList.add("dragging"); document.body.classList.add("chat-moving"); } else if (dx < -14 && row && !chat()?.read_only) mode = "reply"; else return;
      }
      if (event.cancelable) event.preventDefault();
      if (mode === "back") { shift = Math.max(0, dx); stage.style.transform = `translateX(${shift}px)`; $("#side").style.transform = `translateX(${(-24 + 24 * shift / innerWidth).toFixed(2)}%)`; } else {
        shift = Math.max(-76, Math.min(0, dx * 0.7));
        row.style.transform = `translateX(${shift}px)`; row.style.setProperty("--swipe", Math.min(1, -shift / 52));
        if (shift <= -52 && !row.ready) { row.ready = true; Boo.buzz(12); } else if (shift > -52) row.ready = false;
      }
    }, { passive: false });
    const settle = (act) => {
      if (mode === "back") {
        stage.classList.remove("dragging"); document.body.classList.remove("chat-moving");
        stage.style.transform = ""; $("#side").style.transform = "";
        if (act && (shift > innerWidth * 0.33 || (shift > 40 && Date.now() - moment < 260))) Boo.closeChat();
      } else if (mode === "reply" && row) {
        row.classList.add("returning"); row.style.transform = ""; row.style.setProperty("--swipe", 0);
        const target = row;
        setTimeout(() => target.classList.remove("returning"), 220);
        if (act && row.ready) startReply(byNode(row));
        row.ready = false;
      }
      mode = "off";
    };
    const end = () => settle(true), cancel = () => settle(false);
    stage.addEventListener("touchend", end);
    stage.addEventListener("touchcancel", cancel);
    document.addEventListener("visibilitychange", cancel);
  }

  Boo.setupChat = () => {
    scroller = $("#scroll"); log = $("#log");
    wallpaper = new Boo.Wallpaper($("#wallpaper"));
    const paint = () => wallpaper.paint();
    paint(); Boo.on("theme", paint);
    // Messages scroll underneath the composer, so the list needs to know how tall the composer is right now.
    const foot = $(".chat-foot");
    new ResizeObserver(() => {
      const near = nearBottom();
      $("#view-chat").style.setProperty("--foot", `${foot.offsetHeight}px`);
      if (near) toBottom();
    }).observe(foot);

    scroller.addEventListener("scroll", () => {
      updateDown();
      if (scroller.scrollTop < 420) loadOlder();
      log.classList.add("scrolling"); clearTimeout(scroller.quiet);
      scroller.quiet = setTimeout(() => log.classList.remove("scrolling"), 900);
    }, { passive: true });
    $("#to-bottom").addEventListener("click", () => { unreadFrom = null; toBottom(true); });
    $("#back").addEventListener("click", Boo.closeChat);
    for (const id of ["#chat-title", "#chat-avatar"]) $(id).addEventListener("click", () => { const current = chat(); if (current && !current.saved) Boo.openInfo(current.user); });
    $("#pinned-bar").addEventListener("click", (event) => {
      const current = chat();
      if (event.target.closest("[data-unpin]")) Boo.post(`/api/conversations/${current.id}/pin`, { message_id: null }).catch(Boo.problem); else jump(current.pinned_message);
    });
    $("#read-only").addEventListener("click", () => { const current = chat(); Boo.post(`/api/conversations/${current.id}/prefs`, { muted: !current.muted }).then(({ conversation }) => Boo.putChat(conversation)).catch(Boo.problem); });

    let tapped = 0, tappedRow = null;
    log.addEventListener("click", (event) => {
      const target = event.target, message = byNode(target);
      if (target.closest("[data-hello]")) { sendSticker("hi"); return; }
      const spoiler = target.closest("[data-spoiler]");
      if (spoiler) { spoiler.classList.toggle("open"); return; }
      const mention = target.closest("[data-mention]");
      if (mention) { event.preventDefault(); Boo.openProfile(mention.dataset.mention); return; }
      if (target.closest("a")) return;
      if (target.closest("[data-jump]")) { jump(Number(target.closest("[data-jump]").dataset.jump)); return; }
      if (target.closest("[data-react]") && message) { react(message, target.closest("[data-react]").dataset.react); return; }
      if (target.closest("[data-gift]")) { const gift = target.closest("[data-gift]").dataset.gift; if (message.gift.status === "active") Boo.openGift(gift, message.gift); return; }
      const thing = target.closest("[data-asset]");
      if (thing) { Boo.openThing(thing.dataset.kind, thing.dataset.asset); return; }
      if (target.closest("[data-boo-card]")) { Boo.openWallet(); return; }
      if (target.closest("[data-retry]") && message) { message.failed = false; message.pending = true; outbox.push(message); Boo.renderMessages(); Boo.flush(); return; }
      if (target.closest(".voice .play")) { playVoice(target.closest(".voice").dataset.voice); return; }
      const seek = target.closest("[data-seek]");
      if (seek) {
        const id = seek.closest(".voice").dataset.voice, box = seek.getBoundingClientRect(), share = Boo.clamp((event.clientX - box.left) / box.width, 0, 1);
        if (String(voice.id) === id && voice.audio) voice.audio.currentTime = share * (Number.isFinite(voice.audio.duration) ? voice.audio.duration : voice.length); else playVoice(id);
        return;
      }
      const row = target.closest(".row:not(.service)"), now = Date.now();
      if (row && row === tappedRow && now - tapped < 320) { tapped = 0; react(message, "❤️"); return; }
      tapped = now; tappedRow = row;
      if (target.closest("[data-photo]") && message) { setTimeout(() => { if (tapped) Boo.lightbox(mediaSource(message), message.text); }, 330); return; }
      if (target.closest(".sticker") && message) { const image = target.closest(".sticker"); image.classList.remove("wiggle"); image.getBoundingClientRect(); image.classList.add("wiggle"); }
    });
    Boo.onHold(log, ".row", openMenu);

    // While a closed chat slides away, its buttons lead nowhere.
    for (const name of ["click", "submit"]) $("#view-chat").addEventListener(name, (event) => { if (!state.chatId) { event.stopPropagation(); event.preventDefault(); } }, true);
    const form = $("#composer"), field = input(), touch = window.matchMedia("(pointer: coarse)");
    form.addEventListener("submit", (event) => { event.preventDefault(); submit(); });
    field.addEventListener("input", () => { grow(); if (field.value.trim() && !editing) announce("typing"); });
    field.addEventListener("focus", () => { closePanel(); if (nearBottom()) setTimeout(() => toBottom(), 260); });
    field.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !touch.matches && !event.isComposing) { event.preventDefault(); submit(); }
      if (event.key === "ArrowUp" && !field.value) { const last = [...store().list].reverse().find((message) => message.from === "me" && message.kind === "text" && typeof message.id === "number"); if (last) { event.preventDefault(); startEdit(last); } }
      if (event.key === "Escape" && (reply || editing)) { event.stopPropagation(); $("[data-cancel-bar]").click(); }
    });
    field.addEventListener("paste", (event) => { const files = [...(event.clipboardData?.files || [])].filter((file) => file.type.startsWith("image/")); if (files.length) { event.preventDefault(); offerPhotos(files); } });
    $("[data-cancel-bar]").addEventListener("click", () => { if (editing) { editing = null; field.value = ""; } reply = null; renderBar(); grow(); });
    // Keep the keyboard open when tapping the round buttons next to the text field.
    for (const id of ["#send-button", "#emoji-button"]) $(id).addEventListener("pointerdown", (event) => event.preventDefault());
    $("#emoji-button").addEventListener("click", togglePanel);
    $("#gift-button").addEventListener("click", () => Boo.openShop(chat().saved ? null : chat().user));
    $("#mic-button").addEventListener("click", startRecording);
    $("#record-cancel").addEventListener("click", () => stopRecording(true));
    $("#record-send").addEventListener("click", () => stopRecording(false));
    $("#attach-button").addEventListener("click", (event) => {
      const box = event.currentTarget.getBoundingClientRect(), current = chat();
      const items = [
        { icon: "photo", label: Boo.t("attach.photo"), action: () => { $("#photo-input").removeAttribute("capture"); $("#photo-input").click(); } },
        { icon: "camera", label: Boo.t("attach.camera"), action: () => { $("#photo-input").setAttribute("capture", "environment"); $("#photo-input").click(); } },
        { icon: "sticker", label: Boo.t("attach.sticker"), action: () => { drawPanel("stickers"); if ($("#emoji-panel").hidden) togglePanel(); } },
      ];
      if (!current.saved) items.push({ icon: "gift", label: Boo.t("attach.gift"), action: () => Boo.openShop(current.user) }, { icon: "coin", label: Boo.t("attach.boo"), action: () => Boo.openSend(current.user) });
      Boo.menu({ x: box.left, y: box.top - items.length * 46 - 22, items });
    });
    $("#photo-input").addEventListener("change", (event) => { if (event.target.files.length) offerPhotos(event.target.files); event.target.value = ""; });
    $("#emoji-panel").addEventListener("click", (event) => {
      const part = event.target.closest("[data-part]"), sticker = event.target.closest("[data-sticker]"), emoji = event.target.closest("[data-emoji]"), group = event.target.closest("[data-group]");
      if (part) drawPanel(part.dataset.part);
      else if (sticker) sendSticker(sticker.dataset.sticker);
      else if (group) $(`#group-${group.dataset.group}`)?.scrollIntoView({ block: "start" });
      else if (emoji) {
        const value = emoji.textContent, at = field.selectionStart ?? field.value.length;
        field.value = field.value.slice(0, at) + value + field.value.slice(field.selectionEnd ?? at);
        field.setSelectionRange(at + value.length, at + value.length);
        remember(value); grow();
      }
    });
    const stage = $("#stage");
    stage.addEventListener("dragover", (event) => { if (state.chatId && [...event.dataTransfer.types].includes("Files")) event.preventDefault(); });
    stage.addEventListener("drop", (event) => { if (!state.chatId || !event.dataTransfer.files.length) return; event.preventDefault(); offerPhotos([...event.dataTransfer.files].filter((file) => file.type.startsWith("image/"))); });

    const bar = $("#chat-search-bar");
    $("input", bar).addEventListener("input", Boo.debounce(async (event) => {
      const text = event.target.value.trim(), id = state.chatId;
      if (text.length < 2) { hunt.hits = []; $("small", bar).textContent = ""; return; }
      const data = await Boo.api(`/api/search?q=${encodeURIComponent(text)}&conversation_id=${id}`).catch(() => null);
      if (data && state.chatId === id) { hunt.hits = data.messages; hunt.at = 0; showHit(); }
    }, 260));
    bar.addEventListener("click", (event) => {
      if (event.target.closest("[data-close-search]")) bar.hidden = true;
      const step = event.target.closest("[data-step]");
      if (step && hunt.hits.length) { hunt.at = (hunt.at + Number(step.dataset.step) + hunt.hits.length) % hunt.hits.length; showHit(); }
    });
    document.addEventListener("visibilitychange", () => {
      const current = chat();
      if (!document.hidden && current?.unread && current.last) { state.socket?.emit("mark_read", { conversation_id: current.id, up_to: current.last.id }); current.unread = 0; Boo.renderChats(); }
    });
    setupSwipes();
  };
})(window.Boo = window.Boo || {});
