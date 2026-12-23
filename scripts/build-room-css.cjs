/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */
// Makes `dist/room.css`: our own styles, and from Bootstrap only what our parts use. Every rule counts inside the room only,
// so your page's own buttons, links and headings stay as they are. `dist/main.css` keeps everything, as before.
const fs = require('node:fs');
const path = require('node:path');
const postcss = require('postcss');
const parser = require('postcss-selector-parser');

const root = path.resolve(__dirname, '..');
// Where the room draws: itself, and the few parts it puts at the end of the page.
const INSIDE = ':where(.MediaSFU, [data-mediasfu], [data-sign-avatar-frame])';

const sources = [];
const collect = (folder) => {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      if (!/^(stories|examples|@types|types)$/.test(entry.name)) collect(file);
    } else if (/\.tsx?$/.test(entry.name) && !/\.(test|stories)\./.test(entry.name) && !/^(App|docs|index\.tsx)/.test(entry.name)) {
      sources.push(fs.readFileSync(file, 'utf8'));
    }
  }
};
collect(path.join(root, 'src'));

// A class counts as used when it stands in a className or classList of our code.
const used = new Set();
for (const source of sources) {
  for (const [, text] of source.matchAll(/(?:className|class|classList\.\w+)\s*[=:(]\s*(\{[^}]*\}|"[^"]*"|'[^']*'|`[^`]*`)/g)) {
    for (const word of text.match(/[A-Za-z][\w-]*/g) ?? []) used.add(word);
  }
}
['show', 'active', 'disabled', 'collapse', 'collapsing', 'fade'].forEach((word) => used.add(word));

const elements = new Set(['a', 'b', 'button', 'canvas', 'code', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'img', 'svg', 'input', 'label', 'li', 'ol', 'ul', 'p',
  'optgroup', 'option', 'select', 'small', 'strong', 'table', 'tbody', 'td', 'textarea', 'th', 'thead', 'tr', 'video']);

const scope = (selector) => {
  let keep = true;
  let page = false;
  const result = parser((all) => {
    all.each((one) => {
      one.walkClasses((node) => {
        if (!used.has(node.value)) keep = false;
      });
      one.walkTags((node) => {
        if (['html', 'body'].includes(node.value)) page = true;
        else if (!elements.has(node.value)) keep = false;
      });
      one.walkPseudos((node) => {
        if (node.value === ':root') page = true;
        if (/^::?(-webkit-file|file-selector|-webkit-date|-webkit-search|-webkit-inner|-webkit-outer|-moz-focus)/.test(node.value)) keep = false;
      });
    });
  }).processSync(selector, { lossless: false });
  if (!keep) return null;
  if (page) return /^(:root|body)(,|$)/.test(result) ? INSIDE : null;
  return `${INSIDE} ${result}`;
};

const bootstrap = postcss.parse(fs.readFileSync(require.resolve('bootstrap/dist/css/bootstrap.min.css'), 'utf8'));
bootstrap.walkRules((rule) => {
  if (rule.parent.type === 'atrule' && /keyframes$/.test(rule.parent.name)) return;
  const selectors = [...new Set(rule.selectors.map(scope).filter(Boolean))];
  if (selectors.length) rule.selectors = selectors;
  else rule.remove();
});
bootstrap.walkComments((comment) => comment.remove());
bootstrap.walkAtRules('charset', (rule) => rule.remove());

bootstrap.prepend(postcss.parse(`${INSIDE}{box-sizing:border-box}`).first);

// Only the variables something still reads.
let removed = true;
while (removed) {
  removed = false;
  const read = new Set([...bootstrap.toString().matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]));
  bootstrap.walkDecls(/^--/, (declaration) => {
    if (!read.has(declaration.prop)) {
      declaration.remove();
      removed = true;
    }
  });
}
bootstrap.walkAtRules(/keyframes$/, (rule) => {
  if (!new RegExp(`animation[^;]*\\b${rule.params}\\b`).test(bootstrap.toString())) rule.remove();
});
bootstrap.walk((node) => {
  if ((node.type === 'rule' || node.type === 'atrule') && node.nodes && node.nodes.length === 0) node.remove();
});

const own = [];
const styles = (folder) => {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) styles(file);
    else if (entry.name.endsWith('.css')) own.push(fs.readFileSync(file, 'utf8'));
  }
};
styles(path.join(root, 'src', 'components'));

const css = `/* mediasfu-reactjs: the room's styles. They count inside the room only. Contains parts of Bootstrap 5 (MIT). */\n${bootstrap.toString()}\n${own.join('\n')}`
  .replace(/\/\*(?! mediasfu)[\s\S]*?\*\//g, '')
  .replace(/\s*\n\s*/g, '\n')
  .replace(/;\n/g, ';')
  .replace(/ ?([{}]) ?\n?/g, '$1')
  .trim();
fs.writeFileSync(path.join(root, 'dist', 'room.css'), `${css}\n`);
console.log(`dist/room.css: ${(css.length / 1024).toFixed(1)} KB`);
