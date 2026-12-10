/* 폴더: 문서·시트·슬라이드·메모가 함께 쓰는 폴더 체계 (중첩 지원, 드래그 앤 드롭, 우클릭 메뉴) */
(function () {
  const KEY = 'folders', ITEM_KEYS = ['docs', 'sheets', 'decks', 'memos'], MAX_DEPTH = 4;
  const byName = (a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true });
  const all = () => App.load(KEY, []);
  const put = (a) => App.save(KEY, a);

  const F = (App.folders = {
    all,
    get: (id) => (id ? all().find((f) => f.id === id) : undefined),
    exists: (id) => !!(id && all().some((f) => f.id === id)),
    children: (parent) => all().filter((f) => (f.parent || null) === (parent || null)).sort(byName),
    depth(id) { let d = 0, f = F.get(id); while (f && d < 20) { d++; f = F.get(f.parent); } return d; },
    path(id) { const p = []; let f = F.get(id), n = 0; while (f && n++ < 20) { p.unshift(f.name); f = F.get(f.parent); } return p; },
    /* a 가 b 의 하위(또는 자신)인가 */
    within(a, b) { let f = F.get(a), n = 0; while (f && n++ < 20) { if (f.id === b) return true; f = F.get(f.parent); } return false; },
    subtree(id) { const out = [id]; F.children(id).forEach((c) => out.push(...F.subtree(c.id))); return out; },
    add(name, parent = null) {
      if (parent && F.depth(parent) >= MAX_DEPTH) { App.toast(`폴더는 ${MAX_DEPTH}단계까지 만들 수 있습니다.`); return null; }
      const f = { id: App.uid(), name: (name || '').trim() || '새 폴더', parent: parent || null, created: Date.now() };
      put([...all(), f]); return f;
    },
    rename(id, name) { const n = (name || '').trim(); if (!n) return; put(all().map((f) => (f.id === id ? { ...f, name: n } : f))); },
    move(id, parent) {
      parent = parent || null;
      if (id === parent || (parent && F.within(parent, id))) { App.toast('폴더를 자기 자신의 하위로 옮길 수 없습니다.'); return false; }
      if (parent && F.depth(parent) + (F.subtree(id).reduce((m, x) => Math.max(m, F.depth(x)), 0) - F.depth(id) + 1) > MAX_DEPTH) { App.toast(`폴더는 ${MAX_DEPTH}단계까지 만들 수 있습니다.`); return false; }
      put(all().map((f) => (f.id === id ? { ...f, parent } : f))); return true;
    },
    /* 폴더만 삭제. 안의 항목과 하위 폴더는 상위로 올라감 */
    remove(id) {
      const f = F.get(id); if (!f) return; const par = f.parent || null;
      put(all().filter((x) => x.id !== id).map((x) => (x.parent === id ? { ...x, parent: par } : x)));
      ITEM_KEYS.forEach((k) => { const arr = App.load(k, []); let ch = false; arr.forEach((it) => { if (it.folder === id) { if (par) it.folder = par; else delete it.folder; ch = true; } }); if (ch) App.save(k, arr); });
    },
    count: (key, id) => App.load(key, []).filter((it) => !it.trashed && it.folder === id).length,
  });

  /* ---- 우클릭 / 더보기 메뉴 ---- */
  App.ctxMenu = (x, y, items) => {
    document.querySelectorAll('.ctx').forEach((m) => m.remove());
    const m = document.createElement('div'); m.className = 'ctx'; m.setAttribute('role', 'menu');
    items.forEach((it) => {
      if (it === '-') { m.appendChild(Object.assign(document.createElement('hr'), {})); return; }
      const b = document.createElement('button'); b.setAttribute('role', 'menuitem'); b.className = it.danger ? 'danger' : '';
      b.innerHTML = (it.icon ? App.icon(it.icon, 15) : '<span style="width:15px"></span>') + `<span>${App.esc(it.label)}</span>`;
      b.onclick = () => { close(); it.run(); }; m.appendChild(b);
    });
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + 'px'; m.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + 'px';
    const close = () => { m.remove(); document.removeEventListener('mousedown', away, true); document.removeEventListener('keydown', esc, true); removeEventListener('blur', close); document.removeEventListener('scroll', close, true); };
    const away = (e) => { if (!m.contains(e.target)) close(); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    setTimeout(() => { document.addEventListener('mousedown', away, true); document.addEventListener('keydown', esc, true); addEventListener('blur', close); document.addEventListener('scroll', close, true); });
    const first = m.querySelector('button'); if (first) first.focus();
  };

  App.folderMenu = (f, x, y, after) => App.ctxMenu(x, y, [
    { label: '새 하위 폴더', icon: 'folderplus', run: async () => { const n = await App.prompt('하위 폴더 이름', '', { placeholder: '예: 2026 사업계획' }); if (n !== null && n.trim()) { const c = F.add(n, f.id); if (c) { const o = App.pref.get('fold.open', {}); o[f.id] = true; App.pref.set('fold.open', o); } after(); } } },
    { label: '이름 바꾸기', icon: 'memo', run: async () => { const n = await App.prompt('폴더 이름', f.name); if (n !== null && n.trim()) { F.rename(f.id, n); after(); } } },
    '-',
    { label: '폴더 삭제', icon: 'trash', danger: true, run: async () => { if (await App.confirm(`"${f.name}" 폴더를 삭제합니다.\n안의 항목은 삭제되지 않고 상위 위치로 이동합니다.`, { title: '폴더 삭제', ok: '삭제', danger: true })) { F.remove(f.id); after(); } } },
  ]);

  /* ---- 폴더 선택 창 ---- */
  App.pickFolder = (current, { title = '폴더로 이동' } = {}) => new Promise((res) => {
    let done = false;
    const { back, close } = App.overlay(`<div class="dlg fp" role="dialog" aria-modal="true"><h3>${App.esc(title)}</h3><div class="fp-list"></div><div class="dlg-actions"><button class="btn" data-a="new">${App.icon('folderplus', 15)}새 폴더</button><span class="grow"></span><button class="btn" data-a="x">취소</button></div></div>`,
      (e, close) => { if (e.key === 'Escape') { e.stopPropagation(); finish(undefined); } });
    const finish = (v) => { if (done) return; done = true; close(); res(v); };
    const list = back.querySelector('.fp-list');
    const row = (label, depth, value, icon) => { const b = document.createElement('button'); b.className = 'fp-row' + ((current || null) === value ? ' on' : ''); b.style.paddingLeft = 12 + depth * 18 + 'px'; b.innerHTML = App.icon(icon, 16) + `<span>${App.esc(label)}</span>`; b.onclick = () => finish(value); list.appendChild(b); };
    const draw = () => { list.innerHTML = ''; row('폴더 없음 (최상위)', 0, null, 'home'); const walk = (p, d) => F.children(p).forEach((f) => { row(f.name, d + 1, f.id, 'folder'); walk(f.id, d + 1); }); walk(null, 0); };
    draw();
    back.addEventListener('click', async (e) => {
      if (e.target === back) return finish(undefined);
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'x') finish(undefined);
      else { const n = await App.prompt('새 폴더 이름', '', { placeholder: '예: 2026 사업계획' }); if (n !== null && n.trim()) { const f = F.add(n); if (f) { current = f.id; draw(); } } }
    });
  });

  /* ---- 폴더 트리 렌더러 (목록 패널 / 메모 패널 공용) ----
     o: { key, selected(), onSelect(id), itemsOf(folderId)→항목[], renderItem(item, depth)→Element, countOf(id),
          onMoveItem(payload, folderId|null), changed() } */
  App._drag = null;
  App.renderFolderTree = (box, o) => {
    const open = App.pref.get('fold.open', {});
    const setOpen = (id, v) => { open[id] = v; App.pref.set('fold.open', open); };
    const canDrop = (target) => {
      const d = App._drag; if (!d) return false;
      if (d.t === 'folder') return !(target && (d.id === target || F.within(target, d.id)));
      return d.t === 'item' && d.key === o.key;
    };
    const drop = (target) => {
      const d = App._drag; App._drag = null; if (!d) return;
      if (d.t === 'folder') { if (F.move(d.id, target)) o.changed(); }
      else if (d.t === 'item' && o.onMoveItem) { o.onMoveItem(d, target); }
    };
    const dnd = (el, target) => {
      el.addEventListener('dragover', (e) => { if (canDrop(target)) { e.preventDefault(); e.stopPropagation(); el.classList.add('drop-on'); } });
      el.addEventListener('dragleave', () => el.classList.remove('drop-on'));
      el.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.remove('drop-on'); drop(target); });
    };
    const walk = (parent, depth) => {
      F.children(parent).forEach((f) => {
        const isOpen = !!open[f.id], row = document.createElement('div');
        row.className = 'tree-row' + (o.selected && o.selected() === f.id ? ' sel' : ''); row.style.paddingLeft = 6 + depth * 14 + 'px'; row.draggable = true; row.title = F.path(f.id).join(' / ');
        const n = o.countOf ? o.countOf(f.id) : '';
        row.innerHTML = `<span class="tw${isOpen ? ' open' : ''}">${App.icon('chevr', 13)}</span><span class="tf">${App.icon('folder', 16)}</span><span class="tn">${App.esc(f.name)}</span><span class="tc">${n === 0 ? '' : n}</span><button class="tmore" title="폴더 메뉴" aria-label="폴더 메뉴">${App.icon('more', 15)}</button>`;
        row.onclick = (e) => {
          if (e.target.closest('.tmore')) { const r = e.target.closest('.tmore').getBoundingClientRect(); return App.folderMenu(f, r.left, r.bottom + 4, o.changed); }
          if (e.target.closest('.tw')) { setOpen(f.id, !isOpen); return o.changed(); }
          setOpen(f.id, e.detail > 1 ? isOpen : !isOpen); if (o.onSelect) o.onSelect(f.id); else o.changed();
        };
        row.ondblclick = async () => { const nm = await App.prompt('폴더 이름', f.name); if (nm !== null && nm.trim()) { F.rename(f.id, nm); o.changed(); } };
        row.oncontextmenu = (e) => { e.preventDefault(); App.folderMenu(f, e.clientX, e.clientY, o.changed); };
        row.addEventListener('dragstart', (e) => { App._drag = { t: 'folder', id: f.id }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', f.name); });
        row.addEventListener('dragend', () => { App._drag = null; box.querySelectorAll('.drop-on').forEach((x) => x.classList.remove('drop-on')); });
        dnd(row, f.id); box.appendChild(row);
        if (isOpen) { walk(f.id, depth + 1); if (o.itemsOf) o.itemsOf(f.id).forEach((it) => box.appendChild(o.renderItem(it, depth + 1))); }
      });
    };
    walk(null, 0);
    if (o.itemsOf) o.itemsOf(null).forEach((it) => box.appendChild(o.renderItem(it, 0)));
    dnd(box, null); // 빈 곳에 놓으면 최상위로
  };
})();
