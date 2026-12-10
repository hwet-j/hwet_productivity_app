/* Folio — 라우터, 테마, 백업/복원, PWA */
(async function () {
  await App.ready;
  const nav = document.getElementById('nav'), view = document.getElementById('view');
  App.order.forEach((id) => {
    const v = App.views[id], a = document.createElement('a');
    a.href = '#' + id; a.className = 'rail-btn'; a.dataset.id = id; a.innerHTML = `${App.icon(v.icon, 20)}<span>${v.label}</span>`;
    nav.appendChild(a);
  });
  const setBtn = (id, icon, label) => { document.getElementById(id).innerHTML = `${App.icon(icon, 20)}<span>${label}</span>`; };
  setBtn('btn-palette', 'search', '검색'); setBtn('btn-install', 'install', '설치'); setBtn('btn-theme', 'moon', '테마'); setBtn('btn-export', 'download', '백업'); setBtn('btn-import', 'upload', '복원');
  document.getElementById('btn-palette').onclick = () => App.palette();
  const paintRail = () => { const slim = !!App.pref.get('rail', false); document.body.classList.toggle('rail-slim', slim); setBtn('btn-rail', slim ? 'chevr' : 'chevl', slim ? '펼치기' : '접기'); document.getElementById('btn-rail').title = slim ? '메뉴 펼치기' : '메뉴를 아이콘만 표시'; };
  document.getElementById('btn-rail').onclick = () => { App.pref.set('rail', !App.pref.get('rail', false)); paintRail(); };
  paintRail();
  App.go = (id) => { if (location.hash === '#' + id) route(); else location.hash = '#' + id; };
  function route() {
    App.flushAll(); App.onResize = null; App.sidebarToggle = null;
    const id = App.views[location.hash.slice(1)] ? location.hash.slice(1) : 'home';
    nav.querySelectorAll('.rail-btn').forEach((a) => a.classList.toggle('active', a.dataset.id === id));
    view.innerHTML = ''; document.title = App.views[id].label + ' · ' + App.name;
    App.views[id].mount(view);
  }
  addEventListener('hashchange', route);
  addEventListener('resize', () => App.onResize && App.onResize());

  const root = document.documentElement;
  root.dataset.theme = localStorage.getItem('office:theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const paintTheme = () => setBtn('btn-theme', root.dataset.theme === 'dark' ? 'sun' : 'moon', root.dataset.theme === 'dark' ? '라이트' : '다크');
  paintTheme();
  document.getElementById('btn-theme').onclick = () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('office:theme', root.dataset.theme); paintTheme();
    document.querySelector('meta[name=theme-color]').content = '#161618';
  };

  /* 백업 v2: 이미지 포함 전체 데이터. v1(구버전) 파일도 복원 가능 */
  document.getElementById('btn-export').onclick = () => {
    App.flushAll();
    App.download(`office-backup-${App.today()}.json`, JSON.stringify({ app: 'my-office', version: 2, data: App.dump() }), 'application/json');
    App.toast('백업 파일을 저장했습니다.');
  };
  document.getElementById('btn-import').onclick = async () => {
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
      await App.restoreAll(data); location.reload();
    } catch (e) { App.toast('올바른 백업 파일이 아닙니다.'); }
  };

  /* PWA: 서비스 워커 등록 + 설치 버튼 */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    // 새 버전이 활성화되면 한 번만 자동 새로고침 (저장되지 않은 내용은 먼저 저장)
    const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadController || reloaded) return; reloaded = true; App.flushAll(); location.reload(); });
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  let deferred = null; const ib = document.getElementById('btn-install');
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; ib.hidden = false; });
  ib.onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; ib.hidden = true; };
  addEventListener('appinstalled', () => { ib.hidden = true; App.toast('앱이 설치되었습니다.'); });
  route();
})();
