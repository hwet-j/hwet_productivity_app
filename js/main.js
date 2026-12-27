/* Folio — 라우터, 테마, 백업/복원, PWA, 오류 복구 */

/* ---- PWA (가장 먼저 등록: 이후 코드에 문제가 있어도 새 버전으로 스스로 복구되도록) ---- */
(function () {
  if (!('serviceWorker' in navigator) || !(location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) return;
  const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
  // 새 버전이 활성화되면 한 번만 자동 새로고침 (저장되지 않은 내용은 먼저 저장)
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return; reloaded = true;
    try { window.App && (App.commitEditors(), App.flushAll()); } catch (e) { /* 무시 */ }
    location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
})();

/* ---- 오류 복구 화면: 빈 화면 대신 원인과 해결 버튼을 보여 줌 ---- */
window.App = window.App || {};
App.resetCache = async () => {
  try {
    const regs = (navigator.serviceWorker && (await navigator.serviceWorker.getRegistrations())) || [];
    await Promise.all(regs.map((r) => r.unregister()));
    await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  } catch (e) { /* 무시 */ }
  location.reload();
};
App.fatal = (err) => {
  const view = document.getElementById('view'); if (!view) return;
  console.error(err);
  const msg = String((err && (err.message || err)) || '알 수 없는 오류');
  view.innerHTML = '<div class="home"><div class="card"><h2 style="margin:0 0 8px">화면을 불러오지 못했습니다</h2>' +
    '<p class="muted" style="margin:0 0 14px">앱 파일이 일부 오래된 상태로 남아 있을 때 생길 수 있습니다. 작성한 문서와 메모는 지워지지 않았습니다.</p>' +
    '<pre class="fatal-msg"></pre><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-r="reload">새로고침</button>' +
    '<button class="btn" data-r="reset">앱 파일 캐시 초기화 후 새로고침</button></div></div></div>';
  view.querySelector('.fatal-msg').textContent = msg;
  view.querySelector('[data-r=reload]').onclick = () => location.reload();
  view.querySelector('[data-r=reset]').onclick = () => App.resetCache();
};
addEventListener('error', (e) => { const v = document.getElementById('view'); if (v && !v.children.length) App.fatal(e.error || e.message); });
addEventListener('unhandledrejection', (e) => { const v = document.getElementById('view'); if (v && !v.children.length) App.fatal(e.reason); });

(async function () {
  try { await App.ready; } catch (e) { return App.fatal(e); }
  const $ = (id) => document.getElementById(id);
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; }; // 요소가 없어도(오래된 HTML) 중단되지 않음
  const nav = $('nav'), view = $('view');
  const setBtn = (id, icon, label) => { const el = $(id); if (el) el.innerHTML = `${App.icon(icon, 20)}<span>${label}</span>`; };

  App.order.forEach((id) => {
    const v = App.views[id], a = document.createElement('a');
    a.href = '#' + id; a.className = 'rail-btn'; a.dataset.id = id; a.innerHTML = `${App.icon(v.icon, 20)}<span>${v.label}</span>`;
    // 이미 열려 있는 메뉴를 다시 누르면 목록 패널을 접거나 펼침
    a.addEventListener('click', (e) => {
      const cur = App.views[location.hash.slice(1)] ? location.hash.slice(1) : 'home';
      if (cur === id && App.sidebarToggle) { e.preventDefault(); App.sidebarToggle(); }
    });
    nav.appendChild(a);
  });
  setBtn('btn-palette', 'search', '검색'); setBtn('btn-install', 'install', '설치'); setBtn('btn-export', 'download', '백업'); setBtn('btn-import', 'upload', '복원');
  on('btn-palette', () => App.palette());

  const paintRail = () => {
    const slim = !!App.pref.get('rail', false); document.body.classList.toggle('rail-slim', slim);
    setBtn('btn-rail', slim ? 'chevr' : 'chevl', slim ? '펼치기' : '접기');
    const b = $('btn-rail'); if (b) b.title = slim ? '메뉴 펼치기' : '메뉴를 아이콘만 표시';
  };
  on('btn-rail', () => { App.pref.set('rail', !App.pref.get('rail', false)); paintRail(); });
  paintRail();

  App.go = (id) => { if (location.hash === '#' + id) route(); else location.hash = '#' + id; };
  function route() {
    try {
      App.flushAll(); App.onResize = null; App.sidebarToggle = null; App.commitEditing = null; App.busy = null; App.refreshList = null;
      const id = App.views[location.hash.slice(1)] ? location.hash.slice(1) : 'home';
      nav.querySelectorAll('.rail-btn').forEach((a) => a.classList.toggle('active', a.dataset.id === id));
      view.innerHTML = ''; document.title = App.views[id].label + ' · ' + App.name;
      App.views[id].mount(view);
    } catch (e) { App.fatal(e); }
  }
  addEventListener('hashchange', route);
  // 다른 탭의 변경을 받았을 때: 보고 있는 것이 실제로 바뀐 경우에만 다시 그려 선택·실행취소를 지킴
  App.rerender = (changes) => {
    const id = App.views[location.hash.slice(1)] ? location.hash.slice(1) : 'home', keys = Object.keys(changes);
    const own = { docs: 'docs', sheet: 'sheets', slides: 'decks', memo: 'memos' }[id];
    if (own) {
      if ((changes[own] || []).includes(App.load(own === 'memos' ? 'cur.memo' : 'cur.' + own, null))) return route();
      const listed = own === 'memos' ? ['memos', 'folders'] : ['docs', 'sheets', 'decks', 'folders'];
      if (App.refreshList && keys.some((k) => listed.includes(k))) App.refreshList();
      return;
    }
    const uses = { tasks: ['tasks', 'tasklists'], calendar: ['events', 'tasks'] }[id];
    if (!uses || keys.some((k) => uses.includes(k))) redraw();
  };
  // 화면 전체를 다시 그려도, 적어 놓고 아직 보내지 않은 입력은 그대로 둠
  function redraw() {
    const fields = () => [...view.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select')];
    const name = (e) => [e.tagName, e.className, e.getAttribute('name'), e.getAttribute('placeholder')].join('|');
    const initial = (e) => (e.tagName === 'SELECT' ? (([...e.options].find((o) => o.defaultSelected) || e.options[0] || {}).value) : e.defaultValue);
    const seen = {};
    const kept = fields().map((e) => { const k = name(e); seen[k] = (seen[k] || 0) + 1; return { k, n: seen[k], v: e.value, dirty: e.value !== initial(e), focus: e === document.activeElement, at: e.selectionStart, to: e.selectionEnd }; }).filter((x) => x.dirty || x.focus);
    const seg = [...view.querySelectorAll('.quick .seg button')].findIndex((b) => b.classList.contains('on'));
    App.redrawing = true; route(); App.redrawing = false; // 고른 날짜·열어 둔 할 일을 유지
    if (seg > 0) { const b = view.querySelectorAll('.quick .seg button')[seg]; if (b) b.click(); }
    const now = {};
    fields().forEach((e) => {
      const k = name(e); now[k] = (now[k] || 0) + 1;
      const x = kept.find((y) => y.k === k && y.n === now[k]); if (!x) return;
      if (x.dirty && e.value !== x.v) { e.value = x.v; e.dispatchEvent(new Event('input', { bubbles: true })); e.addEventListener('blur', () => e.dispatchEvent(new Event('change', { bubbles: true })), { once: true }); }
      if (x.focus) { e.focus({ preventScroll: true }); try { e.setSelectionRange(x.at, x.to); } catch (err) { /* 선택을 지원하지 않는 입력 */ } }
    });
  }
  addEventListener('resize', () => App.onResize && App.onResize());

  const root = document.documentElement;
  root.dataset.theme = localStorage.getItem('office:theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const paintTheme = () => setBtn('btn-theme', root.dataset.theme === 'dark' ? 'sun' : 'moon', root.dataset.theme === 'dark' ? '라이트' : '다크');
  paintTheme();
  on('btn-theme', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('office:theme', root.dataset.theme); paintTheme();
  });

  /* 백업 v2: 이미지 포함 전체 데이터. v1(구버전) 파일도 복원 가능 */
  on('btn-export', () => {
    App.flushAll();
    App.download(`office-backup-${App.today()}.json`, JSON.stringify({ app: 'my-office', version: 2, data: App.dump() }), 'application/json');
    App.toast('백업 파일을 저장했습니다.');
  });
  on('btn-import', async () => {
    const f = await App.pickFile('.json,application/json'); if (!f) return;
    try {
      const j = JSON.parse(f.text);
      if (j.app !== 'my-office' || typeof j.data !== 'object') throw 0;
      if (!(await App.confirm('현재 데이터가 백업 내용으로 대체됩니다.\n계속하시겠습니까?', { title: '백업 복원', ok: '복원', danger: true }))) return;
      const data = {};
      Object.entries(j.data).forEach(([k, v]) => {
        if (j.version === 1) { if (k.startsWith('office:') && k !== 'office:theme') data[k.slice(7)] = JSON.parse(v); }
        else data[k] = v;
      });
      const lists = ['docs', 'sheets', 'decks', 'memos', 'tasks', 'tasklists', 'events', 'folders'];
      if (lists.some((k) => k in data && !(Array.isArray(data[k]) && data[k].every((x) => x && typeof x === 'object')))) throw 0;
      await App.restoreAll(data); location.reload();
    } catch (e) { App.toast('올바른 백업 파일이 아닙니다.'); }
  });

  /* 좁은 화면: 아래쪽 막대의 '더보기'에 검색·테마·백업·복원 */
  const more = document.createElement('button'); more.className = 'rail-btn rail-more'; more.id = 'btn-more';
  more.innerHTML = `<span class="dots">⋯</span><span>더보기</span>`; nav.appendChild(more);
  more.onclick = () => {
    const r = more.getBoundingClientRect(), click = (id) => () => $(id) && $(id).click();
    App.ctxMenu(r.right - 180, r.top - 4, [{ label: '검색', icon: 'search', run: () => App.palette() }, { label: root.dataset.theme === 'dark' ? '라이트 모드' : '다크 모드', icon: root.dataset.theme === 'dark' ? 'sun' : 'moon', run: click('btn-theme') },
      { label: '전체 백업', icon: 'download', run: click('btn-export') }, { label: '백업 복원', icon: 'upload', run: click('btn-import') }].concat($('btn-install') && !$('btn-install').hidden ? [{ label: '앱 설치', icon: 'install', run: click('btn-install') }] : []));
  };

  /* 앱 설치 버튼 */
  let deferred = null; const ib = $('btn-install');
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; if (ib) ib.hidden = false; });
  on('btn-install', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; ib.hidden = true; });
  addEventListener('appinstalled', () => { if (ib) ib.hidden = true; App.toast('앱이 설치되었습니다.'); });
  route();
})();
