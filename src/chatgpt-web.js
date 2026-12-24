// Background side of the "ChatGPT Web" provider.
// Instead of reverse-engineering backend-api (sentinel / proof-of-work / turnstile change constantly),
// we drive a real chatgpt.com tab (temporary chat) through the chatgpt-bridge.js content script.
// The site itself handles its anti-bot checks, so this survives backend changes much better.
import { api } from './settings.js';

const CHAT_URL = 'https://chatgpt.com/?temporary-chat=true';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function storedTabId() {
  try {
    const s = await (api.storage.session || api.storage.local).get('cgptTabId');
    return s.cgptTabId ?? null;
  } catch { return null; }
}
async function storeTabId(id) {
  try { await (api.storage.session || api.storage.local).set({ cgptTabId: id }); } catch {}
}

async function waitComplete(tabId, timeout = 45000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const tab = await api.tabs.get(tabId);
    if (tab.status === 'complete') return;
    await sleep(500);
  }
}

async function waitBridge(tabId, timeout = 45000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      last = await api.tabs.sendMessage(tabId, { type: 'cgpt:ping' });
      if (last?.ready) return last;
    } catch {}
    await sleep(1000);
  }
  throw new Error(last ? 'Không tìm thấy ô chat trên chatgpt.com (hãy mở tab ChatGPT, đăng nhập và tắt popup nếu có)' : 'Không kết nối được tab chatgpt.com');
}

async function getTab(fresh) {
  let id = await storedTabId();
  if (id != null) {
    try { await api.tabs.get(id); } catch { id = null; }
  }
  if (id == null) {
    const tab = await api.tabs.create({ url: CHAT_URL, active: false });
    id = tab.id;
    await storeTabId(id);
  } else if (fresh) {
    await api.tabs.update(id, { url: CHAT_URL });
    await sleep(800);
  }
  await waitComplete(id);
  await waitBridge(id);
  return id;
}

export async function chatgptNewChat() {
  await getTab(true);
}

export async function chatgptAsk(prompt) {
  const id = await getTab(false);
  const res = await api.tabs.sendMessage(id, { type: 'cgpt:ask', prompt, timeoutMs: 240000 });
  if (!res?.ok) throw new Error(`ChatGPT Web: ${res?.error || 'no response'}`);
  return res.text;
}
