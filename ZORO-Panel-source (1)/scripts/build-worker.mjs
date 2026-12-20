/* بیلد ورکر ZORO — پنل، استایل، فونت‌ها و کتابخانه QR را داخل
   src/worker.js ادغام می‌کند تا یک فایل واحد برای کلادفلر ساخته شود.
   اجرا:  node scripts/build-worker.mjs  */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url)) + '/..';
const panelDir = path.join(root, 'panel');

let html = await readFile(path.join(panelDir, 'index.html'), 'utf8');
let css = await readFile(path.join(panelDir, 'app.css'), 'utf8');
const appJs = await readFile(path.join(panelDir, 'app.js'), 'utf8');
const qrJs = await readFile(path.join(panelDir, 'assets/qr.min.js'), 'utf8');

/* فونت‌ها را به‌صورت data-URI داخل CSS جاسازی کن (بدون CDN — سازگار با همه اینترنت‌ها) */
const fontRe = /url\('(assets\/[^']+)'\)/g;
for (const m of [...css.matchAll(fontRe)]) {
  const rel = m[1];
  const data = await readFile(path.join(panelDir, rel));
  css = css.replace(`url('${rel}')`, () => `url(data:font/woff2;base64,${data.toString('base64')})`);
}

html = html.replace('<link rel="stylesheet" href="app.css">', () => `<style>\n${css}\n</style>`);
html = html.replace('<script src="assets/qr.min.js"></script>', () => `<script>\n${qrJs}\n</script>`);
html = html.replace('<script src="app.js"></script>', () => `<script>\n${appJs}\n</script>`);

if (/<link rel="stylesheet"|app\.js"\/>|assets\/qr/.test(html)) {
  console.error('!! بعضی فایل‌ها inline نشدند — اسم تگ‌ها را در index.html بررسی کن');
  process.exit(1);
}

/* ورکر را در همان فایل منبع به‌روزرسانی کن (idempotent: هم placeholder اولیه و هم خروجی قبلی را جایگزین می‌کند) */
const workerPath = path.join(root, 'src/worker.js');
let worker = await readFile(workerPath, 'utf8');
const panelRe = /const PANEL_HTML = "(?:__ZORO_PANEL_HTML__|(?:[^"\\]|\\.)*)";/;
if (!panelRe.test(worker)) {
  console.error('!! جای ثابت PANEL_HTML در src/worker.js پیدا نشد');
  process.exit(1);
}
worker = worker.replace(panelRe, () => 'const PANEL_HTML = ' + JSON.stringify(html) + ';');
await writeFile(workerPath, worker);

const size = Buffer.byteLength(worker, 'utf8');
console.log(`✓ بیلد کامل شد — src/worker.js  (${(size / 1024).toFixed(0)} KB)`);
