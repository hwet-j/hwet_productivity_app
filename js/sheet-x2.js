/* 시트 확장 2: 셀 병합 · 틀 고정 · 차트 · 찾기/바꾸기 */
(function () {
  const L = App.sheetLib, { refOf, display } = L;
  const { inR, overlap } = App.sheetRange;
  const COLORS = ['#5b5bd6', '#f76707', '#2f9e44', '#e03131', '#1098ad', '#f59f00', '#9c36b5', '#868e96'];

  App.sheetExt.push((X) => {
    const { d, H, wrap, host, mutate } = X;
    const { tbtn, sep, menu, back } = X;

    /* ---------- 셀 병합 ---------- */
    const mergeAt = (c, r) => d.merges.find((m) => inR(m, c, r));
    let mTouched = []; // 이전에 병합 처리한 셀들 (해제 시 되돌림)
    H.recalc.push(() => {
      mTouched.forEach(({ t, origin }) => { if (origin) { t.colSpan = 1; t.rowSpan = 1; } else t.style.display = ''; }); mTouched = [];
      d.merges.forEach((m) => {
        const c2 = Math.min(m.c2, d.cols - 1), r2 = Math.min(m.r2, d.rows - 1); if (m.c1 > c2 || m.r1 > r2) return;
        for (let r = m.r1; r <= r2; r++) for (let c = m.c1; c <= c2; c++) {
          const t = X.td(c, r);
          if (r === m.r1 && c === m.c1) { t.colSpan = c2 - m.c1 + 1; t.rowSpan = r2 - m.r1 + 1; mTouched.push({ t, origin: true }); t.classList.add('merged'); }
          else { t.style.display = 'none'; mTouched.push({ t, origin: false }); }
        }
      });
    });
    H.paint2.push((ref, p, v, f) => {
      const m = d.merges.find((x) => x.c1 === p.c && x.r1 === p.r && (x.c2 > x.c1 || x.r2 > x.r1)); if (!m) return '';
      const e = { t: 0, b: 0, l: 0, r: 0 };
      for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) {
        const q = d.fmt[refOf(c, r)]; if (!q) continue;
        if (r === m.r1 && (q.bt || q.bd)) e.t = 1; if (r === m.r2 && (q.bb || q.bd)) e.b = 1; if (c === m.c1 && (q.bl || q.bd)) e.l = 1; if (c === m.c2 && (q.br || q.bd)) e.r = 1;
      }
      const sh = []; if (e.t) sh.push('inset 0 1px 0 0 #333'); if (e.b) sh.push('inset 0 -1px 0 0 #333'); if (e.l) sh.push('inset 1px 0 0 0 #333'); if (e.r) sh.push('inset -1px 0 0 0 #333');
      return sh.length ? 'box-shadow:' + sh.join(',') + ';' : 'box-shadow:none;';
    });
    H.span = mergeAt;
    H.fix = (c, r) => { const m = mergeAt(c, r); return m && (m.c1 !== c || m.r1 !== r) ? { c: m.c1, r: m.r1 } : null; };
    H.step = (c, r, dc, dr) => {
      const m0 = mergeAt(c, r); let nc = c + dc, nr = r + dr;
      if (m0) { if (dc > 0) nc = m0.c2 + 1; if (dc < 0) nc = m0.c1 - 1; if (dr > 0) nr = m0.r2 + 1; if (dr < 0) nr = m0.r1 - 1; }
      const m = mergeAt(nc, nr); if (m) { nc = m.c1; nr = m.r1; }
      return { c: nc, r: nr };
    };
    const doMerge = async () => {
      const g = X.rng(); if (g.c1 === g.c2 && g.r1 === g.r2) return App.toast('병합할 셀을 두 개 이상 드래그로 선택하세요.');
      let others = 0; X.eachSel((c, r, ref) => { if ((c !== g.c1 || r !== g.r1) && d.cells[ref] !== undefined && d.cells[ref] !== '') others++; });
      if (others && !(await App.confirm(`왼쪽 위 셀의 값만 남고 나머지 ${others}개 셀의 값은 지워집니다.\n병합할까요?`, { title: '셀 병합', ok: '병합' }))) return;
      mutate(() => {
        d.merges = d.merges.filter((m) => !overlap(m, g)); d.merges.push({ c1: g.c1, r1: g.r1, c2: g.c2, r2: g.r2 });
        X.eachSel((c, r, ref) => { if (c !== g.c1 || r !== g.r1) delete d.cells[ref]; });
      });
      X.select(g.c1, g.r1);
    };
    const doUnmerge = () => { const g = X.rng(); mutate(() => { d.merges = d.merges.filter((m) => !overlap(m, g)); }); };
    sep();
    tbtn(App.icon('merge', 16) + '병합 ▾', '선택한 셀을 하나로 합치기', (r) => menu(r, [
      { label: '셀 병합', icon: 'merge', run: doMerge },
      { label: '가운데 맞춤 병합 (제목용)', icon: 'alignc', run: async () => { await doMerge(); if (mergeAt(X.a.c, X.a.r)) X.applyFmt({ al: 'center' }); } },
      { label: '병합 해제', icon: 'x', run: doUnmerge },
    ]));

    /* ---------- 틀 고정 ---------- */
    let fz = [];
    H.recalc.push(() => {
      fz.forEach((t) => { t.style.position = ''; t.style.top = ''; t.style.left = ''; t.style.zIndex = ''; if (t._fzbg) { t.style.background = ''; t._fzbg = false; } t.classList.remove('fz-b', 'fz-r'); }); fz = [];
      const { r: fr, c: fc } = d.freeze; if (!fr && !fc) return;
      const rows = host.querySelectorAll('tbody tr'), pos = [];
      for (let r = 0; r < Math.min(fr, d.rows); r++) for (let c = 0; c < d.cols; c++) pos.push([c, r]);
      for (let r = fr; r < d.rows && fc; r++) for (let c = 0; c < Math.min(fc, d.cols); c++) pos.push([c, r]);
      const info = pos.map(([c, r]) => ({ t: X.td(c, r), c, r, top: rows[r].offsetTop, left: X.td(c, r).offsetLeft }));
      info.forEach(({ t, c, r, top, left }) => {
        t.style.position = 'sticky'; if (r < fr) t.style.top = top + 'px'; if (c < fc) t.style.left = left + 'px'; t.style.zIndex = r < fr && c < fc ? 3 : 2;
        if (!t.style.backgroundColor && !t.style.background) { t.style.background = 'var(--panel)'; t._fzbg = true; }
        if (r === fr - 1) t.classList.add('fz-b'); if (c === fc - 1) t.classList.add('fz-r'); fz.push(t);
      });
      host.querySelectorAll('thead th[data-col]').forEach((th) => { const c = +th.dataset.col; th.style.left = c < fc ? th.offsetLeft + 'px' : ''; th.style.zIndex = c < fc ? 6 : ''; th.style.position = 'sticky'; });
    });
    const setFreeze = (r, c) => mutate(() => { d.freeze = { r, c }; });
    tbtn(App.icon('freeze', 16) + '틀 고정 ▾', '스크롤해도 머리글 행·열 고정', (rc) => menu(rc, [
      { label: '첫 행 고정', run: () => setFreeze(1, d.freeze.c) },
      { label: '첫 열 고정', run: () => setFreeze(d.freeze.r, 1) },
      { label: '선택한 셀 위·왼쪽 고정', run: () => setFreeze(X.a.r, X.a.c) },
      { label: '틀 고정 해제', run: () => setFreeze(0, 0) },
    ]));

    /* ---------- 차트 ---------- */
    const layer = document.createElement('div'); layer.className = 'img-layer chart-layer'; wrap.appendChild(layer);
    let selChart = null;
    const tx = (s, max) => { s = String(s); return s.length > max ? s.slice(0, max - 1) + '…' : s; };
    function chartData(ch) {
      const rows = []; for (let r = ch.r1; r <= ch.r2; r++) { const row = []; for (let c = ch.c1; c <= ch.c2; c++) row.push(X.eng.val(refOf(c, r))); rows.push(row); }
      if (!rows.length) return { labels: [], series: [] };
      const isNum = (v) => typeof v === 'number';
      const header = rows[0].slice(1).some((v) => typeof v === 'string' && v !== '') && rows.length > 1 && !rows[0].slice(1).some(isNum) ? rows[0] : null;
      const body = header ? rows.slice(1) : rows;
      const labelCol = body.length && body.every((r) => !isNum(r[0])) && rows[0].length > 1;
      const labels = body.map((r, i) => (labelCol ? String(r[0]) : String(i + 1)));
      const series = [];
      for (let c = labelCol ? 1 : 0; c < rows[0].length; c++) series.push({ name: header ? String(header[c]) : '계열 ' + (series.length + 1), vals: body.map((r) => (isNum(r[c]) ? r[c] : 0)) });
      return { labels, series };
    }
    const nice = (max) => { if (max <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(max))), n = max / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
    const fmtN = (n) => (Math.abs(n) >= 1e8 ? +(n / 1e8).toFixed(1) + '억' : Math.abs(n) >= 1e4 ? +(n / 1e4).toFixed(1) + '만' : String(+n.toFixed(2)));
    function svg(ch) {
      const { labels, series } = chartData(ch), W = ch.w, Hh = ch.h, E = App.esc;
      let o = `<svg viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}" font-family="inherit" font-size="11" fill="currentColor"><text x="${W / 2}" y="20" text-anchor="middle" font-size="14" font-weight="700">${E(ch.title || '차트')}</text>`;
      if (!series.length || !labels.length) return o + `<text x="${W / 2}" y="${Hh / 2}" text-anchor="middle" opacity=".6">차트로 만들 숫자가 없습니다</text></svg>`;
      const legendH = series.length > 1 || ch.type === 'pie' ? 22 : 0, top = 34 + legendH, bot = ch.type === 'pie' ? 10 : 34;
      if (ch.type === 'pie') {
        const vals = series[0].vals.map((v) => Math.max(0, v)), tot = vals.reduce((x, y) => x + y, 0) || 1, cx = W * 0.36, cy = (Hh + 14) / 2, R = Math.max(20, Math.min(W * 0.3, (Hh - 50) / 2));
        let ang = -Math.PI / 2;
        vals.forEach((v, i) => {
          const a2 = ang + (v / tot) * Math.PI * 2, large = a2 - ang > Math.PI ? 1 : 0, col = COLORS[i % COLORS.length];
          if (v / tot > 0.9999) o += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${col}"/>`;
          else if (v > 0) o += `<path d="M${cx} ${cy}L${cx + R * Math.cos(ang)} ${cy + R * Math.sin(ang)}A${R} ${R} 0 ${large} 1 ${cx + R * Math.cos(a2)} ${cy + R * Math.sin(a2)}Z" fill="${col}" stroke="var(--panel)" stroke-width="1.5"/>`;
          const my = ang + (a2 - ang) / 2; if (v / tot > 0.06) o += `<text x="${cx + R * 0.62 * Math.cos(my)}" y="${cy + R * 0.62 * Math.sin(my) + 4}" text-anchor="middle" fill="#fff" font-weight="700">${Math.round((v / tot) * 100)}%</text>`;
          ang = a2;
        });
        const lx = W * 0.36 + R + 20; labels.slice(0, 12).forEach((l, i) => { o += `<rect x="${lx}" y="${40 + i * 18}" width="10" height="10" rx="2" fill="${COLORS[i % COLORS.length]}"/><text x="${lx + 15}" y="${49 + i * 18}">${E(tx(l, 14))}</text>`; });
        return o + '</svg>';
      }
      const left = 52, right = 12, pw = W - left - right, ph = Hh - top - bot;
      const max = nice(Math.max(...series.flatMap((s) => s.vals), 0)), min = Math.min(0, ...series.flatMap((s) => s.vals));
      const lo = min < 0 ? -nice(-min) : 0, span = max - lo || 1, y = (v) => top + ph - ((v - lo) / span) * ph;
      for (let i = 0; i <= 4; i++) { const v = lo + (span * i) / 4, yy = y(v); o += `<line x1="${left}" x2="${W - right}" y1="${yy}" y2="${yy}" stroke="currentColor" opacity=".13"/><text x="${left - 6}" y="${yy + 4}" text-anchor="end" opacity=".7">${fmtN(v)}</text>`; }
      const n = labels.length, gw = pw / n;
      labels.forEach((l, i) => { if (n <= 14 || i % Math.ceil(n / 14) === 0) o += `<text x="${left + gw * (i + 0.5)}" y="${Hh - bot + 16}" text-anchor="middle" opacity=".75">${E(tx(l, Math.max(3, Math.floor(gw / 7))))}</text>`; });
      if (ch.type === 'bar') {
        const bw = Math.max(2, (gw * 0.72) / series.length);
        series.forEach((s, si) => s.vals.forEach((v, i) => { const x = left + gw * i + gw * 0.14 + bw * si, y0 = y(Math.max(v, 0)), y1 = y(Math.min(v, 0)); o += `<rect x="${x}" y="${y0}" width="${bw - 1}" height="${Math.max(0.5, y1 - y0)}" rx="2" fill="${COLORS[si % COLORS.length]}"><title>${E(s.name)} · ${E(labels[i])}: ${v}</title></rect>`; }));
      } else {
        series.forEach((s, si) => {
          const pts = s.vals.map((v, i) => [left + gw * (i + 0.5), y(v)]), col = COLORS[si % COLORS.length];
          if (ch.type === 'area') o += `<polygon points="${left + gw * 0.5},${y(0)} ${pts.map((p) => p.join(',')).join(' ')} ${left + gw * (n - 0.5)},${y(0)}" fill="${col}" opacity=".18"/>`;
          o += `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round"/>`;
          pts.forEach((p, i) => { o += `<circle cx="${p[0]}" cy="${p[1]}" r="3.2" fill="${col}"><title>${E(s.name)} · ${E(labels[i])}: ${s.vals[i]}</title></circle>`; });
        });
      }
      if (legendH) { let lx = left; series.slice(0, 8).forEach((s, i) => { o += `<rect x="${lx}" y="${34}" width="10" height="10" rx="2" fill="${COLORS[i % COLORS.length]}"/><text x="${lx + 14}" y="43">${E(tx(s.name, 10))}</text>`; lx += 24 + Math.min(10, String(s.name).length) * 8; }); }
      return o + '</svg>';
    }
    const place = (el, ch) => { el.style.cssText = `left:${ch.x}px;top:${ch.y}px;width:${ch.w}px;height:${ch.h}px`; };
    function renderCharts() {
      layer.innerHTML = '';
      d.charts.forEach((ch) => {
        const el = document.createElement('div'); el.className = 'sheet-chart' + (ch === selChart ? ' sel' : ''); place(el, ch); el._ch = ch;
        el.innerHTML = svg(ch) + '<i class="ih"></i>';
        el.onmousedown = (e) => {
          e.stopPropagation(); if (e.button) return; selChart = ch; layer.querySelectorAll('.sheet-chart').forEach((x) => x.classList.toggle('sel', x === el)); wrap.focus({ preventScroll: true });
          const x0 = e.clientX, y0 = e.clientY, ox = ch.x, oy = ch.y, ow = ch.w, oh = ch.h, resize = e.target.classList.contains('ih'); e.preventDefault();
          const mv = (ev) => { if (resize) { ch.w = Math.max(200, ow + ev.clientX - x0); ch.h = Math.max(140, oh + ev.clientY - y0); } else { ch.x = Math.max(0, ox + ev.clientX - x0); ch.y = Math.max(0, oy + ev.clientY - y0); } place(el, ch); if (resize) el.firstChild.outerHTML = svg(ch); };
          const end = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', end); X.col.touch(d); if (resize) renderCharts(); };
          document.addEventListener('mousemove', mv); document.addEventListener('mouseup', end);
        };
        el.ondblclick = async () => { const t = await App.prompt('차트 제목', ch.title || ''); if (t !== null) { mutate(() => { ch.title = t; }); } };
        el.oncontextmenu = (e) => { e.preventDefault(); selChart = ch; App.ctxMenu(e.clientX, e.clientY, [
          ...[['bar', '막대형'], ['line', '꺾은선형'], ['area', '영역형'], ['pie', '원형']].map(([k, l]) => ({ label: (ch.type === k ? '✓ ' : '') + l + '으로 변경', icon: 'chart', run: () => mutate(() => { ch.type = k; }) })),
          '-', { label: '제목 바꾸기', icon: 'memo', run: () => el.ondblclick() }, { label: '차트 삭제', icon: 'trash', danger: true, run: () => mutate(() => { d.charts = d.charts.filter((x) => x !== ch); selChart = null; }) }]); };
        layer.appendChild(el);
      });
    }
    H.recalc.push(renderCharts);
    host.addEventListener('mousedown', () => { if (selChart) { selChart = null; layer.querySelectorAll('.sheet-chart.sel').forEach((x) => x.classList.remove('sel')); } });
    wrap.addEventListener('keydown', (e) => { if (selChart && (e.key === 'Delete' || e.key === 'Backspace') && !X.editing) { e.preventDefault(); e.stopPropagation(); const c = selChart; selChart = null; mutate(() => { d.charts = d.charts.filter((x) => x !== c); }); } }, true);
    function addChart(type) {
      const g = X.target(); if (g.r1 === g.r2 && g.c1 === g.c2) return App.toast('차트로 만들 데이터 범위를 선택하세요. (머리글 행 포함)');
      const ch = { id: App.uid(), type, c1: g.c1, r1: g.r1, c2: g.c2, r2: g.r2, x: 0, y: 0, w: 460, h: 300, title: '' };
      { const tr = X.td(Math.min(g.c2 + 1, d.cols - 1), g.r1); ch.x = tr.offsetLeft + 20; ch.y = tr.offsetTop; }
      const hd = X.eng.val(refOf(g.c1 + (g.c2 > g.c1 ? 1 : 0), g.r1)); ch.title = typeof hd === 'string' && g.c2 === g.c1 + 1 ? hd : '';
      selChart = ch; mutate(() => d.charts.push(ch));
    }
    sep();
    tbtn(App.icon('chart', 16) + '차트 ▾', '선택한 데이터로 차트 삽입', (r) => menu(r, [['bar', '세로 막대형'], ['line', '꺾은선형'], ['area', '영역형'], ['pie', '원형']].map(([k, l]) => ({ label: l, icon: 'chart', run: () => addChart(k) }))));

    /* ---------- 찾기 / 바꾸기 ---------- */
    const bar = document.createElement('div'); bar.className = 'findbar'; bar.hidden = true;
    bar.innerHTML = `<input class="f-q" placeholder="찾을 내용"><input class="f-r" placeholder="바꿀 내용"><label class="chk"><input type="checkbox" class="f-c"> 대소문자</label><button class="btn" data-a="prev" title="이전 (Shift+Enter)">↑</button><button class="btn" data-a="next" title="다음 (Enter)">↓</button><button class="btn" data-a="rep">바꾸기</button><button class="btn" data-a="all">모두 바꾸기</button><span class="f-n muted"></span><span class="grow"></span><button class="tbtn" data-a="x" title="닫기 (Esc)">${App.icon('x', 15)}</button>`;
    wrap.before(bar);
    const q = bar.querySelector('.f-q'), rp = bar.querySelector('.f-r'), cs = bar.querySelector('.f-c'), cnt = bar.querySelector('.f-n');
    const norm = (s) => (cs.checked ? String(s) : String(s).toLowerCase());
    const matches = () => {
      const t = norm(q.value); if (!t) return [];
      const out = []; Object.keys(d.cells).forEach((ref) => { const p = L.parseRef(ref); if (!p || p.c >= d.cols || p.r >= d.rows) return; if (norm(display(X.eng.val(ref), d.fmt[ref])).includes(t) || norm(d.cells[ref]).includes(t)) out.push(p); });
      return out.sort((a, b) => a.r - b.r || a.c - b.c);
    };
    const upd = () => { const n = matches().length; cnt.textContent = q.value ? `${n}개 일치` : ''; return n; };
    const go = (dir) => {
      const m = matches(); upd(); if (!m.length) return App.toast('찾는 내용이 없습니다.');
      const cur = X.a.r * 1000 + X.a.c; let pick;
      if (dir > 0) pick = m.find((p) => p.r * 1000 + p.c > cur) || m[0]; else pick = [...m].reverse().find((p) => p.r * 1000 + p.c < cur) || m[m.length - 1];
      X.select(pick.c, pick.r);
    };
    const replaceIn = (ref) => {
      const raw = d.cells[ref]; if (typeof raw !== 'string' || !q.value) return false;
      const re = new RegExp(q.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), cs.checked ? 'g' : 'gi');
      if (!re.test(raw)) return false; re.lastIndex = 0; d.cells[ref] = raw.replace(re, () => rp.value); return true;
    };
    const open = (focusReplace) => { bar.hidden = false; const g = X.rng(); if (g.c1 === g.c2 && g.r1 === g.r2 && !q.value) { const v = d.cells[refOf(g.c1, g.r1)]; if (typeof v === 'string' && v[0] !== '=' && v.length < 40) q.value = v; } (focusReplace ? rp : q).focus(); (focusReplace ? rp : q).select(); upd(); };
    const close = () => { bar.hidden = true; back(); };
    bar.onclick = (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
      if (a === 'next') go(1); else if (a === 'prev') go(-1); else if (a === 'x') close();
      else if (a === 'rep') { const ref = refOf(X.a.c, X.a.r); let done = false; mutate(() => { done = replaceIn(ref); }); if (!done) go(1); else go(1); }
      else if (a === 'all') { let n = 0; mutate(() => { Object.keys(d.cells).forEach((ref) => { if (replaceIn(ref)) n++; }); }); App.toast(n ? `${n}개 셀을 바꿨습니다.` : '바꿀 내용이 없습니다.'); upd(); }
    };
    bar.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (e.target === rp) bar.querySelector('[data-a=rep]').click(); else go(e.shiftKey ? -1 : 1); } else e.stopPropagation(); });
    q.oninput = upd; cs.onchange = upd;
    wrap.addEventListener('keydown', (e) => { const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(); if (mod && (k === 'f' || k === 'h') && !X.editing) { e.preventDefault(); e.stopPropagation(); open(k === 'h'); } }, true);
    sep();
    tbtn(App.icon('search', 16) + '찾기', '찾기 / 바꾸기 (Ctrl+F, Ctrl+H)', () => open(false));
  });
})();
