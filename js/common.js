/* 공통 유틸: 저장소, 컬렉션, 목록 패널, HTML 정리 */
(function () {
  const App = (window.App = { views: {}, order: [], onResize: null, collections: [] });
  const PREFIX = 'office:';

  App.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  /* 저장소: IndexedDB(대용량, 이미지 지원) + 메모리 캐시. 기존 localStorage 데이터는 자동 이전 */
  const mem = new Map();
  const JOURNAL = 'office-journal:', pending = new Map(); // 아직 IndexedDB에 확정되지 않은 키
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
    // 페이지를 닫는 순간 저장이 끝나지 않았던 데이터 복구
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const jk = localStorage.key(i);
      if (!jk || !jk.startsWith(JOURNAL)) continue;
      const k = jk.slice(JOURNAL.length);
      try {
        const v = JSON.parse(localStorage.getItem(jk)); mem.set(k, v);
        if (db) await idbReq(db.transaction('kv', 'readwrite').objectStore('kv').put(v, k));
        localStorage.removeItem(jk);
      } catch (e) { /* 손상된 항목은 무시 */ }
    }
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
  // 아직 저장한 적 없는 목록도 같은 배열을 돌려줘야 다른 탭의 내용과 합쳐짐
  App.load = (k, d) => {
    if (mem.has(k)) return mem.get(k);
    if (Array.isArray(d) && SYNC.includes(k)) mem.set(k, d);
    return d;
  };
  // 여러 탭이 같은 데이터를 통째로 덮어쓰지 않도록, 저장이 끝나면 다른 탭에 알림
  const SYNC = ['docs', 'sheets', 'decks', 'memos', 'tasks', 'tasklists', 'events', 'folders'];
  const channel = window.BroadcastChannel ? new BroadcastChannel('office') : null;
  let frozen = false; // 복원 직후에는 메모리의 옛 내용이 다시 저장되지 않게 함
  const failed = () => App.toast('저장하지 못했습니다. 저장 공간을 확인해 주세요.');
  App.save = (k, v) => {
    if (frozen) return;
    mem.set(k, v);
    try {
      if (db) {
        const tx = db.transaction('kv', 'readwrite'), seq = (pending.get(k) || 0) + 1; pending.set(k, seq); tx.objectStore('kv').put(v, k);
        tx.oncomplete = () => { if (pending.get(k) === seq) { pending.delete(k); localStorage.removeItem(JOURNAL + k); } if (channel && SYNC.includes(k)) channel.postMessage({ key: k }); };
        tx.onerror = tx.onabort = failed; // 용량 초과는 abort 로 옴
      } else localStorage.setItem(PREFIX + k, JSON.stringify(v));
    } catch (e) { App.toast('저장 공간이 부족합니다. 백업 후 오래된 항목을 정리해 주세요.'); }
  };
  App.dump = () => Object.fromEntries(mem);
  App.restoreAll = async (data) => { // 백업 내용으로 '대체': 백업에 없는 항목은 지움
    frozen = true;
    try {
      if (db) {
        await new Promise((res, rej) => {
          const tx = db.transaction('kv', 'readwrite'), st = tx.objectStore('kv');
          st.clear(); Object.entries(data).forEach(([k, v]) => st.put(v, k));
          tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error);
        });
      }
      Object.keys(localStorage).filter((k) => k.startsWith(JOURNAL) || (k.startsWith(PREFIX) && k !== PREFIX + 'theme')).forEach((k) => localStorage.removeItem(k));
      if (!db) Object.entries(data).forEach(([k, v]) => localStorage.setItem(PREFIX + k, JSON.stringify(v)));
      pending.clear(); mem.clear(); Object.entries(data).forEach(([k, v]) => mem.set(k, v));
      if (channel) channel.postMessage({ reload: true });
    } catch (e) { frozen = false; throw e; }
  };

  // 다른 탭이 저장한 내용을 제자리에서 합침 (화면이 들고 있는 객체는 그대로 두고 값만 갱신)
  // 수정 시각·빈 값·키 순서를 뺀 내용 비교용 문자열
  const sig = (item) => JSON.stringify(item, (k, v) => {
    if (k === 'updated' || v === null) return undefined;
    if (typeof v !== 'object') return v;
    const keys = Object.keys(v); if (!keys.length) return undefined;
    return Array.isArray(v) ? v : Object.fromEntries(keys.sort().map((x) => [x, v[x]]));
  });
  function merge(local, incoming) { // 내용이 바뀐(추가·수정·삭제) 항목의 id 를 돌려줌
    const byId = new Map(local.map((x) => [x.id, x])), before = new Map(local.map((x) => [x.id, sig(x)]));
    const next = incoming.map((n) => {
      const o = byId.get(n.id); if (!o) return n;
      if ((o.updated || 0) > (n.updated || 0)) return o;
      if (App.keepPage && o.pages && n.pages && o.active !== n.active) App.keepPage(n, o.active); // 보고 있던 시트 탭은 그대로
      // 내용이 같으면 안쪽 객체를 바꾸지 않음: 화면의 버튼·이미지가 그 객체를 붙잡고 있음
      if (sig(o) === sig(n)) { o.updated = n.updated; return o; }
      Object.keys(o).forEach((k) => { if (!(k in n)) delete o[k]; });
      return Object.assign(o, n);
    });
    local.length = 0; next.forEach((x) => local.push(x));
    const changed = next.filter((x) => before.get(x.id) !== sig(x)).map((x) => x.id), kept = new Set(next.map((x) => x.id));
    return changed.concat([...before.keys()].filter((id) => !kept.has(id)));
  }
  let syncTimer = null, remote = {};
  // 입력 중이거나 대화상자가 열려 있으면 다시 그리기를 미룸
  let typedAt = 0;
  document.addEventListener('input', () => { typedAt = Date.now(); }, true);
  const busy = () => {
    if (document.querySelector('.overlay')) return true;
    if (!document.hasFocus()) return false;
    if (App.busy) return App.busy();
    if (Date.now() - typedAt > 1200) return false; // 입력을 멈췄으면 바로 반영해야 옛 화면이 새 내용을 덮지 않음
    const el = document.activeElement;
    return !!el && (el.isContentEditable || (/^(INPUT|TEXTAREA)$/.test(el.tagName) && el.value !== ''));
  };
  const applyRemote = () => {
    clearTimeout(syncTimer);
    if (busy()) { syncTimer = setTimeout(applyRemote, 400); return; }
    const changes = remote; remote = {};
    if (App.rerender) App.rerender(changes);
  };
  if (channel) channel.onmessage = async (e) => {
    if (e.data.reload) { frozen = true; return location.reload(); }
    if (!db || frozen) return;
    const k = e.data.key, incoming = await idbReq(db.transaction('kv').objectStore('kv').get(k));
    if (!Array.isArray(incoming)) return;
    const local = mem.get(k);
    let ids;
    if (!Array.isArray(local)) { mem.set(k, incoming); ids = incoming.map((x) => x.id); }
    else ids = merge(local, incoming);
    if (!ids.length) return;
    remote[k] = (remote[k] || []).concat(ids);
    clearTimeout(syncTimer); syncTimer = setTimeout(applyRemote, 150);
  };
  document.addEventListener('keydown', (e) => { if ((e.isComposing || e.keyCode === 229) && (e.key === 'Enter' || e.key === 'Tab')) { e.stopImmediatePropagation(); if (e.key === 'Tab') e.preventDefault(); } }, true);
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
    doc.querySelectorAll('script,iframe,frame,object,embed,style,link,meta,base,svg,math,template,noscript,textarea,select').forEach((n) => n.remove());
    doc.body.querySelectorAll('form,button').forEach((n) => n.replaceWith(...n.childNodes)); // 감싼 태그만 벗기고 내용은 유지
    doc.body.querySelectorAll('*').forEach((el) => {
      [...el.attributes].forEach((a) => {
        const n = a.name.toLowerCase(), v = a.value.replace(/[\u0000-\u0020]/g, '').toLowerCase(); // 브라우저가 무시하는 탭·줄바꿈 제거 후 검사
        const scheme = (/^([a-z][a-z0-9+.-]*):/.exec(v) || [])[1];
        const badUrl = (n === 'href' && scheme && !/^(https?|mailto|tel)$/.test(scheme)) || (n === 'src' && scheme && !/^(https?|blob)$/.test(scheme) && !v.startsWith('data:image/'));
        if (n.startsWith('on') || badUrl || /^(xlink:href|action|formaction|srcdoc|id|name)$/.test(n)) el.removeAttribute(a.name);
      });
      if (el.style && el.hasAttribute('style')) ['position', 'z-index'].forEach((p) => el.style.removeProperty(p)); // 화면을 덮는 배치 차단
    });
    return doc.body.innerHTML;
  };

  /* 항목 컬렉션 (문서/시트/슬라이드/메모 공통). 변경은 디바운스 저장 */
  App.collection = (key, make) => {
    let items = null; // 지연 로드 (저장소 준비 이후)
    let timer = null;
    const col = {
      get items() { if (!items) { items = App.load(key, null); if (!items) { items = []; mem.set(key, items); } } return items; },
      find: (id) => col.items.find((i) => i.id === id),
      add(extra) {
        const it = Object.assign({ id: App.uid(), updated: Date.now() }, make(), extra);
        col.items.unshift(it); col.flush(); return it;
      },
      remove(id) { items = col.items.filter((i) => i.id !== id); col.flush(); },
      touch(it) { it.updated = Date.now(); clearTimeout(timer); timer = setTimeout(col.flush, 300); },
      flush() { clearTimeout(timer); timer = null; if (items) App.save(key, items); },
      dirty: () => timer !== null,
    };
    App.collections.push(col);
    return col;
  };
  // 바뀐 것만 저장 (안 바뀐 탭이 닫히면서 다른 탭의 내용을 덮어쓰지 않도록)
  App.flushAll = () => App.collections.forEach((c) => c.dirty() && c.flush());
  App.commitEditors = () => { if (App.commitEditing) App.commitEditing(); }; // 입력 중인 셀 값 확정
  window.addEventListener('pagehide', () => {
    if (frozen) return;
    App.commitEditors(); App.flushAll();
    pending.forEach((seq, k) => { try { localStorage.setItem(JOURNAL + k, JSON.stringify(mem.get(k))); } catch (e) { /* 용량 초과 시 IndexedDB 저장에 맡김 */ } });
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) App.flushAll(); });

  /* 폴더에 함께 담기는 파일 종류 (문서·시트·슬라이드) */
  App.fileTypes = [];
  App.regType = (t) => { if (!App.fileTypes.some((x) => x.key === t.key)) App.fileTypes.push(t); };

  /* 왼쪽 목록 패널: 폴더 트리 + 항목 (드래그 앤 드롭 / 우클릭 / 검색) */
  App.listPane = (el, col, o) => {
    el.classList.add('list-pane');
    el.innerHTML = `<div class="lp-head"><button class="btn primary lp-new">${App.icon('plus', 16)}새로 만들기</button><button class="btn lp-newf" title="새 폴더" aria-label="새 폴더">${App.icon('folderplus', 17)}</button></div>
      <div class="lp-target" hidden></div><div class="lp-search"><input type="search" placeholder="이름으로 검색"></div><div class="lp-items"></div>`;
    const box = el.querySelector('.lp-items'), tg = el.querySelector('.lp-target');
    let target = null, q = '';
    const F = App.folders, TY = () => App.fileTypes, tyOf = (it) => it._ty, folderOf = (it) => (it.folder && F.exists(it.folder) ? it.folder : null);
    const all = () => { const out = []; TY().forEach((t) => t.col.items.forEach((it) => { out.push(Object.defineProperty(it, '_ty', { value: t, enumerable: false, configurable: true, writable: true })); })); return out.sort((a, b) => (b.updated || 0) - (a.updated || 0)); };
    const itemsOf = (fid) => all().filter((it) => folderOf(it) === (fid || null));
    const moveItem = (it, fid) => { if (fid) it.folder = fid; else delete it.folder; tyOf(it).col.touch(it); tyOf(it).col.flush(); render(); if (o.onMoved) o.onMoved(it); };
    const removeItem = async (it) => { if (await App.confirm(`"${it.title || '제목 없음'}" ${tyOf(it).label}을(를) 삭제합니다.\n되돌릴 수 없습니다.`, { title: '삭제', ok: '삭제', danger: true })) { if (tyOf(it).col === col) o.onDelete(it); else { tyOf(it).col.remove(it.id); render(); } } };
    const moveDialog = async (it) => { const r = await App.pickFolder(it.folder); if (r !== undefined) moveItem(it, r); };
    const rowItem = (it, depth, hint) => {
      const d = document.createElement('div');
      d.className = 'lp-item' + (tyOf(it).col === col && it.id === o.getCur() ? ' active' : ''); d.style.paddingLeft = 6 + depth * 14 + 20 + 'px'; d.draggable = true;
      d.innerHTML = `<span class="lp-icon" title="${tyOf(it).label}">${App.icon(tyOf(it).icon, 16)}</span><span class="lp-title">${App.esc(it.title || '제목 없음')}${hint ? `<small class="lp-hint">${App.esc(hint)}</small>` : ''}</span><button class="lp-act" data-a="mv" title="폴더로 이동" aria-label="폴더로 이동">${App.icon('folder', 15)}</button><button class="lp-del" title="삭제" aria-label="삭제">${App.icon('x', 15)}</button>`;
      d.onclick = (e) => { const b = e.target.closest('button'); if (!b) { if (tyOf(it).col === col) return o.onSelect(it); App.save('cur.' + tyOf(it).key, it.id); return App.go(tyOf(it).view); } if (b.dataset.a === 'mv') moveDialog(it); else removeItem(it); };
      d.oncontextmenu = (e) => { e.preventDefault(); App.ctxMenu(e.clientX, e.clientY, [{ label: '폴더로 이동…', icon: 'folder', run: () => moveDialog(it) }, '-', { label: '삭제', icon: 'trash', danger: true, run: () => removeItem(it) }]); };
      d.addEventListener('dragstart', (e) => { App._drag = { t: 'item', key: 'files', id: it.id, ty: tyOf(it).key }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', it.title || ''); });
      d.addEventListener('dragend', () => { App._drag = null; });
      return d;
    };
    const total = (fid) => { const ids = new Set(F.subtree(fid)); return all().filter((it) => ids.has(folderOf(it))).length; };
    function render() {
      box.innerHTML = '';
      if (target && !F.exists(target)) target = null;
      if (q) {
        const ql = q.toLowerCase();
        all().filter((it) => (it.title || '').toLowerCase().includes(ql)).forEach((it) => box.appendChild(rowItem(it, -1, F.path(folderOf(it)).join(' / '))));
        if (!box.children.length) box.innerHTML = '<div class="empty">검색 결과가 없습니다.</div>';
      } else {
        App.renderFolderTree(box, {
          key: 'files', selected: () => target, onSelect: (id) => { target = id; render(); }, itemsOf, renderItem: rowItem, countOf: total,
          onMoveItem: (d, fid) => { const t = TY().find((x) => x.key === d.ty); const it = t && t.col.find(d.id); if (it) { it._ty = t; moveItem(it, fid); } }, changed: render,
        });
        if (!box.children.length) box.innerHTML = '<div class="empty">항목이 없습니다.</div>';
      }
      const path = F.path(target);
      tg.hidden = !target; tg.innerHTML = target ? `${App.icon('folder', 14)}<span>새 항목은 <b>${App.esc(path.join(' / '))}</b>에 만들어집니다</span><button title="최상위로" aria-label="최상위로">${App.icon('x', 13)}</button>` : '';
      if (target) tg.querySelector('button').onclick = () => { target = null; render(); };
    }
    el.querySelector('.lp-new').onclick = (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      App.ctxMenu(r.left, r.bottom + 4, TY().map((t) => ({ label: `새 ${t.label}`, icon: t.icon, run: () => {
        if (t.col === col) return o.onNew();
        const it = t.col.add(target ? { folder: target } : {}); App.save('cur.' + t.key, it.id); App.go(t.view);
      } })));
    };
    el.querySelector('.lp-newf').onclick = async () => {
      const n = await App.prompt(target ? `"${F.path(target).join(' / ')}" 안에 만들 폴더 이름` : '새 폴더 이름', '', { placeholder: '예: 2026 사업계획' });
      if (n === null || !n.trim()) return;
      const f = F.add(n, target); if (f) { const op = App.pref.get('fold.open', {}); if (target) op[target] = true; op[f.id] = true; App.pref.set('fold.open', op); target = f.id; render(); }
    };
    el.querySelector('.lp-search input').oninput = (e) => { q = e.target.value.trim(); render(); };
    render();
    return {
      render, target: () => target,
      reveal(it) { const f = folderOf(it); target = f; const op = App.pref.get('fold.open', {}); let x = F.get(f), n = 0; while (x && n++ < 20) { op[x.id] = true; x = F.get(x.parent); } App.pref.set('fold.open', op); },
    };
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
      key, icon, getCur: () => cur,
      onSelect: (it) => show(it.id),
      onNew: () => show(col.add(list.target() ? { folder: list.target() } : {}).id),
      onMoved: (it) => { if (it.id === cur) paintChip(); },
      onDelete: (it) => {
        col.remove(it.id);
        if (!col.items.length) col.add();
        show(cur === it.id ? col.items[0].id : cur);
      },
    });
    App.refreshList = () => list.render();
    let paintChip = () => {};
    function show(id) {
      cur = id; App.save('cur.' + key, id);
      const it = col.find(id);
      open(main, it, () => list.render());
      const head = main.querySelector('.head');
      if (head) {
        const b = document.createElement('button'); b.className = 'tbtn panel-toggle'; b.title = '목록 패널 열기/닫기 (Ctrl+\\)'; b.setAttribute('aria-label', '목록 패널 열기/닫기');
        b.innerHTML = App.icon('sidebar', 18); b.onclick = toggleList; head.prepend(b);
        const chip = document.createElement('button'); chip.className = 'btn ghost folder-chip'; chip.title = '폴더 이동';
        paintChip = () => { const p = App.folders.path(it.folder); chip.innerHTML = App.icon('folder', 15) + '<span>' + App.esc(p.length ? p.join(' / ') : '폴더 없음') + '</span>'; };
        chip.onclick = async () => {
          const r = await App.pickFolder(it.folder); if (r === undefined) return;
          if (r) it.folder = r; else delete it.folder; col.touch(it); col.flush(); list.reveal(it); paintChip(); list.render();
        };
        paintChip(); const ti = head.querySelector('.title-input'); if (ti) ti.after(chip); else head.appendChild(chip);
      }
      list.reveal(it); list.render();
    }
    show(cur);
  };
})();
