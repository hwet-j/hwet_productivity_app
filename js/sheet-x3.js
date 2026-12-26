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

    /* ---- 피벗 요약: 선택한 데이터(첫 행 = 머리글)를 새 시트에 집계 ---- */
    const AGG = {
      sum: ['합계', (v) => v.reduce((x, y) => x + y, 0)], count: ['개수', (v) => v.length], avg: ['평균', (v) => (v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0)],
      max: ['최대', (v) => (v.length ? Math.max(...v) : 0)], min: ['최소', (v) => (v.length ? Math.min(...v) : 0)],
    };
    function pivot() {
      const g = X.target(); if (g.r2 - g.r1 < 1) return App.toast('머리글과 데이터가 있는 범위를 선택해 주세요.');
      const val = (c, r) => X.eng.val(L.refOf(c, r)), show = (c, r) => L.display(val(c, r), d.fmt[L.refOf(c, r)]);
      const heads = []; for (let c = g.c1; c <= g.c2; c++) heads.push([c, show(c, g.r1) || L.colName(c) + '열']);
      const opt = (list, cur) => list.map(([v, l]) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${App.esc(l)}</option>`).join('');
      const lastNum = [...heads].reverse().find(([c]) => typeof val(c, g.r1 + 1) === 'number') || heads[heads.length - 1];
      const { back, close } = App.overlay(`<form class="dlg ev-dlg" role="dialog" aria-modal="true"><h3>피벗 요약</h3><p class="muted">${App.sheetRange.rangeText(g)} 범위를 새 시트에 집계합니다. 원본을 바꾸면 다시 만들어야 합니다.</p>
        <div class="row"><label>행<select name="row">${opt(heads, g.c1)}</select></label><label>열 (선택)<select name="colx">${opt([['', '없음'], ...heads], '')}</select></label></div>
        <div class="row"><label>값<select name="val">${opt(heads, lastNum[0])}</select></label><label>계산<select name="agg">${opt(Object.entries(AGG).map(([k, a]) => [k, a[0]]), 'sum')}</select></label></div>
        <div class="dlg-actions"><button type="button" class="btn" data-x="cancel">취소</button><button class="btn primary">만들기</button></div></form>`,
        (k, cl) => { if (k.key === 'Escape') { k.stopPropagation(); cl(); } });
      const form = back.querySelector('form');
      form.querySelector('[data-x]').onclick = close;
      form.onsubmit = (e) => {
        e.preventDefault();
        const f = form.elements, rc = +f.row.value, cc = f.colx.value === '' ? null : +f.colx.value, vc = +f.val.value, [aggName, agg] = AGG[f.agg.value];
        const data = new Map(), cols = new Set(), numeric = f.agg.value !== 'count';
        for (let r = g.r1 + 1; r <= g.r2; r++) {
          const rk = show(rc, r), ck = cc === null ? '' : show(cc, r), v = val(vc, r);
          if (rk === '' && v === '') continue;
          if (numeric && typeof v !== 'number') continue;
          if (!data.has(rk)) data.set(rk, new Map()); cols.add(ck);
          const m = data.get(rk); if (!m.has(ck)) m.set(ck, []); m.get(ck).push(v);
        }
        if (!data.size) return App.toast('집계할 숫자가 없습니다. 값 항목이나 계산 방식을 바꿔 보세요.');
        const sortK = (x, y) => x.localeCompare(y, 'ko', { numeric: true }), rk = [...data.keys()].sort(sortK), ck = [...cols].sort(sortK);
        if (rk.length + 2 > L.MAXR || ck.length + 2 > L.MAXC) return App.toast('결과가 시트 크기를 넘습니다.');
        close();
        const cells = {}, fmt = {}, put = (c, r, v, style) => { const ref = L.refOf(c, r); cells[ref] = String(v); if (style) fmt[ref] = style; };
        const hstyle = { b: 1, bg: '#dbeafe' }, numFmt = (v) => (Number.isInteger(v) ? { nf: 'number', dec: 0 } : { nf: 'number', dec: 2 });
        const name = (k) => (k === '' ? '(비어 있음)' : k), label = (c) => heads.find((h) => h[0] === c)[1];
        put(0, 0, label(rc), hstyle);
        const columns = cc === null ? [''] : ck;
        columns.forEach((k, i) => put(i + 1, 0, cc === null ? `${label(vc)} ${aggName}` : name(k), hstyle));
        if (cc !== null) put(columns.length + 1, 0, '총합계', hstyle);
        const byCol = columns.map(() => []), allVals = [];
        rk.forEach((k, r) => {
          put(0, r + 1, name(k)); const rowAll = [];
          columns.forEach((c, i) => { const v = data.get(k).get(c); if (!v) return; byCol[i].push(...v); rowAll.push(...v); const n = agg(v); put(i + 1, r + 1, n, numFmt(n)); });
          allVals.push(...rowAll);
          if (cc !== null) { const n = agg(rowAll); put(columns.length + 1, r + 1, n, Object.assign({ b: 1 }, numFmt(n))); }
        });
        const last = rk.length + 1;
        put(0, last, '총합계', { b: 1, bt: 1 });
        columns.forEach((c, i) => { const n = agg(byCol[i]); put(i + 1, last, n, Object.assign({ b: 1, bt: 1 }, numFmt(n))); });
        if (cc !== null) { const n = agg(allVals); put(columns.length + 1, last, n, Object.assign({ b: 1, bt: 1 }, numFmt(n))); }
        const p = Object.assign(blank(uniq('피벗')), { cells, fmt, colw: { 0: 130 }, rows: Math.max(100, last + 20), cols: Math.max(26, columns.length + 4) });
        save(); d.pages.splice(d.pages.indexOf(cur()) + 1, 0, p); load(p); done();
      };
    }
    if (X.tbtn) X.tbtn(App.icon('table', 16) + '피벗', '선택한 데이터를 피벗 요약으로 집계', pivot);

    // Ctrl+PageUp/PageDown 으로 시트 이동
    wrap.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || X.editing) return;
      if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); const i = d.pages.indexOf(cur()), n = d.pages.length; switchTo(d.pages[(i + (e.key === 'PageDown' ? 1 : n - 1)) % n].id); wrap.focus(); }
    });
  });
})();
