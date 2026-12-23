/* Shared state, server calls, formatting and small helpers used by every screen. */
(function (Boo) {
  "use strict";
  const config = window.BOOGRAM || {};
  Boo.config = { assets: "/static/", version: "", ...config };
  Boo.asset = (path) => Boo.config.assets + path + (Boo.config.version ? `?v=${Boo.config.version}` : "");

  Boo.state = {
    me: null, csrf: "", chats: new Map(), messages: new Map(), typing: new Map(), drafts: new Map(),
    catalog: null, gifts: { items: [], names: [], balance: 0, held: 0, sold: {}, feed: [], daily: {}, seed_hash: "" },
    chatId: null, tab: "chats", connected: false, payments: false,
  };

  Boo.$ = (selector, root = document) => root.querySelector(selector);
  Boo.$$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  Boo.escape = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  Boo.element = (html) => {
    const holder = document.createElement("template");
    holder.innerHTML = html.trim();
    return holder.content.firstElementChild;
  };

  /* ---- tiny event bus ---- */
  const listeners = new Map();
  /** Returns a function that stops listening. */
  Boo.on = (name, handler) => { listeners.set(name, [...(listeners.get(name) || []), handler]); return () => listeners.set(name, listeners.get(name).filter((item) => item !== handler)); };
  Boo.emit = (name, detail) => { for (const handler of listeners.get(name) || []) handler(detail); };

  /* ---- saved settings (may be unavailable in private windows) ---- */
  Boo.prefs = {
    get(name, fallback) {
      try { const value = localStorage.getItem(`boogram-${name}`); return value === null ? fallback : JSON.parse(value); } catch { return fallback; }
    },
    set(name, value) {
      try { localStorage.setItem(`boogram-${name}`, JSON.stringify(value)); } catch { /* keep working without storage */ }
    },
  };

  /* ---- server ---- */
  Boo.key = () => {
    if (window.crypto?.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
  };
  Boo.errorText = (data) => {
    const own = Boo.lang === "ru" ? data.error_ru : Boo.lang === "uk" ? data.error_uk || data.error_ru : null;
    return own || data.error || Boo.t("error.generic");
  };
  Boo.api = async (url, { method = "GET", body, raw } = {}) => {
    const headers = {};
    if (method !== "GET") headers["X-CSRF-Token"] = Boo.state.csrf;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let response;
    try {
      response = await fetch(url, { method, headers, body: raw || (body === undefined ? undefined : JSON.stringify(body)), credentials: "same-origin" });
    } catch {
      const kept = method === "GET" && Boo.keeps?.(url) && await Boo.keptAnswer(url); // without a network: what was seen last time
      if (kept) return kept;
      throw Object.assign(new Error(Boo.t("error.network")), { code: "network" });
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 && Boo.state.me) Boo.emit("signed-out");
      throw Object.assign(new Error(Boo.errorText(data)), { code: data.code || data.error_code || "", status: response.status, data });
    }
    if (method === "GET" && Boo.keeps?.(url)) Boo.keepAnswer(url, data);
    return data;
  };
  Boo.post = (url, body = {}) => Boo.api(url, { method: "POST", body });

  /* ---- numbers and dates ---- */
  const locale = () => ({ ru: "ru-RU", uk: "uk-UA" })[Boo.lang] || "en-US";
  Boo.number = (value) => Math.round(value).toLocaleString("ru-RU").replace(/\s/g, "\u202f");
  Boo.percent = (share) => {
    const value = share * 100;
    const digits = value >= 10 ? 0 : value >= 1 ? 1 : 2;
    const text = value.toFixed(value >= 10 && value % 1 ? 1 : digits);
    return `${text.includes(".") ? text.replace(/\.?0+$/, "") : text}%`;
  };
  const sameDay = (a, b) => a.toDateString() === b.toDateString();
  const daysAgo = (count) => { const date = new Date(); date.setDate(date.getDate() - count); return date; };
  Boo.clock = (iso) => new Date(iso).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", hour12: false });
  Boo.shortDate = (iso) => {
    const date = new Date(iso);
    if (sameDay(date, new Date())) return Boo.clock(iso);
    if (date > daysAgo(6)) return date.toLocaleDateString(locale(), { weekday: "short" }).replace(/^./, (c) => c.toUpperCase());
    return date.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit" });
  };
  Boo.dayName = (iso) => {
    const date = new Date(iso);
    if (sameDay(date, new Date())) return Boo.t("day.today");
    if (sameDay(date, daysAgo(1))) return Boo.t("day.yesterday");
    const options = { day: "numeric", month: "long" };
    if (date.getFullYear() !== new Date().getFullYear()) options.year = "numeric";
    return date.toLocaleDateString(locale(), options);
  };
  Boo.moment = (iso) => (sameDay(new Date(iso), new Date()) ? Boo.clock(iso) : `${Boo.shortDate(iso)}, ${Boo.clock(iso)}`);
  Boo.fullDate = (iso) => `${new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" })}, ${Boo.clock(iso)}`;
  /* The server's clock decides when an auction ends, so countdowns follow it and not the phone. */
  let shift = 0;
  Boo.syncClock = (now) => { const ahead = new Date(now) - Date.now(); if (Math.abs(ahead - shift) > 1500) shift = ahead; };
  Boo.serverNow = () => Date.now() + shift;
  Boo.timeLeft = (iso) => {
    const seconds = Math.max(0, Math.ceil((new Date(iso) - Boo.serverNow()) / 1000)), minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60);
    if (hours >= 24) return Boo.t("time.days", { d: Math.floor(hours / 24), h: hours % 24 });
    if (hours) return Boo.t("time.hours", { h: hours, m: minutes % 60 });
    return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
  };
  Boo.duration = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  Boo.seenText = (user) => {
    if (user.system) return user.username === "_boogram" ? Boo.t("seen.service") : "";
    if (user.character) return Boo.t("seen.character");
    if (user.online) return Boo.t("seen.online");
    if (!user.last_seen) return Boo.t("seen.recently");
    const minutes = Math.floor((Date.now() - new Date(user.last_seen)) / 60000);
    if (minutes < 1) return Boo.t("seen.now");
    if (minutes < 60) return Boo.t("seen.minutes", { n: minutes, unit: Boo.plural(minutes, "unit.minute") });
    if (sameDay(new Date(user.last_seen), new Date())) return Boo.t("seen.today", { time: Boo.clock(user.last_seen) });
    if (sameDay(new Date(user.last_seen), daysAgo(1))) return Boo.t("seen.yesterday", { time: Boo.clock(user.last_seen) });
    return Boo.t("seen.date", { date: new Date(user.last_seen).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit" }) });
  };

  /* ---- people ---- */
  Boo.personName = (user) => (user.username === "_saved" ? Boo.t("saved.title") : user.display_name);
  Boo.avatar = (user, size = "", extra = "") => {
    const dot = extra.includes("dot") && user.online ? '<i class="online-dot"></i>' : "";
    if (user.username === "_saved") return `<span class="avatar ${size} saved">${Boo.icon("bookmark")}</span>`;
    if (user.username === "_boogram") return `<span class="avatar ${size}"><img src="${Boo.asset("icons/icon-192.png")}" alt="" draggable="false"></span>`;
    const picture = user.avatar
      ? `<img src="${Boo.escape(Boo.mediaUrl(user.avatar))}" alt="" loading="lazy" draggable="false">`
      : `<b>${Boo.escape(user.initials || "?")}</b>`;
    return `<span class="avatar ${size} tone-${user.color % 7}">${picture}${dot}</span>`;
  };
  Boo.mediaUrl = (path) => (Boo.config.media ? Boo.config.media(path) : path);
  /** The worn gift next to a name. */
  Boo.badge = (user) => {
    if (user.username === "_boogram") return `<span class="verified" title="${Boo.t("verified")}">${Boo.icon("check")}</span>`;
    return user.worn ? `<img class="worn" src="${Boo.giftImage(user.worn.type, user.worn.model)}" alt="" draggable="false">` : "";
  };

  /* ---- keyed list updates: only rows whose markup changed are touched ---- */
  Boo.reconcile = (container, items) => {
    const known = container.booNodes || new Map(), next = new Map(), fresh = [];
    let cursor = container.firstChild;
    for (const { key, html } of items) {
      let node = known.get(key);
      if (!node || node.booHtml !== html) {
        const created = Boo.element(html);
        created.booHtml = html;
        if (node) {
          if (cursor === node) cursor = created;
          node.replaceWith(created);
        } else fresh.push(created);
        node = created;
      }
      if (node === cursor) cursor = cursor.nextSibling;
      else container.insertBefore(node, cursor);
      next.set(key, node);
    }
    while (cursor) { const following = cursor.nextSibling; cursor.remove(); cursor = following; }
    container.booNodes = next;
    return fresh;
  };

  /* ---- parts of the app that are loaded when they are first needed ---- */
  Boo.PARTS = {
    city: ["engine", "props", "pictures", "city", "world"], run: ["engine", "props", "pictures", "play", "game-run"], tower: ["engine", "props", "pictures", "play", "game-tower"], jar: ["play", "game-jar"], match: ["play", "game-match"], local: ["local"],
  };
  const scripts = new Map();
  Boo.load = (part) => Promise.all(Boo.PARTS[part].map((name) => {
    if (!scripts.has(name)) {
      scripts.set(name, new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = Boo.asset(`js/${name}.js`); script.async = false; // they run in the order of the list
        script.onload = resolve;
        script.onerror = () => { scripts.delete(name); script.remove(); reject(Object.assign(new Error(Boo.t("error.network")), { code: "network" })); };
        document.head.append(script);
      }));
    }
    return scripts.get(name);
  }));

  Boo.debounce = (action, delay) => { let timer; return (...args) => { clearTimeout(timer); timer = setTimeout(() => action(...args), delay); }; };
  Boo.wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  /** A colour made lighter (share above 0) or darker (below 0). */
  Boo.shade = (hex, share) => `rgb(${[1, 3, 5].map((at) => { const value = parseInt(hex.slice(at, at + 2), 16); return Math.round(share < 0 ? value * (1 + share) : value + (255 - value) * share); }).join(",")})`;
  Boo.clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  Boo.calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches || Boo.prefs.get("calm", false);
  Boo.wide = () => window.matchMedia("(min-width: 900px)").matches;
  Boo.copy = async (text) => {
    try { await navigator.clipboard.writeText(text); } catch {
      const area = document.createElement("textarea");
      area.value = text; document.body.append(area); area.select(); document.execCommand("copy"); area.remove();
    }
    Boo.toast(Boo.t("copied"), "copy");
  };
})(window.Boo = window.Boo || {});
