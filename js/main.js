/* 라우터, 테마, 백업/복원 */
(function () {
  const nav = document.getElementById('nav'), view = document.getElementById('view');
  App.order.forEach((id) => {
    const v = App.views[id], a = document.createElement('a');
    a.href = '#' + id; a.className = 'rail-btn'; a.dataset.id = id; a.innerHTML = `${v.icon}<span>${v.label}</span>`;
    nav.appendChild(a);
  });
  function route() {
    App.flushAll(); App.onResize = null;
    const id = App.views[location.hash.slice(1)] ? location.hash.slice(1) : 'home';
    nav.querySelectorAll('.rail-btn').forEach((a) => a.classList.toggle('active', a.dataset.id === id));
    view.innerHTML = ''; document.title = App.views[id].label + ' · 나의 오피스';
    // 다른 화면에서 바뀐 컬렉션 데이터를 다시 읽기 위해 페이지 새로고침 없이 재마운트
    App.views[id].mount(view);
  }
  addEventListener('hashchange', route);
  addEventListener('resize', () => App.onResize && App.onResize());

  const root = document.documentElement;
  root.dataset.theme = localStorage.getItem('office:theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.getElementById('btn-theme').onclick = () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('office:theme', root.dataset.theme);
  };
  document.getElementById('btn-export').onclick = () => {
    App.flushAll();
    const data = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('office:') && k !== 'office:theme') data[k] = localStorage.getItem(k); }
    App.download(`office-backup-${App.today()}.json`, JSON.stringify({ app: 'my-office', version: 1, data }, null, 1), 'application/json');
    App.toast('백업 파일을 저장했습니다');
  };
  document.getElementById('btn-import').onclick = async () => {
    const f = await App.pickFile('.json,application/json'); if (!f) return;
    try {
      const j = JSON.parse(f.text);
      if (j.app !== 'my-office' || typeof j.data !== 'object') throw 0;
      if (!confirm('현재 데이터가 백업 내용으로 대체됩니다. 계속할까요?')) return;
      Object.keys(j.data).filter((k) => k.startsWith('office:') && k !== 'office:theme').forEach((k) => localStorage.setItem(k, j.data[k]));
      location.reload();
    } catch (e) { App.toast('올바른 백업 파일이 아닙니다'); }
  };
  route();
})();
