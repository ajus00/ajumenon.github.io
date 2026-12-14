// Copies the web app (one level up) into desktop/app so the desktop build uses the same files as the website.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..'), out = path.join(__dirname, 'app');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
for (const f of ['index.html', 'xlsx.full.min.js']) { fs.copyFileSync(path.join(root, f), path.join(out, f)); console.log('copied', f); }
for (const f of fs.readdirSync(path.join(root, 'fonts'))) { fs.copyFileSync(path.join(root, 'fonts', f), path.join(out, 'fonts', f)); console.log('copied fonts/' + f); }
