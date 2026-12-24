// Background (MV3 service worker on Chrome/Edge, event page on Firefox desktop + Android).
import { api, getSettings, saveSettings } from './settings.js';
import { createSession, googleTranslateLines } from './providers.js';
import { transcribe } from './asr.js';

const CACHE_LIMIT = 80;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- cache ----------
async function cacheGet(key) {
  return (await api.storage.local.get(key))[key] || null;
}
async function cacheSet(key, value) {
  const { cacheIndex = [] } = await api.storage.local.get('cacheIndex');
  const idx = cacheIndex.filter((k) => k !== key);
  idx.push(key);
  const drop = idx.length > CACHE_LIMIT ? idx.splice(0, idx.length - CACHE_LIMIT) : [];
  if (drop.length) await api.storage.local.remove(drop);
  await api.storage.local.set({ [key]: value, cacheIndex: idx });
}
async function cacheClear(prefixMatch) {
  const { cacheIndex = [] } = await api.storage.local.get('cacheIndex');
  const del = cacheIndex.filter((k) => !prefixMatch || k.includes(prefixMatch));
  await api.storage.local.remove(del);
  await api.storage.local.set({ cacheIndex: cacheIndex.filter((k) => !del.includes(k)) });
}

// ---------- translation job ----------
function orderChunks(n, size, startLine) {
  const chunks = [];
  for (let s = 0; s < n; s += size) chunks.push([s, Math.min(n, s + size)]);
  const first = Math.max(0, chunks.findIndex(([s, e]) => startLine >= s && startLine < e));
  return [...chunks.slice(first), ...chunks.slice(0, first)];
}

async function translateWithRetry(session, lines, ctx, settings, post) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await session.translate(lines, ctx);
    } catch (e) {
      lastErr = e;
      post({ type: 'status', text: `${session.name}: ${e.message.slice(0, 120)} — thử lại…` });
      if (/key|API key|401|403|đăng nhập|Unknown provider/i.test(e.message)) break;
      await sleep(1500);
    }
  }
  // Line-count mismatch on a big chunk: split in two and try again.
  if (lines.length > 8 && /mismatch|parse/i.test(lastErr?.message || '')) {
    const mid = Math.ceil(lines.length / 2);
    try {
      const a = await session.translate(lines.slice(0, mid), { ...ctx, after: lines.slice(mid, mid + 3) });
      const b = await session.translate(lines.slice(mid), { ...ctx, after: ctx.after });
      return [...a, ...b];
    } catch (e) { lastErr = e; }
  }
  if (settings.fallbackGoogle && settings.provider !== 'google') {
    post({ type: 'status', text: `Dùng Google Translate dự phòng (${lastErr.message.slice(0, 80)})` });
    return googleTranslateLines(lines, settings.targetLang);
  }
  throw lastErr;
}

async function runJob(port, msg, state) {
  const post = (m) => { if (!state.aborted) try { port.postMessage(m); } catch { state.aborted = true; } };
  const settings = await getSettings();
  const { lines, meta, videoKey } = msg;
  const cacheKey = `tr|${settings.provider}|${settings.targetLang}|${videoKey}`;
  const cached = await cacheGet(cacheKey);
  const tr = cached?.tr?.length === lines.length ? cached.tr : new Array(lines.length).fill(null);
  if (tr.some(Boolean)) post({ type: 'items', start: 0, items: tr });

  let session;
  try {
    session = createSession(settings, meta);
  } catch (e) {
    if (!settings.fallbackGoogle) throw e;
    post({ type: 'status', text: `${e.message} → dùng Google Translate` });
    session = createSession({ ...settings, provider: 'google' }, meta);
  }

  const chunks = orderChunks(lines.length, session.chunkSize, msg.startLine || 0);
  let done = tr.filter(Boolean).length;
  for (const [s, e] of chunks) {
    if (state.aborted) return;
    if (tr.slice(s, e).every((x) => x != null)) continue;
    post({ type: 'status', text: `Đang dịch (${session.name}) ${done}/${lines.length}…` });
    const ctx = {
      before: lines.slice(Math.max(0, s - 6), s).map((src, i) => ({ src, tr: tr[Math.max(0, s - 6) + i] })),
      after: lines.slice(e, e + 3),
    };
    const out = await translateWithRetry(session, lines.slice(s, e), ctx, settings, post);
    out.forEach((t, i) => { tr[s + i] = t; });
    done = tr.filter(Boolean).length;
    await cacheSet(cacheKey, { tr, t: Date.now() });
    post({ type: 'items', start: s, items: out });
  }
  post({ type: 'done', text: `Đã dịch xong ${lines.length} dòng (${session.name})` });
}

api.runtime.onConnect.addListener((port) => {
  if (port.name !== 'translate') return;
  const state = { aborted: false };
  port.onDisconnect.addListener(() => { state.aborted = true; });
  port.onMessage.addListener((msg) => {
    if (msg?.type !== 'start') return;
    runJob(port, msg, state).catch((e) => {
      if (!state.aborted) try { port.postMessage({ type: 'error', text: e.message }); } catch {}
    });
  });
});

// ---------- one-shot messages ----------
api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const handle = async () => {
    switch (msg?.type) {
      case 'getSettings': return getSettings();
      case 'saveSettings': return saveSettings(msg.patch);
      case 'openOptions': return api.runtime.openOptionsPage();
      case 'clearCache': return cacheClear(msg.match);
      case 'cgpt:heartbeat': return true;
      case 'openDownload': {
        const id = Date.now().toString(36);
        const all = await api.storage.local.get(null);
        const old = Object.keys(all).filter((k) => k.startsWith('dlJob:') && Date.now() - (all[k]?.createdAt || 0) > 6 * 3600e3);
        if (old.length) await api.storage.local.remove(old);
        await api.storage.local.set({ [`dlJob:${id}`]: msg.job });
        await api.tabs.create({ url: api.runtime.getURL(`download.html?id=${id}`) });
        return id;
      }
      case 'fetchJson': { // fallback when the content script hits CORS
        const res = await fetch(msg.url, { credentials: 'include' });
        return res.json();
      }
      case 'asr': {
        const key = `asr|${msg.videoKey}`;
        const hit = await cacheGet(key);
        if (hit) return hit.cues;
        const settings = await getSettings();
        const cues = await transcribe(msg, settings.groqKey);
        await cacheSet(key, { cues, t: Date.now() });
        return cues;
      }
      case 'test': {
        const settings = { ...(await getSettings()), ...(msg.override || {}) };
        const lines = ['大家好，欢迎回到我的频道。', '今天我们来聊一聊', '为什么这个东西这么火。'];
        const session = createSession(settings, { title: '测试视频' });
        const out = await session.translate(lines, {});
        return { provider: session.name, out };
      }
      default: return null;
    }
  };
  // Uniform envelope: { ok: true, data } | { ok: false, error }
  handle().then(
    (data) => sendResponse({ ok: true, data }),
    (e) => sendResponse({ ok: false, error: e.message }),
  );
  return true;
});
