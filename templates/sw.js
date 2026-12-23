/* Keeps Boogram on the phone, so that it opens without a network. The server fills in the version and the
   list of files with a short print of each, so an update only loads what has changed. */
"use strict";
const VERSION = "{{ version }}", FILES = {{ files | tojson }};
const SHELL = `boogram-app-${VERSION}`, MEDIA = "boogram-media", MOST_MEDIA = 400;
const SOCKET = "{{ socket }}"; // the script of the live connection, kept as well
const BASE = new URL(self.registration.scope).pathname;
const nameOf = (file) => `${BASE}${file}?print=${FILES[file]}`;
/** Without these the app cannot open at all; pictures may arrive later. */
const needed = (file) => !/^static\/(gifts|stickers|games)\//.test(file);

async function keep(cache, file) {
  const name = nameOf(file);
  if (await cache.match(name)) return;
  const known = await caches.match(name); // the previous version had the very same file
  if (known) { await cache.put(name, known); return; }
  const answer = await fetch(`${BASE}${file}?v=${VERSION}`, { cache: "reload", credentials: "same-origin" });
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
  await cache.put(name, answer);
}
/** A few at a time, so that the first visit does not choke. Resolves to how many are still missing. */
async function keepAll(files, strict) {
  const cache = await caches.open(SHELL), waiting = [...files]; let missing = 0;
  const work = async () => { while (waiting.length) { const file = waiting.shift(); try { await keep(cache, file); } catch (error) { if (strict) throw error; missing += 1; } } };
  await Promise.all(Array.from({ length: 6 }, work));
  return missing;
}
/** The page of another version waits for its own worker: it asks for files that are not here. */
const keepThis = async (cache, page) => { if (page.ok && (await page.clone().text()).includes(VERSION)) await cache.put(BASE, page); };
const keepPage = async () => keepThis(await caches.open(SHELL), await fetch(BASE, { cache: "reload", credentials: "same-origin" }));
const keepSocket = async () => { if (!SOCKET) return; const cache = await caches.open(SHELL); if (!await cache.match(SOCKET)) await cache.put(SOCKET, await fetch(SOCKET, { mode: "no-cors" })); };

self.addEventListener("install", (event) => event.waitUntil((async () => {
  await keepPage(); await keepAll(Object.keys(FILES).filter(needed), true);
  await self.skipWaiting();
})()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim())); // quickly: the page waits for this
/** Everything else, whenever the app is opened; what an earlier visit has not managed is picked up here. */
let working = null;
const keepTheRest = () => (working ||= (async () => {
  const missing = await keepAll(Object.keys(FILES), false); await keepSocket().catch(() => {});
  if (!missing) for (const name of await caches.keys()) if (name.startsWith("boogram-app-") && name !== SHELL) await caches.delete(name);
})().finally(() => { working = null; }));

/** The newest page when there is a network, the kept one when there is none or it is very slow. */
async function page(request) {
  const cache = await caches.open(SHELL), kept = await cache.match(BASE) || await caches.match(BASE);
  const fresh = fetch(request).then((answer) => { if (answer.ok && new URL(request.url).pathname === BASE) keepThis(cache, answer.clone()).catch(() => {}); return answer; });
  if (!kept) return fresh;
  const slow = new Promise((resolve) => setTimeout(() => resolve(kept.clone()), 3500));
  return Promise.race([fresh.then((answer) => (answer.status >= 500 ? kept.clone() : answer)).catch(() => kept.clone()), slow]);
}
async function own(request, file, url) {
  const cache = await caches.open(SHELL), kept = await cache.match(nameOf(file)) || await caches.match(nameOf(file)), asked = url.searchParams.get("v");
  if (kept && (!asked || asked === VERSION)) return kept;
  try { // a page newer than this worker brings its own version of the files
    const answer = await fetch(request);
    if (answer.ok && !kept && (!asked || asked === VERSION)) cache.put(nameOf(file), answer.clone());
    return answer;
  } catch (error) { if (kept) return kept; throw error; }
}
async function media(request) {
  const cache = await caches.open(MEDIA), kept = await cache.match(request);
  if (kept) return kept;
  const answer = await fetch(request);
  if (answer.status === 200) { cache.put(request, answer.clone()).then(async () => { const names = await cache.keys(); for (const name of names.slice(0, Math.max(0, names.length - MOST_MEDIA))) await cache.delete(name); }).catch(() => {}); }
  return answer;
}
self.addEventListener("fetch", (event) => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== "GET") return;
  if (SOCKET && request.url === SOCKET) { event.respondWith(caches.open(SHELL).then((cache) => cache.match(SOCKET)).then((kept) => kept || fetch(request))); return; }
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;
  const file = url.pathname.slice(BASE.length);
  if (request.mode === "navigate" && !/^(api|media|static)\//.test(file)) event.respondWith(page(request));
  else if (file in FILES) event.respondWith(own(request, file, url));
  else if (file.startsWith("media/") && !request.headers.has("range")) event.respondWith(media(request));
});
self.addEventListener("message", (event) => {
  if (event.data === "keep") event.waitUntil(keepTheRest());
  if (event.data !== "how-much") return;
  event.waitUntil(caches.open(SHELL).then((cache) => cache.keys()).then((names) => event.ports[0].postMessage({ done: names.filter((name) => name.url.includes("?print=")).length, total: Object.keys(FILES).length })));
});
