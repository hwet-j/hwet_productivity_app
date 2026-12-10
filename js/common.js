/* 공통 유틸: 저장소, 컬렉션, 목록 패널, HTML 정리 */
(function () {
  const App = (window.App = { views: {}, order: [], onResize: null, collections: [] });
  const PREFIX = 'office:';

  App.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  /* 저장소: IndexedDB(대용량, 이미지 지원) + 메모리 캐시. 기존 localStorage 데이터는 자동 이전 */
  const mem = new Map();
  let db = null;
  const idbReq = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  App.ready = (async () => {
    try {
      db = await new Promise((res, rej) => {
        const r = indexedDB.open('my-office', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
      const st = db.transaction('kv').objectStore('kv');
      const keys = await idbReq(st.getAllKeys()), vals = await idbReq(st.getAll());
      keys.forEach((k, i) => mem.set(k, vals[i]));
    } catch (e) { db = null; }
    // 구버전(localStorage) 데이터 이전
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const lk = localStorage.key(i);
      if (!lk || !lk.startsWith(PREFIX) || lk === PREFIX + 'theme') continue;
      const k = lk.slice(PREFIX.length);
      try {
        if (!mem.has(k)) { const v = JSON.parse(localStorage.getItem(lk)); mem.set(k, v); if (db) await idbReq(db.transaction('kv', 'readwrite').objectStore('kv').put(v, k)); }
        if (db) localStorage.removeItem(lk);
      } catch (e) { /* 손상된 항목은 무시 */ }
    }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  })();
  App.load = (k, d) => (mem.has(k) ? mem.get(k) : d);
  App.save = (k, v) => {
    mem.set(k, v);
    try {
      if (db) {
        const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k);
        tx.onerror = () => App.toast('저장하지 못했습니다. 저장 공간을 확인해 주세요.');
      } else localStorage.setItem(PREFIX + k, JSON.stringify(v));
    } catch (e) { App.toast('저장 공간이 부족합니다. 백업 후 오래된 항목을 정리해 주세요.'); }
  };
  App.dump = () => Object.fromEntries(mem);
  App.restoreAll = async (data) => {
    for (const [k, v] of Object.entries(data)) { mem.set(k, v); if (db) await idbReq(db.transaction('kv', 'readwrite').objectStore('kv').put(v, k)); else localStorage.setItem(PREFIX + k, JSON.stringify(v)); }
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

  App.pickFiles = (accept, multiple) => new Promise((res) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = !!multiple;
    i.onchange = () => Promise.all([...i.files].map((f) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r({ name: f.name, text: fr.result }); fr.readAsText(f); }))).then(res);
    i.click();
  });
  App.pickFile = async (accept) => (await App.pickFiles(accept, false))[0];

  /* 이미지: 큰 파일은 축소해 data URL로 변환 */
  App.readImage = (file, max = 1600) => new Promise((res, rej) => {
    if (!file || !/^image\//.test(file.type)) return rej(new Error('image'));
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        if (k === 1 && file.size < 300e3) return res({ src: fr.result, w: img.width, h: img.height });
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        res({ src: c.toDataURL(/png|gif|webp/.test(file.type) ? 'image/png' : 'image/jpeg', 0.85), w: c.width, h: c.height });
      };
      img.onerror = () => rej(new Error('image')); img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
  App.pickImage = () => new Promise((res) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
    i.onchange = () => i.files[0] && App.readImage(i.files[0]).then(res).catch(() => App.toast('이미지를 읽을 수 없습니다.'));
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
    let items = null; // 지연 로드 (저장소 준비 이후)
    let timer = null;
    const col = {
      get items() { return items || (items = App.load(key, [])); },
      find: (id) => col.items.find((i) => i.id === id),
      add(extra) {
        const it = Object.assign({ id: App.uid(), updated: Date.now() }, make(), extra);
        col.items.unshift(it); col.flush(); return it;
      },
      remove(id) { items = col.items.filter((i) => i.id !== id); col.flush(); },
      touch(it) { it.updated = Date.now(); clearTimeout(timer); timer = setTimeout(col.flush, 300); },
      flush() { clearTimeout(timer); timer = null; if (items) App.save(key, items); },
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
    el.innerHTML = '<div class="lp-head"><button class="btn primary lp-new">' + App.icon('plus', 16) + '새로 만들기</button></div><div class="lp-items"></div>';
    const box = el.querySelector('.lp-items');
    const render = () => {
      const q = ((o.query && o.query()) || '').toLowerCase();
      box.innerHTML = '';
      col.items.filter((it) => !q || (o.search ? o.search(it) : it.title || '').toLowerCase().includes(q)).forEach((it) => {
        const d = document.createElement('div');
        d.className = 'lp-item' + (it.id === o.getCur() ? ' active' : '');
        d.innerHTML = `<span class="lp-icon">${o.icon || ''}</span><span class="lp-title">${App.esc(it.title || '제목 없음')}</span><button class="lp-del" title="삭제">${App.icon('x', 15)}</button>`;
        d.onclick = async (e) => {
          if (e.target.closest('.lp-del')) { if (await App.confirm(`"${it.title || '제목 없음'}" 항목을 삭제합니다.\n되돌릴 수 없습니다.`, { title: '삭제', ok: '삭제', danger: true })) o.onDelete(it); }
          else o.onSelect(it);
        };
        box.appendChild(d);
      });
      if (!box.children.length) box.innerHTML = '<div class="empty">항목이 없습니다.</div>';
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
    const side = root.querySelector('aside'), main = root.querySelector('.pane-main'), split = root.querySelector('.split');
    const applyList = () => split.classList.toggle('list-hidden', !!App.pref.get('list', false));
    const toggleList = () => { App.pref.set('list', !App.pref.get('list', false)); applyList(); };
    App.sidebarToggle = toggleList; applyList();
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
      const head = main.querySelector('.head');
      if (head) {
        const b = document.createElement('button'); b.className = 'tbtn panel-toggle'; b.title = '목록 패널 열기/닫기 (Ctrl+\\)'; b.setAttribute('aria-label', '목록 패널 열기/닫기');
        b.innerHTML = App.icon('sidebar', 18); b.onclick = toggleList; head.prepend(b);
      }
      list.render();
    }
    show(cur);
  };
})();
