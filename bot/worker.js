/* ═══════════════════════════════════════════════════════════════════
   ZORO Bot — سازنده‌ی پنل تانل شخصی داخل تلگرام
   ساخته‌ی Z.ROOYAL · نسخه ۱.۰.۰

   مثل بات‌های سازنده‌ی پنل (مدل زئوس): توکن API کلادفلر را در چت می‌دهی،
   بات خودش ورکر را می‌سازد، KV را اتوماتیک می‌سازد و آدرس پنل را می‌دهد.
   چون درخواست‌ها از سمت سرور (همین ورکر) زده می‌شوند، هیچ مشکل CORS یا
   تحریمِ مرورگر وجود ندارد — برای کاربران داخل ایران راه مطمئن‌تر است.

   چرخه‌ی کامل داخل چت:
     · 🚀 ساخت پنل جدید   → توکن → انتخاب حساب → نام → دیپلوی → آدرس
     · 📂 پنل‌های من      → لیست + باز کردن / آپدیت / حذف
     · 📄 ارسال فایل .js  → سورس سفارشی برای دیپلوی بعدی
     · 📖 راهنما / ℹ️ درباره

   راه‌اندازی (خلاصه — راهنمای کامل در bot/README.md):
     ۱) با @BotFather یک بات بساز و توکنش را بگیر.
     ۲) یک ورکر با همین کد دیپلوی کن و KV با binding «ZORO_BOT_KV» وصل کن.
     ۳) متغیرهای BOT_TOKEN و (اختیاری) OWNER_ID و REPO_RAW را ست کن.
     ۴) یک‌بار این آدرس را باز کن:  api.telegram.org/bot<TOKEN>/setWebhook?url=<آدرس ورکر>

   ⚖ انطباق با قوانین: بات فقط روی حساب خودِ کاربر دیپلوی می‌کند؛ توکن‌ها
     در KV خودِ همان کاربر می‌مانند و هیچ داده‌ای جای دیگر نمی‌رود.
   ═══════════════════════════════════════════════════════════════════ */

const BOT_VERSION = '1.0.0';
const MAKER = 'Z.ROOYAL';
const CF_API = 'https://api.cloudflare.com/client/v4';
const KV_NAME = 'zoro-kv';   // فضای KV که پنل ZORO استفاده می‌کند

/* ── کلیدهای KV ── */
const kState = c => `state:${c}`;    // وضعیت مکالمه‌ی ساخت پنل
const kPanels = c => `panels:${c}`;  // لیست پنل‌های این کاربر
const kSrc = c => `src:${c}`;        // سورس سفارشی (کد ورکر ارسالی کاربر)

/* ══════════════ ابزارهای متن ══════════════ */
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
const div = '━━━━━━━━━━━━━━━━━━';
function progress(done, total) {
  let s = '';
  for (let i = 0; i < total; i++) s += i < done ? '▰' : '▱';
  return s;
}
const sanitizeName = s => String(s).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-').slice(0, 61);
const codeVersion = code => (String(code).match(/ZORO_VERSION\s*=\s*["']([^"']+)["']/) || [])[1] || '?';

/* ══════════════ تلگرام ══════════════ */
async function tg(env, method, payload) {
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = await r.json().catch(() => null);
  if (!j || !j.ok) {
    const desc = j && j.description ? j.description : method + ' failed';
    throw new Error('TG ' + desc);
  }
  return j.result;
}
async function send(env, chatId, text, keyboard) {
  return tg(env, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    ...(keyboard ? { reply_markup: keyboard } : {}),
  });
}
async function edit(env, chatId, msgId, text, keyboard) {
  try {
    return await tg(env, 'editMessageText', {
      chat_id: chatId, message_id: msgId, text,
      parse_mode: 'HTML', link_preview_options: { is_disabled: true },
      ...(keyboard ? { reply_markup: keyboard } : {}),
    });
  } catch {
    /* اگر پیام قابل ویرایش نبود، به‌جایش پیام جدید بفرست */
    return send(env, chatId, text, keyboard);
  }
}
const answerCb = (env, id, text = '') => tg(env, 'answerCallbackQuery', { callback_query_id: id, ...(text ? { text } : {}) }).catch(() => {});

/* ── کیبوردها ── */
const KB = {
  menu: () => ({ inline_keyboard: [
    [{ text: '🚀 ساخت پنل جدید', callback_data: 'new' }],
    [{ text: '📂 پنل‌های من', callback_data: 'panels' }],
    [{ text: '📄 سورس سفارشی', callback_data: 'srcinfo' }, { text: '📖 راهنما', callback_data: 'help' }],
    [{ text: 'ℹ️ درباره', callback_data: 'about' }],
  ]}),
  cancel: () => ({ inline_keyboard: [[{ text: '✖️ لغو', callback_data: 'cancel' }]] }),
  accounts: list => ({ inline_keyboard: [
    ...list.slice(0, 8).map((a, i) => [{ text: '🏢 ' + esc(a.name || a.id), callback_data: 'acct:' + i }]),
    [{ text: '✖️ لغو', callback_data: 'cancel' }],
  ]}),
  panel: (i, url) => ({ inline_keyboard: [
    [{ text: '🌐 باز کردن پنل', url }, { text: '🔄 آپدیت', callback_data: 'upd:' + i }, { text: '🗑 حذف', callback_data: 'del:' + i }],
    [{ text: '⬅️ منو', callback_data: 'menu' }],
  ]}),
  confirmDel: i => ({ inline_keyboard: [
    [{ text: '🗑 بله، حذف کن', callback_data: 'del2:' + i }, { text: 'انصراف', callback_data: 'panels' }],
  ]}),
};

/* ══════════════ KV ══════════════ */
async function getJson(kv, key, fallback = null) {
  try { const v = await kv.get(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
async function putJson(kv, key, val) { await kv.put(key, JSON.stringify(val)); }
const getState = (env, c) => getJson(env.ZORO_BOT_KV, kState(c));
const setState = (env, c, s) => s ? putJson(env.ZORO_BOT_KV, kState(c), s) : env.ZORO_BOT_KV.delete(kState(c));
const getPanels = (env, c) => getJson(env.ZORO_BOT_KV, kPanels(c), []);
const savePanels = (env, c, p) => putJson(env.ZORO_BOT_KV, kPanels(c), p);

/* ══════════════ API کلادفلر (سمت سرور — بدون CORS) ══════════════ */
async function cfApi(token, path, opts = {}) {
  let r;
  try {
    r = await fetch(CF_API + path, {
      method: opts.method || 'GET',
      headers: { Authorization: 'Bearer ' + token, ...(opts.headers || {}) },
      body: opts.body,
    });
  } catch (e) {
    throw new Error('اتصال به api.cloudflare.com از داخل ورکر برقرار نشد — چند لحظه بعد دوباره امتحان کن.');
  }
  const j = await r.json().catch(() => null);
  if (!j) throw new Error('پاسخ نامعتبر از کلادفلر (' + r.status + ')');
  if (!j.success) {
    const e = j.errors && j.errors[0];
    const err = new Error((e && e.message) || 'خطای کلادفلر ' + r.status);
    err.code = e && e.code;
    err.status = r.status;
    throw err;
  }
  return j.result;
}

/* ── منبع کد ورکر: اول سورس سفارشی، بعد REPO_RAW ── */
async function getWorkerSource(env, chatId) {
  const custom = await env.ZORO_BOT_KV.get(kSrc(chatId));
  if (custom && custom.length > 500) return { code: custom, from: 'سورس سفارشی تو' };
  const raw = env.REPO_RAW;
  if (!raw) throw new Error('منبع کد تنظیم نیست. متغیر REPO_RAW را ست کن (آدرس raw فایل dist/worker.js در ریپوی گیت‌هاب تو) یا یک فایل .js به بات بفرست.');
  const r = await fetch(raw);
  if (!r.ok) throw new Error('دانلود سورس از REPO_RAW ناموفق بود (' + r.status + ')');
  return { code: await r.text(), from: raw };
}

/* ── دیپلوی کامل پنل ZORO با گزارش مرحله‌به‌مرحله ── */
async function deployPanel(env, chatId, token, accountId, name, msgId) {
  const steps = ['سورس ورکر', 'فضای KV', 'آپلود ورکر', 'آدرس عمومی'];
  const total = steps.length;
  let done = 0;
  const render = note => {
    const lines = steps.map((s, i) => {
      const mark = i < done ? '✅' : (i === done ? '⏳' : '·');
      return `${mark} ${s}`;
    }).join('\n');
    return `⚙️ <b>در حال ساخت پنل</b>\n<code>${progress(done, total)}</code>\n\n${lines}${note ? '\n\n<i>' + esc(note) + '</i>' : ''}`;
  };
  const step = async (label, fn) => {
    if (msgId) await edit(env, chatId, msgId, render(label));
    try {
      const out = await fn();
      done++;
      if (msgId) await edit(env, chatId, msgId, render(label + ' ✓'));
      return out;
    } catch (e) {
      if (msgId) await edit(env, chatId, msgId, render(label + ' ✗') + '\n\n<i>' + esc(String(e.message || e)) + '</i>');
      throw e;
    }
  };

  const { code, from } = await step('سورس ورکر', () => getWorkerSource(env, chatId));
  const ver = codeVersion(code);
  if (code.length < 2000) throw new Error('سورس گرفته‌شده خیلی کوچک است (' + code.length + ' بایت) — احتمالاً آدرس REPO_RAW اشتباه است.');

  const kvId = await step('فضای KV', async () => {
    const ns = await cfApi(token, `/accounts/${accountId}/storage/kv/namespaces?per_page=100`);
    const f = (ns || []).find(n => n.title === KV_NAME);
    if (f) return f.id;
    const n = await cfApi(token, `/accounts/${accountId}/storage/kv/namespaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: KV_NAME }),
    });
    return n.id;
  });

  await step('آپلود ورکر', async () => {
    const fd = new FormData();
    const meta = {
      main_module: 'worker.js',
      compatibility_date: '2024-09-23',
      bindings: [{ type: 'kv_namespace', name: 'ZORO_KV', namespace_id: kvId }],
      metadata: { tag: 'zoro-deploy-v' + ver },
    };
    fd.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
    fd.append('worker.js', new Blob([code], { type: 'application/javascript+module' }), 'worker.js');
    await cfApi(token, `/accounts/${accountId}/workers/scripts/${name}`, { method: 'PUT', body: fd });
  });

  const url = await step('آدرس عمومی', async () => {
    await cfApi(token, `/accounts/${accountId}/workers/scripts/${name}/subdomain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    }).catch(() => {});
    const sd = await cfApi(token, `/accounts/${accountId}/workers/subdomain`);
    return `https://${name}.${sd.subdomain}`;
  });

  return { url, version: ver, kvId, from };
}

/* ══════════════ متن‌های ثابت ══════════════ */
const welcome = () =>
  `⚡️ <b>ZORO Deploy Bot</b>  <code>v${BOT_VERSION}</code>\n` +
  `<i>سازنده‌ی پنل تانل شخصی — ساخته‌ی ${MAKER}</i>\n${div}\n` +
  `توکن API کلادفلر را می‌دهی، بات خودش:\n` +
  `  ◈ ورکر پنل را می‌سازد\n` +
  `  ◈ KV را اتوماتیک می‌سازد\n` +
  `  ◈ آدرس ورود پنل را می‌دهد\n` +
  `  ◈ بعداً با یک دکمه آپدیتش می‌کنی\n${div}\n` +
  `<blockquote>ℹ️ برخلاف سایت‌های سازنده، اینجا درخواست‌ها از سرور زده می‌شوند — نه از مرورگر. پس مشکل CORS و تحریمِ api.cloudflare.com اصلاً وجود ندارد.</blockquote>\n` +
  `برای شروع «🚀 ساخت پنل جدید» را بزن یا دستور /new را بفرست.`;

const helpText = () =>
  `📖 <b>راهنمای ZORO Bot</b>\n${div}\n` +
  `<b>۱) توکن API بساز</b>\n` +
  `<blockquote>dash.cloudflare.com/profile/api-tokens → Create Token → Create Custom Token\nسه مجوز لازم:\n<code>Account › Workers Scripts › Edit</code>\n<code>Account › Workers KV Storage › Edit</code>\n<code>Account › Account Settings › Read</code></blockquote>\n` +
  `<b>۲) /new را بزن و توکن را بفرست</b> — بات حساب‌هایت را نشان می‌دهد، نام ورکر را می‌پرسد و همه‌چیز را می‌سازد.\n\n` +
  `<b>۳) بعد از ساخت:</b> اولین باز کردن پنل یک ویزارد سه‌مرحله‌ای دارد (نام کاربری و رمز خودت).\n${div}\n` +
  `<b>دستورها:</b>\n` +
  `  /new — ساخت پنل جدید\n  /panels — لیست پنل‌های من\n  /help — همین راهنما\n  /cancel — لغو عملیات جاری\n\n` +
  `<b>📄 سورس سفارشی:</b> هر وقت فایل <code>.js</code> (همان dist/worker.js) را بفرستی، دیپلوی و آپدیت بعدی از همان استفاده می‌کند.\n\n` +
  `<b>🔒 امنیت:</b> توکن تو فقط در KV خودت روی کلادفلر ذخیره می‌شود و فقط برای ساخت/آپدیت پنل خودت استفاده می‌شود. هیچ داده‌ای به جای دیگری نمی‌رود.\n\n` +
  `<b>⚖ توجه:</b> ZORO پنل تانل «شخصی» است — سرویس VPN عمومی نیست و نباید به دیگران فروخته یا داده شود (قوانین Cloudflare).`;

const aboutText = () =>
  `ℹ️ <b>ZORO Deploy Bot</b>  <code>v${BOT_VERSION}</code>\n${div}\n` +
  `سازنده: <b>${MAKER}</b>\n` +
  `پروژه: پنل تانل شخصی روی Cloudflare Workers\n` +
  `معماری: VLESS over WebSocket · ذخیره‌سازی در KV خودت\n${div}\n` +
  `<blockquote>این پنل یک VPN عمومی نیست؛ برای استفاده‌ی شخصی روی حساب کلادفلر خودت طراحی شده. مسئولیت استفاده با صاحبِ حساب است.</blockquote>`;

const panelLine = p =>
  `◈ <b>${esc(p.name)}</b>  <code>v${esc(p.version || '?')}</code>\n` +
  `  <a href="${esc(p.url)}">${esc(p.url)}</a>\n` +
  `  <i>ساخته‌شده: ${new Date(p.deployedAt || Date.now()).toLocaleDateString('fa-IR')}</i>`;

/* ══════════════ هندلر اصلی آپدیت‌ها ══════════════ */
async function handleUpdate(update, env) {
  const msg = update.message || update.edited_message;
  const cb = update.callback_query;
  const chatId = cb ? cb.message.chat.id : (msg && msg.chat && msg.chat.id);
  if (!chatId) return;

  /* محدودسازی به مالک (اختیاری) */
  const fromId = cb ? cb.from.id : (msg && msg.from && msg.from.id);
  if (env.OWNER_ID && String(fromId) !== String(env.OWNER_ID)) {
    await send(env, chatId, '⛔️ این بات شخصی است و فقط برای سازنده‌اش فعال است.');
    return;
  }

  if (cb) return handleCallback(update.callback_query, env, chatId);
  if (!msg) return;

  /* فایل .js ارسالی → سورس سفارشی */
  if (msg.document && /\.js$/i.test(msg.document.file_name || '')) return saveCustomSource(env, chatId, msg.document);

  const text = String(msg.text || '').trim();
  if (!text) return;

  /* دستورها — همیشه اولویت دارند */
  if (text.startsWith('/start')) {
    await setState(env, chatId, null);
    return send(env, chatId, welcome(), KB.menu());
  }
  if (text.startsWith('/help')) return send(env, chatId, helpText());
  if (text.startsWith('/about')) return send(env, chatId, aboutText());
  if (text.startsWith('/cancel')) {
    await setState(env, chatId, null);
    return send(env, chatId, '✔️ لغو شد. هر وقت خواستی /new بزن.', KB.menu());
  }
  if (text.startsWith('/new')) {
    await setState(env, chatId, { step: 'token' });
    return send(env, chatId, `🚀 <b>ساخت پنل جدید</b>\n${div}\nتوکن API کلادفلر را بفرست.\n\n<i>راهنمای ساخت توکن: /help</i>`, KB.cancel());
  }
  if (text.startsWith('/panels')) return renderPanels(env, chatId);

  /* جریان مکالمه */
  const st = await getState(env, chatId);
  if (!st) {
    /* توکنِ خالی‌فرستاده‌شده بدون /new را هم بپذیر */
    if (/^[A-Za-z0-9_-]{30,200}$/.test(text)) {
      await setState(env, chatId, { step: 'token' });
      return handleToken(env, chatId, text);
    }
    return send(env, chatId, 'دستوری نفهمیدم. از دکمه‌های زیر استفاده کن یا /help را ببین.', KB.menu());
  }

  if (st.step === 'token') {
    if (!/^[A-Za-z0-9_-]{30,200}$/.test(text)) {
      return send(env, chatId, '❌ این شکلِ یک توکن API کلادفلر نیست (فقط حرف، عدد، خط تیره و زیرخط — حداقل ۳۰ کاراکتر). دوباره بفرست یا /cancel.', KB.cancel());
    }
    return handleToken(env, chatId, text);
  }
  if (st.step === 'name') {
    const name = sanitizeName(text);
    if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(name)) {
      return send(env, chatId, '❌ نام ورکر فقط حروف کوچک انگلیسی، عدد و خط تیره — مثل <code>zoro-panel</code>. دوباره بفرست یا /cancel.', KB.cancel());
    }
    const panels = await getPanels(env, chatId);
    if (panels.some(p => p.name === name)) {
      return send(env, chatId, `❌ ورکری به نام <code>${esc(name)}</code> قبلاً ساخته‌ای. یک نام دیگر بزن یا از «📂 پنل‌های من» آپدیتش کن.`, KB.cancel());
    }
    await setState(env, chatId, null);
    return runDeploy(env, chatId, st.token, st.accountId, name);
  }
  await setState(env, chatId, null);
  return send(env, chatId, 'جریان قبلی لغو شد. از منو شروع کن.', KB.menu());
}

/* ── توکن: اعتبارسنجی + انتخاب حساب ── */
async function handleToken(env, chatId, token) {
  const wait = await send(env, chatId, '⏳ در حال بررسی توکن…');
  let accounts;
  try {
    accounts = await cfApi(token, '/accounts?per_page=20');
    if (!accounts || !accounts.length) throw new Error('این توکن به هیچ حسابی دسترسی ندارد — مجوز Account Settings › Read را هم اضافه کن.');
  } catch (e) {
    const m = String(e.message || e);
    const hint = (e.status === 403 || e.code === 9109 || e.code === 10000)
      ? 'توکن رد شد. مطمئن شو هر سه مجوز را دارد:\n<code>Workers Scripts › Edit</code>\n<code>Workers KV Storage › Edit</code>\n<code>Account Settings › Read</code>'
      : m;
    await edit(env, chatId, wait.message_id, `❌ ${esc(hint)}`, KB.cancel());
    return;
  }
  if (accounts.length === 1) {
    await setState(env, chatId, { step: 'name', token, accountId: accounts[0].id, accounts });
    await edit(env, chatId, wait.message_id,
      `✅ توکن معتبر است — حساب: <b>${esc(accounts[0].name || accounts[0].id)}</b>\n${div}\n` +
      `حالا <b>نام ورکر</b> را بفرست (بخشی از آدرس پنل می‌شود):\n<blockquote>مثال: <code>zoro-panel</code>\nآدرس نهایی: https://zoro-panel.····.workers.dev</blockquote>`,
      KB.cancel());
    return;
  }
  await setState(env, chatId, { step: 'acct', token, accounts });
  await edit(env, chatId, wait.message_id,
    `✅ توکن معتبر است — ${accounts.length} حساب پیدا شد.\nکدام حساب؟`, KB.accounts(accounts));
}

/* ── دیپلوی با پیام پیشرفت ── */
async function runDeploy(env, chatId, token, accountId, name) {
  const wait = await send(env, chatId, `⚙️ <b>در حال ساخت پنل</b>\n<code>${progress(0, 4)}</code>`);
  try {
    const res = await deployPanel(env, chatId, token, accountId, name, wait.message_id);
    const panels = await getPanels(env, chatId);
    panels.unshift({ name, url: res.url, accountId, kvId: res.kvId, version: res.version, deployedAt: Date.now(), token });
    await savePanels(env, chatId, panels.slice(0, 10));
    const idx = 0;
    return edit(env, chatId, wait.message_id,
      `🎉 <b>پنل ساخته شد!</b>\n${div}\n` +
      `◈ نام: <b>${esc(name)}</b>\n` +
      `◈ نسخه: <code>v${esc(res.version)}</code>\n` +
      `◈ منبع سورس: <i>${esc(res.from)}</i>\n${div}\n` +
      `🌐 <b>آدرس ورود پنل:</b>\n<a href="${esc(res.url)}">${esc(res.url)}</a>\n\n` +
      `<blockquote>📍 این آدرس در لیست «📂 پنل‌های من» همین بات ذخیره شد — اگر یادت رفت همان‌جا پیدایش می‌کنی.\nبار اول که پنل را باز کنی ویزارد سه‌مرحله‌ای دارد (نام کاربری و رمز).\nدر آپدیت‌های بعدی همه‌ی اکانت‌ها و تنظیمات دست‌نخورده می‌مانند.</blockquote>`,
      KB.panel(idx, res.url));
  } catch (e) {
    return send(env, chatId, `❌ ساخت پنل ناتمام ماند:\n${esc(String(e.message || e))}\n\n<i>می‌توانی دوباره /new بزنی.</i>`, KB.menu());
  }
}

/* ── لیست پنل‌ها ── */
async function renderPanels(env, chatId) {
  const panels = await getPanels(env, chatId);
  if (!panels.length) {
    return send(env, chatId, `📂 لیست پنل‌های تو خالی است.\nبا «🚀 ساخت پنل جدید» اولین پنل را بساز.`, KB.menu());
  }
  const kb = { inline_keyboard: [
    ...panels.slice(0, 8).map((p, i) => ([{ text: `🌐 ${p.name}`, url: p.url }, { text: '🔄 آپدیت', callback_data: 'upd:' + i }, { text: '🗑', callback_data: 'del:' + i }])),
    [{ text: '⬅️ منو', callback_data: 'menu' }],
  ]};
  return send(env, chatId,
    `📂 <b>پنل‌های من</b>  (${panels.length})\n${div}\n` + panels.map(panelLine).join('\n' + div + '\n') +
    `\n\n<i>در آپدیت، KV دست‌نخورده می‌ماند — اکانت‌ها پاک نمی‌شوند.</i>`, kb);
}

/* ── callbackها ── */
async function handleCallback(cb, env, chatId) {
  const data = cb.data || '';
  await answerCb(env, cb.id);

  if (data === 'menu') {
    await setState(env, chatId, null);
    return edit(env, chatId, cb.message.message_id, welcome(), KB.menu());
  }
  if (data === 'new') {
    await setState(env, chatId, { step: 'token' });
    return edit(env, chatId, cb.message.message_id,
      `🚀 <b>ساخت پنل جدید</b>\n${div}\nتوکن API کلادفلر را بفرست.\n\n<i>راهنمای ساخت توکن: /help</i>`, KB.cancel());
  }
  if (data === 'panels') return renderPanels(env, chatId);
  if (data === 'help') return edit(env, chatId, cb.message.message_id, helpText(), { inline_keyboard: [[{ text: '⬅️ منو', callback_data: 'menu' }]] });
  if (data === 'about') return edit(env, chatId, cb.message.message_id, aboutText(), { inline_keyboard: [[{ text: '⬅️ منو', callback_data: 'menu' }]] });
  if (data === 'cancel') {
    await setState(env, chatId, null);
    return edit(env, chatId, cb.message.message_id, '✔️ لغو شد.', KB.menu());
  }
  if (data === 'srcinfo') {
    return edit(env, chatId, cb.message.message_id,
      `📄 <b>سورس سفارشی</b>\n${div}\nفایل <code>.js</code> ورکر (همان <code>dist/worker.js</code>) را مستقیم در همین چت بفرست.\n\n` +
      `<i>از آن به بعد، ساخت و آپدیت از سورس خودت استفاده می‌کند — حتی اگر REPO_RAW ست نشده باشد. فایل جدید جایگزین فایل قبلی می‌شود.</i>`,
      { inline_keyboard: [[{ text: '⬅️ منو', callback_data: 'menu' }]] });
  }
  if (data.startsWith('acct:')) {
    const st = await getState(env, chatId);
    if (!st || st.step !== 'acct') return send(env, chatId, 'این انتخاب منقضی شده — دوباره /new بزن.');
    const a = st.accounts[+data.slice(5)];
    if (!a) return send(env, chatId, 'حساب نامعتبر است.');
    await setState(env, chatId, { step: 'name', token: st.token, accountId: a.id });
    return edit(env, chatId, cb.message.message_id,
      `🏢 حساب: <b>${esc(a.name || a.id)}</b>\n${div}\nحالا <b>نام ورکر</b> را بفرست:\n<blockquote>مثال: <code>zoro-panel</code></blockquote>`, KB.cancel());
  }
  if (data.startsWith('upd:')) {
    const panels = await getPanels(env, chatId);
    const p = panels[+data.slice(4)];
    if (!p) return send(env, chatId, 'پنل پیدا نشد.');
    const wait = await send(env, chatId, `🔄 <b>آپدیت <code>${esc(p.name)}</code></b>\n<code>${progress(0, 4)}</code>`);
    try {
      const res = await deployPanel(env, chatId, p.token, p.accountId, p.name, wait.message_id);
      const i = panels.indexOf(p);
      panels[i] = { ...p, version: res.version, url: res.url, deployedAt: Date.now() };
      await savePanels(env, chatId, panels);
      return edit(env, chatId, wait.message_id,
        `✅ <b>آپدیت کامل شد</b> — <code>${esc(p.name)}</code> الان روی <code>v${esc(res.version)}</code> است.\n${div}\n🌐 ${esc(res.url)}\n\n<i>اکانت‌ها و تنظیمات دست‌نخورده ماندند.</i>`,
        KB.panel(i, res.url));
    } catch (e) {
      return edit(env, chatId, wait.message_id, `❌ آپدیت ناموفق:\n${esc(String(e.message || e))}`, KB.menu());
    }
  }
  if (data.startsWith('del:')) {
    const i = +data.slice(4);
    const panels = await getPanels(env, chatId);
    const p = panels[i];
    if (!p) return send(env, chatId, 'پنل پیدا نشد.');
    return send(env, chatId,
      `🗑 «<b>${esc(p.name)}</b>» حذف شود؟\n\n<i>ورکر از کلادفلر حذف می‌شود و رکوردش از لیست این چت پاک می‌شود. فضای KV نگه داشته می‌شود.</i>`,
      KB.confirmDel(i));
  }
  if (data.startsWith('del2:')) {
    const i = +data.slice(5);
    const panels = await getPanels(env, chatId);
    const p = panels[i];
    if (!p) return send(env, chatId, 'پنل پیدا نشد.');
    let note = '';
    try {
      await cfApi(p.token, `/accounts/${p.accountId}/workers/scripts/${p.name}`, { method: 'DELETE' });
      note = 'ورکر از کلادفلر حذف شد.';
    } catch (e) { note = 'حذف ورکر از کلادفلر ناموفق بود (شاید قبلاً حذف شده) — از لیست پاک شد.'; }
    panels.splice(i, 1);
    await savePanels(env, chatId, panels);
    return edit(env, chatId, cb.message.message_id, `✔️ «${esc(p.name)}» حذف شد. ${esc(note)}`, KB.menu());
  }
}

/* ── ذخیره‌ی سورس سفارشی ── */
async function saveCustomSource(env, chatId, doc) {
  if (doc.file_size > 2_500_000) return send(env, chatId, '❌ فایل بزرگ‌تر از حد مجاز است (حداکثر ۲.۵ مگابایت).');
  try {
    const f = await tg(env, 'getFile', { file_id: doc.file_id });
    const r = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${f.file_path}`);
    if (!r.ok) throw new Error('دانلود فایل ناموفق بود');
    const code = await r.text();
    const ver = codeVersion(code);
    await env.ZORO_BOT_KV.put(kSrc(chatId), code);
    return send(env, chatId,
      `✅ سورس سفارشی ذخیره شد  <code>v${esc(ver)}</code>  (${Math.round(code.length / 1024)}KB)\n` +
      `<i>از دیپلوی/آپدیت بعدی استفاده می‌شود.</i>`, KB.menu());
  } catch (e) {
    return send(env, chatId, `❌ ذخیره‌ی سورس ناموفق بود: ${esc(String(e.message || e))}`);
  }
}

/* ══════════════ ورودی ورکر ══════════════ */
const statusPage = () => `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ZORO Bot — alive</title><style>
body{font-family:Tahoma,sans-serif;background:#06090c;color:#eafff4;display:grid;place-items:center;min-height:100vh;margin:0}
.c{background:rgba(255,255,255,.05);border:1px solid rgba(43,251,143,.25);border-radius:20px;padding:34px 44px;text-align:center;backdrop-filter:blur(8px)}
h1{margin:0 0 6px;font-size:22px}h1 b{color:#2bfb8f}
p{color:#9fb8ab;font-size:13px;margin:4px 0}
.dot{display:inline-block;width:10px;height:10px;border-radius:50%;background:#2bfb8f;box-shadow:0 0 10px #2bfb8f;margin-inline-end:8px}
</style></head><body><div class="c">
<svg width="64" height="64" viewBox="0 0 120 120"><rect x="2" y="2" width="116" height="116" rx="26" fill="#081009" stroke="#1d5c41"/><path d="M53 38 H70 L50 82 H70" fill="none" stroke="#2bfb8f" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/></svg>
<h1>ZORO <b>Bot</b></h1>
<p><span class="dot"></span>فعال است — در تلگرام پیام بده</p>
<p>نسخه ${BOT_VERSION} · ساخته‌ی ${MAKER}</p>
<p style="font-size:11px">این آدرس webhook تلگرام است؛ مستقیم بازش نکن.</p>
</div></body></html>`;

export default {
  async fetch(request, env) {
    if (!env || !env.BOT_TOKEN) return new Response('BOT_TOKEN is not set — see bot/README.md', { status: 503 });
    if (!env.ZORO_BOT_KV) return new Response('KV namespace "ZORO_BOT_KV" is not bound — see bot/README.md', { status: 503 });

    if (request.method === 'GET') {
      const url = new URL(request.url);
      if (url.pathname === '/favicon.ico') return new Response(null, { status: 204 });
      return new Response(statusPage(), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' } });
    }
    if (request.method !== 'POST') return new Response(null, { status: 405 });

    /* امضای مخفی webhook (اختیاری ولی توصیه‌شده) */
    if (env.TG_SECRET && request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TG_SECRET) {
      return new Response('forbidden', { status: 403 });
    }

    let update;
    try { update = await request.json(); } catch { return new Response('bad json', { status: 400 }); }

    try {
      await handleUpdate(update, env);
    } catch (e) {
      /* خطا را به کاربر نشان بده ولی به تلگرام 200 بده تا retry بی‌پایان نشود */
      const chatId = update && ((update.callback_query && update.callback_query.message.chat.id) || (update.message && update.message.chat.id));
      if (chatId) await send(env, chatId, `⚠️ خطای غیرمنتظره:\n${esc(String(e.message || e))}`).catch(() => {});
    }
    return new Response('OK');
  },
};
