/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */
// The built package: separate modules an app can take from, three doors, and a stylesheet that stays inside the room.
// Run after `npm run buildnpm`: node tests/packageParts.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const postcss = require('postcss');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const esm = path.join(root, 'dist', 'esm');

for (const [door, targets] of Object.entries(pkg.exports)) {
  for (const file of typeof targets === 'string' ? [targets] : Object.values(targets)) {
    assert.ok(fs.existsSync(path.join(root, file)), `${door} points to ${file}, which was not built`);
  }
}

// What a page loads at the start, following only the fixed imports.
const reached = (entry) => {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const code = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(code, /["'][^"']+\.css["']/, `${file} imports a stylesheet`);
    for (const [, name] of code.matchAll(/^(?:import|export)\b[^;]*?["'](\.[^"']+)["']/gm)) {
      const target = path.resolve(path.dirname(file), name);
      assert.ok(fs.existsSync(target), `${file} imports ${name}`);
      visit(target);
    }
  };
  visit(path.join(esm, entry));
  return [...seen].map((file) => path.relative(esm, file).split(path.sep).join('/'));
};
const headless = reached('methods/utils/headless/index.js');
assert.ok(!headless.some((file) => /^components/.test(file)), 'your own screens must not load ours');
assert.ok(!reached('methods/utils/joinRoomOnMediaSFU.js').some((file) => /^components|SocketManager/.test(file)));
const room = fs.readFileSync(path.join(esm, 'components_modern/mediasfu_components/ModernMediasfuGeneric.js'), 'utf8');
for (const part of ['ModernMenuModal', 'ModernMessagesModal', 'ModernRecordingModal', 'Whiteboard']) {
  assert.match(room, new RegExp(`import\\("[^"]*${part}\\.js"\\)`), `${part} must load when it is opened`);
}

const styles = postcss.parse(fs.readFileSync(path.join(root, 'dist', 'room.css'), 'utf8'));
styles.walkRules((rule) => {
  if (rule.parent.type === 'atrule' && /keyframes$/.test(rule.parent.name)) return;
  for (const selector of rule.selectors) {
    assert.match(selector, /^:where\(\.MediaSFU|\.MediaSFU|mediasfu|#screenboard-interface|#whiteboard/i, `${selector} would count outside the room`);
  }
});
const size = fs.statSync(path.join(root, 'dist', 'room.css')).size;
assert.ok(size > 20000 && size < 70000, `dist/room.css has ${size} bytes`);
console.log(`package parts ok: ${headless.length} modules for own screens, room.css ${Math.round(size / 1024)} KB`);
