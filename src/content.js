// Content script for www.bilibili.com and m.bilibili.com (desktop + Android).
// Flow: detect video -> get subtitles (Bilibili CC/AI subs, else Whisper ASR) -> stream translation
// from background -> render bilingual overlay synced to <video>.
(() => {
  if (window.__bstLoaded) return;
  window.__bstLoaded = true;
  const api = globalThis.browser ?? globalThis.chrome;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function send(type, extra = {}) {
    const res = await api.runtime.sendMessage({ type, ...extra });
    if (!res?.ok) throw new Error(res?.error || 'background error');
    return res.data;
  }

  // ---------------- Bilibili adapter ----------------
  const Bili = {
    parseId() {
      const u = new URL(location.href);
      const m = u.pathname.match(/\/video\/(BV[0-9A-Za-z]{10}|av\d+)/i) || [null, u.searchParams.get('bvid')];
      if (!m[1]) return null;
      return { id: m[1], p: Number(u.searchParams.get('p') || 1) };
    },
    async json(url) {
      try {
        const res = await fetch(url, { credentials: 'include' });
        return await res.json();
      } catch {
        return send('fetchJson', { url }); // CORS fallback through background
      }
    },
    async view(id) {
      const q = /^av/i.test(id) ? `aid=${id.slice(2)}` : `bvid=${id}`;
      const r = await this.json(`https://api.bilibili.com/x/web-interface/view?${q}`);
      if (r.code !== 0) throw new Error(`Bilibili view: ${r.message}`);
      return r.data;
    },
    async subtitles(aid, cid) {
      const r = await this.json(`https://api.bilibili.com/x/player/wbi/v2?aid=${aid}&cid=${cid}`);
      const list = (r?.data?.subtitle?.subtitles || []).filter((s) => s.subtitle_url);
      return { list, needLogin: !!r?.data?.need_login_subtitle, loggedIn: !!r?.data?.login_mid };
    },
    pickSubtitle(list) {
      const score = (s) => {
        const l = (s.lan || '').toLowerCase();
        if (/^zh/.test(l)) return 0; // human-made Chinese CC
        if (/^ai-zh/.test(l)) return 1; // AI Chinese
        if (!/^ai-/.test(l)) return 2; // other human CC
        return 3;
      };
      return [...list].sort((a, b) => score(a) - score(b))[0];
    },
    async downloadSubtitle(url) {
      const res = await fetch(url.replace(/^\/\//, 'https://').replace(/^http:/, 'https:'));
      const j = await res.json();
      return (j.body || []).map((b) => ({ from: b.from, to: b.to, text: b.content }));
    },
    // All DASH streams the current account may access (higher qualities need login / VIP).
    async streams(bvid, cid) {
      let r;
      for (const ep of ['x/player/wbi/playurl', 'x/player/playurl']) {
        r = await this.json(`https://api.bilibili.com/${ep}?bvid=${bvid}&cid=${cid}&fnval=4048&fnver=0&fourk=1&qn=127`);
        if (r?.data?.dash) break;
      }
      const d = r?.data;
      if (!d?.dash) throw new Error(`Không lấy được luồng video (${r?.message || 'no dash'})`);
      const names = Object.fromEntries((d.accept_quality || []).map((q, i) => [q, d.accept_description?.[i]]));
      const map = (x) => ({
        id: x.id, desc: names[x.id] || String(x.id), codecs: x.codecs, width: x.width, height: x.height,
        bandwidth: x.bandwidth, urls: [x.baseUrl || x.base_url, ...(x.backupUrl || x.backup_url || [])].filter(Boolean),
      });
      return { duration: d.dash.duration || d.timelength / 1000, video: d.dash.video.map(map), audio: (d.dash.audio || []).map(map) };
    },
    async audioUrls(bvid, cid) {
      for (const ep of ['x/player/playurl', 'x/player/wbi/playurl']) {
        const r = await this.json(`https://api.bilibili.com/${ep}?bvid=${bvid}&cid=${cid}&fnval=16&fnver=0&fourk=0`);
        const audios = r?.data?.dash?.audio;
        if (audios?.length) {
          const a = [...audios].sort((x, y) => x.bandwidth - y.bandwidth)[0]; // smallest file
          return [a.baseUrl || a.base_url, ...(a.backupUrl || a.backup_url || [])].filter(Boolean);
        }
        const durl = r?.data?.durl;
        if (durl?.length) return [durl[0].url, ...(durl[0].backup_url || [])];
      }
      throw new Error('Không lấy được audio của video');
    },
  };

  function findVideo() {
    let best = null;
    let area = 0;
    for (const v of document.querySelectorAll('video')) {
      const r = v.getBoundingClientRect();
      if (r.width * r.height > area) { area = r.width * r.height; best = v; }
    }
    return best;
  }

  // ---------------- UI: overlay + control pill ----------------
  const UI = {
    host: null, root: null, video: null, ro: null, pill: null, pillRoot: null,
    settings: null,

    ensurePill() {
      if (this.pill) return;
      this.pill = document.createElement('div');
      this.pill.style.cssText = 'position:fixed;z-index:2147483646;left:12px;bottom:84px;';
      this.pillRoot = this.pill.attachShadow({ mode: 'open' });
      this.pillRoot.innerHTML = `
        <style>
          :host { all: initial; }
          .wrap { font: 13px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color:#fff; }
          .pill { display:flex; align-items:center; gap:6px; min-height:36px; padding:0 12px; border-radius:18px;
                  background:rgba(20,20,24,.82); border:1px solid rgba(255,255,255,.18); cursor:pointer;
                  max-width:min(78vw,360px); box-shadow:0 2px 10px rgba(0,0,0,.35); -webkit-tap-highlight-color:transparent; user-select:none; }
          .dot { width:8px; height:8px; border-radius:50%; background:#888; flex:none; }
          .dot.run { background:#f5b400; } .dot.ok { background:#2ecc71; } .dot.err { background:#ff5a5f; }
          .txt { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
          .menu { display:none; margin-bottom:8px; background:rgba(20,20,24,.95); border:1px solid rgba(255,255,255,.18);
                  border-radius:12px; overflow:hidden; min-width:220px; }
          .menu.open { display:block; }
          .menu button { all:unset; display:block; width:100%; box-sizing:border-box; padding:12px 14px; cursor:pointer; }
          .menu button:hover, .menu button:active { background:rgba(255,255,255,.1); }
          .row { display:flex; gap:6px; align-items:center; }
          .pill:not(.dl) { touch-action:none; cursor:grab; }
          .dragging .pill { cursor:grabbing; opacity:.85; }
          .dl { flex:none; }
          .full { white-space:normal; padding:10px 14px; color:#ccc; border-bottom:1px solid rgba(255,255,255,.12); font-size:12px; }
        </style>
        <div class="wrap">
          <div class="menu">
            <div class="full"></div>
            <button data-a="mode"></button>
            <button data-a="download">⬇ Tải video (kèm phụ đề dịch)</button>
            <button data-a="retry">↻ Dịch lại video này</button>
            <button data-a="options">⚙ Cài đặt</button>
          </div>
          <div class="row">
            <div class="pill" title="Menu BiliSub"><span class="dot"></span><span class="txt">译</span></div>
            <div class="pill dl" data-a="download" title="Tải video kèm phụ đề dịch">⬇ Tải</div>
          </div>
        </div>`;
      const menu = this.pillRoot.querySelector('.menu');
      this.pillRoot.querySelector('.dl').addEventListener('click', () => {
        menu.classList.remove('open');
        Player.openDownload().catch((err) => this.status(`Lỗi tải: ${err.message}`, 'err'));
      });
      const handle = this.pillRoot.querySelector('.pill:not(.dl)');
      const dragged = this.makeDraggable(handle);
      handle.addEventListener('click', () => {
        if (dragged()) return;
        menu.classList.toggle('open');
        this.updateModeLabel();
      });
      menu.addEventListener('click', async (e) => {
        const a = e.target?.dataset?.a;
        if (!a) return;
        if (a === 'mode') {
          const order = ['both', 'translation', 'off'];
          const next = order[(order.indexOf(this.settings.displayMode) + 1) % order.length];
          this.settings.displayMode = next;
          await send('saveSettings', { patch: { displayMode: next } });
          this.updateModeLabel();
          Player.render(true);
        } else if (a === 'download') {
          menu.classList.remove('open');
          Player.openDownload().catch((err) => this.status(`Lỗi tải: ${err.message}`, 'err'));
        } else if (a === 'retry') {
          menu.classList.remove('open');
          if (Player.current) await send('clearCache', { match: Player.current.key });
          Player.restart();
        } else if (a === 'options') {
          menu.classList.remove('open');
          send('openOptions').catch(() => {});
        }
      });
      document.documentElement.appendChild(this.pill);
      this.restorePos();
      window.addEventListener('resize', () => this.clampPos());
    },

    // Drag the pill anywhere (mouse + touch); position saved per site.
    POS_KEY: 'bilisub:pillPos',
    makeDraggable(handle) {
      let start = null;
      let moved = false;
      handle.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return;
        const r = this.pill.getBoundingClientRect();
        start = { x: e.clientX, y: e.clientY, left: r.left, top: r.top };
        moved = false;
        handle.setPointerCapture(e.pointerId);
      });
      handle.addEventListener('pointermove', (e) => {
        if (!start) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        moved = true;
        this.pillRoot.querySelector('.wrap').classList.add('dragging');
        this.setPos(start.left + dx, start.top + dy);
      });
      const end = () => {
        if (!start) return;
        start = null;
        this.pillRoot.querySelector('.wrap').classList.remove('dragging');
        if (moved) {
          const r = this.pill.getBoundingClientRect();
          try { localStorage.setItem(this.POS_KEY, JSON.stringify({ x: r.left / innerWidth, y: r.bottom / innerHeight })); } catch {}
        }
      };
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
      // Returns true once right after a drag so the click doesn't open the menu.
      return () => { const m = moved; moved = false; return m; };
    },
    setPos(left, top) {
      const r = this.pill.getBoundingClientRect();
      const x = Math.max(0, Math.min(innerWidth - r.width, left));
      const y = Math.max(0, Math.min(innerHeight - r.height, top));
      // Anchor by bottom so the menu keeps opening upward.
      this.pill.style.left = `${x}px`;
      this.pill.style.bottom = `${innerHeight - (y + r.height)}px`;
    },
    restorePos() {
      try {
        const p = JSON.parse(localStorage.getItem(this.POS_KEY) || 'null');
        if (!p) return;
        const r = this.pill.getBoundingClientRect();
        this.setPos(p.x * innerWidth, p.y * innerHeight - r.height);
      } catch {}
    },
    clampPos() {
      const r = this.pill.getBoundingClientRect();
      this.setPos(r.left, r.top);
    },
    updateModeLabel() {
      const b = this.pillRoot?.querySelector('[data-a="mode"]');
      if (b) b.textContent = `Hiển thị: ${{ both: 'Song ngữ', translation: 'Chỉ bản dịch', off: 'Tắt' }[this.settings?.displayMode || 'both']}`;
    },
    status(text, kind = 'run') {
      this.ensurePill();
      this.pillRoot.querySelector('.dot').className = `dot ${kind}`;
      this.pillRoot.querySelector('.txt').textContent = `译 · ${text}`;
      this.pillRoot.querySelector('.full').textContent = text;
      this.clampPos();
    },

    attach(video) {
      this.detach();
      this.video = video;
      const container = video.closest('.bpx-player-video-area, .bpx-player-video-wrap, .mplayer-video-wrap, .mplayer') || video.parentElement;
      if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
      this.host = document.createElement('div');
      this.host.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:120;';
      this.root = this.host.attachShadow({ mode: 'open' });
      this.root.innerHTML = `
        <style>
          .box { position:absolute; left:4%; right:4%; bottom:11%; display:flex; flex-direction:column; align-items:center; gap:.15em;
                 font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif; text-align:center; }
          .line { display:none; padding:.08em .45em; border-radius:.25em; background:rgba(0,0,0,.62); color:#fff;
                  line-height:1.3; text-shadow:0 1px 2px #000; max-width:100%; word-break:break-word; }
          .tr { font-weight:600; }
          .orig { font-size:.72em; color:#e6e6e6; }
          .show { display:inline-block; }
        </style>
        <div class="box"><span class="line tr"></span><span class="line orig"></span></div>`;
      container.appendChild(this.host);
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(video);
      this.resize();
    },
    resize() {
      if (!this.video || !this.root) return;
      const w = this.video.clientWidth || 640;
      const px = Math.max(13, Math.min(42, w * 0.03)) * (this.settings?.fontScale || 1);
      this.root.querySelector('.box').style.fontSize = `${px}px`;
    },
    show(tr, orig) {
      if (!this.root) return;
      const mode = this.settings?.displayMode || 'both';
      const trEl = this.root.querySelector('.tr');
      const orEl = this.root.querySelector('.orig');
      const showTr = mode !== 'off' && !!tr;
      const showOr = mode === 'both' && !!orig;
      trEl.textContent = tr || '';
      orEl.textContent = orig || '';
      trEl.classList.toggle('show', showTr);
      orEl.classList.toggle('show', showOr);
    },
    detach() {
      this.ro?.disconnect();
      this.host?.remove();
      this.host = this.root = this.video = this.ro = null;
    },
  };

  // ---------------- Player / sync ----------------
  const Player = {
    current: null, // { key, cues, video, port, token }
    token: 0,
    lastIdx: -2,
    raf: 0,

    findCue(t) {
      const cues = this.current?.cues || [];
      let lo = 0;
      let hi = cues.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (cues[mid].to < t) lo = mid + 1;
        else if (cues[mid].from > t) hi = mid - 1;
        else return mid;
      }
      return -1;
    },
    render(force) {
      const c = this.current;
      if (!c?.video) return;
      // Bilibili may swap the <video> element (quality change, SPA); re-attach if needed.
      if (!c.video.isConnected) {
        const v = findVideo();
        if (v) { c.video = v; UI.attach(v); this.bindVideo(v); force = true; }
      }
      const idx = this.findCue(c.video.currentTime);
      if (!force && idx === this.lastIdx && !c.dirty) return;
      this.lastIdx = idx;
      c.dirty = false;
      const cue = c.cues[idx];
      UI.show(cue?.tr || (cue && UI.settings.displayMode === 'translation' ? cue.text : ''), cue?.text);
    },
    loop() {
      cancelAnimationFrame(this.raf);
      const tick = () => {
        this.render();
        if (this.current?.video && !this.current.video.paused) this.raf = requestAnimationFrame(tick);
      };
      tick();
    },
    bindVideo(v) {
      if (v.__bstBound) return;
      v.__bstBound = true;
      for (const ev of ['play', 'seeked', 'timeupdate', 'loadeddata']) {
        v.addEventListener(ev, () => (ev === 'play' ? this.loop() : this.render()));
      }
    },

    async loadInfo(vid) {
      const info = await Bili.view(vid.id);
      const page = info.pages?.find((p) => p.page === vid.p) || info.pages?.[0] || { cid: info.cid };
      const meta = { title: info.title + (info.pages?.length > 1 && page.part ? ` – ${page.part}` : ''), desc: info.desc };
      return { info, page, meta, dl: { bvid: info.bvid, cid: page.cid, meta } };
    },

    async openDownload() {
      // Download must work even if subtitle loading failed or translation is disabled.
      if (!this.info) {
        const vid = Bili.parseId();
        if (!vid) throw new Error('Trang này không phải trang video');
        UI.status('Đang lấy thông tin video…');
        this.info = (await this.loadInfo(vid)).dl;
      }
      const info = this.info;
      UI.status('Đang lấy danh sách chất lượng…');
      const streams = await Bili.streams(info.bvid, info.cid);
      const c = this.current;
      await send('openDownload', {
        job: {
          ...info,
          streams,
          videoKey: c?.key || null,
          cues: c ? c.cues.map(({ from, to, text, tr }) => ({ from, to, text, tr: tr || null })) : [],
          createdAt: Date.now(),
        },
      });
      UI.status('Đã mở trang tải xuống', 'ok');
    },

    stop() {
      this.token++;
      this.info = null;
      try { this.current?.port?.disconnect(); } catch {}
      cancelAnimationFrame(this.raf);
      this.current = null;
      UI.detach();
    },
    restart() {
      this.stop();
      Nav.last = null; // Nav.check() will start again within 1s
    },

    async start(vid) {
      this.stop();
      const token = this.token;
      const alive = () => token === this.token;
      UI.settings = await send('getSettings');
      if (!UI.settings.enabled) { UI.status('Dịch đang tắt (vẫn tải video được trong menu)', 'err'); return; }
      UI.status('Đang lấy thông tin video…');

      const { info, page, meta, dl } = await this.loadInfo(vid);
      if (!alive()) return;
      this.info = dl;

      let cues = null;
      let source = '';
      const subs = await Bili.subtitles(info.aid, page.cid);
      const pick = Bili.pickSubtitle(subs.list);
      if (pick) {
        UI.status(`Đang tải phụ đề ${pick.lan_doc || pick.lan}…`);
        cues = await Bili.downloadSubtitle(pick.subtitle_url);
        source = pick.lan;
      }
      if (!cues?.length) {
        if (!UI.settings.groqKey) {
          const hint = subs.loggedIn ? '' : ' Hãy đăng nhập Bilibili để lấy phụ đề AI,';
          UI.status(`Video không có phụ đề.${hint} hoặc nhập Groq key (free) trong Cài đặt để nhận dạng giọng nói.`, 'err');
          return;
        }
        UI.status('Không có phụ đề → đang nhận dạng giọng nói (Whisper)…');
        const urls = await Bili.audioUrls(info.bvid, page.cid);
        const asr = await send('asr', { urls, videoKey: `${info.bvid}:${page.cid}`, language: 'auto' });
        cues = asr.map((c) => ({ from: c.from, to: c.to, text: c.content }));
        source = 'asr';
      }
      if (!alive()) return;
      if (!cues.length) { UI.status('Không có nội dung phụ đề', 'err'); return; }

      UI.status('Đang chờ trình phát…');
      let video = null;
      for (let i = 0; i < 60 && !video; i++) { video = findVideo(); if (!video) await sleep(500); }
      if (!alive()) return;
      if (!video) { UI.status('Không tìm thấy trình phát video', 'err'); return; }

      const key = `${info.bvid}:${page.cid}:${source}`;
      this.current = { key, cues, video, meta, token, dirty: true };
      UI.attach(video);
      this.bindVideo(video);
      this.loop();
      this.translate();
    },

    translate() {
      const c = this.current;
      if (!c) return;
      const token = c.token;
      const port = api.runtime.connect({ name: 'translate' });
      c.port = port;
      let finished = false;
      port.onMessage.addListener((m) => {
        if (token !== this.token) return;
        if (m.type === 'items') {
          m.items.forEach((t, i) => { if (t != null && c.cues[m.start + i]) c.cues[m.start + i].tr = t; });
          c.dirty = true;
          this.render();
          const n = c.cues.filter((x) => x.tr).length;
          UI.status(`Đã dịch ${Math.round((n / c.cues.length) * 100)}%`, n === c.cues.length ? 'ok' : 'run');
        } else if (m.type === 'status') {
          UI.status(m.text, 'run');
        } else if (m.type === 'done') {
          finished = true;
          UI.status(m.text, 'ok');
        } else if (m.type === 'error') {
          finished = true;
          UI.status(`Lỗi: ${m.text}`, 'err');
        }
      });
      // MV3 service workers can be recycled; resume (cache makes this cheap).
      port.onDisconnect.addListener(() => {
        if (!finished && token === this.token) setTimeout(() => token === this.token && this.translate(), 1500);
      });
      const startLine = Math.max(0, c.cues.findIndex((x) => x.to >= c.video.currentTime));
      port.postMessage({ type: 'start', videoKey: c.key, lines: c.cues.map((x) => x.text), meta: c.meta, startLine });
    },
  };

  // ---------------- SPA navigation ----------------
  const Nav = {
    last: null,
    check() {
      const vid = Bili.parseId();
      const key = vid ? `${vid.id}:${vid.p}` : null;
      if (key === this.last) return;
      this.last = key;
      if (!vid) { Player.stop(); return; }
      Player.start(vid).catch((e) => UI.status(`Lỗi: ${e.message}`, 'err'));
    },
  };

  api.storage.onChanged.addListener((changes) => {
    if (changes.settings && UI.settings) {
      const prev = UI.settings;
      UI.settings = { ...prev, ...changes.settings.newValue };
      UI.resize();
      UI.updateModeLabel();
      Player.render(true);
      const s = UI.settings;
      if (s.provider !== prev.provider || s.targetLang !== prev.targetLang || s.enabled !== prev.enabled) Player.restart();
    }
  });

  Nav.check();
  setInterval(() => Nav.check(), 1000);
})();
