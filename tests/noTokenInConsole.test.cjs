// When a required value is missing, connectIps says so in the browser's console, without anything that opens the room.
// Run: node tests/noTokenInConsole.test.cjs            the built file too: node tests/noTokenInConsole.test.cjs dist/main.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const util = require('node:util');
const ts = require('typescript');

const TOKEN = 'token-'.padEnd(64, '7'), KEY = 'key-'.padEnd(64, '9');
const said = [];
const listen = (...words) => said.push(words.map((word) => util.inspect(word, { depth: 12, showHidden: true })).join(' '));
const quiet = Object.fromEntries(['log', 'info', 'warn', 'error', 'debug'].map((name) => [name, listen]));
const module_ = { exports: {} };
const source = fs.readFileSync(path.join(__dirname, '../src/consumers/connectIps.ts'), 'utf8');
new Function('module', 'exports', 'require', 'console', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(module_, module_.exports, () => ({}), quiet);

(async () => {
  // A socket keeps what it was opened with, the token as well.
  const socket = { id: 'x', io: { opts: { query: { apiToken: TOKEN, apiKey: KEY } } } };
  const all = { consume_sockets: [{ ca: socket }], remIP: ['ca'], apiUserName: 'somebody', apiKey: KEY, apiToken: TOKEN, parameters: { roomRecvIPs: [], getUpdatedAllParams: () => ({}) } };
  for (const missing of [{ remIP: undefined }, { apiUserName: '' }, { consume_sockets: undefined }, { apiKey: '', apiToken: '' }]) {
    const before = said.length;
    await module_.exports.connectIps({ ...all, ...missing }).catch(() => {});
    assert.equal(said.length, before + 1, `one line for ${Object.keys(missing)}`);
  }
  for (const line of said) assert.ok(!line.includes(TOKEN) && !line.includes(KEY), `a secret in the console: ${line.slice(0, 120)}`);
  const built = process.argv[2];
  if (built) {
    const code = fs.readFileSync(built, 'utf8'), at = code.indexOf('Missing required parameters');
    assert.ok(at > 0, 'the line is in the built file');
    const call = code.slice(at, at + 260);
    assert.match(call, /apiToken:\s*\w+\s*\?\s*["']set["']\s*:\s*["']missing["']/, call);
    for (const [line] of code.matchAll(/console\.(?:log|info|warn|error|debug)\([^;]{0,400}/g)) assert.doesNotMatch(line.replace(/apiToken:\s*\w+\s*\?\s*["']set["']/g, ''), /\b(apiToken|apiKey)\s*[,:}]/, line.slice(0, 200));
  }
  console.log(`no token in the console: ok${built ? ', in the built file too' : ''}`);
})().catch((error) => { console.error('FAIL', error.message); process.exit(1); });
