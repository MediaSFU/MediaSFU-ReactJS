// One new room per create, and never two rooms for one: the SDK's own Idempotency-Key.
// The pretend server below follows the real rule: a key it has made a room for gets that same room back.
// Run: node tests/roomRequestKey.test.cjs [path of createRoomOnMediaSFU.ts, default this package's]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const entry = path.resolve(process.argv[2] || path.join(__dirname, '../src/methods/utils/createRoomOnMediaSFU.ts'));
const isShared = /mediasfu-shared/.test(entry);

/** A fresh copy of the SDK: a new page load. `disk` is what survives it. */
function loadSdk({ fetch, disk, clock, crypto, localStorage: given }) {
  const cache = new Map();
  const localStorage = given || disk && {
    getItem: (k) => (disk.has(k) ? disk.get(k) : null), setItem: (k, v) => { disk.set(k, String(v)); }, removeItem: (k) => { disk.delete(k); },
  };
  class Clock extends Date { static now() { return clock.now; } }
  const load = (file) => {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    }).outputText;
    vm.runInNewContext(code, {
      exports, fetch, crypto, Date: Clock, console: { warn() {}, info() {}, log() {}, error() {} }, process: { env: {} },
      Promise, Map, Set, Object, Error, JSON, String, Number, Boolean, Math, Array, RegExp, setTimeout: () => 0, clearTimeout() {},
      ...(localStorage ? { localStorage } : {}),
      require: (name) => load([name + '.ts', name + '.tsx', name + '/index.ts'].map((n) => path.resolve(path.dirname(file), n)).find((n) => fs.existsSync(n))),
    }, { filename: file });
    return exports;
  };
  return load(entry).createRoomOnMediaSFU;
}

/** `plan`: what happens to each answer. 'ok', 'lost' (room made, answer lost), 'unheard' (never arrived), or a status. */
function pretendServer(plan) {
  const rooms = new Map();
  const calls = [];
  let made = 0;
  const fetch = async (url, init) => {
    const key = init.headers['Idempotency-Key'];
    const step = plan.shift() || 'ok';
    calls.push({ url, key, body: JSON.parse(init.body) });
    if (step === 'unheard') throw new TypeError('Failed to fetch');
    if (typeof step === 'number') {
      const text = JSON.stringify({ error: 'refused' });
      return { ok: false, status: step, text: async () => text, json: async () => JSON.parse(text) };
    }
    if (!key || !rooms.has(key)) { made += 1; rooms.set(key || `none-${made}`, `room${made}`); }
    const roomName = rooms.get(key) || `room${made}`;
    await new Promise((resolve) => setImmediate(resolve));
    if (step === 'lost') throw new TypeError('Failed to fetch');
    const text = step === 'half' ? '{"roomNa' : JSON.stringify({ roomName, secret: 's'.repeat(64), link: 'https://x', success: true });
    return { ok: true, status: 201, text: async () => text, json: async () => JSON.parse(text) };
  };
  return { fetch, calls, made: () => made };
}

const account = { apiUserName: 'acct123', apiKey: 'b'.repeat(64) };
const payload = (more) => ({ action: 'create', userName: 'host', duration: 60, capacity: 10, eventType: 'conference', ...more });
const setUp = (plan, more = {}) => {
  const server = pretendServer(plan);
  const clock = { now: 1_800_000_000_000 };
  const disk = 'disk' in more ? more.disk : new Map();
  const page = () => loadSdk({ fetch: server.fetch, disk, clock, localStorage: more.localStorage, crypto: 'crypto' in more ? more.crypto : globalThis.crypto });
  return { server, clock, disk, page, create: page() };
};

const cases = {
  'two creates one after the other are two rooms': async () => {
    const { server, create } = setUp([]);
    const a = await create({ payload: payload(), ...account });
    const b = await create({ payload: payload(), ...account });
    assert.equal(server.made(), 2);
    assert.notEqual(a.data.roomName, b.data.roomName);
    assert.notEqual(server.calls[0].key, server.calls[1].key);
  },
  'the answer is lost, the same request again: same key, ONE room': async () => {
    const { server, create, clock } = setUp(['lost']);
    const a = await create({ payload: payload(), ...account });
    assert.equal(a.success, false);
    clock.now += 45_000;
    const b = await create({ payload: payload(), ...account });
    assert.equal(b.success, true);
    assert.equal(b.data.roomName, 'room1');
    assert.equal(server.calls[0].key, server.calls[1].key);
    assert.equal(server.made(), 1);
    const c = await create({ payload: payload(), ...account });
    assert.equal(c.data.roomName, 'room2', 'the next create is a new room again');
  },
  'lost several times, over more than a minute: still ONE room': async () => {
    const { server, create, clock } = setUp(['unheard', 'lost', 'unheard', 'lost']);
    for (let i = 0; i < 5; i += 1) { await create({ payload: payload(), ...account }); clock.now += 60_000; }
    assert.equal(new Set(server.calls.map((c) => c.key)).size, 1);
    assert.equal(server.made(), 1);
  },
  'half an answer counts as lost': async () => {
    const { server, create } = setUp(['half']);
    assert.equal((await create({ payload: payload(), ...account })).success, false);
    await create({ payload: payload(), ...account });
    assert.equal(server.made(), 1);
  },
  'answers that leave it open (500, 502, 504, 409, 429) keep the key': async () => {
    const { server, create } = setUp([500, 502, 504, 409, 429]);
    for (let i = 0; i < 6; i += 1) await create({ payload: payload(), ...account });
    assert.equal(new Set(server.calls.map((c) => c.key)).size, 1);
  },
  'a clear refusal (402, 400) ends it: the next try has a new key': async () => {
    const { server, create } = setUp([402, 400]);
    for (let i = 0; i < 3; i += 1) await create({ payload: payload(), ...account });
    assert.equal(new Set(server.calls.map((c) => c.key)).size, 3);
  },
  'the page is reloaded after the answer was lost: same key': async () => {
    const { server, create, page, disk, clock } = setUp(['lost']);
    await create({ payload: payload({ secureCode: 'hush123' }), ...account });
    assert.ok(![...disk].flat().join(' ').includes('hush123'), 'no passcode in the storage');
    assert.ok(![...disk].flat().join(' ').includes(account.apiKey), 'no API key in the storage');
    clock.now += 31_000;
    await page()({ payload: payload({ secureCode: 'hush123' }), ...account });
    assert.equal(server.made(), 1);
  },
  'after eleven minutes a lost request is forgotten': async () => {
    const { server, create, clock } = setUp(['lost']);
    await create({ payload: payload(), ...account });
    clock.now += 11 * 60_000;
    await create({ payload: payload(), ...account });
    assert.equal(server.made(), 2);
  },
  'another room asked for after a lost answer is another room': async () => {
    for (const other of [{ userName: 'ada' }, { capacity: 20 }, { duration: 30 }, { eventType: 'webinar' }, { secureCode: 'abc12345' }]) {
      const { server, create } = setUp(['lost']);
      await create({ payload: payload(), ...account });
      await create({ payload: payload(other), ...account });
      assert.notEqual(server.calls[0].key, server.calls[1].key, JSON.stringify(other));
    }
    const { server, create } = setUp(['lost']);
    await create({ payload: payload(), ...account });
    await create({ payload: payload(), ...account, apiUserName: 'other123' });
    assert.notEqual(server.calls[0].key, server.calls[1].key, 'another account');
  },
  'a schedule counted from "now" is the same request, another time is not': async () => {
    const { server, create, clock } = setUp(['lost', 'lost']);
    await create({ payload: payload({ scheduledDate: clock.now + 3_600_000 }), ...account });
    clock.now += 40_000;
    await create({ payload: payload({ scheduledDate: clock.now + 3_600_000 }), ...account });
    assert.equal(server.calls[0].key, server.calls[1].key);
    await create({ payload: payload({ scheduledDate: clock.now + 7_200_000 }), ...account });
    assert.notEqual(server.calls[1].key, server.calls[2].key);
  },
  'your own key is sent as it is, to any server': async () => {
    const { server, create } = setUp([]);
    await create({ payload: payload(), ...account, idempotencyKey: 'order-4711' });
    await create({ payload: payload(), ...account, idempotencyKey: 'order-4711', localLink: 'https://rooms.example.org' });
    assert.deepEqual(server.calls.map((c) => c.key), ['order-4711', 'order-4711']);
  },
  'other servers get no key of ours (they may not allow the header)': async () => {
    const { server, create } = setUp([]);
    for (const localLink of ['http://localhost:3000', 'https://rooms.example.org', 'https://mediasfu.example.org']) {
      await create({ payload: payload({ userName: localLink.length + 'x' }), ...account, localLink });
    }
    assert.deepEqual(server.calls.map((c) => c.key), [undefined, undefined, undefined]);
  },
  'without randomUUID (React Native, http pages) keys still differ': async () => {
    const { server, create } = setUp([], { crypto: undefined });
    for (let i = 0; i < 200; i += 1) await create({ payload: payload(), ...account });
    assert.equal(new Set(server.calls.map((c) => c.key)).size, 200);
    assert.ok(server.calls.every((c) => /^[\w-]{16,128}$/.test(c.key)), server.calls[0].key);
  },
};
if (isShared) {
  cases['a localStorage that does not work (Node 25, a page that forbids it) does not stop the create'] = async () => {
    for (const localStorage of [{}, { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {} }]) {
      const { server, create } = setUp([], { localStorage });
      assert.equal((await create({ payload: payload(), ...account })).success, true);
      assert.equal(server.made(), 1);
    }
  };
  cases['a double click shares one key: ONE room'] = async () => {
    const { server, create } = setUp([], { disk: undefined });
    await Promise.all([create({ payload: payload(), ...account }), create({ payload: payload(), ...account })]);
    assert.equal(server.calls.length, 2);
    assert.equal(server.made(), 1);
    await create({ payload: payload(), ...account });
    assert.equal(server.made(), 2);
  };
  cases['a phone storage that fails does not stop the create'] = async () => {
    const { server, create } = setUp(['lost'], { disk: undefined });
    let asked = 0;
    const broken = { getItem: async () => { asked += 1; if (asked > 1) throw new Error('disk'); return null; }, setItem: async (k) => { if (k.includes('create_key')) throw new Error('disk'); }, removeItem: async () => {} };
    await create({ payload: payload(), ...account, pendingRequestStorage: broken });
    asked = 0;
    await create({ payload: payload(), ...account, pendingRequestStorage: broken });
    assert.equal(server.calls.length, 2);
    assert.equal(server.made(), 1);
  };
}

(async () => {
  let failed = 0;
  for (const [name, run] of Object.entries(cases)) {
    try { await run(); console.log('ok   ' + name); } catch (error) { failed += 1; console.error('FAIL ' + name + '\n     ' + error.message); }
  }
  console.log(`${Object.keys(cases).length - failed} of ${Object.keys(cases).length} passed`);
  process.exit(failed ? 1 : 0);
})();
