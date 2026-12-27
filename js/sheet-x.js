/* 시트 확장 1: 표(스타일·줄무늬) · 필터 · 정렬 창 · 조건부 서식 · 드롭다운 목록 */
(function () {
  const L = App.sheetLib, { refOf, colName, parseRef, display } = L;
  const inR = (g, c, r) => c >= g.c1 && c <= g.c2 && r >= g.r1 && r <= g.r2;
  const overlap = (g, h) => g.c1 <= h.c2 && g.c2 >= h.c1 && g.r1 <= h.r2 && g.r2 >= h.r1;
  const rangeText = (g) => (g.c1 === g.c2 && g.r1 === g.r2 ? refOf(g.c1, g.r1) : refOf(g.c1, g.r1) + ':' + refOf(g.c2, g.r2));
  const parseRange = (s) => {
    const m = /^\s*([A-Za-z]+\d+)\s*(?::\s*([A-Za-z]+\d+))?\s*$/.exec(s || ''); if (!m) return null;
    const p = parseRef(m[1].toUpperCase()), q = parseRef((m[2] || m[1]).toUpperCase()); if (!p || !q) return null;
    return { c1: Math.min(p.c, q.c), c2: Math.max(p.c, q.c), r1: Math.min(p.r, q.r), r2: Math.max(p.r, q.r) };
  };
  App.sheetRange = { inR, overlap, rangeText, parseRange };
  const STYLES = {
    blue: { name: '파랑', h: '#4263eb', b1: '#edf2ff' }, green: { name: '초록', h: '#2f9e44', b1: '#ebfbee' },
    orange: { name: '주황', h: '#f76707', b1: '#fff4e6' }, gray: { name: '회색', h: '#495057', b1: '#f1f3f5' }, none: { name: '스타일 없음' },
  };
  const el = (html) => { const t = document.createElement('div'); t.innerHTML = html; return t.firstElementChild; };

  App.sheetExt.push((X) => {
    const { d, H, wrap, host, tb2, mutate } = X;
    const back = () => wrap.focus({ preventScroll: true });
    const tbtn = (html, title, fn) => { const b = document.createElement('button'); b.className = 'tbtn wide'; b.innerHTML = html; b.title = title; b.onmousedown = (e) => e.preventDefault(); b.onclick = (e) => { fn(e.currentTarget.getBoundingClientRect()); }; tb2.appendChild(b); return b; };
    const sep = () => { const s = document.createElement('span'); s.className = 'sep'; tb2.appendChild(s); };
    const menu = (r, items) => App.ctxMenu(r.left, r.bottom + 4, items.map((i) => (i === '-' ? i : Object.assign({}, i, { run: () => { i.run(); back(); } }))));
    X.tbtn = tbtn; X.sep = sep; X.menu = menu; X.back = back;

    /* ---- 데이터 영역 찾기 / 선택 범위 ---- */
    const has = (c, r) => { if (c < 0 || r < 0 || c >= d.cols || r >= d.rows) return false; const v = d.cells[refOf(c, r)]; return v !== undefined && v !== ''; };
    function region(c, r) {
      if (!has(c, r)) return { c1: c, r1: r, c2: c, r2: r };
      const g = { c1: c, r1: r, c2: c, r2: r }; let ch = true;
      while (ch) {
        ch = false;
        const anyRow = (rr) => { for (let cc = g.c1 - 1; cc <= g.c2 + 1; cc++) if (has(cc, rr)) return true; return false; };
        const anyCol = (cc) => { for (let rr = g.r1 - 1; rr <= g.r2 + 1; rr++) if (has(cc, rr)) return true; return false; };
        if (g.r1 > 0 && anyRow(g.r1 - 1)) { g.r1--; ch = true; } if (g.r2 < d.rows - 1 && anyRow(g.r2 + 1)) { g.r2++; ch = true; }
        if (g.c1 > 0 && anyCol(g.c1 - 1)) { g.c1--; ch = true; } if (g.c2 < d.cols - 1 && anyCol(g.c2 + 1)) { g.c2++; ch = true; }
      }
      return g;
    }
    const target = () => (X.single && !(d.merges.some((m) => m.c1 === X.a.c && m.r1 === X.a.r)) ? region(X.a.c, X.a.r) : X.rng());
    X.region = region; X.target = target;
    const tableAt = (c, r) => d.tables.find((t) => inR(t, c, r));
    const dv = (c, r) => { const ref = refOf(c, r); return display(X.eng.val(ref), d.fmt[ref]); };
    X.tableAt = tableAt;

    /* ---- 표 스타일 / 줄무늬 ---- */
    H.refs.push(() => { const out = []; d.tables.forEach((t) => { for (let r = t.r1; r <= Math.min(t.r2, d.rows - 1); r++) for (let c = t.c1; c <= Math.min(t.c2, d.cols - 1); c++) out.push(refOf(c, r)); }); return out; });
    H.paint.push((ref, p, v, f) => {
      if (f && f.bg) return '';
      const t = tableAt(p.c, p.r); if (!t || t.style === 'none' || !STYLES[t.style]) return '';
      const S = STYLES[t.style];
      if (p.r === t.r1) return `background:${S.h};color:#fff;font-weight:700;`;
      const odd = t.banded !== false && (p.r - t.r1) % 2 === 1;
      return (odd ? `background:${S.b1};color:#1f2328;` : '') + (p.r === t.r2 ? `border-bottom:2px solid ${S.h};` : '');
    });
    H.post.push((t, c, r) => {
      const tb = tableAt(c, r); if (!tb || !tb.filter || r !== tb.r1) return;
      const b = document.createElement('button'); b.className = 'fbtn' + (tb.hid && tb.hid[c] && tb.hid[c].length ? ' on' : ''); b.dataset.c = c; b.title = '정렬 및 필터'; b.innerHTML = tb.hid && tb.hid[c] && tb.hid[c].length ? '⏷' : '▾'; t.style.paddingRight = '24px'; t._css = null; t.appendChild(b); // 다음 그리기에서 여백이 지워지도록
    });
    // 필터로 숨겨진 행
    let hidden = new Set();
    H.recalc.push(() => {
      const trOf = (r) => { const tb = host.querySelector('tbody'); return tb && tb.rows[r]; };
      hidden.forEach((r) => { const tr = trOf(r); if (tr) tr.style.display = ''; }); hidden = new Set();
      d.tables.forEach((t) => {
        if (!t.filter || !t.hid) return;
        const cols = Object.keys(t.hid).map(Number).filter((c) => t.hid[c] && t.hid[c].length);
        if (!cols.length) return;
        for (let r = t.r1 + 1; r <= Math.min(t.r2, d.rows - 1); r++) if (cols.some((c) => t.hid[c].includes(dv(c, r)))) hidden.add(r);
      });
      hidden.forEach((r) => { const tr = trOf(r); if (tr) tr.style.display = 'none'; });
    });
    H.sel.push(() => { const stat = X.main.querySelector('.stat'); if (stat && hidden.size) stat.textContent = `필터 적용 중 · ${hidden.size}개 행 숨김 · ` + stat.textContent; });

    function createTable(style) {
      const at = tableAt(X.a.c, X.a.r);
      if (at) return mutate(() => { at.style = style; });
      const g = target(); if (!has(g.c1, g.r1)) return App.toast('데이터가 있는 셀을 선택한 뒤 표를 만드세요.');
      if (g.r1 === g.r2) return App.toast('머리글과 데이터를 포함해 2행 이상을 선택하세요.');
      if (d.tables.some((t) => overlap(t, g))) return App.toast('이미 표가 있는 영역입니다.');
      mutate(() => d.tables.push({ id: App.uid(), c1: g.c1, r1: g.r1, c2: g.c2, r2: g.r2, style, filter: true, banded: true, hid: {} }));
    }
    tbtn(App.icon('table', 16) + '표 ▾', '선택한 데이터를 표로 만들기 (스타일·줄무늬·필터)', (r) => {
      const at = tableAt(X.a.c, X.a.r);
      const items = Object.entries(STYLES).map(([k, v]) => ({ label: (at && at.style === k ? '✓ ' : '') + (v.name === '스타일 없음' ? v.name : '표 스타일 · ' + v.name), icon: 'table', run: () => createTable(k) }));
      if (at) items.push('-', { label: at.banded === false ? '줄무늬 행 켜기' : '줄무늬 행 끄기', icon: 'list', run: () => mutate(() => { at.banded = at.banded === false; }) },
        { label: at.filter ? '필터 단추 끄기' : '필터 단추 켜기', icon: 'filter', run: () => mutate(() => { at.filter = !at.filter; if (!at.filter) at.hid = {}; }) },
        { label: '표 해제 (서식·필터 제거)', icon: 'trash', danger: true, run: () => mutate(() => { d.tables = d.tables.filter((t) => t !== at); }) });
      menu(r, items);
    });

    /* ---- 필터 ---- */
    tbtn(App.icon('filter', 16) + '필터', '머리글 행에 필터 단추 켜기/끄기', () => {
      const at = tableAt(X.a.c, X.a.r);
      if (at) return mutate(() => { at.filter = !at.filter; if (!at.filter) at.hid = {}; });
      const g = target(); if (!has(g.c1, g.r1) || g.r1 === g.r2) return App.toast('머리글과 데이터를 포함한 범위를 선택하세요.');
      if (d.tables.some((t) => overlap(t, g))) return App.toast('이미 표가 있는 영역입니다.');
      mutate(() => d.tables.push({ id: App.uid(), c1: g.c1, r1: g.r1, c2: g.c2, r2: g.r2, style: 'none', filter: true, banded: false, hid: {} }));
    });

    /* ---- 정렬 (여러 기준) ---- */
    function sortRange(g, keys) {
      if (d.merges.some((m) => overlap(m, g))) return App.toast('병합된 셀이 있어 정렬할 수 없습니다. 병합을 해제한 뒤 시도하세요.');
      const rows = []; for (let r = g.r1; r <= g.r2; r++) rows.push(r);
      const val = (r, c) => X.eng.val(refOf(c, r));
      const sorted = [...rows].sort((x, y) => {
        for (const k of keys) {
          const A = val(x, k.c), B = val(y, k.c);
          if (A === '' && B !== '') return 1; if (B === '' && A !== '') return -1;
          const c = typeof A === 'number' && typeof B === 'number' ? A - B : String(A).localeCompare(String(B), 'ko', { numeric: true });
          if (c) return k.dir * c;
        }
        return 0;
      });
      mutate(() => {
        const oc = {}, of = {};
        rows.forEach((r) => { for (let c = g.c1; c <= g.c2; c++) { oc[refOf(c, r)] = d.cells[refOf(c, r)]; of[refOf(c, r)] = d.fmt[refOf(c, r)]; } });
        sorted.forEach((src, i) => { const r = rows[i]; for (let c = g.c1; c <= g.c2; c++) { const s = refOf(c, src), t = refOf(c, r); if (oc[s] === undefined) delete d.cells[t]; else d.cells[t] = L.shiftFormula(oc[s], 0, r - src); if (of[s]) d.fmt[t] = of[s]; else delete d.fmt[t]; } });
      });
    }
    X.sortRange = sortRange;
    function sortDialog() {
      const at = tableAt(X.a.c, X.a.r), g0 = at ? { c1: at.c1, r1: at.r1, c2: at.c2, r2: at.r2 } : target();
      if (g0.r1 === g0.r2) return App.toast('정렬할 데이터 범위를 선택하세요. (셀 하나만 선택하면 주변 데이터를 자동으로 잡습니다)');
      const guess = at ? true : (() => { let t = 0, n = 0; for (let c = g0.c1; c <= g0.c2; c++) { if (typeof X.eng.val(refOf(c, g0.r1)) === 'string' && X.eng.val(refOf(c, g0.r1)) !== '') t++; if (typeof X.eng.val(refOf(c, g0.r1 + 1)) === 'number') n++; } return t > 0 && n > 0; })();
      const { back: bk, close } = App.overlay(`<div class="dlg sortdlg" role="dialog" aria-modal="true"><h3>정렬</h3>
        <p class="muted">범위 ${rangeText(g0)}</p>
        <label class="chk"><input type="checkbox" class="sd-h" ${guess ? 'checked' : ''}> 첫 행은 머리글 (정렬에서 제외)</label>
        <div class="sd-lv"></div><div class="dlg-actions"><button class="btn" data-r="0">취소</button><button class="btn primary" data-r="1">정렬</button></div></div>`,
      (e, cl) => { if (e.key === 'Escape') { e.stopPropagation(); cl(); } else if (e.key === 'Enter' && e.target.tagName !== 'SELECT') { e.preventDefault(); bk.querySelector('[data-r="1"]').click(); } });
      const hc = bk.querySelector('.sd-h'), lv = bk.querySelector('.sd-lv');
      const opts = () => { let h = ''; for (let c = g0.c1; c <= g0.c2; c++) { const name = hc.checked ? display(X.eng.val(refOf(c, g0.r1)), d.fmt[refOf(c, g0.r1)]) : ''; h += `<option value="${c}">${App.esc(name || '열 ' + colName(c))}</option>`; } return h; };
      const build = () => {
        const keep = [...lv.querySelectorAll('.sd-row')].map((r) => [r.querySelector('.sc').value, r.querySelector('.so').value]);
        lv.innerHTML = [0, 1, 2].map((i) => `<div class="sd-row"><span class="tlabel">${i === 0 ? '기준' : '다음 기준'}</span><select class="sc tsel">${i ? '<option value="">(없음)</option>' : ''}${opts()}</select><select class="so tsel"><option value="1">오름차순 (가나다·작은 값 먼저)</option><option value="-1">내림차순</option></select></div>`).join('');
        lv.querySelectorAll('.sd-row').forEach((r, i) => { if (keep[i]) { r.querySelector('.sc').value = keep[i][0]; r.querySelector('.so').value = keep[i][1]; } else if (!i) r.querySelector('.sc').value = String(Math.min(Math.max(X.a.c, g0.c1), g0.c2)); });
      };
      build(); hc.onchange = build;
      bk.onclick = (e) => {
        const b = e.target.closest('[data-r]'); if (!b) { if (e.target === bk) close(); return; }
        close(); if (b.dataset.r !== '1') return;
        const keys = [...lv.querySelectorAll('.sd-row')].filter((r) => r.querySelector('.sc').value !== '').map((r) => ({ c: +r.querySelector('.sc').value, dir: +r.querySelector('.so').value }));
        sortRange({ c1: g0.c1, c2: g0.c2, r1: g0.r1 + (hc.checked ? 1 : 0), r2: g0.r2 }, keys); back();
      };
      bk.querySelector('select').focus();
    }
    tbtn(App.icon('sort', 16) + '정렬…', '여러 기준으로 정렬 (머리글 포함/제외 선택)', sortDialog);

    /* ---- 필터 단추 메뉴 ---- */
    let pop = null; const closePop = () => { if (pop) { pop.remove(); pop = null; document.removeEventListener('mousedown', away, true); } };
    const away = (e) => { if (pop && !pop.contains(e.target)) closePop(); };
    host.addEventListener('mousedown', (e) => {
      const fb = e.target.closest('.fbtn'); if (!fb) return;
      e.stopPropagation(); e.preventDefault(); if (X.editing) return;
      const c = +fb.dataset.c, r = +fb.closest('td').dataset.r, t = tableAt(c, r); if (!t) return;
      closePop();
      const vals = []; const seen = new Set();
      for (let rr = t.r1 + 1; rr <= t.r2; rr++) { const v = dv(c, rr); if (!seen.has(v)) { seen.add(v); vals.push(v); } }
      vals.sort((x, y) => String(x).localeCompare(String(y), 'ko', { numeric: true }));
      const hid = new Set((t.hid && t.hid[c]) || []);
      pop = el(`<div class="fpop"><button data-s="1">${App.icon('sort', 14)} 오름차순 정렬</button><button data-s="-1">${App.icon('sort', 14)} 내림차순 정렬</button><hr><input type="search" placeholder="값 검색"><label class="chk all"><input type="checkbox" checked> (모두 선택)</label><div class="fvals"></div><div class="fact"><button class="btn" data-x="clr">필터 지우기</button><span class="grow"></span><button class="btn primary" data-x="ok">확인</button></div></div>`);
      document.body.appendChild(pop);
      const list = pop.querySelector('.fvals'), allc = pop.querySelector('.all input'), q = pop.querySelector('input[type=search]');
      const draw = () => {
        const ql = q.value.trim().toLowerCase();
        list.innerHTML = vals.filter((v) => !ql || String(v).toLowerCase().includes(ql)).slice(0, 300).map((v) => `<label class="chk"><input type="checkbox" data-v="${App.esc(v)}" ${hid.has(v) ? '' : 'checked'}> ${App.esc(v === '' ? '(빈 셀)' : v)}</label>`).join('');
        allc.checked = !hid.size;
      };
      draw(); q.oninput = draw;
      list.onchange = (ev) => { const i = ev.target; if (i.dataset.v === undefined) return; if (i.checked) hid.delete(i.dataset.v); else hid.add(i.dataset.v); allc.checked = !hid.size; };
      allc.onchange = () => { vals.forEach((v) => { if (allc.checked) hid.delete(v); else hid.add(v); }); draw(); };
      const rc = fb.getBoundingClientRect(); pop.style.left = Math.max(6, Math.min(rc.left, innerWidth - pop.offsetWidth - 8)) + 'px'; pop.style.top = rc.bottom + 4 + 'px';
      pop.onclick = (ev) => {
        const s = ev.target.closest('[data-s]'); const x = ev.target.closest('[data-x]');
        if (s) { closePop(); sortRange({ c1: t.c1, c2: t.c2, r1: t.r1 + 1, r2: t.r2 }, [{ c, dir: +s.dataset.s }]); back(); }
        else if (x && x.dataset.x === 'clr') { closePop(); mutate(() => { if (t.hid) delete t.hid[c]; }); back(); }
        else if (x) { closePop(); mutate(() => { t.hid = t.hid || {}; const h = [...hid]; if (h.length) t.hid[c] = h; else delete t.hid[c]; }); back(); }
      };
      document.addEventListener('mousedown', away, true); q.focus();
    }, true);

    /* ---- 구조 변경(행/열 삽입·삭제) 시 범위 보정 ---- */
    X.remap = (kind, idx, n, list) => {
      const k1 = kind === 'row' ? 'r1' : 'c1', k2 = kind === 'row' ? 'r2' : 'c2';
      return list.filter((g) => {
        if (n > 0) { if (g[k1] >= idx) g[k1] += n; if (g[k2] >= idx) g[k2] += n; return true; }
        if (g[k1] === idx && g[k2] === idx) return false;
        if (g[k1] > idx) g[k1]--; if (g[k2] >= idx) g[k2]--; return g[k2] >= g[k1];
      });
    };
    const shiftIdx = (i, idx, n) => (n > 0 ? (i >= idx ? i + n : i) : i === idx ? null : i > idx ? i - 1 : i);
    H.struct.push((kind, idx, n) => {
      if (kind === 'col') d.tables.forEach((t) => { // 필터 조건은 열 번호로 저장되므로 함께 이동
        if (!t.hid) return; const next = {};
        Object.entries(t.hid).forEach(([c, v]) => { const q = shiftIdx(+c, idx, n); if (q !== null) next[q] = v; }); t.hid = next;
      });
      if (d.hidden) { const k = kind === 'row' ? 'r' : 'c'; d.hidden[k] = d.hidden[k].map((i) => shiftIdx(i, idx, n)).filter((i) => i !== null); }
      ['tables', 'cf', 'valid', 'merges', 'charts'].forEach((k) => { d[k] = X.remap(kind, idx, n, d[k]); });
    });

    /* ---- 숨긴 행·열 (Excel 파일에서 가져온 것) ---- */
    const unhide = X.tbtn('숨김 해제', '숨겨진 행·열 모두 표시', () => { mutate(() => { d.hidden = null; X.buildGrid(); }); back(); });
    let hiddenTrs = []; // 시트를 오가면 표가 새로 만들어지므로 번호가 아닌 행 자체를 기억
    H.recalc.push(() => {
      const h = d.hidden || { r: [], c: [] }, body = host.querySelector('tbody'); unhide.hidden = !(h.r.length || h.c.length); if (!body) return;
      hiddenTrs.forEach((tr) => { if (!h.r.includes(tr.sectionRowIndex) && !hidden.has(tr.sectionRowIndex)) tr.style.display = ''; });
      hiddenTrs = h.r.map((r) => body.rows[r]).filter(Boolean); hiddenTrs.forEach((tr) => { tr.style.display = 'none'; });
      h.c.forEach((c) => {
        if (c < d.cols) for (let r = 0; r < d.rows; r++) {
          const m = H.span && H.span(c, r); // 보이는 열까지 이어진 병합 셀은 글자를 숨기지 않음
          let shown = false; if (m) for (let k = m.c1; k <= m.c2; k++) if (!h.c.includes(k)) shown = true;
          if (!shown) X.td(c, r).classList.add('hc');
        }
      });
    });

    /* ---- 조건부 서식 ---- */
    const PRESETS = [['빨강', '#ffc9c9', '#c92a2a', '#fa5252'], ['노랑', '#fff3bf', '#e67700', '#fcc419'], ['초록', '#d3f9d8', '#2b8a3e', '#51cf66'], ['파랑', '#d0ebff', '#1864ab', '#339af0'], ['보라', '#e5dbff', '#5f3dc4', '#845ef7']];
    const OPS = { gt: ['보다 큼 (>)', (a, b) => a > b], lt: ['보다 작음 (<)', (a, b) => a < b], ge: ['이상 (≥)', (a, b) => a >= b], le: ['이하 (≤)', (a, b) => a <= b], eq: ['같음 (=)', (a, b) => a === b], ne: ['다름 (≠)', (a, b) => a !== b] };
    const describe = (r) => {
      const pr = r.type === 'bar' ? '데이터 막대' : r.type === 'scale' ? '색조' : r.type === 'dup' ? '중복 값' : r.type === 'blank' ? '빈 셀' : r.type === 'text' ? `"${r.v1}" 포함` : r.op === 'between' ? `${r.v1} ~ ${r.v2}` : `값 ${OPS[r.op][0]} ${r.v1}`;
      return `${rangeText(r)} · ${pr}`;
    };
    const cache = new Map();
    H.pre.push(() => cache.clear());
    const stats = (r) => {
      let s = cache.get(r); if (s) return s; s = { min: Infinity, max: -Infinity, dup: new Map() };
      for (let rr = r.r1; rr <= Math.min(r.r2, d.rows - 1); rr++) for (let c = r.c1; c <= Math.min(r.c2, d.cols - 1); c++) {
        const v = X.eng.val(refOf(c, rr)); if (typeof v === 'number') { s.min = Math.min(s.min, v); s.max = Math.max(s.max, v); }
        if (v !== '') { const k = String(v); s.dup.set(k, (s.dup.get(k) || 0) + 1); }
      }
      cache.set(r, s); return s;
    };
    const num = (x) => (x !== '' && x != null && !isNaN(Number(x)) ? Number(x) : x);
    H.paint2.push((ref, p, v) => {
      let out = '';
      for (const r of d.cf) {
        if (!inR(r, p.c, p.r)) continue;
        let hit = false, pct = 0;
        if (r.type === 'cmp') {
          const a = typeof v === 'number' ? v : num(v), b = num(r.v1), b2 = num(r.v2);
          if (v === '') hit = false;
          else if (r.op === 'between') hit = typeof a === 'number' && a >= Math.min(b, b2) && a <= Math.max(b, b2);
          else if (typeof a === 'number' && typeof b === 'number') hit = OPS[r.op][1](a, b);
          else hit = (r.op === 'eq' || r.op === 'ne') ? OPS[r.op][1](String(v), String(r.v1)) : false;
        } else if (r.type === 'text') hit = r.v1 !== '' && String(display(v, d.fmt[ref])).toLowerCase().includes(String(r.v1).toLowerCase());
        else if (r.type === 'blank') hit = v === '';
        else if (r.type === 'dup') hit = v !== '' && (stats(r).dup.get(String(v)) || 0) > 1;
        else if ((r.type === 'bar' || r.type === 'scale') && typeof v === 'number') { const s = stats(r), lo = r.type === 'bar' ? Math.min(0, s.min) : s.min; pct = s.max === lo ? 100 : Math.max(0, Math.min(100, ((v - lo) / (s.max - lo)) * 100)); hit = true; }
        if (!hit) continue;
        if (r.type === 'bar') out += `background:linear-gradient(90deg,${r.strong} ${pct}%,transparent ${pct}%);`;
        else if (r.type === 'scale') out += `background:color-mix(in srgb,${r.strong} ${Math.round(pct * 0.85)}%,#fff);color:#1f2328;`;
        else out += `background:${r.bg};color:${r.color};${r.bold ? 'font-weight:700;' : ''}`;
      }
      return out;
    });
    function cfDialog(init) {
      const g0 = init || X.rng();
      const { back: bk, close } = App.overlay(`<div class="dlg cfdlg" role="dialog" aria-modal="true"><h3>조건부 서식</h3>
        <div class="cf-row"><span class="tlabel">범위</span><input class="cf-rng" value="${rangeText(g0)}"></div>
        <div class="cf-row"><span class="tlabel">조건</span><select class="tsel cf-type"><option value="cmp:gt">값이 …보다 큼</option><option value="cmp:lt">값이 …보다 작음</option><option value="cmp:ge">값이 …이상</option><option value="cmp:le">값이 …이하</option><option value="cmp:eq">값이 …와 같음</option><option value="cmp:ne">값이 …와 다름</option><option value="cmp:between">값이 …사이</option><option value="text">텍스트 포함</option><option value="blank">빈 셀</option><option value="dup">중복 값</option><option value="bar">데이터 막대</option><option value="scale">색조 (낮음→높음)</option></select></div>
        <div class="cf-row cf-vals"><span class="tlabel">값</span><input class="cf-v1" placeholder="값"><input class="cf-v2" placeholder="끝 값" hidden></div>
        <div class="cf-row"><span class="tlabel">서식</span><span class="cf-pre"></span><label class="chk"><input type="checkbox" class="cf-b"> 굵게</label></div>
        <div class="cf-prev"><span>미리보기 123</span></div>
        <div class="dlg-actions"><button class="btn" data-r="0">취소</button><button class="btn primary" data-r="1">추가</button></div></div>`,
      (e, cl) => { if (e.key === 'Escape') { e.stopPropagation(); cl(); } });
      const $ = (s) => bk.querySelector(s); let pi = 0;
      const pre = $('.cf-pre'); pre.innerHTML = PRESETS.map((p, i) => `<button type="button" data-i="${i}" title="${p[0]}" style="background:${p[1]};color:${p[2]}">가</button>`).join('');
      const paintPrev = () => { const p = PRESETS[pi], t = $('.cf-type').value; pre.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === pi)); const bar = t === 'bar' || t === 'scale'; $('.cf-prev span').style.cssText = bar ? `background:linear-gradient(90deg,${p[3]} 60%,transparent 60%)` : `background:${p[1]};color:${p[2]};${$('.cf-b').checked ? 'font-weight:700' : ''}`; };
      pre.onclick = (e) => { const b = e.target.closest('button'); if (b) { pi = +b.dataset.i; paintPrev(); } };
      const sync = () => { const t = $('.cf-type').value; const vals = !(['blank', 'dup', 'bar', 'scale'].includes(t)); $('.cf-vals').hidden = !vals; $('.cf-v2').hidden = t !== 'cmp:between'; $('.cf-b').closest('label').hidden = t === 'bar' || t === 'scale'; paintPrev(); };
      $('.cf-type').onchange = sync; $('.cf-b').onchange = paintPrev; sync();
      bk.onclick = (e) => {
        const b = e.target.closest('[data-r]'); if (!b) { if (e.target === bk) close(); return; }
        if (b.dataset.r !== '1') return close();
        const g = parseRange($('.cf-rng').value); if (!g) return App.toast('범위를 A1:C10 형식으로 입력하세요.');
        const [type, op] = $('.cf-type').value.split(':'), p = PRESETS[pi];
        if ((type === 'cmp' || type === 'text') && $('.cf-v1').value.trim() === '') return App.toast('값을 입력하세요.');
        close();
        mutate(() => d.cf.push(Object.assign({ id: App.uid(), type, op, v1: $('.cf-v1').value.trim(), v2: $('.cf-v2').value.trim(), bg: p[1], color: p[2], strong: p[3], bold: $('.cf-b').checked }, g)));
        back();
      };
      $('.cf-v1').focus();
    }
    function cfManage() {
      const { back: bk, close } = App.overlay(`<div class="dlg cfdlg" role="dialog" aria-modal="true"><h3>조건부 서식 규칙</h3><div class="cf-list"></div><div class="dlg-actions"><button class="btn" data-r="new">새 규칙</button><span class="grow"></span><button class="btn primary" data-r="0">닫기</button></div></div>`, (e, cl) => { if (e.key === 'Escape') { e.stopPropagation(); cl(); } });
      const list = bk.querySelector('.cf-list');
      const draw = () => { list.innerHTML = d.cf.length ? d.cf.map((r) => `<div class="cf-item"><span class="sw" style="background:${r.type === 'bar' || r.type === 'scale' ? r.strong : r.bg}"></span><span class="grow">${App.esc(describe(r))}</span><button class="lp-del" data-id="${r.id}" style="opacity:1">${App.icon('trash', 15)}</button></div>`).join('') : '<div class="empty">규칙이 없습니다.</div>'; };
      draw();
      bk.onclick = (e) => {
        const del = e.target.closest('[data-id]'); if (del) { mutate(() => { d.cf = d.cf.filter((r) => r.id !== del.dataset.id); }); draw(); return; }
        const b = e.target.closest('[data-r]'); if (b) { close(); if (b.dataset.r === 'new') cfDialog(); else back(); } else if (e.target === bk) close();
      };
    }
    sep();
    tbtn(App.icon('palette', 16) + '조건부 서식 ▾', '조건에 따라 셀 색을 자동으로 바꾸기', (r) => menu(r, [
      { label: '새 규칙 (값이 …이면 색 지정)', icon: 'plus', run: () => cfDialog() },
      { label: '데이터 막대 (선택 범위)', icon: 'chart', run: () => { const g = X.rng(); mutate(() => d.cf.push(Object.assign({ id: App.uid(), type: 'bar', strong: '#339af0' }, g))); } },
      { label: '색조 (낮음→높음)', icon: 'palette', run: () => { const g = X.rng(); mutate(() => d.cf.push(Object.assign({ id: App.uid(), type: 'scale', strong: '#51cf66' }, g))); } },
      { label: '중복 값 강조', icon: 'list', run: () => { const g = X.rng(); mutate(() => d.cf.push(Object.assign({ id: App.uid(), type: 'dup', op: '', v1: '', bg: '#ffc9c9', color: '#c92a2a' }, g))); } },
      '-', { label: '규칙 관리 (' + d.cf.length + ')', icon: 'list', run: cfManage },
      { label: '선택 영역의 규칙 지우기', icon: 'trash', danger: true, run: () => { const g = X.rng(); mutate(() => { d.cf = d.cf.filter((x) => !overlap(x, g)); }); } },
    ]));

    /* ---- 드롭다운 목록 (데이터 유효성) ---- */
    tbtn(App.icon('list', 16) + '드롭다운', '선택한 셀에 드롭다운 목록 지정', async () => {
      const g = X.rng(), cur = d.valid.find((v) => overlap(v, g));
      const s = await App.prompt(`${rangeText(g)} 셀에 넣을 목록 (쉼표로 구분, 비우면 해제)`, cur ? cur.list.join(', ') : '', { placeholder: '예: 진행중, 완료, 보류' });
      if (s === null) return;
      const list = [...new Set(s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))];
      mutate(() => { d.valid = d.valid.filter((v) => !overlap(v, g)); if (list.length) d.valid.push(Object.assign({ id: App.uid(), list }, g)); });
      back();
    });
    const vb = document.createElement('button'); vb.className = 'vbtn'; vb.type = 'button'; vb.innerHTML = '▾'; vb.hidden = true; vb.title = '목록에서 선택'; wrap.appendChild(vb);
    vb.onmousedown = (e) => { e.preventDefault(); e.stopPropagation(); };
    H.sel.push(() => {
      const v = d.valid.find((x) => inR(x, X.a.c, X.a.r)); if (!v || X.editing) { vb.hidden = true; return; }
      const t = X.td(X.a.c, X.a.r), rc = t.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
      vb.hidden = false; vb.style.left = rc.right - wr.left + wrap.scrollLeft - 22 + 'px'; vb.style.top = rc.top - wr.top + wrap.scrollTop + 4 + 'px'; vb._v = v;
    });
    vb.onclick = (e) => {
      const v = vb._v; if (!v) return; const ref = refOf(X.a.c, X.a.r), rc = vb.getBoundingClientRect(); e.stopPropagation();
      App.ctxMenu(rc.left, rc.bottom + 2, v.list.map((o) => ({ label: o, icon: d.cells[ref] === o ? 'check' : '', run: () => { mutate(() => X.setEntry(ref, o)); back(); } })).concat(['-', { label: '값 지우기', icon: 'x', run: () => { mutate(() => { delete d.cells[ref]; }); back(); } }]));
    };
    host.addEventListener('mousedown', closePop);
    wrap.addEventListener('scroll', closePop);
    // 열 너비 자동 맞춤: 열 경계를 더블클릭
    host.addEventListener('dblclick', (e) => {
      const rz = e.target.closest('.rz'); if (!rz) return;
      const c = +rz.dataset.c, cv = document.createElement('canvas').getContext('2d'); cv.font = getComputedStyle(host).font || '14px sans-serif';
      let w = 40; for (let r = 0; r < d.rows; r++) { const ref = refOf(c, r); if (d.cells[ref] === undefined) continue; const f = d.fmt[ref] || {}; cv.font = `${f.b ? '700 ' : ''}13px ${getComputedStyle(host).fontFamily}`; w = Math.max(w, cv.measureText(display(X.eng.val(ref), f)).width + 24); }
      mutate(() => { d.colw[c] = Math.min(600, Math.ceil(w)); X.buildGrid(); });
    });
  });
})();
