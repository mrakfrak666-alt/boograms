/* Building blocks: bottom sheets, menus, confirmations, notifications, photo viewer. */
(function (Boo) {
  "use strict";
  const { $, element, escape } = Boo;
  const layers = [];

  /* The phone's Back button closes the top layer (sheet, menu, chat) before leaving the page.
     history.state says how many layers the browser knows about. Going back is asynchronous, so the
     difference is settled in one place, one step at a time, after the layers have stopped changing. */
  const canUseHistory = () => !Boo.config.demo;
  const known = () => history.state?.boogram || 0;
  let planned = 0, moving = 0;
  function settle() {
    planned = 0;
    if (moving || !canUseHistory()) return;
    const extra = known() - layers.length;
    for (let level = known() + 1; level <= layers.length; level += 1) history.pushState({ boogram: level }, "");
    if (extra > 0) {
      moving = setTimeout(() => { moving = 0; plan(); }, 900); // in case the browser never reports the step back
      history.go(-extra);
    }
  }
  const plan = () => { planned ||= setTimeout(settle, 0); };
  Boo.pushLayer = (close) => {
    const layer = { close };
    layers.push(layer);
    plan();
    return () => {
      const index = layers.indexOf(layer);
      if (index >= 0) { layers.splice(index, 1); plan(); }
    };
  };
  /** Close everything that is open, to show a page underneath. */
  Boo.closeLayers = () => { while (layers.length) layers.pop().close(true); plan(); };
  if (canUseHistory() && known()) history.replaceState({ boogram: 0 }, "");
  window.addEventListener("popstate", () => {
    if (moving) { clearTimeout(moving); moving = 0; } else while (layers.length > known()) layers.pop().close(true);
    plan();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !layers.length) return;
    event.preventDefault();
    layers.pop().close(true);
    plan();
  });

  Boo.toast = (text, icon = "info") => {
    $(".toast")?.remove();
    const toast = element(`<div class="toast" role="status">${icon ? Boo.icon(icon) : ""}<span>${escape(text)}</span></div>`);
    document.body.append(toast);
    requestAnimationFrame(() => toast.classList.add("open"));
    setTimeout(() => { toast.classList.remove("open"); setTimeout(() => toast.remove(), 250); }, 2600);
  };
  Boo.problem = (error) => { Boo.toast(error?.message || Boo.t("error.generic"), "info"); if (!error?.message) console.error(error); };

  /** A bottom sheet on phones, a centred window on wide screens. */
  Boo.sheet = ({ html, className = "", onClose, label = "" }) => {
    const layer = element(`<div class="layer ${className}"><div class="shade"></div><div class="sheet" role="dialog" aria-modal="true" aria-label="${escape(label)}" tabindex="-1"><i class="grab"></i><div class="sheet-body">${html}</div></div></div>`);
    const sheet = $(".sheet", layer), body = $(".sheet-body", layer), before = document.activeElement;
    let closed = false, release = () => {};
    const close = (fromHistory) => {
      if (closed) return;
      closed = true;
      if (fromHistory !== true) release();
      layer.classList.remove("open");
      onClose?.();
      setTimeout(() => layer.remove(), 300);
      before?.focus?.({ preventScroll: true });
    };
    release = Boo.pushLayer(close);
    document.body.append(layer);
    layer.getBoundingClientRect();
    requestAnimationFrame(() => layer.classList.add("open"));
    $(".shade", layer).addEventListener("click", () => close());
    layer.addEventListener("click", (event) => { if (event.target.closest("[data-close]")) close(); });
    sheet.focus({ preventScroll: true });

    // Drag down to close.
    let startY = 0, startX = 0, moved = 0, dragging = false, watching = false;
    sheet.addEventListener("touchstart", (event) => {
      watching = body.scrollTop <= 0 && !event.target.closest(".no-drag, input, textarea, [data-scroll-x]");
      startY = event.touches[0].clientY; startX = event.touches[0].clientX; dragging = false; moved = 0;
    }, { passive: true });
    sheet.addEventListener("touchmove", (event) => {
      if (!watching) return;
      const dy = event.touches[0].clientY - startY, dx = Math.abs(event.touches[0].clientX - startX);
      if (!dragging && (dy < 8 || dx > dy)) { if (dy < -4 || dx > 12) watching = false; return; }
      dragging = true; moved = Math.max(0, dy);
      sheet.style.transition = "none"; sheet.style.transform = `translateY(${moved}px)`;
      if (event.cancelable) event.preventDefault();
    }, { passive: false });
    const drop = (event) => {
      if (!dragging) return;
      dragging = false; sheet.style.transition = "";
      if (event.type === "touchend" && moved > 110) close();
      sheet.style.transform = "";
    };
    sheet.addEventListener("touchend", drop);
    sheet.addEventListener("touchcancel", drop);
    return { root: layer, sheet, body, close, get closed() { return closed; } };
  };

  /** Ask before something that cannot be undone. Resolves to true or false. */
  Boo.confirm = ({ title, text = "", yes, danger = false, option = "" }) => new Promise((resolve) => {
    let answer = false;
    const box = element(`<div class="layer center"><div class="shade"></div><div class="dialog" role="alertdialog" aria-modal="true" aria-label="${escape(title)}"><h3>${escape(title)}</h3>${text ? `<p>${escape(text)}</p>` : ""}${option ? `<label class="check-row"><input type="checkbox"><i></i><span>${escape(option)}</span></label>` : ""}<div class="dialog-actions"><button type="button" class="text-button" data-no>${Boo.t("cancel")}</button><button type="button" class="text-button strong ${danger ? "danger" : ""}" data-yes>${escape(yes)}</button></div></div></div>`);
    let done = false, release = () => {};
    const close = (fromHistory) => {
      if (done) return;
      done = true;
      if (fromHistory !== true) release();
      box.classList.remove("open");
      setTimeout(() => box.remove(), 220);
      resolve(answer && { option: $("input", box)?.checked || false });
    };
    release = Boo.pushLayer(close);
    document.body.append(box);
    box.getBoundingClientRect();
    box.classList.add("open");
    $("[data-yes]", box).focus({ preventScroll: true });
    box.addEventListener("click", (event) => {
      if (event.target.closest("[data-yes]")) { answer = true; close(); } else if (event.target.closest("[data-no], .shade")) close();
    });
  });

  /** Context menu at a point. items: [{icon, label, danger, action}]; top: extra markup above the list.
      On phones the message given in `lift` stays sharp between the reactions and the menu. */
  Boo.menu = ({ x, y, items, top = "", onTop, lift, className = "" }) => {
    const layer = element(`<div class="layer menu-layer ${className}"><div class="shade"></div><div class="menu-stack">${top}<div class="menu" role="menu">${items.map((item, index) => `<button type="button" role="menuitem" class="${item.danger ? "danger" : ""}" data-item="${index}"><span>${escape(item.label)}</span>${Boo.icon(item.icon)}</button>`).join("")}</div></div></div>`);
    const stack = $(".menu-stack", layer), original = lift && !Boo.wide() ? $(".bubble, .gift-card", lift) : null, margin = 10;
    let closed = false, release = () => {};
    const close = (fromHistory) => {
      if (closed) return;
      closed = true;
      if (fromHistory !== true) release();
      layer.classList.remove("open");
      setTimeout(() => { layer.remove(); if (original) original.style.visibility = ""; }, 200);
    };
    release = Boo.pushLayer(close);
    document.body.append(layer);
    if (original) {
      const box = original.getBoundingClientRect(), upper = margin + (parseFloat(getComputedStyle(layer).paddingTop) || 0);
      const copy = element(`<div class="lifted-copy ${["in", "out", "first", "last", "service"].filter((name) => lift.classList.contains(name)).join(" ")}"></div>`);
      copy.append(original.cloneNode(true));
      copy.style.width = `${box.width}px`;
      copy.style.height = `${Math.max(64, Math.min(box.height, innerHeight - upper - margin - stack.offsetHeight - 8))}px`;
      stack.insertBefore(copy, $(".menu", stack));
      const side = lift.classList.contains("out") ? "right" : lift.classList.contains("in") ? "left" : "middle";
      stack.classList.add("around", side);
      const own = box.top - copy.offsetTop, place = Boo.clamp(own, upper, Math.max(upper, innerHeight - stack.offsetHeight - margin));
      stack.style.top = `${place}px`; copy.style.setProperty("--from", `${own - place}px`);
      if (side === "right") stack.style.right = `${innerWidth - box.right}px`; else stack.style.left = `${side === "left" ? box.left : (innerWidth - stack.offsetWidth) / 2}px`;
      original.style.visibility = "hidden";
    } else {
      const left = Boo.clamp(x, margin, innerWidth - stack.offsetWidth - margin), edge = Boo.clamp(y, margin + 4, Math.max(margin + 4, innerHeight - stack.offsetHeight - margin));
      stack.style.left = `${left}px`; stack.style.top = `${edge}px`;
      stack.style.transformOrigin = `${x > innerWidth / 2 ? "right" : "left"} ${y > edge + 20 ? "bottom" : "top"}`;
    }
    layer.getBoundingClientRect();
    layer.classList.add("open");
    layer.addEventListener("click", (event) => {
      const item = event.target.closest("[data-item]"), extra = event.target.closest("[data-top]");
      if (extra) { close(); onTop?.(extra.dataset.top); } else if (item) { close(); items[Number(item.dataset.item)].action(); } else if (!event.target.closest(".menu")) close();
    });
    layer.addEventListener("contextmenu", (event) => { event.preventDefault(); close(); });
    return { close };
  };

  /** Long press on touch screens, right click with a mouse. */
  Boo.onHold = (root, selector, action) => {
    let timer = 0, startX = 0, startY = 0, held = false;
    root.addEventListener("touchstart", (event) => {
      const target = event.target.closest(selector);
      if (!target || event.touches.length > 1) return;
      startX = event.touches[0].clientX; startY = event.touches[0].clientY; held = false;
      clearTimeout(timer);
      timer = setTimeout(() => { held = true; Boo.buzz(12); action(target, startX, startY, event); }, 420);
    }, { passive: true });
    const cancel = (event) => {
      if (event.type === "touchmove" && Math.hypot(event.touches[0].clientX - startX, event.touches[0].clientY - startY) < 9) return;
      clearTimeout(timer);
      if (event.type === "touchend" && held && event.cancelable) event.preventDefault();
    };
    for (const name of ["touchmove", "touchend", "touchcancel"]) root.addEventListener(name, cancel, { passive: name === "touchmove" });
    root.addEventListener("contextmenu", (event) => {
      const target = event.target.closest(selector);
      if (!target) return;
      event.preventDefault();
      if (!held) { clearTimeout(timer); action(target, event.clientX, event.clientY, event); }
    });
  };

  /** Notification that slides in when a message lands in another chat. */
  Boo.banner = ({ user, title, text, onOpen }) => {
    if (Boo.game?.running && !Boo.game.paused && !Boo.game.closed) return; // nothing may cover a running game
    $(".banner")?.remove();
    const banner = element(`<button type="button" class="banner glass">${Boo.avatar(user, "small")}<span><b>${escape(title)}</b><em>${escape(text)}</em></span></button>`);
    document.body.append(banner);
    banner.getBoundingClientRect();
    banner.classList.add("open");
    const hide = () => { banner.classList.remove("open"); setTimeout(() => banner.remove(), 300); };
    const timer = setTimeout(hide, 4200);
    banner.addEventListener("click", () => { clearTimeout(timer); hide(); onOpen(); });
    let startY = 0;
    banner.addEventListener("touchstart", (event) => { startY = event.touches[0].clientY; }, { passive: true });
    banner.addEventListener("touchmove", (event) => { if (event.touches[0].clientY < startY - 18) hide(); }, { passive: true });
  };

  Boo.lightbox = (url, caption = "") => {
    const layer = element(`<div class="layer lightbox"><div class="shade"></div><button type="button" class="glass round lightbox-close" aria-label="${Boo.t("close")}">${Boo.icon("close")}</button><img src="${escape(url)}" alt=""><p>${escape(caption)}</p></div>`);
    const picture = $("img", layer);
    let closed = false, release = () => {}, zoom = false;
    const close = (fromHistory) => {
      if (closed) return;
      closed = true;
      if (fromHistory !== true) release();
      layer.classList.remove("open");
      setTimeout(() => layer.remove(), 220);
    };
    release = Boo.pushLayer(close);
    document.body.append(layer);
    layer.getBoundingClientRect();
    layer.classList.add("open");
    layer.addEventListener("click", (event) => { if (event.target !== picture) close(); });
    picture.addEventListener("dblclick", () => { zoom = !zoom; picture.style.transform = zoom ? "scale(2.2)" : ""; });
    let startY = 0;
    picture.addEventListener("touchstart", (event) => { startY = event.touches.length === 1 ? event.touches[0].clientY : NaN; }, { passive: true });
    picture.addEventListener("touchmove", (event) => { const dy = event.touches[0].clientY - startY; if (!zoom && dy) picture.style.transform = `translateY(${dy}px)`; }, { passive: true });
    picture.addEventListener("touchend", (event) => { if (!zoom && Math.abs(event.changedTouches[0].clientY - startY) > 90) close(); else if (!zoom) picture.style.transform = ""; });
    picture.addEventListener("touchcancel", () => { if (!zoom) picture.style.transform = ""; });
  };

  /** iOS keeps the page behind the keyboard; follow the visible part of the screen instead. */
  const viewport = window.visualViewport;
  const fit = () => {
    document.documentElement.style.setProperty("--vh", `${viewport ? viewport.height : innerHeight}px`);
    document.documentElement.style.setProperty("--vt", `${viewport ? viewport.offsetTop : 0}px`);
    document.documentElement.classList.toggle("keyboard", Boolean(viewport && innerHeight - viewport.height > 140));
  };
  fit();
  (viewport || window).addEventListener("resize", fit);
  viewport?.addEventListener("scroll", fit);
})(window.Boo = window.Boo || {});
