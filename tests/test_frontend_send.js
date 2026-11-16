const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

class FakeElement {
  constructor(selector) {
    this.selector = selector;
    this.listeners = {};
    this.attributes = {};
    this.classes = new Set();
    this.classList = {
      add: (value) => this.classes.add(value),
      remove: (value) => this.classes.delete(value),
      toggle: (value) => this.classes.has(value) ? this.classes.delete(value) : this.classes.add(value),
    };
    this.style = {};
    this.value = "";
    this.disabled = false;
    this.hidden = false;
    this.files = [];
    this.validity = { valid: true };
    this.customValidityMessage = "";
    this.scrollHeight = 38;
    this.scrollTop = 0;
    this.innerHTML = "";
    this.textContent = "";
    this.fields = {};
  }

  addEventListener(name, callback) { this.listeners[name] = callback; }
  setAttribute(name, value) { this.attributes[name] = value; }
  focus() {}
  showModal() {}
  close() {}
  reset() {}
  click() {}
  setCustomValidity(message) { this.customValidityMessage = message; }
  closest() { return null; }
  requestSubmit() { this.dispatch("submit"); }
  dispatch(name) {
    const callback = this.listeners[name];
    if (callback) return callback({ target: this, currentTarget: this, preventDefault() {} });
  }
}

class FakeFormData {
  constructor(form) { this.form = form; }
  entries() { return Object.entries(this.form.fields); }
}

class FakeSocket {
  constructor() {
    this.connected = false;
    this.handlers = {};
    this.requests = [];
  }

  on(name, callback) { this.handlers[name] = callback; return this; }
  timeout() { return this; }
  emit(name, payload, callback) {
    if (name === "send_message") this.requests.push({ payload, callback });
    return this;
  }
  dispatch(name, payload) { this.handlers[name]?.(payload); }
}

function makeResponse(data) {
  return { ok: true, async json() { return data; } };
}

const elements = new Map();
const documentElement = { lang: "en" };
const getElement = (selector) => {
  if (!elements.has(selector)) elements.set(selector, new FakeElement(selector));
  return elements.get(selector);
};
const socket = new FakeSocket();
let keyNumber = 0;
let registerRequests = 0;
const chat = {
  id: 77,
  user: { id: 84, username: "bob_test", display_name: "Bob Test", initials: "BT" },
  name: "Bob Test",
  username: "bob_test",
  initials: "BT",
  color: "#508d81",
  online: true,
  group: false,
  about: "@bob_test on Boogram",
  preview: "",
  time: new Date().toISOString(),
  unread: 0,
  messages: [],
};

const context = {
  console,
  setTimeout,
  clearTimeout,
  Uint8Array,
  Date,
  Math,
  String,
  Number,
  Object,
  Map,
  Promise,
  FormData: FakeFormData,
  document: { querySelector: getElement, documentElement },
  window: {
    crypto: {
      randomUUID() {
        keyNumber += 1;
        return `00000000-0000-4000-8000-${String(keyNumber).padStart(12, "0")}`;
      },
      getRandomValues(bytes) { bytes.fill(7); return bytes; },
    },
    io() { return socket; },
  },
  async fetch(url, options = {}) {
    if (url === "/api/me") {
      return makeResponse({
        user: { id: 42, username: "alice_test", display_name: "Alice Test", initials: "AT" },
        csrf_token: "test-csrf-token",
      });
    }
    if (url === "/api/conversations") return makeResponse({ conversations: [chat] });
    if (url === "/api/conversations/77/messages") return makeResponse({ messages: [] });
    if (url === "/api/username/check") {
      const { username } = JSON.parse(options.body);
      return makeResponse({
        valid: false,
        error_code: "blocked_username",
        error: "This username is not allowed under Boogram's community safety rules.",
        error_ru: "Это имя пользователя не разрешено правилами безопасности сообщества Boogram.",
      });
    }
    if (url === "/api/register") registerRequests += 1;
    throw new Error(`Unexpected API request: ${url}`);
  },
};

async function flush() {
  await new Promise((resolve) => setImmediate(resolve));
  await Promise.resolve();
}

async function main() {
  const source = fs.readFileSync("static/boogram.js", "utf8");
  const template = fs.readFileSync("templates/index.html", "utf8");
  assert.match(template, /name="username" minlength="5" maxlength="25" pattern="\^\[A-Za-z\]\[A-Za-z0-9_\]\{4,24\}\$"/);
  vm.runInNewContext(source, context, { filename: "static/boogram.js" });
  await flush();

  const usernameInput = getElement("#register-form [name=username]");
  for (const username of ["Alex_123", "abcde", "A1234"]) {
    usernameInput.value = username;
    usernameInput.dispatch("input");
    assert.equal(usernameInput.customValidityMessage, "", `${username} should pass frontend validation`);
  }
  for (const username of ["12345", "ab", "abcdefghijklmnopqrstuvwxyz", "Alex-123", "Алексей"]) {
    usernameInput.value = username;
    usernameInput.dispatch("input");
    assert.match(usernameInput.customValidityMessage, /Username must be 5–25 characters/);
  }
  documentElement.lang = "ru";
  usernameInput.value = "Алексей";
  usernameInput.dispatch("input");
  assert.match(usernameInput.customValidityMessage, /Имя пользователя/);
  const registrationForm = getElement("#register-form");
  registrationForm.fields = { username: "f4ke5", display_name: "Test User", password: "valid-password-123" };
  await registrationForm.dispatch("submit");
  assert.match(getElement("#auth-error").textContent, /не разрешено/);
  assert.equal(registerRequests, 0, "moderation rejection must stop before registration POST");
  documentElement.lang = "en";

  socket.connected = true;
  socket.dispatch("connect");
  await flush();

  const form = getElement("#composer-form");
  const input = getElement("#message-input");
  const button = getElement(".send-button");
  input.value = "A quick message";

  for (let attempt = 0; attempt < 8; attempt += 1) form.dispatch("submit");
  assert.equal(socket.requests.length, 1, "rapid submits must issue one request while locked");
  assert.equal(button.disabled, true, "send button locks immediately");
  assert.equal(input.disabled, true, "composer locks while sending");
  assert.equal(button.attributes["aria-busy"], "true");

  const firstRequest = socket.requests[0];
  firstRequest.callback(new Error("ack timeout"));
  assert.equal(button.disabled, false, "send button unlocks after failure");
  assert.equal(input.disabled, false, "composer unlocks after failure");

  form.dispatch("submit");
  assert.equal(socket.requests.length, 2, "user can retry after failure");
  const retry = socket.requests[1];
  assert.equal(retry.payload.idempotency_key, firstRequest.payload.idempotency_key, "retry reuses the same idempotency key");

  const message = {
    id: 9001,
    conversation_id: 77,
    sender_id: 42,
    from: "me",
    text: "A quick message",
    time: new Date().toISOString(),
  };
  retry.callback(null, { ok: true, message_id: message.id, message });
  assert.equal(input.value, "", "successful send clears the composer");
  assert.equal(button.disabled, false, "successful send unlocks the button");

  socket.dispatch("new_message", message);
  await flush();
  const rendered = getElement("#message-scroll").innerHTML;
  assert.equal((rendered.match(/A quick message/g) || []).length, 1, "ack and socket event render one message");

  input.value = "A quick message";
  form.dispatch("submit");
  assert.equal(socket.requests.length, 3);
  assert.notEqual(socket.requests[2].payload.idempotency_key, retry.payload.idempotency_key, "a later intentional identical message gets a fresh key");
  console.log("Frontend rapid-submit, retry, and ack/socket deduplication checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});