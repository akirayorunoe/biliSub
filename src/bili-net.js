// Bilibili CDN rejects requests without a bilibili Referer. Extension-initiated requests
// (background: tabId -1, plus our own download page tab) get the header added via DNR.
// `tabIds` is only allowed in session-scoped rules, so this must be a session rule
// (it is cleared on browser restart, which is fine: we re-create it before every use).
import { api } from './settings.js';

const RULE_ID = 4201;
export const CDN_DOMAINS = ['bilivideo.com', 'bilivideo.cn', 'akamaized.net', 'hdslb.com', 'szbdyd.com'];

export async function ensureRefererRule(extraTabIds = []) {
  const dnr = api.declarativeNetRequest;
  // Keep tab ids added by other callers (e.g. a download page tab that is still fetching
  // while the background runs ASR), so one call does not drop another's header.
  const existing = (await dnr.getSessionRules().catch(() => []))
    .find((r) => r.id === RULE_ID)?.condition?.tabIds || [];
  const tabIds = [...new Set([-1, ...existing, ...extraTabIds])];
  await dnr.updateSessionRules({
    removeRuleIds: [RULE_ID],
    addRules: [{
      id: RULE_ID,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [{ header: 'referer', operation: 'set', value: 'https://www.bilibili.com/' }],
      },
      condition: { tabIds, requestDomains: CDN_DOMAINS },
    }],
  });
}

// Bilibili CDN refuses whole-file GETs (bilivideo.com answers HTTP 567, akamaized.net 403),
// and akamaized.net also refuses open-ended ranges and ranges past the end of the file.
// So: learn the size from a small first range, then fetch bounded chunks. If a mirror fails,
// the next one resumes at the same offset (all mirrors serve the same file).
const PROBE = 1024;
const CHUNK = 8 * 1024 * 1024;

export async function fetchCdnBytes(urls, { onProgress = () => {}, onSize = () => {}, onError = () => {} } = {}) {
  const mirrors = urls.map((u) => u.replace(/^http:/, 'https:'));
  const checkSize = (n) => { try { onSize(n); } catch (e) { e.fatal = true; throw e; } };
  let out = null;
  let got = 0;
  let lastErr = new Error('No URL');
  // Two passes, so one transient failure on every mirror does not abort a long download.
  for (const url of [...mirrors, ...mirrors]) {
    try {
      while (!out || got < out.length) {
        const end = out ? Math.min(got + CHUNK, out.length) - 1 : PROBE - 1;
        const res = await fetch(url, { headers: { Range: `bytes=${got}-${end}` } });
        if (res.status === 200 && got === 0) return await readWhole(res, onProgress, checkSize); // Range ignored
        if (res.status !== 206) throw new Error(`HTTP ${res.status}`);
        const m = /bytes (\d+)-\d+\/(\d+)/.exec(res.headers.get('content-range') || '');
        if (!m || Number(m[1]) !== got) throw new Error(`Content-Range không hợp lệ: ${m?.[0] || 'không có'}`);
        if (!out) {
          checkSize(Number(m[2]));
          out = new Uint8Array(Number(m[2]));
        }
        const before = got;
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (got + value.length > out.length) throw new Error('Dữ liệu vượt kích thước file');
          out.set(value, got);
          got += value.length;
          onProgress(got, out.length);
        }
        if (got === before) throw new Error('Phản hồi rỗng');
      }
      return out;
    } catch (e) {
      if (e.fatal) throw e;
      lastErr = e;
      onError(url, e);
    }
  }
  throw lastErr;
}

async function readWhole(res, onProgress, checkSize) {
  const total = Number(res.headers.get('content-length')) || 0;
  if (total) checkSize(total);
  const chunks = [];
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress(got, total);
  }
  if (!total) checkSize(got);
  const out = new Uint8Array(got);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}
