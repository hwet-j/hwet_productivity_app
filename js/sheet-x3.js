/* 시트 확장 3: 시트 탭(여러 시트) · 시트 간 수식 참조 유지 */
(function () {
  const L = App.sheetLib;
  const FIELDS = ['cells', 'fmt', 'colw', 'images', 'cols', 'rows', 'tables', 'merges', 'cf', 'valid', 'charts', 'freeze'];
  const DEF = { cells: () => ({}), fmt: () => ({}), colw: () => ({}), images: () => [], cols: () => 26, rows: () => 100, tables: () => [], merges: () => [], cf: () => [], valid: () => [], charts: () => [], freeze: () => ({ r: 0, c: 0 }) };
  const BAD = /[\[\]:*?\/\\!']/;

  App.sheetExt.push((X) => {
    const { d, wrap, col, H } = X;
    const cur = () => d.pages.find((p) => p.id === d.active);
    const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
    const save = () => { const p = cur(); FIELDS.forEach((k) => { p[k] = d[k]; }); };   // 화면의 내용을 현재 탭 보관함에 저장
    const load = (pg) => { FIELDS.forEach((k) => { d[k] = pg[k] !== undefined ? pg[k] : DEF[k](); delete pg[k]; }); d.active = pg.id; };
    const blank = (name) => Object.assign({ id: App.uid(), name }, Object.fromEntries(FIELDS.map((k) => [k, DEF[k]()])));
    const uniq = (base) => { let n = base, i = 2; while (d.pages.some((p) => same(p.name, n))) n = `${base} ${i++}`; return n; };

    // 모든 시트(현재 시트 포함)의 수식 일괄 변환
    const rewrite = (fn) => {
      const run = (cells) => Object.keys(cells).forEach((k) => { const raw = cells[k]; if (typeof raw === 'string' && raw[0] === '=') cells[k] = '=' + L.mapRefs(raw.slice(1), fn); });
      run(d.cells); d.pages.forEach((p) => { if (p.id !== d.active && p.cells) run(p.cells); });
    };
    const done = () => { col.touch(d); X.clearUndo(); X.resetView(); draw(); };

    function switchTo(id, keepEdit) {
      if (id === d.active) return; const t = d.pages.find((p) => p.id === id); if (!t) return;
      if (!keepEdit && document.activeElement && document.activeElement.blur) document.activeElement.blur(); // 편집 중이면 먼저 확정
      save(); load(t); done();
    }
    function add() { const p = blank(uniq('시트' + (d.pages.length + 1))); save(); d.pages.splice(d.pages.indexOf(cur()) + 1, 0, p); load(p); done(); }
    async function rename(pg) {
      const n = await App.prompt('시트 이름', pg.name, { placeholder: '예: 1월 매출' }); if (n === null) return;
      const name = n.trim(); if (!name || name === pg.name) return;
      if (name.length > 31 || BAD.test(name)) return App.toast("이름에는 [ ] : * ? / \\ ! ' 를 쓸 수 없고 31자까지 가능합니다.");
      if (d.pages.some((p) => p !== pg && same(p.name, name))) return App.toast('같은 이름의 시트가 있습니다.');
      const old = pg.name;
      rewrite((c, r, ac, ar, sn) => (sn !== null && same(sn, old) ? { c, r, sn: name } : false)); // 다른 시트의 참조도 함께 변경
      pg.name = name; done();
    }
    function dup(pg) {
      save(); const src = d.pages.find((p) => p.id === pg.id);
      const copy = Object.assign(JSON.parse(JSON.stringify(Object.fromEntries(FIELDS.map((k) => [k, src[k]])))), { id: App.uid(), name: uniq(pg.name + ' (복사)') });
      d.pages.splice(d.pages.indexOf(pg) + 1, 0, copy); load(copy); done();
    }
    async function remove(pg) {
      if (d.pages.length < 2) return App.toast('마지막 시트는 삭제할 수 없습니다.');
      if (!(await App.confirm(`"${pg.name}" 시트를 삭제합니다.\n다른 시트에서 이 시트를 참조한 수식은 #REF! 오류가 됩니다.`, { title: '시트 삭제', ok: '삭제', danger: true }))) return;
      const wasActive = pg.id === d.active, idx = d.pages.indexOf(pg), next = d.pages[idx + 1] || d.pages[idx - 1];
      rewrite((c, r, ac, ar, sn) => (sn !== null && same(sn, pg.name) ? null : false));
      d.pages.splice(idx, 1);
      if (wasActive) load(next);
      done();
    }
    function move(pg, dir) { const i = d.pages.indexOf(pg), j = i + dir; if (j < 0 || j >= d.pages.length) return; d.pages.splice(i, 1); d.pages.splice(j, 0, pg); col.touch(d); draw(); }

    /* ---- 탭 막대 ---- */
    const bar = document.createElement('div'); bar.className = 'sheet-tabs';
    wrap.after(bar);
    function draw() {
      bar.innerHTML = '<div class="stabs"></div><button class="stab-add" title="새 시트 추가">＋</button>';
      const box = bar.querySelector('.stabs');
      d.pages.forEach((pg) => {
        const b = document.createElement('button'); b.className = 'stab' + (pg.id === d.active ? ' active' : '') + (X.editPageId === pg.id && pg.id !== d.active ? ' edit-origin' : ''); b.textContent = pg.name; b.title = pg.name + ' (더블클릭: 이름 바꾸기, 우클릭: 메뉴)'; b.draggable = true;
        b.onmousedown = (e) => { if (X.pointingOK()) e.preventDefault(); }; // 수식 입력 중이면 편집을 유지한 채 시트만 이동
        b.onclick = () => switchTo(pg.id, X.pointingOK());
        b.ondblclick = () => rename(pg);
        b.oncontextmenu = (e) => { e.preventDefault(); App.ctxMenu(e.clientX, e.clientY, [
          { label: '이름 바꾸기', icon: 'memo', run: () => rename(pg) }, { label: '복제', icon: 'sheet', run: () => dup(pg) },
          { label: '왼쪽으로 이동', icon: 'chevl', run: () => move(pg, -1) }, { label: '오른쪽으로 이동', icon: 'chevr', run: () => move(pg, 1) },
          '-', { label: '삭제', icon: 'trash', danger: true, run: () => remove(pg) }]); };
        b.ondragstart = (e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', pg.id); b.classList.add('dragging'); };
        b.ondragend = () => b.classList.remove('dragging');
        b.ondragover = (e) => { e.preventDefault(); b.classList.add('over'); }; b.ondragleave = () => b.classList.remove('over');
        b.ondrop = (e) => {
          e.preventDefault(); b.classList.remove('over'); const src = d.pages.find((p) => p.id === e.dataTransfer.getData('text/plain')); if (!src || src === pg) return;
          d.pages.splice(d.pages.indexOf(src), 1); d.pages.splice(d.pages.indexOf(pg), 0, src); col.touch(d); draw();
        };
        box.appendChild(b);
      });
      bar.querySelector('.stab-add').onclick = add;
      const act = box.querySelector('.active'); if (act) act.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    H.gotoPage = (id) => switchTo(id, true);
    draw();
    X.pageAPI = { switchTo, add, rename, remove };

    // Ctrl+PageUp/PageDown 으로 시트 이동
    wrap.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || X.editing) return;
      if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); const i = d.pages.indexOf(cur()), n = d.pages.length; switchTo(d.pages[(i + (e.key === 'PageDown' ? 1 : n - 1)) % n].id); wrap.focus(); }
    });
  });
})();
