/* 스프레드시트: 직접 구현한 수식 엔진(eval 미사용) + 그리드 UI */
(function () {
  const COLS = 26, ROWS = 100;
  const cn = (i) => String.fromCharCode(65 + i);
  const refOf = (c, r) => cn(c) + (r + 1);
  function parseRef(s) {
    const m = /^\$?([A-Z])\$?(\d+)$/.exec(s);
    if (!m) return null;
    const c = m[1].charCodeAt(0) - 65, r = +m[2] - 1;
    return r >= 0 && r < ROWS ? { c, r } : null;
  }

  /* ---------- 토크나이저 / 파서 ---------- */
  function tokenize(s) {
    const t = []; let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }
      const rest = s.slice(i); let m;
      if ((m = /^(\d+(\.\d+)?|\.\d+)/.exec(rest))) { t.push({ t: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
      if (ch === '"') {
        let j = i + 1, str = '';
        while (j < s.length && s[j] !== '"') str += s[j++];
        if (j >= s.length) throw '#ERR!';
        t.push({ t: 'str', v: str }); i = j + 1; continue;
      }
      if ((m = /^\$?[A-Za-z]\$?\d+(?![A-Za-z0-9_(])/.exec(rest))) { t.push({ t: 'ref', v: m[0].toUpperCase() }); i += m[0].length; continue; }
      if ((m = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(rest))) { t.push({ t: 'id', v: m[0].toUpperCase() }); i += m[0].length; continue; }
      const two = s.substr(i, 2);
      if (['<=', '>=', '<>'].includes(two)) { t.push({ t: 'op', v: two }); i += 2; continue; }
      if ('+-*/^&=<>(),:%'.includes(ch)) { t.push({ t: 'op', v: ch }); i++; continue; }
      throw '#ERR!';
    }
    return t;
  }

  const sc = (v) => (Array.isArray(v) ? v[0] : v);
  const num = (v) => {
    v = sc(v);
    if (v === '' || v == null) return 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'number') return v;
    const n = Number(v);
    if (String(v).trim() === '' || isNaN(n)) throw '#VALUE!';
    return n;
  };
  const str = (v) => { v = sc(v); return typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v ?? ''); };
  const flat = (args) => args.flatMap((a) => (Array.isArray(a) ? a : [a]));
  const nums = (args) => flat(args).filter((v) => typeof v === 'number');
  const truthy = (v) => { v = sc(v); return typeof v === 'string' ? v !== '' && v.toUpperCase() !== 'FALSE' : !!v; };

  const FN = {
    SUM: (a) => nums(a).reduce((x, y) => x + y, 0),
    AVERAGE: (a) => { const n = nums(a); if (!n.length) throw '#DIV/0!'; return n.reduce((x, y) => x + y, 0) / n.length; },
    MIN: (a) => { const n = nums(a); return n.length ? Math.min(...n) : 0; },
    MAX: (a) => { const n = nums(a); return n.length ? Math.max(...n) : 0; },
    COUNT: (a) => nums(a).length,
    COUNTA: (a) => flat(a).filter((v) => v !== '').length,
    ROUND: (a) => { const p = 10 ** (a[1] === undefined ? 0 : num(a[1])); return Math.round((num(a[0]) + Number.EPSILON) * p) / p; },
    ABS: (a) => Math.abs(num(a[0])),
    INT: (a) => Math.floor(num(a[0])),
    SQRT: (a) => { const n = num(a[0]); if (n < 0) throw '#NUM!'; return Math.sqrt(n); },
    POWER: (a) => num(a[0]) ** num(a[1]),
    MOD: (a) => { const d = num(a[1]); if (!d) throw '#DIV/0!'; const n = num(a[0]); return n - d * Math.floor(n / d); },
    CONCAT: (a) => flat(a).map(str).join(''),
    LEN: (a) => str(a[0]).length,
    UPPER: (a) => str(a[0]).toUpperCase(),
    LOWER: (a) => str(a[0]).toLowerCase(),
    NOT: (a) => !truthy(a[0]),
    AND: (a) => flat(a).every(truthy),
    OR: (a) => flat(a).some(truthy),
    TODAY: () => App.today(),
  };
  FN.AVG = FN.AVERAGE; FN.CONCATENATE = FN.CONCAT;

  function compile(src) {
    const tk = tokenize(src); let p = 0;
    const isOp = (...v) => tk[p] && tk[p].t === 'op' && v.includes(tk[p].v);
    function expr() {
      let l = cat();
      while (isOp('=', '<>', '<', '>', '<=', '>=')) {
        const op = tk[p++].v, L = l, R = cat();
        l = (c) => {
          let a = sc(L(c)), b = sc(R(c));
          if (typeof a === 'string' && typeof b === 'string') { a = a.toLowerCase(); b = b.toLowerCase(); }
          if (a === '' && typeof b === 'number') a = 0;
          if (b === '' && typeof a === 'number') b = 0;
          return { '=': a === b, '<>': a !== b, '<': a < b, '>': a > b, '<=': a <= b, '>=': a >= b }[op];
        };
      }
      return l;
    }
    function cat() {
      let l = add();
      while (isOp('&')) { tk[p++]; const L = l, R = add(); l = (c) => str(L(c)) + str(R(c)); }
      return l;
    }
    function add() {
      let l = mul();
      while (isOp('+', '-')) { const op = tk[p++].v, L = l, R = mul(); l = op === '+' ? (c) => num(L(c)) + num(R(c)) : (c) => num(L(c)) - num(R(c)); }
      return l;
    }
    function mul() {
      let l = pow();
      while (isOp('*', '/')) {
        const op = tk[p++].v, L = l, R = pow();
        l = op === '*' ? (c) => num(L(c)) * num(R(c)) : (c) => { const d = num(R(c)); if (d === 0) throw '#DIV/0!'; return num(L(c)) / d; };
      }
      return l;
    }
    function pow() {
      let l = unary();
      while (isOp('^')) { tk[p++]; const L = l, R = unary(); l = (c) => num(L(c)) ** num(R(c)); }
      return l;
    }
    function unary() {
      if (isOp('-')) { tk[p++]; const u = unary(); return (c) => -num(u(c)); }
      if (isOp('+')) { tk[p++]; return unary(); }
      let v = primary();
      while (isOp('%')) { tk[p++]; const V = v; v = (c) => num(V(c)) / 100; }
      return v;
    }
    function primary() {
      const t = tk[p++];
      if (!t) throw '#ERR!';
      if (t.t === 'num' || t.t === 'str') return () => t.v;
      if (t.t === 'ref') {
        if (isOp(':')) {
          tk[p++]; const e = tk[p++];
          if (!e || e.t !== 'ref') throw '#ERR!';
          return (c) => c.range(t.v, e.v);
        }
        return (c) => c.cell(t.v);
      }
      if (t.t === 'id') {
        if (isOp('(')) {
          tk[p++]; const args = [];
          if (!isOp(')')) { do { args.push(expr()); } while (isOp(',') && tk[p++]); }
          if (!isOp(')')) throw '#ERR!';
          tk[p++];
          if (t.v === 'IF') {
            return (c) => (truthy(args[0](c)) ? (args[1] ? args[1](c) : true) : args[2] ? args[2](c) : false);
          }
          const f = FN[t.v]; if (!f) throw '#NAME?';
          return (c) => f(args.map((a) => a(c)));
        }
        if (t.v === 'TRUE') return () => true;
        if (t.v === 'FALSE') return () => false;
        throw '#NAME?';
      }
      if (t.v === '(') { const e = expr(); if (!isOp(')')) throw '#ERR!'; tk[p++]; return e; }
      throw '#ERR!';
    }
    const f = expr();
    if (p < tk.length) throw '#ERR!';
    return f;
  }
  const cache = new Map();
  const getCompiled = (src) => {
    let f = cache.get(src);
    if (!f) { try { f = compile(src); } catch (e) { const er = typeof e === 'string' ? e : '#ERR!'; f = () => { throw er; }; } cache.set(src, f); }
    return f;
  };
  const isErr = (v) => typeof v === 'string' && /^#[A-Z0\/!?]+$/.test(v);

  function engine(cells) {
    const memo = new Map(), stack = new Set();
    const ctx = {
      cell(ref) { const v = val(ref); if (isErr(v)) throw v; return v; },
      range(a, b) {
        const A = parseRef(a.replace(/\$/g, '')), B = parseRef(b.replace(/\$/g, ''));
        if (!A || !B) throw '#REF!';
        const out = [];
        for (let r = Math.min(A.r, B.r); r <= Math.max(A.r, B.r); r++)
          for (let c = Math.min(A.c, B.c); c <= Math.max(A.c, B.c); c++) out.push(ctx.cell(refOf(c, r)));
        return out;
      },
    };
    function val(ref) {
      ref = ref.replace(/\$/g, '');
      if (!parseRef(ref)) return '#REF!';
      if (memo.has(ref)) return memo.get(ref);
      if (stack.has(ref)) return '#CYCLE!';
      const raw = cells[ref]; let v;
      if (raw == null || raw === '') v = '';
      else if (typeof raw === 'string' && raw[0] === '=') {
        stack.add(ref);
        try { v = sc(getCompiled(raw.slice(1))(ctx)); } catch (e) { v = typeof e === 'string' ? e : '#ERR!'; }
        stack.delete(ref);
      } else if (String(raw).trim() !== '' && !isNaN(Number(raw))) v = Number(raw);
      else v = raw;
      memo.set(ref, v); return v;
    }
    return { val };
  }
  function fmt(v) {
    if (v === '' || v == null) return '';
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    if (typeof v === 'number') return isFinite(v) ? String(+v.toPrecision(12)) : '#NUM!';
    return String(v);
  }
  App.sheetEngine = { engine, fmt }; // 테스트/재사용용

  /* ---------- CSV ---------- */
  function parseCSV(text) {
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  const csvCell = (s) => (/[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);

  /* ---------- UI ---------- */
  const col = App.collection('sheets', () => ({ title: '제목 없는 시트', cells: {} }));

  App.views.sheet = {
    label: '스프레드시트', icon: '📊',
    mount(root) {
      App.fileView(root, {
        key: 'sheets', col, icon: '📊',
        ensure: () => ({ title: '예산 예시', cells: { A1: '항목', B1: '금액', A2: '식비', B2: '300000', A3: '교통', B3: '80000', A4: '합계', B4: '=SUM(B2:B3)', A5: '평균', B5: '=AVERAGE(B2:B3)' } }),
        open(main, d, refreshList) {
          main.innerHTML = `
            <div class="head"><input class="title-input" placeholder="시트 제목"><div class="grow"></div>
              <button class="btn" data-a="clear">선택 지우기</button><button class="btn" data-a="imp">CSV 가져오기</button><button class="btn" data-a="exp">CSV 내보내기</button></div>
            <div class="fxbar"><span class="fx-ref">A1</span><span class="fx-eq">fx</span><div class="fx-val"></div></div>
            <div class="grid-wrap" tabindex="0"></div>
            <div class="statusbar"><span class="stat">수식 예: =SUM(A1:A5), =IF(B2>100,"큼","작음"), =A1*B1</span><span class="grow"></span><span class="saved">자동 저장됨</span></div>`;
          const title = main.querySelector('.title-input'), wrap = main.querySelector('.grid-wrap');
          const fxRef = main.querySelector('.fx-ref'), fxVal = main.querySelector('.fx-val'), stat = main.querySelector('.stat');
          title.value = d.title;
          title.oninput = () => { d.title = title.value; col.touch(d); refreshList(); };

          let h = '<table class="grid"><thead><tr><th class="corner"></th>';
          for (let c = 0; c < COLS; c++) h += `<th>${cn(c)}</th>`;
          h += '</tr></thead><tbody>';
          for (let r = 0; r < ROWS; r++) {
            h += `<tr><th class="rh">${r + 1}</th>`;
            for (let c = 0; c < COLS; c++) h += `<td data-c="${c}" data-r="${r}"></td>`;
            h += '</tr>';
          }
          wrap.innerHTML = h + '</tbody></table>';
          const tbody = wrap.querySelector('tbody');
          const td = (c, r) => tbody.rows[r].cells[c + 1];

          const editor = document.createElement('input'); editor.className = 'cell-editor'; editor.style.display = 'none'; wrap.appendChild(editor);
          let a = { c: 0, r: 0 }, b = { c: 0, r: 0 }, editing = false, shown = new Set(), selCells = [];

          function recalc() {
            const eng = engine(d.cells);
            const refs = new Set([...shown, ...Object.keys(d.cells)]);
            shown = new Set();
            refs.forEach((ref) => {
              const p = parseRef(ref); if (!p) return;
              const v = eng.val(ref), t = td(p.c, p.r), s = fmt(v);
              t.textContent = s;
              t.className = (typeof v === 'number' ? 'num' : '') + (typeof v === 'string' && isErr(v) ? ' err' : '');
              if (s !== '') shown.add(ref);
            });
            updateSel();
          }
          function rng() { return { c1: Math.min(a.c, b.c), c2: Math.max(a.c, b.c), r1: Math.min(a.r, b.r), r2: Math.max(a.r, b.r) }; }
          function updateSel() {
            selCells.forEach((t) => t.classList.remove('sel', 'active')); selCells = [];
            const g = rng();
            for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) { const t = td(c, r); t.classList.add('sel'); selCells.push(t); }
            const t = td(a.c, a.r); t.classList.add('active');
            const ref = refOf(a.c, a.r);
            fxRef.textContent = g.c1 === g.c2 && g.r1 === g.r2 ? ref : `${refOf(g.c1, g.r1)}:${refOf(g.c2, g.r2)}`;
            fxVal.textContent = d.cells[ref] ?? '';
            // 선택 영역 통계
            const eng = engine(d.cells), vals = [];
            for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) { const v = eng.val(refOf(c, r)); if (typeof v === 'number') vals.push(v); }
            const n = (g.c2 - g.c1 + 1) * (g.r2 - g.r1 + 1);
            if (n > 1 && vals.length) { const sum = vals.reduce((x, y) => x + y, 0); stat.textContent = `개수 ${vals.length} · 합계 ${fmt(sum)} · 평균 ${fmt(sum / vals.length)}`; }
            else stat.textContent = '수식 예: =SUM(A1:A5), =IF(B2>100,"큼","작음"), =A1*B1';
            const rect = t.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
            if (rect.bottom > wr.bottom) wrap.scrollTop += rect.bottom - wr.bottom + 4;
            if (rect.top < wr.top + 28) wrap.scrollTop -= wr.top + 28 - rect.top;
            if (rect.right > wr.right) wrap.scrollLeft += rect.right - wr.right + 4;
            if (rect.left < wr.left + 44) wrap.scrollLeft -= wr.left + 44 - rect.left;
          }
          const setCell = (ref, v) => { if (v === '' || v == null) delete d.cells[ref]; else d.cells[ref] = v; };
          const changed = () => { col.touch(d); recalc(); };
          function select(c, r, extend) {
            c = Math.max(0, Math.min(COLS - 1, c)); r = Math.max(0, Math.min(ROWS - 1, r));
            if (extend) { b = { c, r }; } else { a = { c, r }; b = { c, r }; }
            updateSel();
          }
          function startEdit(initial) {
            const t = td(a.c, a.r), tr = t.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
            editor.style.display = 'block';
            editor.style.left = tr.left - wr.left + wrap.scrollLeft + 'px';
            editor.style.top = tr.top - wr.top + wrap.scrollTop + 'px';
            editor.style.width = Math.max(tr.width, 120) + 'px'; editor.style.height = tr.height + 'px';
            editor.value = initial ?? d.cells[refOf(a.c, a.r)] ?? '';
            editing = true; editor.focus();
            if (initial == null) editor.setSelectionRange(editor.value.length, editor.value.length);
          }
          function endEdit(save) {
            if (!editing) return; editing = false;
            const v = editor.value; editor.style.display = 'none';
            if (save) { setCell(refOf(a.c, a.r), v); changed(); }
          }
          editor.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); endEdit(true); select(a.c, a.r + 1); wrap.focus(); }
            else if (e.key === 'Tab') { e.preventDefault(); endEdit(true); select(a.c + (e.shiftKey ? -1 : 1), a.r); wrap.focus(); }
            else if (e.key === 'Escape') { endEdit(false); wrap.focus(); }
            e.stopPropagation();
          });
          editor.addEventListener('input', () => { fxVal.textContent = editor.value; });
          editor.addEventListener('blur', () => endEdit(true));

          let dragging = false;
          tbody.addEventListener('mousedown', (e) => {
            const t = e.target.closest('td'); if (!t) return;
            select(+t.dataset.c, +t.dataset.r, e.shiftKey); dragging = true;
          });
          tbody.addEventListener('mouseover', (e) => { const t = e.target.closest('td'); if (dragging && t) select(+t.dataset.c, +t.dataset.r, true); });
          document.addEventListener('mouseup', () => (dragging = false));
          tbody.addEventListener('dblclick', (e) => { if (e.target.closest('td')) startEdit(); });
          wrap.addEventListener('keydown', (e) => {
            if (editing) return;
            const k = e.key, ext = e.shiftKey;
            const nav = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[k];
            if (nav) { e.preventDefault(); const base = ext ? b : a; select(base.c + nav[0], base.r + nav[1], ext); }
            else if (k === 'Tab') { e.preventDefault(); select(a.c + (ext ? -1 : 1), a.r); }
            else if (k === 'Enter' || k === 'F2') { e.preventDefault(); startEdit(); }
            else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); clearSel(); }
            else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); startEdit(k); }
          });
          function clearSel() { const g = rng(); for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) setCell(refOf(c, r), ''); changed(); }
          const tsv = () => { const g = rng(), rows = []; for (let r = g.r1; r <= g.r2; r++) { const row = []; for (let c = g.c1; c <= g.c2; c++) row.push(d.cells[refOf(c, r)] ?? ''); rows.push(row.join('\t')); } return rows.join('\n'); };
          wrap.addEventListener('copy', (e) => { if (editing) return; e.preventDefault(); e.clipboardData.setData('text/plain', tsv()); });
          wrap.addEventListener('cut', (e) => { if (editing) return; e.preventDefault(); e.clipboardData.setData('text/plain', tsv()); clearSel(); });
          wrap.addEventListener('paste', (e) => {
            if (editing) return; e.preventDefault();
            const rows = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
            rows.forEach((row, i) => row.forEach((v, j) => { if (a.c + j < COLS && a.r + i < ROWS) setCell(refOf(a.c + j, a.r + i), v); }));
            changed();
          });

          main.querySelector('[data-a=clear]').onclick = () => { clearSel(); wrap.focus(); };
          main.querySelector('[data-a=exp]').onclick = () => {
            const eng = engine(d.cells); let maxC = 0, maxR = 0;
            Object.keys(d.cells).forEach((k) => { const p = parseRef(k); if (p) { maxC = Math.max(maxC, p.c); maxR = Math.max(maxR, p.r); } });
            const lines = [];
            for (let r = 0; r <= maxR; r++) { const row = []; for (let c = 0; c <= maxC; c++) row.push(csvCell(fmt(eng.val(refOf(c, r))))); lines.push(row.join(',')); }
            App.download((d.title || '시트') + '.csv', '﻿' + lines.join('\r\n'), 'text/csv');
          };
          main.querySelector('[data-a=imp]').onclick = async () => {
            const f = await App.pickFile('.csv,text/csv'); if (!f) return;
            if (!confirm('현재 시트 내용이 가져온 CSV로 대체됩니다. 계속할까요?')) return;
            d.cells = {};
            parseCSV(f.text.replace(/^﻿/, '')).slice(0, ROWS).forEach((row, r) => row.slice(0, COLS).forEach((v, c) => setCell(refOf(c, r), v)));
            changed();
          };
          recalc(); select(0, 0); wrap.focus({ preventScroll: true });
        },
      });
    },
  };
  App.order.push('sheet');
})();
