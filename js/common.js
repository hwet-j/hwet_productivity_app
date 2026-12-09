/* 공통 유틸: 저장소, 컬렉션, 목록 패널, HTML 정리 */
(function () {
  const App = (window.App = { views: {}, order: [], onResize: null, collections: [] });
  const PREFIX = 'office:';

  App.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  App.load = (k, d) => {
    try { const v = localStorage.getItem(PREFIX + k); return v == null ? d : JSON.parse(v); }
    catch (e) { return d; }
  };
  App.save = (k, v) => {
    try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); }
    catch (e) { App.toast('저장 공간이 부족합니다. 백업 후 오래된 항목을 삭제하세요.'); }
  };
  App.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  App.pad = (n) => String(n).padStart(2, '0');
  App.iso = (d) => `${d.getFullYear()}-${App.pad(d.getMonth() + 1)}-${App.pad(d.getDate())}`;
  App.today = () => App.iso(new Date());

  App.toast = (msg) => {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(App._tt); App._tt = setTimeout(() => t.classList.remove('show'), 2200);
  };

  App.download = (name, text, type = 'text/plain') => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  App.pickFile = (accept) => new Promise((res) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept;
    i.onchange = () => {
      const f = i.files[0]; if (!f) return;
      const r = new FileReader(); r.onload = () => res({ name: f.name, text: r.result }); r.readAsText(f);
    };
    i.click();
  });

  /* 가져온 HTML에서 스크립트/이벤트 핸들러 등 위험 요소 제거 */
  App.clean = (html) => {
    const doc = new DOMParser().parseFromString('<body>' + (html || '') + '</body>', 'text/html');
    doc.querySelectorAll('script,iframe,object,embed,style,link,meta,base,form').forEach((n) => n.remove());
    doc.body.querySelectorAll('*').forEach((el) => {
      [...el.attributes].forEach((a) => {
        const n = a.name.toLowerCase(), v = a.value.trim().toLowerCase();
        if (n.startsWith('on') || ((n === 'href' || n === 'src') && /^(javascript|data):/.test(v) && !/^data:image\//.test(v))) el.removeAttribute(a.name);
      });
    });
    return doc.body.innerHTML;
  };

  /* 항목 컬렉션 (문서/시트/슬라이드/메모 공통). 변경은 디바운스 저장 */
  App.collection = (key, make) => {
    let items = App.load(key, []);
    let timer = null;
    const col = {
      get items() { return items; },
      find: (id) => items.find((i) => i.id === id),
      add(extra) {
        const it = Object.assign({ id: App.uid(), updated: Date.now() }, make(), extra);
        items.unshift(it); col.flush(); return it;
      },
      remove(id) { items = items.filter((i) => i.id !== id); col.flush(); },
      touch(it) { it.updated = Date.now(); clearTimeout(timer); timer = setTimeout(col.flush, 300); },
      flush() { clearTimeout(timer); timer = null; App.save(key, items); },
    };
    App.collections.push(col);
    return col;
  };
  App.flushAll = () => App.collections.forEach((c) => c.flush());
  window.addEventListener('pagehide', App.flushAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) App.flushAll(); });

  /* 왼쪽 목록 패널 */
  App.listPane = (el, col, o) => {
    el.classList.add('list-pane');
    el.innerHTML = '<div class="lp-head"><button class="btn primary lp-new">＋ 새로 만들기</button></div><div class="lp-items"></div>';
    const box = el.querySelector('.lp-items');
    const render = () => {
      const q = ((o.query && o.query()) || '').toLowerCase();
      box.innerHTML = '';
      col.items.filter((it) => !q || (o.search ? o.search(it) : it.title || '').toLowerCase().includes(q)).forEach((it) => {
        const d = document.createElement('div');
        d.className = 'lp-item' + (it.id === o.getCur() ? ' active' : '');
        d.innerHTML = `<span class="lp-icon">${o.icon || ''}</span><span class="lp-title">${App.esc(it.title || '제목 없음')}</span><button class="lp-del" title="삭제">✕</button>`;
        d.onclick = (e) => {
          if (e.target.closest('.lp-del')) { if (confirm(`"${it.title || '제목 없음'}"을(를) 삭제할까요?`)) o.onDelete(it); }
          else o.onSelect(it);
        };
        box.appendChild(d);
      });
      if (!box.children.length) box.innerHTML = '<div class="empty">항목이 없습니다</div>';
    };
    el.querySelector('.lp-new').onclick = o.onNew;
    render();
    return { render };
  };

  /* 선택된 항목 + 삭제 후 처리를 묶은 헬퍼 */
  App.fileView = (root, { key, col, icon, ensure, open }) => {
    if (!col.items.length) col.add(ensure ? ensure() : {});
    let cur = App.load('cur.' + key, null);
    if (!col.find(cur)) cur = col.items[0].id;
    root.innerHTML = '<div class="split"><aside></aside><section class="pane-main"></section></div>';
    const side = root.querySelector('aside'), main = root.querySelector('.pane-main');
    const list = App.listPane(side, col, {
      icon, getCur: () => cur,
      onSelect: (it) => show(it.id),
      onNew: () => show(col.add().id),
      onDelete: (it) => {
        col.remove(it.id);
        if (!col.items.length) col.add();
        show(cur === it.id ? col.items[0].id : cur);
      },
    });
    function show(id) {
      cur = id; App.save('cur.' + key, id);
      open(main, col.find(id), () => list.render());
      list.render();
    }
    show(cur);
  };
})();
