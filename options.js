import { api, LANGS, PROVIDERS, getSettings, saveSettings } from './src/settings.js';

const $ = (id) => document.getElementById(id);
const FIELDS = ['targetLang', 'provider', 'geminiKey', 'geminiModel', 'openaiBase', 'openaiKey', 'openaiModel', 'groqKey', 'fallbackGoogle', 'glossary', 'displayMode', 'fontScale', 'enabled'];
const REQUIRED_ORIGINS = api.runtime.getManifest().host_permissions;

for (const [v, t] of Object.entries(LANGS)) $('targetLang').add(new Option(t, v));
for (const [v, t] of Object.entries(PROVIDERS)) $('provider').add(new Option(t, v));

function showProvider() {
  document.querySelectorAll('.p').forEach((el) => el.classList.toggle('on', el.dataset.p === $('provider').value));
}

function read() {
  const out = {};
  for (const f of FIELDS) {
    const el = $(f);
    out[f] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value.trim();
  }
  return out;
}

async function load() {
  const s = await getSettings();
  for (const f of FIELDS) {
    const el = $(f);
    if (el.type === 'checkbox') el.checked = !!s[f];
    else el.value = s[f];
  }
  $('fontScaleVal').textContent = `${s.fontScale}×`;
  showProvider();
  await refreshPerms();
}

function msg(el, text, kind) {
  $(el).textContent = text;
  $(el).className = `msg ${kind || ''}`;
}

let granted = new Set();
async function refreshPerms() {
  const all = await api.permissions.getAll().catch(() => ({ origins: REQUIRED_ORIGINS }));
  granted = new Set(all.origins || []);
  $('permWarn').classList.toggle('on', !REQUIRED_ORIGINS.every((o) => granted.has(o)));
}

// permissions.request must run synchronously inside the click handler (user gesture), before any await.
function requestOrigins() {
  const origins = [...REQUIRED_ORIGINS];
  const v = read();
  if (v.provider === 'openai' && v.openaiBase) {
    try { origins.push(`${new URL(v.openaiBase).origin}/*`); } catch {}
  }
  const missing = origins.filter((o) => !granted.has(o));
  if (!missing.length) return Promise.resolve(true); // avoid a prompt (it closes the popup on Firefox)
  return api.permissions.request({ origins: missing }).then((ok) => { refreshPerms(); return ok; }, () => false);
}

$('provider').addEventListener('change', showProvider);
$('fontScale').addEventListener('input', () => { $('fontScaleVal').textContent = `${$('fontScale').value}×`; });

$('grant').addEventListener('click', async () => {
  const ok = await requestOrigins();
  $('permWarn').classList.toggle('on', !ok);
});

$('save').addEventListener('click', async () => {
  const values = read();
  const req = requestOrigins(); // must start inside the user gesture
  await saveSettings(values);
  await req;
  msg('saveMsg', 'Đã lưu ✓', 'ok');
  setTimeout(() => msg('saveMsg', ''), 2000);
});

$('test').addEventListener('click', async () => {
  await requestOrigins();
  msg('testMsg', 'Đang dịch thử… (ChatGPT Web có thể mất 10–30 giây)');
  const res = await api.runtime.sendMessage({ type: 'test', override: read() });
  if (res?.ok) msg('testMsg', `${res.data.provider}:\n${res.data.out.join('\n')}`, 'ok');
  else msg('testMsg', `Lỗi: ${res?.error}`, 'err');
});

$('clearCache').addEventListener('click', async () => {
  await api.runtime.sendMessage({ type: 'clearCache' });
  msg('saveMsg', 'Đã xóa bộ nhớ đệm', 'ok');
});

load();
