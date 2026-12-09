const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p));
const same = (a, b, label) => {
  if (!read(a).equals(read(b))) throw new Error(`Vercel public asset is out of sync: ${label}`);
};
for (const file of ['premium.css','premium.js','manifest.json','icon-192.png','icon-512.png','downloads/habit-tracker.apk','downloads/version.txt']) {
  same(`static/${file}`, `public/static/${file}`, file);
}
same('static/sw.js', 'public/sw.js', 'root service worker');
same('static/assetlinks.json', 'public/.well-known/assetlinks.json', 'Digital Asset Links');
const html = read('templates/index.html').toString();
if (!html.includes("navigator.serviceWorker.register('/sw.js')")) throw new Error('The app must register a root-scoped service worker');
const app = read('app.py').toString();
if (!/app\s*=\s*Flask\(/.test(app)) throw new Error('Vercel Flask WSGI app entrypoint is missing');
if (!app.includes("@app.route('/api/notifications/dispatch', methods=['GET', 'POST'])")) throw new Error('Vercel GET cron support is missing');
if (!fs.existsSync(path.join(root, '.python-version'))) throw new Error('Pinned Python version is missing');
if (!fs.existsSync(path.join(root, 'public/.well-known/assetlinks.json'))) throw new Error('Vercel Digital Asset Links file is missing');
console.log('Vercel deployment layout and mirrored public assets passed.');
