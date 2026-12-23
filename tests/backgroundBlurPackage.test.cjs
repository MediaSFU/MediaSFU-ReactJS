// The built package must load background blur only when it is used. A static import of
// @mediapipe/selfie_segmentation (a script with no exports) stops a new Vite 8 app from building.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
// The package is many modules now: look at all of them, together with the one-file build.
const modules = path.join(root, path.dirname(pkg.module));
const esm = [
  ...fs.readdirSync(modules, { recursive: true }).filter((file) => file.endsWith('.js')).map((file) => path.join(modules, file)),
  path.join(root, 'dist', 'main.mjs'),
].map((file) => fs.readFileSync(file, 'utf8')).join('\n');
const name = '@mediapipe/selfie_segmentation';

assert.ok(pkg.dependencies?.[name], `${name} must be a dependency, so a plain install works`);
assert.ok(!pkg.peerDependencies?.[name], `${name} must not also be a peer dependency`);
assert.ok(!new RegExp(`(from|import)\\s*["']${name}["']`).test(esm), `${pkg.module} imports ${name} at load time`);
assert.ok(new RegExp(`import\\(\\s*["']${name}["']\\s*\\)`).test(esm), `${pkg.module} never loads ${name}`);
console.log('backgroundBlurPackage.test: all checks passed');
