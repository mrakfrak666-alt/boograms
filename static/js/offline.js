/* Boogram without a network. What has been seen stays on the phone, what was written waits its turn,
   and the app itself is kept by the service worker (templates/sw.js). */
(function (Boo) {
  "use strict";
  const { state } = Boo;

  /* ---- a small store in IndexedDB; plain memory where the browser does not allow it ---- */
  const memory = new Map();
  let opened = null;
  const open = () => (opened ||= new Promise((resolve) => {
    try {
      const request = indexedDB.open("boogram", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("kept");
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => resolve(null);
    } catch { resolve(null); }
  }));
  const run = async (mode, action, fallback) => {
    const db = await open();
    if (!db) return fallback();
    return new Promise((resolve) => {
      try {
        const deal = db.transaction("kept", mode), request = action(deal.objectStore("kept"));
        deal.oncomplete = () => resolve(request?.result);
        deal.onerror = deal.onabort = () => resolve(undefined); // no room left: the app goes on without a copy
      } catch { resolve(undefined); }
    });
  };
  Boo.store = {
    get: (key) => run("readonly", (kept) => kept.get(key), () => memory.get(key)),
    set: (key, value) => run("readwrite", (kept) => kept.put(value, key), () => { memory.set(key, value); }),
    delete: (key) => run("readwrite", (kept) => kept.delete(key), () => { memory.delete(key); }),
    /** Forget everything that belongs to an account. The game without a network ("local…") stays. */
    async forget() {
      const keys = await run("readonly", (kept) => kept.getAllKeys(), () => [...memory.keys()]) || [];
      await Promise.all(keys.filter((key) => !String(key).startsWith("local")).map((key) => Boo.store.delete(key)));
      try { for (const name of await caches.keys()) if (name.startsWith("boogram-media")) await caches.delete(name); } catch { /* no caches here */ }
    },
  };

  /* ---- answers of the server that are worth showing again ---- */
  const KEEP = [/^\/api\/conversations\/\d+\/media/, /^\/api\/users\/\w+(\/gifts)?$/, /^\/api\/gifts\/(history|[\w-]{20,})$/, /^\/api\/boo$/, /^\/api\/games\/top/];
  const MOST = 150;
  Boo.keeps = (url) => !Boo.config.local && KEEP.some((pattern) => pattern.test(url));
  Boo.keepAnswer = async (url, data) => {
    await Boo.store.set(`answer:${url}`, data);
    const known = (await Boo.store.get("answers") || []).filter((item) => item !== url);
    known.push(url);
    while (known.length > MOST) await Boo.store.delete(`answer:${known.shift()}`);
    await Boo.store.set("answers", known);
  };
  Boo.keptAnswer = (url) => Boo.store.get(`answer:${url}`);

  /* ---- the whole screen as it was, so the app can start from it ---- */
  const working = () => state.me && !Boo.config.local;
  const snapshot = () => {
    if (!working()) return;
    const { me, chats, gifts, catalog, payments, arcade } = state;
    const clean = (chat) => (typeof chat.last?.id === "number" || !chat.last ? chat : { ...chat, last: null });
    Boo.store.set("snapshot", JSON.parse(JSON.stringify({ user: me, conversations: [...chats.values()].map(clean), gifts, catalog, payments_available: payments, arcade })));
  };
  Boo.keepScreen = Boo.debounce(snapshot, 1500);
  /** The newest messages of one chat. */
  const chatTimers = new Map();
  Boo.keepChat = (id) => {
    if (!working() || !state.messages.get(id)?.loaded) return;
    clearTimeout(chatTimers.get(id));
    chatTimers.set(id, setTimeout(() => {
      const data = state.messages.get(id);
      if (data) Boo.store.set(`chat:${id}`, { more: data.more || data.list.length > 80, list: data.list.filter((message) => typeof message.id === "number").slice(-80).map(({ local, prepare, late, ...message }) => message) });
    }, 700));
  };
  Boo.keptChat = (id) => (Boo.config.local ? Promise.resolve(null) : Boo.store.get(`chat:${id}`));
  document.addEventListener("visibilitychange", () => { if (document.hidden) snapshot(); });

  /** Load the newest messages of the latest chats ahead of time, one by one and without marking them as read. */
  Boo.prepareChats = async () => {
    if (Boo.config.local || navigator.connection?.saveData) return;
    for (const chat of Boo.sortedChats().slice(0, 30)) {
      if (!state.connected || !chat.last || typeof chat.last.id !== "number") continue;
      if (state.messages.get(chat.id)?.loaded) continue;
      const kept = await Boo.keptChat(chat.id);
      if (kept?.list.some((message) => message.id === chat.last.id)) continue;
      try { const data = await Boo.api(`/api/conversations/${chat.id}/messages?peek=1`); await Boo.store.set(`chat:${chat.id}`, { list: data.messages, more: data.more }); } catch { return; }
      await Boo.wait(250);
    }
  };

  /* ---- the app on the phone ---- */
  Boo.canInstall = null; // Android and computers offer a ready-made question
  window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); Boo.canInstall = event; if (state.tab === "settings") Boo.renderSettings?.(); });
  window.addEventListener("appinstalled", () => { Boo.canInstall = null; if (state.tab === "settings") Boo.renderSettings?.(); });
  Boo.installed = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  /** Ask the service worker to keep the app. Resolves to how much of it is on the phone already. */
  Boo.keepApp = async () => {
    if (Boo.config.demo || !("serviceWorker" in navigator)) return;
    try {
      const rest = () => navigator.serviceWorker.controller?.postMessage("keep"); // pictures, games and stickers come after the start
      navigator.serviceWorker.addEventListener("controllerchange", rest);
      await navigator.serviceWorker.register(Boo.config.worker || "/sw.js");
      rest();
      navigator.storage?.persist?.().catch(() => {});
    } catch (error) { console.warn("No service worker:", error.message); window.addEventListener("online", Boo.keepApp, { once: true }); }
  };
  Boo.appKept = async () => {
    if (Boo.config.demo || !("serviceWorker" in navigator) || !navigator.serviceWorker.controller) return null;
    return new Promise((resolve) => {
      const channel = new MessageChannel(), late = setTimeout(() => resolve(null), 1500);
      channel.port1.onmessage = ({ data }) => { clearTimeout(late); resolve(data); };
      navigator.serviceWorker.controller.postMessage("how-much", [channel.port2]);
    });
  };
  Boo.openInstall = async () => {
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1), kept = await Boo.appKept(), here = Boo.installed();
    const steps = apple ? ["install.apple1", "install.apple2", "install.apple3", "install.apple4"] : ["install.other1", "install.other2"];
    const ready = kept && kept.done >= kept.total;
    const sheet = Boo.sheet({ label: Boo.t("install.title"), html: `<div class="install"><img src="${Boo.asset("icons/icon-192.png")}" alt=""><h2>${Boo.t("install.title")}</h2><p>${Boo.t("install.text")}</p><div class="install-state ${ready ? "good" : ""}">${Boo.icon(ready ? "check" : "phone")}<span>${ready ? Boo.t("install.ready") : kept ? Boo.t("install.loading", { n: Math.round(kept.done / kept.total * 100) }) : Boo.t("install.wait")}</span></div>${here ? `<p class="hint">${Boo.t("install.here")}</p>` : Boo.canInstall ? `<button type="button" class="big-button" data-install>${Boo.t("install.button")}</button>` : `<ol class="steps">${steps.map((key) => `<li>${Boo.t(key)}</li>`).join("")}</ol>`}</div>` });
    sheet.body.addEventListener("click", async (event) => {
      if (!event.target.closest("[data-install]") || !Boo.canInstall) return;
      const question = Boo.canInstall; Boo.canInstall = null; sheet.close();
      question.prompt(); await question.userChoice.catch(() => {});
    });
  };
})(window.Boo = window.Boo || {});
