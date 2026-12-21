/* سرور توسعه‌ی محلی ZORO — پنل را بدون دیپلوی روی کلادفلر تست می‌کند.
   همان API ورکر را در حافظه شبیه‌سازی می‌کند (تانل WS ندارد).
   اجرا:  node scripts/dev-server.mjs   →  http://127.0.0.1:8787   */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url)) + '/..';
const panelDir = path.join(root, 'panel');
const PORT = process.env.PORT || 8787;

const enc = new TextEncoder();
const state = {
  setup: false,
  auth: null,          // {username, salt, hash, iter}
  secret: null,
  settings: {
    tunnelPath: '/tunnel', proxyIP: '', apiKey: '', subToken: '',
    repoUrl: 'https://github.com/YOUR-USERNAME/ZORO',
    telegramToken: '', telegramChat: '',
  },
  users: [],
  stats: { subFetches: 42 },
  sessions: new Set(),
};

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const randHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const newUuid = () => crypto.randomUUID();
const b64FromUtf8 = s => Buffer.from(s, 'utf8').toString('base64');

async function pbkdf2(password, saltHex, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const salt = Uint8Array.from(saltHex.match(/../g), h => parseInt(h, 16));
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, key, 256));
}
function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra },
  });
}
function authed(req, url) {
  const key = req.headers.get('x-api-key') || url.searchParams.get('key');
  if (state.settings.apiKey && key === state.settings.apiKey) return true;
  const c = (req.headers.get('cookie') || '').split(';').map(s => s.trim());
  const tok = c.find(x => x.startsWith('zoro_s='))?.slice(7);
  return tok && state.sessions.has(tok);
}

async function handleApi(req, url) {
  const p = url.pathname, m = req.method;
  if (p === '/api/status') return json({ setup: state.setup, version: '1.0.0-dev' });
  if (p === '/api/setup' && m === 'POST') {
    const b = await req.json();
    const salt = randHex(16);
    state.auth = { username: b.username || 'admin', salt, hash: await pbkdf2(b.password, salt, 120000), iter: 120000 };
    state.secret = randHex(32);
    state.settings.apiKey = 'zr_' + randHex(24);
    state.settings.subToken = randHex(12);
    state.settings.tunnelPath = b.tunnelPath || '/tunnel';
    state.settings.proxyIP = b.proxyIP || '';
    state.settings.repoUrl = b.repoUrl || state.settings.repoUrl;
    state.settings.telegramToken = b.telegramToken || '';
    state.settings.telegramChat = b.telegramChat || '';
    state.setup = true;
    return json({ ok: true, apiKey: state.settings.apiKey, subToken: state.settings.subToken, subUrl: `${url.origin}/sub/${state.settings.subToken}` });
  }
  if (p === '/api/login' && m === 'POST') {
    const b = await req.json();
    const h = await pbkdf2(b.password || '', state.auth.salt, state.auth.iter);
    if (h !== state.auth.hash || b.username !== state.auth.username) return json({ error: 'bad credentials' }, 401);
    const tok = randHex(32);
    state.sessions.add(tok);
    return json({ ok: true }, 200, { 'Set-Cookie': `zoro_s=${tok}; Path=/; HttpOnly; SameSite=Lax` });
  }
  if (p === '/api/logout' && m === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': 'zoro_s=; Path=/; Max-Age=0' });
  if (p === '/api/public/version') return json({ ok: true, version: '1.0.0-dev', maker: 'Z.ROOYAL', latest: null, hasUpdate: false, updateUrl: '' });
  if (!authed(req, url)) return json({ error: 'unauthorized' }, 401);

  /* رله‌ی Cloudflare API — مثل مسیر واقعی ورکر: فقط برای /accounts و با کلید پنل */
  const rm = p.match(/^\/api\/relay(\/.+)$/);
  if (rm && ['GET', 'POST', 'PUT', 'DELETE'].includes(m)) {
    if (!rm[1].startsWith('/accounts')) return json({ error: 'مسیر رله فقط برای /accounts مجاز است' }, 403);
    const h = new Headers();
    const authz = req.headers.get('authorization');
    if (authz) h.set('Authorization', authz);
    const ct = req.headers.get('content-type');
    if (ct) h.set('Content-Type', ct);
    const rr = await fetch('https://api.cloudflare.com/client/v4' + rm[1], { method: m, headers: h, body: m === 'GET' ? undefined : await req.arrayBuffer() });
    return new Response(await rr.text(), { status: rr.status, headers: { 'Content-Type': rr.headers.get('Content-Type') || 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' } });
  }

  if (p === '/api/me') return json({ username: state.auth?.username || 'admin', version: '1.0.0-dev', maker: 'Z.ROOYAL' });
  if (p === '/api/settings' && m === 'GET') return json(state.settings);
  if (p === '/api/settings' && m === 'PUT') { Object.assign(state.settings, await req.json(), { apiKey: state.settings.apiKey, subToken: state.settings.subToken }); return json({ ok: true, settings: state.settings }); }
  if (p === '/api/apikey' && m === 'POST') { state.settings.apiKey = 'zr_' + randHex(24); return json({ ok: true, apiKey: state.settings.apiKey }); }
  if (p === '/api/sub/reset' && m === 'POST') { state.settings.subToken = randHex(12); return json({ ok: true, subToken: state.settings.subToken }); }
  if (p === '/api/password' && m === 'POST') {
    const b = await req.json();
    const h = await pbkdf2(b.oldPassword || '', state.auth.salt, state.auth.iter);
    if (h !== state.auth.hash) return json({ error: 'رمز فعلی اشتباه است' }, 401);
    const salt = randHex(16);
    state.auth = { ...state.auth, salt, hash: await pbkdf2(b.newPassword, salt, 120000), iter: 120000 };
    return json({ ok: true });
  }
  if (p === '/api/users' && m === 'GET') return json({ users: state.users });
  if (p === '/api/users' && m === 'POST') {
    const b = await req.json();
    const mk = name => ({ id: randHex(6), name, uuid: newUuid(), created: Date.now(), expireDays: +b.expireDays || 0, note: b.note || '' });
    const created = [];
    if (b.count) { const n = Math.min(100, +b.count); for (let i = 1; i <= n; i++) created.push(mk(`${b.prefix || 'guest'}-${i}`)); }
    else created.push(mk(b.name || 'user'));
    state.users.push(...created);
    return json({ ok: true, created: created.length, users: created });
  }
  const del = p.match(/^\/api\/users\/([\w-]+)$/);
  if (del && m === 'DELETE') { state.users = state.users.filter(u => u.id !== del[1]); return json({ ok: true }); }
  if (p === '/api/stats') {
    let active = 0, expiring = 0;
    for (const u of state.users) {
      if (!u.expireDays) { active++; continue; }
      const age = (Date.now() - u.created) / 864e5;
      if (age < u.expireDays) active++;
      if (u.expireDays - age <= 7 && u.expireDays - age > 0) expiring++;
    }
    return json({ users: state.users.length, active, expiring, subFetches: state.stats.subFetches });
  }
  if (p === '/api/update') return json({ current: '1.0.0-dev', latest: '1.1.0', hasUpdate: true, url: 'https://github.com/YOUR-USERNAME/ZORO/releases', notes: 'نسخه‌ی نمونه برای تست بنر آپدیت', checkedAt: Date.now() });
  if (p === '/api/backup') return json({ version: 'dev', settings: { ...state.settings, apiKey: '' }, users: state.users });
  if (p === '/api/restore' && m === 'POST') { const b = await req.json(); if (Array.isArray(b.users)) state.users = b.users; return json({ ok: true }); }
  return json({ error: 'not found' }, 404);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,X-API-Key,Authorization',
        'Access-Control-Max-Age': '86400',
      });
      res.end();
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = chunks.length ? Buffer.concat(chunks).toString('utf8') : undefined;
      const fetchReq = new Request(url, {
        method: req.method,
        headers: req.headers,
        body: body,
      });
      const r = await handleApi(fetchReq, url);
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(await r.text());
      return;
    }
    if (url.pathname.startsWith('/sub/')) {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(b64FromUtf8(state.users.map(u => `vless://${u.uuid}@demo.example.com:443?encryption=none&security=tls&sni=demo.example.com&fp=chrome&type=ws&host=demo.example.com&path=%2Ftunnel%3Fed%3D2560#${encodeURIComponent(u.name)}`).join('\n') || 'no-users'));
      return;
    }
    let file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const data = await readFile(path.join(panelDir, file)).catch(() => null);
    if (!data) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) {
    res.writeHead(500); res.end(String(e.message || e));
  }
});
server.listen(PORT, () => console.log(`ZORO dev server → http://127.0.0.1:${PORT}`));
