/* ══════════════ ZORO Panel — app.js (frontend) · Z.ROOYAL ══════════════ */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const state = {
  me: null, settings: null, users: [],
  scan: { running: false, abort: false },
};

/* ── ابزارها ── */
async function api(path, opts = {}, silent = false) {
  const o = { headers: {}, credentials: 'same-origin', ...opts };
  if (o.body && typeof o.body !== 'string') { o.body = JSON.stringify(o.body); o.headers['Content-Type'] = 'application/json'; }
  const res = await fetch(path, o);
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok && !silent) {
    toast((data && data.error) || `خطای ${res.status}`, 'err');
    throw new Error(data && data.error || res.status);
  }
  return data;
}
function toast(msg, kind = 'ok', ms = 3200) {
  const el = document.createElement('div');
  el.className = `toast ${kind === 'ok' ? '' : kind}`;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = '.4s'; setTimeout(() => el.remove(), 400); }, ms);
}
async function copyText(text, tip = 'کپی شد ✓') {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove();
  }
  toast(tip);
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function showScreen(id) { ['screen-setup', 'screen-login', 'screen-app'].forEach(s => $('#' + s).hidden = s !== id); }
function openModal(title, bodyHTML) {
  $('#mo-title').textContent = title;
  $('#mo-body').innerHTML = bodyHTML;
  $('#modal').hidden = false;
}
function closeModal() { $('#modal').hidden = true; }
$('#mo-x').onclick = closeModal;
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-copy]');
  if (b) { const el = $(b.dataset.copy); if (el) copyText(el.value ?? el.textContent); }
});

/* ── پس‌زمینه سه‌بعدی سبک (ذرات + باد خنجر) ── */
(function bg3d() {
  const cv = $('#bg'), ctx = cv.getContext('2d');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let W, H, pts = [], slash = { x: -0.2, y: 0.2, vx: 0.004, vy: 0.003, life: 0 };
  function size() { W = cv.width = innerWidth; H = cv.height = innerHeight; }
  size(); addEventListener('resize', size);
  const N = Math.min(90, Math.floor(innerWidth / 14));
  for (let i = 0; i < N; i++) pts.push({ x: Math.random(), y: Math.random(), z: .3 + Math.random() * .7, s: Math.random() * Math.PI * 2 });
  let mx = .5, my = .5;
  addEventListener('pointermove', e => { mx = e.clientX / innerWidth; my = e.clientY / innerHeight; });
  (function tick(t) {
    ctx.clearRect(0, 0, W, H);
    for (const p of pts) {
      p.s += .01;
      const px = (p.x + Math.sin(p.s + p.z * 6) * .012 + (mx - .5) * .02 * p.z) * W;
      const py = (p.y + Math.cos(p.s * .8 + p.z * 4) * .012 + (my - .5) * .02 * p.z) * H;
      ctx.beginPath();
      ctx.arc(px, py, 1.1 + p.z * 1.6, 0, 7);
      ctx.fillStyle = `rgba(43,251,143,${.08 + p.z * .2})`;
      ctx.fill();
    }
    // باد شمشیر: خط قطری نرم که هر از گاهی می‌گذرد
    slash.life += 1;
    slash.x += slash.vx; slash.y += slash.vy;
    if (slash.x > 1.2) { slash.x = -.25; slash.y = -Math.random() * .3; slash.vx = .003 + Math.random() * .003; }
    const x1 = slash.x * W, y1 = slash.y * H, len = H * .35;
    const g = ctx.createLinearGradient(x1, y1, x1 + len * .5, y1 + len);
    g.addColorStop(0, 'rgba(43,251,143,0)');
    g.addColorStop(.5, 'rgba(43,251,143,.13)');
    g.addColorStop(1, 'rgba(57,200,255,0)');
    ctx.strokeStyle = g; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + len * .5, y1 + len); ctx.stroke();
    requestAnimationFrame(tick);
  })(0);
})();

/* ══════════════ بوت ══════════════ */
(async function boot() {
  let st;
  try { st = await api('/api/status', {}, true); }
  catch { showScreen('screen-login'); $('#lg-err').textContent = 'اتصال به ورکر برقرار نیست — چند لحظه بعد تلاش کن.'; return; }
  if (!st.setup) { showScreen('screen-setup'); initSetup(); return; }
  try {
    const me = await api('/api/me', {}, true);
    await enterApp(me);
  } catch { showScreen('screen-login'); }
})();

/* ══════════════ نصب اولیه ══════════════ */
function initSetup() {
  let step = 1;
  const err = $('#su-err');
  const pass = $('#su-pass');
  pass.addEventListener('input', () => {
    const v = pass.value;
    let sc = Math.min(4, (v.length >= 8) + /[A-Z]/.test(v) + /[0-9]/.test(v) + /[^A-Za-z0-9]/.test(v));
    const m = $('#su-meter');
    m.style.width = (sc * 25) + '%';
    m.style.background = sc <= 1 ? 'var(--danger)' : sc <= 2 ? 'var(--warn)' : 'var(--ac)';
    $('#su-meter-txt').textContent = v ? ['خیلی ضعیف', 'ضعیف', 'متوسط', 'خوب', 'عالی'][sc] : '—';
  });

  function validate1() {
    if (!$('#su-user').value.trim()) return 'نام کاربری را بنویس.';
    if (pass.value.length < 8) return 'رمز عبور حداقل ۸ کاراکتر باشد.';
    if (pass.value !== $('#su-pass2').value) return 'تکرار رمز مطابقت ندارد.';
    return null;
  }
  let creds = null;
  $('#su-next').onclick = () => {
    err.textContent = '';
    if (step === 1) { const e = validate1(); if (e) return err.textContent = e; }
    step = 2;
    render();
  };
  $('#su-back').onclick = () => { step = Math.max(1, step - 1); render(); };
  $('#su-finish').onclick = async () => {
    err.textContent = '';
    const btn = $('#su-finish'); btn.disabled = true;
    if (step === 2) {
      const e = validate1();
      if (e) { btn.disabled = false; return err.textContent = e; }
      try {
        creds = {
          username: $('#su-user').value.trim() || 'admin',
          password: $('#su-pass').value,
        };
        const d = await api('/api/setup', {
          method: 'POST',
          body: {
            ...creds,
            tunnelPath: $('#su-path').value.trim() || '/tunnel',
            proxyIP: $('#su-proxyip').value.trim(),
            repoUrl: $('#su-repo').value.trim(),
            telegramToken: $('#su-tgToken').value.trim(),
            telegramChat: $('#su-tgChat').value.trim(),
          },
        });
        $('#su-apikey').textContent = d.apiKey;
        $('#su-sublink').textContent = d.subUrl;
        step = 3;
        render();
      } catch (e) { err.textContent = 'خطا در نصب: ' + e.message; }
    } else if (step === 3 && creds) {
      // ورود خودکار پس از نصب
      try {
        await api('/api/login', { method: 'POST', body: creds });
        const me = await api('/api/me', {}, true);
        await enterApp(me);
        btn.disabled = false;
        return;
      } catch { err.textContent = 'نصب انجام شد ولی ورود ناموفق بود — از صفحه‌ی ورود وارد شو.'; }
    }
    btn.disabled = false;
  };
  function render() {
    $$('.su-step').forEach(el => el.hidden = +el.dataset.step !== step);
    $$('.stepper .step').forEach(el => el.classList.toggle('active', +el.dataset.s <= step));
    $('#su-back').hidden = step === 1;
    $('#su-next').hidden = step !== 1;
    $('#su-finish').hidden = step === 1;
    $('#su-finish').textContent = step === 2 ? 'نصب نهایی و ساخت کلید' : 'ورود به پنل';
  }
}

/* ══════════════ ورود ══════════════ */
$('#lg-btn').onclick = doLogin;
$('#lg-pass').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
async function doLogin() {
  const err = $('#lg-err'); err.textContent = '';
  const btn = $('#lg-btn'); btn.disabled = true;
  try {
    await api('/api/login', { method: 'POST', body: { username: $('#lg-user').value.trim(), password: $('#lg-pass').value } });
    const me = await api('/api/me', {}, true);
    await enterApp(me);
  } catch (e) { err.textContent = 'نام کاربری یا رمز عبور اشتباه است.'; }
  btn.disabled = false;
}
$('#btn-logout').onclick = async () => { try { await api('/api/logout', { method: 'POST' }, true); } catch {} location.reload(); };

/* ══════════════ اپ اصلی ══════════════ */
async function enterApp(me) {
  state.me = me;
  showScreen('screen-app');
  $('#tb-user').textContent = me.username;
  $('#tb-ver').textContent = 'v' + me.version;
  await Promise.all([loadSettings(), loadUsers(), loadStats(), loadUpdate()]);
  switchTab('dash');
}
async function loadSettings() {
  state.settings = await api('/api/settings');
  const s = state.settings;
  $('#dash-host').textContent = location.host;
  $('#dash-path').textContent = s.tunnelPath;
  $('#tun-host').textContent = location.host;
  $('#tun-path').textContent = s.tunnelPath + ' (WS + TLS)';
  $('#tun-sni').textContent = location.host;
  $('#tun-proxyip').textContent = s.proxyIP || 'غیرفعال';
  $('#se-apikey').textContent = s.apiKey;
  $('#se-sublink').textContent = subUrl();
  $('#se-path').value = s.tunnelPath;
  $('#se-proxyip').value = s.proxyIP || '';
  $('#se-repo').value = s.repoUrl || '';
  $('#se-tgToken').value = s.telegramToken || '';
  $('#se-tgChat').value = s.telegramChat || '';
  renderRegionPicker();
  refreshUserSelect();
  buildTunnelCfg();
}
async function loadUsers() {
  const d = await api('/api/users');
  state.users = d.users || [];
  renderUsers();
  refreshUserSelect();
  buildTunnelCfg();
}
async function loadStats() {
  const d = await api('/api/stats');
  $('#st-users').textContent = d.users;
  $('#st-active').textContent = d.active;
  $('#st-expiring').textContent = d.expiring;
  $('#st-sub').textContent = d.subFetches;
}
async function loadUpdate() {
  try {
    const d = await api('/api/update');
    $('#dash-ver').textContent = 'v' + d.current;
    $('#dash-update').textContent = d.hasUpdate ? `نسخه‌ی جدید v${d.latest} موجود است` : 'به‌روز ✓';
    const dismissed = localStorage.getItem('zoro-dismiss-' + d.latest);
    if (d.hasUpdate && !dismissed) {
      $('#ub-msg').textContent = `نسخه‌ی جدید ZORO (v${d.latest}) منتشر شده — برای امنیت و فیچرهای جدید آپدیت کن`;
      $('#ub-link').href = d.url || 'https://github.com';
      $('#update-banner').hidden = false;
    }
  } catch { $('#dash-update').textContent = 'نامشخص'; }
}
$('#ub-dismiss').onclick = () => {
  $('#update-banner').hidden = true;
  const t = $('#dash-update').textContent.match(/v([\d.]+)/);
  if (t) localStorage.setItem('zoro-dismiss-' + t[1], '1');
};
$('#dash-check-update').onclick = async () => {
  $('#dash-update').textContent = 'در حال بررسی…';
  await loadUpdate();
  toast($('#update-banner').hidden ? 'آپدیت جدیدی نیست — به‌روز هستی ✓' : 'نسخه‌ی جدید پیدا شد!');
};

/* ── تب‌ها ── */
function switchTab(name) {
  $$('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  $$('.view').forEach(v => v.hidden = v.dataset.view !== name);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
$$('.tab').forEach(b => b.onclick = () => switchTab(b.dataset.tab));

/* ── منطقه‌ی خروج + پرچم‌ها (SVG اختصاصی — بدون ایموجی) ── */
const REGIONS = [
  { id: 'auto', fa: 'خودکار (نزدیک‌ترین)' },
  { id: 'us', fa: 'آمریکا' }, { id: 'ca', fa: 'کانادا' }, { id: 'uk', fa: 'بریتانیا' },
  { id: 'de', fa: 'آلمان' }, { id: 'nl', fa: 'هلند' }, { id: 'fr', fa: 'فرانسه' },
  { id: 'tr', fa: 'ترکیه' }, { id: 'ae', fa: 'امارات' }, { id: 'sg', fa: 'سنگاپور' },
  { id: 'jp', fa: 'ژاپن' }, { id: 'au', fa: 'استرالیا' },
];
const faRegion = id => (REGIONS.find(r => r.id === id) || REGIONS[0]).fa;
const COLO_COUNTRY = {
  IAD:'us', ORD:'us', DFW:'us', LAX:'us', ATL:'us', DEN:'us', SEA:'us', EWR:'us', SJC:'us', MIA:'us', JFK:'us', IAH:'us', PHX:'us', MSP:'us', DTW:'us', SLC:'us', BOS:'us', MCI:'us', PDX:'us', LAS:'us', BWI:'us', CLT:'us', CMH:'us', IND:'us', MKE:'us', MCO:'us', PHL:'us', PIT:'us', RDU:'us', SMF:'us', TPA:'us', ONT:'us', SNA:'us', SAN:'us', AUS:'us', BDL:'us', MEM:'us', MSY:'us', OKC:'us', RIC:'us', ABQ:'us', BOI:'us', BUF:'us', OMA:'us', JAX:'us', BNA:'us', CVG:'us', CLE:'us', STL:'us', MMU:'us', TEB:'us', FNT:'us', GRR:'us', ICT:'us', LIT:'us', DSM:'us', FAR:'us', GTF:'us', HIO:'us', RNO:'us', RDM:'us', TUS:'us', VPS:'us', ORF:'us', CHS:'us', GSP:'us', SAV:'us', BHM:'us', LBB:'us', ELP:'us', DCA:'us', XNA:'us', LSE:'us', CWA:'us', EAU:'us', DLH:'us', FSD:'us',
  YYZ:'ca', YVR:'ca', YOW:'ca', YUL:'ca', YEG:'ca', YWG:'ca', YHZ:'ca', YYC:'ca',
  LHR:'uk', MAN:'uk', EDI:'uk', GLA:'uk', BHX:'uk', LPL:'uk', NCL:'uk', SOU:'uk',
  FRA:'de', HAM:'de', DRS:'de', STR:'de', MUC:'de', DUS:'de', CGN:'de', TXL:'de',
  AMS:'nl', EIN:'nl',
  MRS:'fr', CDG:'fr', LYS:'fr', TLS:'fr', NCE:'fr', BOD:'fr',
  IST:'tr',
  DXB:'ae', FJR:'ae',
  SIN:'sg',
  NRT:'jp', KIX:'jp',
  SYD:'au', MEL:'au', BNE:'au', PER:'au', ADL:'au',
};
const flagSvg = (cc, cls = 'flag-ic') => cc ? `<svg class="${cls}"><use href="#fl-${cc}"/></svg>` : '';

/* ── انتخابگر منطقه‌ی خروج ── */
function renderRegionPicker() {
  const grid = $('#region-grid');
  if (!grid) return;
  const cur = state.settings?.exitRegion || 'auto';
  grid.innerHTML = REGIONS.map(r => `
    <button class="region-btn ${r.id === cur ? 'active' : ''}" data-region="${r.id}">
      <svg class="flag-ic"><use href="#fl-${r.id}"/></svg><span>${r.fa}</span>
    </button>`).join('');
  $$('#region-grid .region-btn').forEach(b => b.onclick = async () => {
    const id = b.dataset.region;
    try {
      await api('/api/settings', { method: 'PUT', body: { exitRegion: id } });
      state.settings.exitRegion = id;
      renderRegionPicker();
      toast(`منطقه‌ی خروج: ${faRegion(id)} — در اسکنر اعمال شد`);
    } catch {}
  });
  $('#region-now').textContent = cur === 'auto'
    ? 'فعلاً «خودکار» است — اسکنر بهترین آیپی را بدون توجه به کشور انتخاب می‌کند.'
    : `فعلاً روی «${faRegion(cur)}» است — اسکنر اول آیپی‌های این کشور را پیشنهاد می‌دهد.`;
}

/* ── ساخت URI ── */
function subUrl() { return `${location.origin}/sub/${state.settings.subToken}`; }
function vlessUri(u, endpoint, port) {
  const useIP = endpoint && endpoint !== location.host;
  const sni = location.host;
  const host = useIP ? sni : endpoint;
  const addr = useIP ? endpoint : endpoint;
  const path = encodeURIComponent(`${state.settings.tunnelPath}?ed=2560`);
  return `vless://${u.uuid}@${addr}:${port}?encryption=none&security=tls&sni=${sni}&fp=chrome&type=ws&host=${host}&path=${path}#${encodeURIComponent(u.name)}`;
}

/* ── کاربران ── */
function uStatus(u) {
  const days = u.expireDays;
  const age = (Date.now() - u.created) / 864e5;
  if (days && age >= days) return 'expired';
  if (days && days - age <= 7) return 'soon';
  return 'ok';
}
function renderUsers() {
  const q = ($('#us-search').value || '').trim().toLowerCase();
  const f = $('#us-filter').value;
  let list = state.users.filter(u => !q || u.name.toLowerCase().includes(q));
  if (f !== 'all') list = list.filter(u => uStatus(u) === f);
  const grid = $('#users-grid');
  if (!list.length) { grid.innerHTML = `<div class="empty glass" style="grid-column:1/-1;padding:1.5rem">${state.users.length ? 'چیزی با این فیلتر پیدا نشد.' : 'هنوز اکانتی نساخته‌ای — دکمه‌ی «+ اکانت جدید» را بزن.'}</div>`; return; }
  grid.innerHTML = list.map(u => {
    const st = uStatus(u);
    const badge = { ok: ['ok', 'فعال'], soon: ['soon', 'رو به انقضا'], expired: ['expired', 'منقضی'] }[st];
    const daysLeft = u.expireDays ? Math.max(0, Math.ceil(u.expireDays - (Date.now() - u.created) / 864e5)) : '∞';
    return `<div class="glass ucard">
      <header><h4>${esc(u.name)}</h4><span class="badge ${badge[0]}">${badge[1]}</span></header>
      <div class="uuid">${esc(u.uuid)}</div>
      <div class="meta">اعتبار: ${daysLeft === '∞' ? 'نامحدود' : daysLeft + ' روز'} · ساخته: ${new Date(u.created).toLocaleDateString('fa-IR')}${u.note ? ' · ' + esc(u.note) : ''}</div>
      <div class="acts">
        <button class="btn ghost sm" data-act="qr" data-id="${u.id}">QR</button>
        <button class="btn ghost sm" data-act="uri" data-id="${u.id}">کپی کانفیگ</button>
        <button class="btn ghost sm" data-act="sub" data-id="${u.id}">لینک اشتراک</button>
        <button class="btn danger sm" data-act="del" data-id="${u.id}">حذف</button>
      </div>
    </div>`;
  }).join('');
  $$('[data-act]', grid).forEach(b => b.onclick = () => userAct(b.dataset.act, b.dataset.id));
}
$('#us-search').addEventListener('input', renderUsers);
$('#us-filter').addEventListener('change', renderUsers);

async function userAct(act, id) {
  const u = state.users.find(x => x.id === id);
  if (!u) return;
  if (act === 'del') {
    openModal('حذف اکانت', `<p style="font-size:.9rem">اکانت «<b>${esc(u.name)}</b>» و همه‌ی کانفیگ‌هایش حذف شود؟</p>
      <div class="form-actions"><button class="btn ghost" onclick="document.getElementById('modal').hidden=true">انصراف</button>
      <button class="btn danger" id="mo-del">حذف قطعی</button></div>`);
    $('#mo-del').onclick = async () => {
      await api('/api/users/' + id, { method: 'DELETE' });
      closeModal(); toast('اکانت حذف شد');
      loadUsers(); loadStats();
    };
    return;
  }
  if (act === 'qr') return showQr(u);
  if (act === 'uri') return copyText(vlessUri(u, location.host, 443), 'کانفیگ کپی شد ✓');
  if (act === 'sub') return copyText(subUrl() + '?user=' + encodeURIComponent(u.name), 'لینک اشتراکِ کاربر کپی شد ✓');
}
function showQr(uri, title = 'کانفیگ QR') {
  openModal(title, `
    <div class="qr-wrap" id="qr-img"></div>
    <div class="uri-box">${esc(uri)}</div>
    <div class="form-actions"><button class="btn ghost sm" data-copy-text="${esc(uri)}">کپی متن</button></div>`);
  const box = $('#qr-img');
  try {
    const qr = qrcode(0, 'M');
    qr.addData(uri);
    qr.make();
    box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2 });
  } catch { box.textContent = 'QR در دسترس نیست — متن کانفیگ را کپی کن.'; }
  const cb = $('#mo-body [data-copy-text]');
  if (cb) cb.onclick = () => copyText(cb.dataset.copyText);
}
$('#us-add').onclick = () => {
  openModal('ساخت اکانت جدید', `
    <label class="field"><span>نام اکانت</span><input id="mu-name" type="text" placeholder="مثلاً ali-phone"></label>
    <label class="field"><span>مدت اعتبار (روز) — خالی = نامحدود</span><input id="mu-days" type="number" min="1" placeholder="مثلاً ۳۰"></label>
    <label class="field"><span>یادداشت (اختیاری)</span><input id="mu-note" type="text"></label>
    <div class="form-actions"><button class="btn ghost" onclick="document.getElementById('modal').hidden=true">انصراف</button>
    <button class="btn primary" id="mu-go">ساخت اکانت</button></div>`);
  $('#mu-go').onclick = async () => {
    const name = $('#mu-name').value.trim();
    if (!name) return toast('نام اکانت را بنویس', 'warn');
    const btn = $('#mu-go'); btn.disabled = true;
    try {
      await api('/api/users', { method: 'POST', body: { name, expireDays: +$('#mu-days').value || 0, note: $('#mu-note').value.trim() } });
      closeModal(); toast(`اکانت «${name}» ساخته شد ✓`);
      loadUsers(); loadStats();
    } catch {} btn.disabled = false;
  };
};
$('#us-bulk').onclick = () => {
  openModal('ساخت گروهی اکانت', `
    <p class="hint mini">پنل به‌صورت خودکار چند اکانت با نام‌های شماره‌دار می‌سازد (مثلاً guest-1، guest-2 …).</p>
    <label class="field"><span>پیشوند نام</span><input id="mb-prefix" type="text" value="guest" dir="ltr"></label>
    <label class="field"><span>تعداد</span><input id="mb-count" type="number" min="1" max="50" value="5" dir="ltr"></label>
    <label class="field"><span>مدت اعتبار (روز) — خالی = نامحدود</span><input id="mb-days" type="number" min="1"></label>
    <div class="form-actions"><button class="btn ghost" onclick="document.getElementById('modal').hidden=true">انصراف</button>
    <button class="btn primary" id="mb-go">ساخت</button></div>`);
  $('#mb-go').onclick = async () => {
    const count = Math.max(1, Math.min(50, +$('#mb-count').value || 1));
    const btn = $('#mb-go'); btn.disabled = true;
    try {
      const d = await api('/api/users', { method: 'POST', body: { count, prefix: $('#mb-prefix').value.trim() || 'guest', expireDays: +$('#mb-days').value || 0 } });
      closeModal(); toast(`${d.created} اکانت ساخته شد ✓`);
      loadUsers(); loadStats();
    } catch {} btn.disabled = false;
  };
};

/* ── تانل ── */
function refreshUserSelect() {
  const sel = $('#tun-user');
  if (!sel) return;
  sel.innerHTML = state.users.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join('') || '<option value="">— اکانتی نیست —</option>';
}
function buildTunnelCfg() {
  const sel = $('#tun-user');
  const u = state.users.find(x => x.id === sel.value);
  const port = $('#tun-port').value;
  const mode = $('#tun-end-mode').value;
  const ip = $('#tun-ip').value.trim();
  let endpoint = location.host;
  if (mode === 'ip') {
    if (!ip) { $('#tun-cfg').value = '// آیپی تمیز را وارد کن (از تب اسکنر)'; return; }
    endpoint = ip;
  }
  $('#tun-cfg').value = u ? vlessUri(u, endpoint, +port) : '// اول از تب کاربران یک اکانت بساز';
}
['#tun-port', '#tun-end-mode', '#tun-ip', '#tun-user'].forEach(s => {
  $(s).addEventListener('change', buildTunnelCfg);
  $(s).addEventListener('input', buildTunnelCfg);
});
$('#tun-copy').onclick = () => copyText($('#tun-cfg').value);
$('#tun-qr').onclick = () => { const v = $('#tun-cfg').value; if (v.startsWith('vless://')) showQr(v, 'QR کانفیگ تانل'); else toast('اول یک کانفیگ معتبر بساز', 'warn'); };

/* ── اسکنر IP تمیز ── */
const CF_BASE = [
  '104.16.', '104.17.', '104.18.', '104.19.', '104.20.', '104.21.', '104.22.', '104.23.', '104.24.', '104.25.', '104.26.', '104.27.',
  '172.64.', '172.65.', '172.66.', '172.67.', '172.68.', '172.69.', '172.70.', '172.71.',
  '162.158.', '162.159.', '141.101.', '108.162.', '190.93.', '188.114.', '198.41.', '103.21.', '103.22.', '103.31.', '173.245.', '131.0.',
];
function randomCfIps(n) {
  const set = new Set();
  while (set.size < n) {
    const p = CF_BASE[Math.floor(Math.random() * CF_BASE.length)];
    set.add(p + (2 + Math.floor(Math.random() * 250)) + '.' + (1 + Math.floor(Math.random() * 253)));
  }
  return [...set];
}
async function probeIp(ip, port) {
  const t0 = performance.now();
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 3500);
  try {
    const r = await fetch(`https://${ip}${port !== 443 ? ':' + port : ''}/cdn-cgi/trace`, { signal: ctl.signal });
    clearTimeout(to);
    const ms = Math.round(performance.now() - t0);
    if (!r.ok) return null;
    const txt = await r.text();
    const m = txt.match(/colo=(\S+)/);
    const loc = txt.match(/loc=(\S+)/);
    return { ip, ms, colo: m ? m[1] : '?', loc: loc ? loc[1] : '?' };
  } catch { clearTimeout(to); return null; }
}
function renderScanResults() {
  const results = state.scan.results || [];
  const tbody = $('#sc-results');
  const filter = $('#sc-filter').value;
  // گزینه‌های فیلتر بر اساس کشورهای پیدا‌شده
  const countries = [...new Set(results.map(r => COLO_COUNTRY[r.colo]).filter(Boolean))];
  const sel = $('#sc-filter');
  const keep = sel.value;
  sel.innerHTML = '<option value="all">همه</option>' + countries.map(c => `<option value="${c}">${faRegion(c)}</option>`).join('');
  sel.value = [...sel.options].some(o => o.value === keep) ? keep : 'all';
  const shown = sel.value === 'all' ? results : results.filter(r => COLO_COUNTRY[r.colo] === sel.value);
  if (!results.length) { tbody.innerHTML = `<tr><td colspan="6" class="empty">آیپی تمیزی پیدا نشد — دوباره با تعداد بیشتر تست کن.</td></tr>`; return; }
  if (!shown.length) { tbody.innerHTML = `<tr><td colspan="6" class="empty">از این اسکن، آیپیِ ${faRegion(sel.value)} پیدا نشد — منطقه را «خودکار» بگذار یا دوباره اسکن کن.</td></tr>`; return; }
  tbody.innerHTML = shown.map((r, i) => {
    const cc = COLO_COUNTRY[r.colo] || '';
    const isBest = filter === 'all' && i === 0;
    return `<tr><td>${i + 1}</td><td class="num ${isBest ? 'best' : ''}">${r.ip}</td><td class="num">${r.ms} ms</td>
      <td><span class="country-cell">${flagSvg(cc)}<span class="num">${r.colo}</span></span></td>
      <td>${isBest ? '<span class="dot-ok"></span>بهترین' : 'تمیز'}</td>
      <td><button class="btn ghost sm" data-ip="${r.ip}" data-cc="${cc}">اعمال در تانل</button></td></tr>`;
  }).join('');
  $$('#sc-results [data-ip]').forEach(b => b.onclick = () => {
    switchTab('tunnel');
    $('#tun-end-mode').value = 'ip';
    $('#tun-ip').hidden = false;
    $('#tun-ip').value = b.dataset.ip;
    buildTunnelCfg();
    const cn = b.dataset.cc ? ` (${faRegion(b.dataset.cc)})` : '';
    toast(`آیپی ${b.dataset.ip}${cn} در سازنده کانفیگ اعمال شد`);
  });
}
$('#sc-filter').addEventListener('change', renderScanResults);
$('#sc-start').onclick = async () => {
  if (state.scan.running) return;
  const n = +$('#sc-count').value;
  const conc = Math.max(1, Math.min(32, +$('#sc-conc').value || 12));
  const ips = randomCfIps(n);
  state.scan = { running: true, abort: false, results: [] };
  $('#sc-start').disabled = true;
  $('#sc-stop').disabled = false;
  const bar = $('#sc-bar'), stat = $('#sc-stat');
  bar.style.width = '0';
  $('#sc-results').innerHTML = '';
  const results = state.scan.results;
  let done = 0, t0 = Date.now();
  const wantRegion = state.settings?.exitRegion || 'auto';
  async function worker() {
    while (!state.scan.abort && ips.length) {
      const ip = ips.pop();
      const r = await probeIp(ip, 443);
      done++;
      bar.style.width = (done / n * 100) + '%';
      stat.textContent = `در حال اسکن… ${done}/${n} · تمیز: ${results.length} · ${((Date.now() - t0) / 1000).toFixed(0)} ثانیه`;
      if (r) results.push(r);
    }
  }
  await Promise.all(Array.from({ length: conc }, worker));
  // اولویت با منطقه‌ی انتخاب‌شده، بعد تأخیر
  if (wantRegion !== 'auto') {
    results.sort((a, b) => (COLO_COUNTRY[b.colo] === wantRegion) - (COLO_COUNTRY[a.colo] === wantRegion) || a.ms - b.ms);
  } else {
    results.sort((a, b) => a.ms - b.ms);
  }
  state.scan.running = false;
  $('#sc-start').disabled = false;
  $('#sc-stop').disabled = true;
  const inRegion = wantRegion !== 'auto' ? results.filter(r => COLO_COUNTRY[r.colo] === wantRegion).length : results.length;
  stat.textContent = (state.scan.abort ? 'اسکن متوقف شد' : 'اسکن کامل شد')
    + ` — ${results.length} آیپی تمیز از ${done} تست`
    + (wantRegion !== 'auto' ? ` · ${inRegion} مورد در منطقه‌ی ${faRegion(wantRegion)}` : '');
  const sel = $('#sc-filter');
  sel.value = (wantRegion !== 'auto' && [...sel.options].some(o => o.value === wantRegion)) ? wantRegion : 'all';
  renderScanResults();
};
$('#sc-stop').onclick = () => { state.scan.abort = true; };

/* ── تنظیمات ── */
$('#se-save').onclick = async () => {
  const btn = $('#se-save'); btn.disabled = true;
  try {
    await api('/api/settings', {
      method: 'PUT',
      body: {
        tunnelPath: $('#se-path').value.trim() || '/tunnel',
        proxyIP: $('#se-proxyip').value.trim(),
        repoUrl: $('#se-repo').value.trim(),
        telegramToken: $('#se-tgToken').value.trim(),
        telegramChat: $('#se-tgChat').value.trim(),
      },
    });
    toast('تنظیمات ذخیره شد ✓');
    await loadSettings();
  } catch {}
  btn.disabled = false;
};
$('#se-api-regen').onclick = () => confirmAction('بازسازی کلید API', 'کلید قبلی باطل می‌شود و همه‌ی ابزارهای متصل باید کلید جدید بگیرند. ادامه؟', async () => {
  const d = await api('/api/apikey', { method: 'POST' });
  $('#se-apikey').textContent = d.apiKey;
  toast('کلید API جدید ساخته شد ✓');
});
$('#se-sub-reset').onclick = () => confirmAction('بازنشانی لینک اشتراک', 'لینک قبلی از کار می‌افتد و باید در کلاینت‌ها لینک جدید بدهی. ادامه؟', async () => {
  await api('/api/sub/reset', { method: 'POST' });
  await loadSettings();
  toast('لینک اشتراک جدید ساخته شد ✓');
});
$('#pw-save').onclick = async () => {
  const btn = $('#pw-save'); btn.disabled = true;
  try {
    await api('/api/password', { method: 'POST', body: { oldPassword: $('#pw-old').value, newPassword: $('#pw-new').value } });
    toast('رمز مدیر تغییر کرد ✓');
    $('#pw-old').value = $('#pw-new').value = $('#pw-new2').value = '';
  } catch {}
  btn.disabled = false;
};
function confirmAction(title, msg, fn) {
  openModal(title, `<p style="font-size:.9rem">${msg}</p>
    <div class="form-actions"><button class="btn ghost" onclick="document.getElementById('modal').hidden=true">انصراف</button>
    <button class="btn primary" id="mo-ok">تأیید</button></div>`);
  $('#mo-ok').onclick = async () => { try { await fn(); closeModal(); } catch {} };
}

/* ── پشتیبان ── */
$('#bk-export').onclick = async () => {
  const d = await api('/api/backup');
  const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `zoro-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  toast('خروجی پشتیبان گرفته شد ✓');
};
$('#bk-import').addEventListener('change', async e => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    await api('/api/restore', { method: 'POST', body: data });
    toast('بازگردانی انجام شد ✓');
    location.reload();
  } catch { toast('فایل نامعتبر است', 'err'); }
  e.target.value = '';
});

/* تم روشن و راهنما */
(() => {
  const st = document.createElement('style');
  st.textContent = 'html.light{filter:invert(1) hue-rotate(180deg);background:#000}html.light img,html.light canvas,html.light svg{filter:invert(1) hue-rotate(180deg)}.zx{position:fixed;left:12px;bottom:80px;z-index:999;display:flex;gap:6px}.zx button{width:38px;height:38px;border-radius:50%;border:1px solid #2bfb8f;background:#081009;color:#fff}.zd{max-width:420px;border-radius:14px;padding:20px;line-height:2;direction:rtl}';
  const box = document.createElement('div'); box.className = 'zx';
  box.innerHTML = '<button title="تم">◐</button><button title="راهنما">؟</button>';
  const help = document.createElement('dialog'); help.className = 'zd';
  help.innerHTML = '<b>شروع سریع</b><br>۱. در تب کاربران اکانت بساز.<br>۲. کانفیگ یا QR را در کلاینت وارد کن.<br>۳. لوکیشن خروج را از بات انتخاب کن.<br><b>اصطلاحات</b><br>UUID: شناسه‌ی اکانت<br>لینک اشتراک: آدرسی که کانفیگ‌ها را به کلاینت می‌دهد<br>PROXY IP: مسیر کمکی برای سایت‌های پشت کلادفلر<br><form method="dialog"><button>بستن</button></form>';
  document.head.append(st); document.body.append(box, help);
  const set = v => document.documentElement.classList.toggle('light', v);
  try { set(localStorage.getItem('zoro-light') === '1'); } catch {}
  box.children[0].onclick = () => { const v = !document.documentElement.classList.contains('light'); set(v); try { localStorage.setItem('zoro-light', v ? '1' : '0'); } catch {} };
  box.children[1].onclick = () => help.showModal();
})();
