/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */
// Finishes `dist/esm`, the package as separate modules. An app's build tool takes only what the app uses from it, and
// leaves the room's windows in files of their own.
// 1. Every relative import gets its full file name, which ESM needs. 2. Styles are taken out: an app imports one CSS file.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', 'dist', 'esm');
let files = 0;

const resolve = (from, name) => {
  const base = path.resolve(path.dirname(from), name);
  const found = [`${base}.js`, path.join(base, 'index.js')].find((file) => fs.existsSync(file));
  if (!found) throw new Error(`${path.relative(root, from)} imports ${name}, which is not in dist/esm`);
  const relative = path.relative(path.dirname(from), found).split(path.sep).join('/');
  return relative.startsWith('.') ? relative : `./${relative}`;
};

const finish = (folder) => {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) finish(file);
    else if (entry.name.endsWith('.js')) {
      const code = fs
        .readFileSync(file, 'utf8')
        .replace(/^import\s*["'][^"']+\.css["'];?.*$/gm, '')
        .replace(/(\bfrom\s*|\bimport\s*\(\s*|^import\s*)(["'])(\.{1,2}\/[^"']*|\.{1,2})\2/gm, (all, before, quote, name) =>
          `${before}${quote}${name.endsWith('.js') ? name : resolve(file, name)}${quote}`);
      fs.writeFileSync(file, code);
      files += 1;
    }
  }
};

finish(root);
fs.writeFileSync(
  path.join(root, 'package.json'),
  `${JSON.stringify({ type: 'module', sideEffects: ['./main.js', './utils/injectCriticalStyles.js'] }, null, 2)}\n`,
);
console.log(`dist/esm: ${files} modules`);
