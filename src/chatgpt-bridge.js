// Content script on chatgpt.com. Does nothing unless the extension background asks it to.
// It types the prompt into the real ChatGPT composer, waits for the answer and returns the text.
(() => {
  if (window.__bstBridge) return;
  window.__bstBridge = true;
  const api = globalThis.browser ?? globalThis.chrome;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const SEL = {
    composer: '#prompt-textarea, div[contenteditable="true"][id*="prompt"], textarea[name="prompt-textarea"]',
    send: 'button[data-testid="send-button"], button#composer-submit-button, button[aria-label*="Send" i]',
    stop: 'button[data-testid="stop-button"], button[aria-label*="Stop" i]',
    assistant: '[data-message-author-role="assistant"]',
  };
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);

  async function waitFor(fn, timeout, step = 250) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return null;
  }

  function setPrompt(el, text) {
    el.focus();
    if (el.tagName === 'TEXTAREA') {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(el, text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    // ProseMirror contenteditable
    document.execCommand('selectAll', false);
    document.execCommand('delete', false);
    document.execCommand('insertText', false, text);
    if (!el.textContent.trim()) {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }
  }

  function lastAnswerText() {
    const msgs = $$(SEL.assistant);
    const last = msgs[msgs.length - 1];
    if (!last) return '';
    const codes = last.querySelectorAll('pre code, code');
    for (const c of codes) {
      const t = c.textContent.trim();
      if (t.startsWith('[')) return t;
    }
    return (last.querySelector('.markdown') || last).innerText.trim();
  }

  async function ask(prompt, timeoutMs) {
    const composer = await waitFor(() => $(SEL.composer), 30000);
    if (!composer) throw new Error('Không thấy ô nhập (chưa đăng nhập hoặc giao diện ChatGPT thay đổi)');
    const before = $$(SEL.assistant).length;
    setPrompt(composer, prompt);
    const btn = await waitFor(() => { const b = $(SEL.send); return b && !b.disabled ? b : null; }, 15000);
    if (btn) btn.click();
    else composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));

    const appeared = await waitFor(() => $$(SEL.assistant).length > before, 90000, 400);
    if (!appeared) throw new Error('ChatGPT không trả lời (có thể bị giới hạn lượt hoặc cần xác minh — mở tab chatgpt.com để kiểm tra)');

    const end = Date.now() + timeoutMs;
    let prev = '';
    let stableSince = Date.now();
    let lastBeat = 0;
    while (Date.now() < end) {
      await sleep(500);
      if (Date.now() - lastBeat > 10000) { // keep MV3 service worker alive
        lastBeat = Date.now();
        api.runtime.sendMessage({ type: 'cgpt:heartbeat' }).catch(() => {});
      }
      const txt = lastAnswerText();
      if (txt !== prev) { prev = txt; stableSince = Date.now(); continue; }
      if (txt && !$(SEL.stop) && Date.now() - stableSince > 1500) return txt;
    }
    throw new Error('Hết thời gian chờ ChatGPT');
  }

  api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'cgpt:ping') {
      sendResponse({ ok: true, ready: !!$(SEL.composer) });
      return;
    }
    if (msg?.type === 'cgpt:ask') {
      ask(msg.prompt, msg.timeoutMs || 240000).then(
        (text) => sendResponse({ ok: true, text }),
        (e) => sendResponse({ ok: false, error: e.message }),
      );
      return true;
    }
  });
})();
