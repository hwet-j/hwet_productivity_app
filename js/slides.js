/* 프레젠테이션: 자유 배치 개체(텍스트·도형·이미지·표) · 테마 · 전환 · 발표자 노트 */
(function () {
  const W = 960, H = 540;
  const THEMES = [['#ffffff', '#1f2937', '#5b5bd6'], ['#111827', '#f9fafb', '#818cf8'], ['#1d4ed8', '#ffffff', '#fcc419'], ['#065f46', '#ffffff', '#69db7c'], ['#5b21b6', '#ffffff', '#f783ac'], ['#fef3c7', '#78350f', '#e8590c'], ['#f8f9fa', '#212529', '#1098ad'], ['#2b2d42', '#edf2f4', '#ef233c']];
  const SHAPES = { rect: '사각형', round: '둥근 사각형', ellipse: '타원', triangle: '삼각형', diamond: '마름모', arrow: '화살표', star: '별', bubble: '말풍선', line: '선', linearrow: '화살표 선' };
  const POINTS = { triangle: '50,0 100,100 0,100', diamond: '50,0 100,50 50,100 0,50', arrow: '0,28 62,28 62,0 100,50 62,100 62,72 0,72', star: '50,0 62,37 100,38 69,61 81,100 50,76 19,100 31,61 0,38 38,37', bubble: '0,0 100,0 100,76 42,76 20,100 24,76 0,76' };
  const LAYOUTS = [['title', '제목 슬라이드'], ['content', '제목 및 내용'], ['two', '두 개의 내용'], ['section', '구역 머리글'], ['only', '제목만'], ['blank', '빈 화면']];
  const TRANS = [['', '전환 없음'], ['fade', '밝기 변화'], ['slide', '밀어내기'], ['zoom', '확대'], ['flip', '뒤집기']];

  const col = App.collection('decks', () => ({ title: '제목 없는 프레젠테이션', slides: [newSlide('title')] }));
  App.regType({ key: 'decks', view: 'slides', icon: 'slides', label: '슬라이드', col });

  const text = (x, y, w, h, html, o = {}) => Object.assign({ id: App.uid(), type: 'text', x, y, w, h, html, size: 28, align: 'left', valign: 'top' }, o);
  function layoutEls(layout, title, body) {
    const T = (t) => App.esc(t);
    if (layout === 'title') return [text(80, 150, 800, 140, T(title ?? '제목을 입력하세요'), { size: 60, bold: 1, align: 'center', valign: 'bottom', ph: 'title' }), text(120, 310, 720, 90, body ?? '부제목', { size: 28, align: 'center', ph: 'body' })];
    if (layout === 'section') return [text(70, 190, 820, 110, T(title ?? '구역 제목'), { size: 52, bold: 1, valign: 'bottom', ph: 'title' }), { id: App.uid(), type: 'shape', shape: 'rect', x: 76, y: 312, w: 140, h: 8, fill: 'accent', stroke: '', sw: 0, html: '' }, text(70, 336, 820, 80, body ?? '설명', { size: 24, ph: 'body' })];
    if (layout === 'blank') return [];
    const head = text(60, 36, 840, 80, T(title ?? '슬라이드 제목'), { size: 44, bold: 1, valign: 'middle', ph: 'title' });
    if (layout === 'only') return [head];
    if (layout === 'two') return [head, text(60, 144, 405, 350, body ?? '<ul><li>왼쪽 내용</li></ul>', { size: 26 }), text(495, 144, 405, 350, '<ul><li>오른쪽 내용</li></ul>', { size: 26 })];
    return [head, text(60, 144, 840, 350, body ?? '<ul><li>내용을 입력하세요</li></ul>', { size: 30, ph: 'body' })];
  }
  function newSlide(layout, from) {
    const t = from ? [from.bg, from.fg, from.accent] : THEMES[0];
    return { id: App.uid(), els: layoutEls(layout), bg: t[0], fg: t[1], accent: t[2] || THEMES[0][2], notes: '', trans: from ? from.trans || '' : '' };
  }
  function migrate(deck) { // 이전 버전(title/body) 데이터를 개체 방식으로 변환
    let changed = false;
    deck.slides.forEach((s) => {
      if (s.els) return;
      s.els = layoutEls(s.layout === 'title' ? 'title' : 'content', s.title || '', s.body || ''); s.accent = THEMES[0][2]; s.notes = ''; s.trans = '';
      delete s.layout; delete s.title; delete s.body; changed = true;
    });
    if (changed) col.touch(deck);
  }

  const colorOf = (c, s) => (c === 'accent' ? s.accent : c === 'fg' ? s.fg : c === 'bg' ? s.bg : c || 'transparent');
  const SVGNS = 'http://www.w3.org/2000/svg';
  function shapeSvg(e, s) {
    const svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('viewBox', `0 0 ${e.w} ${e.h}`); svg.setAttribute('preserveAspectRatio', 'none'); svg.classList.add('shape-svg');
    const fill = colorOf(e.fill, s), stroke = colorOf(e.stroke, s), sw = +e.sw || 0;
    const mk = (tag, attrs) => { const n = document.createElementNS(SVGNS, tag); Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v)); svg.appendChild(n); return n; };
    const paint = { fill, stroke: sw ? stroke : 'none', 'stroke-width': sw, 'stroke-linejoin': 'round' };
    if (e.shape === 'line' || e.shape === 'linearrow') {
      const c = stroke === 'transparent' ? s.fg : stroke, t = sw || 3, y = e.h / 2;
      mk('line', { x1: 0, y1: y, x2: e.w - (e.shape === 'linearrow' ? t * 3 : 0), y2: y, stroke: c, 'stroke-width': t });
      if (e.shape === 'linearrow') mk('polygon', { points: `${e.w},${y} ${e.w - t * 4},${y - t * 2.5} ${e.w - t * 4},${y + t * 2.5}`, fill: c });
    } else if (e.shape === 'ellipse') mk('ellipse', Object.assign({ cx: e.w / 2, cy: e.h / 2, rx: Math.max(0, e.w / 2 - sw / 2), ry: Math.max(0, e.h / 2 - sw / 2) }, paint));
    else if (POINTS[e.shape]) mk('polygon', Object.assign({ points: POINTS[e.shape].split(' ').map((p) => { const [x, y] = p.split(','); return `${(x / 100) * (e.w - sw) + sw / 2},${(y / 100) * (e.h - sw) + sw / 2}`; }).join(' ') }, paint));
    else mk('rect', Object.assign({ x: sw / 2, y: sw / 2, width: Math.max(0, e.w - sw), height: Math.max(0, e.h - sw), rx: e.shape === 'round' ? Math.min(e.w, e.h) * 0.18 : 0 }, paint));
    return svg;
  }

  function elNode(e, s) {
    const n = document.createElement('div'); n.className = 'sel-el el-' + e.type; n.dataset.id = e.id;
    n.style.cssText = `left:${e.x}px;top:${e.y}px;width:${e.w}px;height:${e.h}px;${e.rot ? `transform:rotate(${e.rot}deg);` : ''}`;
    if (e.type === 'image') { const i = document.createElement('img'); i.src = e.src; i.draggable = false; n.appendChild(i); return n; }
    if (e.type === 'shape') n.appendChild(shapeSvg(e, s));
    if (e.type !== 'shape' || !/^line/.test(e.shape)) {
      const t = document.createElement('div'); t.className = 'el-text v-' + (e.valign || (e.type === 'shape' ? 'middle' : 'top'));
      const inner = document.createElement('div'); inner.className = 'el-inner'; inner.innerHTML = App.clean(e.html || '');
      inner.style.cssText = `font-size:${e.size || 24}px;text-align:${e.align || (e.type === 'shape' ? 'center' : 'left')};${e.bold ? 'font-weight:700;' : ''}${e.font ? `font-family:'${e.font.replace(/'/g, '')}';` : ''}color:${e.color ? colorOf(e.color, s) : e.type === 'shape' && e.fill && e.fill !== 'bg' ? '#ffffff' : s.fg};`;
      if (e.ph && !inner.textContent.trim() && !inner.querySelector('img')) inner.dataset.ph = e.ph === 'title' ? '제목' : '내용';
      t.appendChild(inner); n.appendChild(t);
    }
    return n;
  }
  function slideEl(s, scale) {
    const stage = document.createElement('div'); stage.className = 'stage'; stage.style.width = W * scale + 'px'; stage.style.height = H * scale + 'px';
    const sl = document.createElement('div'); sl.className = 'slide';
    sl.style.cssText = `width:${W}px;height:${H}px;transform:scale(${scale});background:${s.bg};color:${s.fg}`;
    (s.els || []).forEach((e) => sl.appendChild(elNode(e, s)));
    stage.appendChild(sl); return stage;
  }
  App.slideKit = { W, H, slideEl, colorOf, migrate, POINTS };

  function present(deck, start) {
    let i = start, showNotes = false; const began = Date.now();
    const ov = document.createElement('div'); ov.className = 'present'; document.body.appendChild(ov);
    const draw = (anim) => {
      ov.innerHTML = '';
      const s = deck.slides[i], k = Math.min(innerWidth / W, (innerHeight * (showNotes ? 0.74 : 1)) / H);
      const el = slideEl(s, k); if (anim && s.trans) el.classList.add('tr-' + s.trans); ov.appendChild(el);
      if (showNotes) { const n = document.createElement('div'); n.className = 'p-notes'; n.textContent = s.notes || '(발표자 노트 없음)'; ov.appendChild(n); }
      const c = document.createElement('div'); c.className = 'p-count'; const sec = Math.floor((Date.now() - began) / 1000);
      c.textContent = `${i + 1} / ${deck.slides.length}${showNotes ? ` · ${App.pad(Math.floor(sec / 60))}:${App.pad(sec % 60)}` : ''}`; ov.appendChild(c);
    };
    const go = (n) => { n = Math.max(0, Math.min(deck.slides.length - 1, n)); if (n === i) return; i = n; draw(true); };
    const resize = () => draw();
    const close = () => { document.removeEventListener('keydown', key, true); removeEventListener('resize', resize); if (document.fullscreenElement) document.exitFullscreen(); ov.remove(); };
    function key(e) {
      if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(e.key)) go(i + 1);
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) go(i - 1);
      else if (e.key === 'Home') go(0); else if (e.key === 'End') go(deck.slides.length - 1);
      else if (e.key.toLowerCase() === 'n' || e.key === 'ㅜ') { showNotes = !showNotes; draw(); }
      else if (e.key.toLowerCase() === 'b' || e.key === 'ㅠ') ov.classList.toggle('blackout');
      else if (e.key === 'Escape') close(); else return;
      e.preventDefault(); e.stopPropagation();
    }
    document.addEventListener('keydown', key, true); addEventListener('resize', resize);
    ov.onclick = (e) => { if (e.clientX < innerWidth / 4) go(i - 1); else go(i + 1); };
    ov.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) close(); });
    draw(true);
    if (ov.requestFullscreen) ov.requestFullscreen().then(resize).catch(() => {});
  }

  function printDeck(deck) {
    const wrap = document.createElement('div');
    deck.slides.forEach((s) => { const p = document.createElement('div'); p.className = 'print-slide'; p.appendChild(slideEl(s, 1)); wrap.appendChild(p); });
    App.printArea(wrap.innerHTML, '@page{size:960px 540px;margin:0}');
  }

  let clip = null; // 개체 클립보드

  App.views.slides = {
    label: '슬라이드', icon: 'slides',
    mount(root) {
      App.fileView(root, {
        key: 'decks', col, icon: App.icon('slides', 16),
        ensure: () => ({ title: '첫 프레젠테이션', slides: [Object.assign(newSlide('title'), { els: layoutEls('title', '나만의 프레젠테이션', '개체를 끌어 옮기고, 더블클릭해 글을 수정하세요') }), newSlide('content')] }),
        open(main, deck, refreshList) {
          migrate(deck);
          let idx = Math.min(App.load('cur.slideidx.' + deck.id, 0), deck.slides.length - 1), sel = [], editing = null, k = 1, dragFrom = null;
          main.innerHTML = `
            <div class="head"><input class="title-input" placeholder="제목 없는 슬라이드"><div class="grow"></div>
              <button class="btn" data-a="imp">${App.icon('upload', 15)}가져오기</button><button class="btn" data-a="exp">${App.icon('download', 15)}내보내기 ▾</button>
              <button class="btn primary" data-a="play" title="F5: 처음부터">${App.icon('play', 14)}발표</button></div>
            <div class="toolbar t-main"></div><div class="toolbar t-obj"></div>
            <div class="slides-body"><div class="thumbs"></div><div class="stage-col"><div class="canvas" tabindex="0"></div><textarea class="notes" placeholder="발표자 노트 (발표 중 N 키로 표시)"></textarea></div></div>
            <div class="statusbar"><span class="cnt"></span><span class="grow"></span><span>더블클릭: 글 편집 · Ctrl+C/V/D · 방향키 이동 · 발표 중 N 노트, B 검은 화면</span></div>`;
          const $ = (q) => main.querySelector(q);
          const title = $('.title-input'), thumbs = $('.thumbs'), canvas = $('.canvas'), notes = $('.notes'), cnt = $('.cnt'), tmain = $('.t-main'), tobj = $('.t-obj');
          title.value = deck.title; title.oninput = () => { deck.title = title.value; col.touch(deck); refreshList(); };
          const cur = () => deck.slides[idx];
          const picked = () => cur().els.filter((e) => sel.includes(e.id));

          /* ---- 실행 취소 ---- */
          let hist = [JSON.stringify(deck.slides)], hi = 0, htimer = null;
          const snapshot = () => { clearTimeout(htimer); htimer = null; const s = JSON.stringify(deck.slides); if (s === hist[hi]) return; hist = hist.slice(0, hi + 1); hist.push(s); if (hist.length > 60) hist.shift(); hi = hist.length - 1; };
          const soon = () => { col.touch(deck); clearTimeout(htimer); htimer = setTimeout(snapshot, 500); thumb(); };
          const commit = () => { col.touch(deck); snapshot(); App.save('cur.slideidx.' + deck.id, idx); drawThumbs(); drawCanvas(); };
          const step = (d) => {
            stopEdit(); if (htimer) snapshot(); if (!hist[hi + d]) return; hi += d; deck.slides = JSON.parse(hist[hi]); idx = Math.min(idx, deck.slides.length - 1); sel = []; col.touch(deck); drawThumbs(); drawCanvas();
          };

          /* ---- 썸네일 ---- */
          function drawThumbs() {
            thumbs.innerHTML = '';
            deck.slides.forEach((s, n) => {
              const w = document.createElement('div'); w.className = 'thumb' + (n === idx ? ' active' : ''); w.draggable = true;
              w.innerHTML = `<span class="tn">${n + 1}</span>`; w.appendChild(slideEl(s, 0.2));
              w.onclick = () => goSlide(n);
              w.oncontextmenu = (ev) => { ev.preventDefault(); goSlide(n); App.ctxMenu(ev.clientX, ev.clientY, [
                { label: '새 슬라이드', icon: 'plus', run: () => addSlide('content') }, { label: '복제', icon: 'slides', run: dupSlide }, { label: '삭제', icon: 'trash', danger: true, run: delSlide }]); };
              w.ondragstart = (ev) => { dragFrom = n; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(n)); };
              w.ondragover = (ev) => { ev.preventDefault(); w.classList.add('over'); }; w.ondragleave = () => w.classList.remove('over');
              w.ondrop = (ev) => { ev.preventDefault(); if (dragFrom === null || dragFrom === n) return; const [m] = deck.slides.splice(dragFrom, 1); deck.slides.splice(n, 0, m); idx = n; dragFrom = null; commit(); };
              thumbs.appendChild(w);
            });
            cnt.textContent = `슬라이드 ${idx + 1} / ${deck.slides.length}`;
            const a = thumbs.querySelector('.active'); if (a) a.scrollIntoView({ block: 'nearest' });
          }
          function thumb() { const t = thumbs.children[idx]; if (t) t.querySelector('.stage').replaceWith(slideEl(cur(), 0.2)); }
          function goSlide(n) { stopEdit(); idx = n; sel = []; App.save('cur.slideidx.' + deck.id, idx); drawThumbs(); drawCanvas(); }
          function addSlide(layout) { stopEdit(); deck.slides.splice(idx + 1, 0, newSlide(layout, cur())); idx++; sel = []; commit(); }
          function dupSlide() { stopEdit(); const c = JSON.parse(JSON.stringify(cur())); c.id = App.uid(); c.els.forEach((e) => (e.id = App.uid())); deck.slides.splice(idx + 1, 0, c); idx++; sel = []; commit(); }
          function delSlide() { stopEdit(); if (deck.slides.length === 1) return App.toast('마지막 슬라이드는 삭제할 수 없습니다.'); deck.slides.splice(idx, 1); idx = Math.min(idx, deck.slides.length - 1); sel = []; commit(); }

          /* ---- 캔버스 ---- */
          function drawCanvas() {
            editing = null; canvas.innerHTML = '';
            k = Math.max(0.3, Math.min((canvas.clientWidth - 48) / W, (canvas.clientHeight - 48) / H));
            const st = slideEl(cur(), k); st.classList.add('main-stage'); canvas.appendChild(st);
            const ov = document.createElement('div'); ov.className = 'sel-layer'; st.appendChild(ov);
            notes.value = cur().notes || ''; drawSel(); drawObjBar();
          }
          const nodeOf = (id) => canvas.querySelector(`.sel-el[data-id="${id}"]`);
          function place(e) { const n = nodeOf(e.id); if (!n) return; Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '' }); if (e.type === 'shape') n.querySelector('svg').replaceWith(shapeSvg(e, cur())); }
          function refreshEl(e) { if (editing === e.id) stopEdit(); const n = nodeOf(e.id); if (n) n.replaceWith(elNode(e, cur())); soon(); drawSel(); }
          function drawSel(guides = []) {
            const ov = canvas.querySelector('.sel-layer'); if (!ov) return; ov.innerHTML = '';
            picked().forEach((e) => {
              const b = document.createElement('div'); b.className = 'sel-box' + (editing === e.id ? ' editing' : ''); b.dataset.id = e.id;
              b.style.cssText = `left:${e.x * k}px;top:${e.y * k}px;width:${e.w * k}px;height:${e.h * k}px;${e.rot ? `transform:rotate(${e.rot}deg)` : ''}`;
              if (sel.length === 1 && editing !== e.id) b.innerHTML = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((h) => `<i class="h h-${h}" data-h="${h}"></i>`).join('') + '<i class="rot" data-rot="1"></i>';
              ov.appendChild(b);
            });
            guides.forEach(([axis, at]) => { const g = document.createElement('div'); g.className = 'guide g-' + axis; g.style[axis === 'x' ? 'left' : 'top'] = at * k + 'px'; ov.appendChild(g); });
          }
          const select = (ids) => { sel = ids; drawSel(); drawObjBar(); };

          function startEdit(e, all) {
            const n = nodeOf(e.id), inner = n && n.querySelector('.el-inner'); if (!inner) return;
            sel = [e.id]; editing = e.id; inner.contentEditable = 'true'; inner.spellcheck = false; n.classList.add('editing'); inner.focus();
            const r = document.createRange(); r.selectNodeContents(inner); if (!all) r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
            inner.oninput = () => { e.html = inner.innerHTML; soon(); };
            inner.onpaste = (ev) => { ev.preventDefault(); document.execCommand('insertText', false, ev.clipboardData.getData('text/plain')); };
            inner.onkeydown = (ev) => {
              ev.stopPropagation();
              if (ev.key === 'Escape') { stopEdit(); canvas.focus(); }
              else if (ev.key === 'Tab') { ev.preventDefault(); document.execCommand(ev.shiftKey ? 'outdent' : 'indent'); }
              else if (ev.key === 'F5') ev.preventDefault();
            };
            drawSel(); drawObjBar();
          }
          function stopEdit() {
            if (!editing) return; const e = cur().els.find((x) => x.id === editing), n = nodeOf(editing); editing = null;
            if (n && e) { e.html = n.querySelector('.el-inner').innerHTML; if (e.type === 'text' && !e.ph && !n.textContent.trim() && !n.querySelector('img')) { cur().els = cur().els.filter((x) => x !== e); sel = []; } n.replaceWith(elNode(e, cur())); if (!cur().els.includes(e)) nodeOf(e.id).remove(); }
            snapshot(); thumb(); drawSel(); drawObjBar();
          }

          /* 마우스: 선택 · 이동 · 크기 · 회전 */
          canvas.addEventListener('pointerdown', (ev) => {
            if (ev.button !== 0) return;
            const handle = ev.target.closest('[data-h],[data-rot]'), elN = ev.target.closest('.sel-el');
            if (!handle && editing && elN && elN.dataset.id === editing) return; // 글 편집 중 커서 이동
            stopEdit(); canvas.focus({ preventScroll: true });
            const box = canvas.querySelector('.main-stage').getBoundingClientRect();
            const pt = (m) => ({ x: (m.clientX - box.left) / k, y: (m.clientY - box.top) / k }), from = pt(ev);
            let mode = 'move';
            if (handle) mode = handle.dataset.rot ? 'rot' : handle.dataset.h;
            else if (elN) {
              const id = elN.dataset.id;
              if (ev.shiftKey || ev.ctrlKey || ev.metaKey) { select(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]); return; }
              if (!sel.includes(id)) select([id]);
            } else { select([]); return; }
            const items = picked().map((e) => ({ e, x: e.x, y: e.y, w: e.w, h: e.h })); if (!items.length) return;
            let moved = false; ev.preventDefault();
            const move = (m) => {
              const p = pt(m), dx = p.x - from.x, dy = p.y - from.y; if (!moved && Math.hypot(dx, dy) * k < 3) return; moved = true;
              let guides = [];
              if (mode === 'move') {
                let sx = dx, sy = dy;
                if (!m.altKey) { // 가운데·가장자리·다른 개체에 맞춤
                  const o = items[0], others = cur().els.filter((e) => !sel.includes(e.id));
                  const snap = (vals, targets) => { let best = null; vals.forEach((v) => targets.forEach((t) => { const d = t - v; if (Math.abs(d) < 6 / k && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t }; })); return best; };
                  const bx = snap([o.x + dx, o.x + o.w / 2 + dx, o.x + o.w + dx], [0, W / 2, W, ...others.flatMap((e) => [e.x, e.x + e.w / 2, e.x + e.w])]);
                  const by = snap([o.y + dy, o.y + o.h / 2 + dy, o.y + o.h + dy], [0, H / 2, H, ...others.flatMap((e) => [e.y, e.y + e.h / 2, e.y + e.h])]);
                  if (bx) { sx += bx.d; guides.push(['x', bx.t]); } if (by) { sy += by.d; guides.push(['y', by.t]); }
                }
                items.forEach((i) => { i.e.x = Math.round(i.x + sx); i.e.y = Math.round(i.y + sy); place(i.e); });
              } else {
                const i = items[0], e = i.e;
                if (mode === 'rot') { const cx = i.x + i.w / 2, cy = i.y + i.h / 2; let a = Math.round((Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90); if (!m.altKey) a = Math.round(a / 15) * 15; e.rot = ((a % 360) + 360) % 360; }
                else {
                  // 회전된 개체는 개체 좌표계에서 크기를 계산하고, 반대쪽 변을 고정
                  const a = ((e.rot || 0) * Math.PI) / 180, lx = dx * Math.cos(a) + dy * Math.sin(a), ly = -dx * Math.sin(a) + dy * Math.cos(a);
                  let l = 0, t = 0, r = i.w, b = i.h; const min = /^line/.test(e.shape || '') ? 2 : 16;
                  if (mode.includes('w')) l = Math.min(lx, r - 16); if (mode.includes('e')) r = Math.max(i.w + lx, 16);
                  if (mode.includes('n')) t = Math.min(ly, b - min); if (mode.includes('s')) b = Math.max(i.h + ly, min);
                  if ((e.type === 'image') !== m.shiftKey && mode.length === 2) { const ratio = i.w / i.h, w = r - l, h = w / ratio; if (mode.includes('n')) t = b - h; else b = t + h; }
                  const ocx = (l + r) / 2 - i.w / 2, ocy = (t + b) / 2 - i.h / 2, ncx = i.x + i.w / 2 + ocx * Math.cos(a) - ocy * Math.sin(a), ncy = i.y + i.h / 2 + ocx * Math.sin(a) + ocy * Math.cos(a);
                  e.w = Math.round(r - l); e.h = Math.round(b - t); e.x = Math.round(ncx - e.w / 2); e.y = Math.round(ncy - e.h / 2);
                }
                place(e);
              }
              drawSel(guides);
            };
            const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (moved) { col.touch(deck); snapshot(); thumb(); drawSel(); } };
            addEventListener('pointermove', move); addEventListener('pointerup', up);
          });
          canvas.addEventListener('dblclick', (ev) => {
            const n = ev.target.closest('.sel-el'); if (n) { const e = cur().els.find((x) => x.id === n.dataset.id); if (e && editing !== e.id) startEdit(e, !!e.ph); return; }
            if (ev.target.closest('.sel-box')) return;
          });

          /* ---- 개체 조작 ---- */
          const addEl = (e) => { stopEdit(); cur().els.push(e); sel = [e.id]; commit(); return e; };
          const del = () => { if (!sel.length) return; cur().els = cur().els.filter((e) => !sel.includes(e.id)); sel = []; commit(); };
          const paste = () => { if (!clip) return; const n = JSON.parse(clip).map((e) => Object.assign(e, { id: App.uid(), x: e.x + 20, y: e.y + 20, ph: undefined })); cur().els.push(...n); sel = n.map((e) => e.id); clip = JSON.stringify(n); commit(); };
          const copy = () => { if (sel.length) clip = JSON.stringify(picked()); };
          const order = (dir) => { const s = cur(), p = picked(); if (!p.length) return; const rest = s.els.filter((e) => !sel.includes(e.id)); if (dir === 'front') s.els = [...rest, ...p]; else if (dir === 'back') s.els = [...p, ...rest]; else { const i = s.els.indexOf(p[0]), j = Math.max(0, Math.min(rest.length, i + dir)); rest.splice(j, 0, ...p); s.els = rest; } commit(); };
          const alignObj = (how) => {
            const p = picked(); if (!p.length) return;
            const g = p.length === 1 ? { x: 0, y: 0, r: W, b: H } : { x: Math.min(...p.map((e) => e.x)), y: Math.min(...p.map((e) => e.y)), r: Math.max(...p.map((e) => e.x + e.w)), b: Math.max(...p.map((e) => e.y + e.h)) };
            p.forEach((e) => { if (how === 'l') e.x = g.x; if (how === 'c') e.x = Math.round((g.x + g.r - e.w) / 2); if (how === 'r') e.x = g.r - e.w; if (how === 't') e.y = g.y; if (how === 'm') e.y = Math.round((g.y + g.b - e.h) / 2); if (how === 'b') e.y = g.b - e.h; });
            commit();
          };
          const addImage = async (file) => { const im = file ? await App.readImage(file).catch(() => null) : await App.pickImage(); if (!im) return; const r = Math.min(1, 600 / im.w, 400 / im.h); const w = Math.round(im.w * r), h = Math.round(im.h * r); addEl({ id: App.uid(), type: 'image', src: im.src, x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h }); };

          canvas.addEventListener('keydown', (ev) => {
            if (editing) return;
            const mod = ev.ctrlKey || ev.metaKey, key = ev.key.toLowerCase();
            if (mod && key === 'z') step(ev.shiftKey ? 1 : -1); else if (mod && key === 'y') step(1);
            else if (mod && key === 'c') copy(); else if (mod && key === 'x') { copy(); del(); } else if (mod && key === 'v') paste();
            else if (mod && key === 'd') { if (sel.length) { const keep = clip; copy(); paste(); clip = keep; } else dupSlide(); }
            else if (mod && key === 'a') select(cur().els.map((e) => e.id));
            else if (mod && key === 'm') addSlide('content');
            else if (ev.key === 'Delete' || ev.key === 'Backspace') del();
            else if (ev.key === 'Escape') select([]);
            else if (ev.key === 'Enter' || ev.key === 'F2') { const p = picked(); if (p.length !== 1) return; startEdit(p[0], true); }
            else if (ev.key.startsWith('Arrow') && sel.length) { const d = ev.shiftKey ? 10 : 1, dx = ev.key === 'ArrowLeft' ? -d : ev.key === 'ArrowRight' ? d : 0, dy = ev.key === 'ArrowUp' ? -d : ev.key === 'ArrowDown' ? d : 0; picked().forEach((e) => { e.x += dx; e.y += dy; place(e); }); drawSel(); soon(); }
            else if (ev.key === 'PageDown') { if (idx < deck.slides.length - 1) goSlide(idx + 1); } else if (ev.key === 'PageUp') { if (idx > 0) goSlide(idx - 1); }
            else if (ev.key === 'F5') present(deck, ev.shiftKey ? idx : 0);
            else return;
            ev.preventDefault(); ev.stopPropagation();
          });
          canvas.addEventListener('dragover', (ev) => ev.preventDefault());
          canvas.addEventListener('drop', (ev) => { ev.preventDefault(); const f = [...ev.dataTransfer.files].find((x) => x.type.startsWith('image/')); if (f) addImage(f); });
          notes.oninput = () => { cur().notes = notes.value; soon(); };

          /* ---- 도구 모음 ---- */
          const mk = (bar) => ({
            btn(html, tip, fn, cls = 'tbtn') { const b = document.createElement('button'); b.className = cls; b.innerHTML = html; b.title = tip; b.onmousedown = (e) => e.preventDefault(); b.onclick = () => fn(b); bar.appendChild(b); return b; },
            sel(opts, tip, value, fn) { const s = document.createElement('select'); s.className = 'tsel'; s.title = tip; opts.forEach(([v, l]) => s.add(new Option(l, v))); if (value !== null) s.value = value; s.onchange = () => { const v = s.value; if (value === null) s.selectedIndex = 0; fn(v); }; bar.appendChild(s); return s; },
            sep() { const s = document.createElement('span'); s.className = 'sep'; bar.appendChild(s); },
          });
          const menuAt = (b, items) => { const r = b.getBoundingClientRect(); App.ctxMenu(r.left, r.bottom + 4, items); };
          function drawMainBar() {
            tmain.innerHTML = ''; const T = mk(tmain);
            T.btn(App.icon('undo', 16), '실행 취소 (Ctrl+Z)', () => step(-1)); T.btn(App.icon('redo', 16), '다시 실행 (Ctrl+Y)', () => step(1)); T.sep();
            T.btn(App.icon('plus', 15) + '새 슬라이드 ▾', '레이아웃 선택 (Ctrl+M)', (b) => menuAt(b, LAYOUTS.map(([v, l]) => ({ label: l, icon: 'slides', run: () => addSlide(v) }))), 'tbtn wide new-slide');
            T.btn('복제', '슬라이드 복제', dupSlide, 'tbtn wide'); T.btn('삭제', '슬라이드 삭제', delSlide, 'tbtn wide'); T.sep();
            T.btn('가<sup>+</sup> 텍스트', '텍스트 상자', () => { const e = addEl(text(280, 230, 400, 70, '텍스트', { size: 28, align: 'left' })); startEdit(e, true); }, 'tbtn wide add-text');
            T.btn('◇ 도형 ▾', '도형 삽입', (b) => menuAt(b, Object.entries(SHAPES).map(([v, l]) => ({ label: l, run: () => addEl({ id: App.uid(), type: 'shape', shape: v, x: 380, y: /^line/.test(v) ? 255 : 180, w: 200, h: /^line/.test(v) ? 30 : 180, fill: /^line/.test(v) ? '' : 'accent', stroke: /^line/.test(v) ? 'fg' : '', sw: /^line/.test(v) ? 4 : 0, html: '', size: 22 }) }))), 'tbtn wide add-shape');
            T.btn(App.icon('image', 16) + '이미지', '이미지 삽입', () => addImage(), 'tbtn wide');
            T.btn(App.icon('table', 16) + '표', '표 삽입', () => addEl(text(180, 160, 600, 180, '<table><tbody>' + ('<tr>' + '<td><br></td>'.repeat(3) + '</tr>').repeat(3) + '</tbody></table>', { size: 22 })), 'tbtn wide add-table');
            T.sep();
            const lab = document.createElement('span'); lab.className = 'tlabel'; lab.textContent = '테마'; tmain.appendChild(lab);
            const sw = document.createElement('span'); sw.className = 'swatches'; tmain.appendChild(sw);
            THEMES.forEach(([bg, fg, accent]) => {
              const b = document.createElement('button'); b.className = 'swatch'; b.style.background = `linear-gradient(135deg,${bg} 68%,${accent} 68%)`; b.title = '모든 슬라이드에 테마 적용 (Shift: 현재만)';
              b.onclick = (ev) => { stopEdit(); (ev.shiftKey ? [cur()] : deck.slides).forEach((s) => Object.assign(s, { bg, fg, accent })); commit(); };
              sw.appendChild(b);
            });
            T.btn('배경 ▾', '현재 슬라이드 배경색', (b) => App.palettePop(b, (c) => { stopEdit(); cur().bg = c || '#ffffff'; commit(); }, { none: '흰색' }), 'tbtn wide'); T.sep();
            T.sel(TRANS, '화면 전환 효과', cur().trans || '', (v) => { cur().trans = v; commit(); drawMainBar(); }).classList.add('trans');
            T.btn('모두 적용', '이 전환 효과를 모든 슬라이드에 적용', () => { deck.slides.forEach((s) => (s.trans = cur().trans || '')); commit(); App.toast('모든 슬라이드에 적용했습니다.'); }, 'tbtn wide');
          }
          function drawObjBar() {
            tobj.innerHTML = ''; const T = mk(tobj), p = picked();
            if (!p.length) { tobj.innerHTML = '<span class="tlabel">개체를 선택하면 서식 도구가 표시됩니다. Shift+클릭으로 여러 개 선택</span>'; return; }
            const e = p[0], each = (fn) => { stopEdit(); const list = picked(); list.forEach((x) => { fn(x); refreshEl(x); }); canvas.focus({ preventScroll: true }); drawObjBar(); };
            const hasText = p.every((x) => x.type !== 'image' && !/^line/.test(x.shape || ''));
            const rich = (c, v) => { if (editing) { document.execCommand(c, false, v); const n = nodeOf(editing); cur().els.find((x) => x.id === editing).html = n.querySelector('.el-inner').innerHTML; soon(); return true; } return false; };
            if (hasText) {
              T.sel([['', '글꼴'], ['Malgun Gothic', '맑은 고딕'], ['Batang', '바탕'], ['Gulim', '굴림'], ['Arial', 'Arial'], ['Georgia', 'Georgia'], ['Consolas', 'Consolas']], '글꼴', e.font || '', (v) => { if (!(v && rich('fontName', v))) each((x) => (x.font = v)); });
              T.sel([14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 36, 40, 44, 52, 60, 72, 96].map((n) => [n, n]), '글자 크기', e.size || 24, (v) => each((x) => (x.size = +v))).classList.add('f-size');
              T.btn('<b>B</b>', '굵게', () => { if (!rich('bold')) each((x) => (x.bold = x.bold ? 0 : 1)); });
              T.btn('<i>I</i>', '기울임 (글 편집 중 선택 영역)', () => { if (!rich('italic')) each((x) => (x.html = /^<i>[\s\S]*<\/i>$/.test(x.html) ? x.html.slice(3, -4) : `<i>${x.html}</i>`)); });
              T.btn('<u>U</u>', '밑줄 (글 편집 중 선택 영역)', () => { if (!rich('underline')) each((x) => (x.html = /^<u>[\s\S]*<\/u>$/.test(x.html) ? x.html.slice(3, -4) : `<u>${x.html}</u>`)); });
              T.btn('<span class="cA">A</span>', '글자 색', (b) => App.palettePop(b, (c) => { if (!(c && rich('foreColor', c))) each((x) => (x.color = c)); }, { none: '테마색' }));
              T.btn(App.icon('alignl', 16), '왼쪽 정렬', () => each((x) => (x.align = 'left'))); T.btn(App.icon('alignc', 16), '가운데 정렬', () => each((x) => (x.align = 'center'))); T.btn(App.icon('alignr', 16), '오른쪽 정렬', () => each((x) => (x.align = 'right')));
              T.sel([['top', '위 맞춤'], ['middle', '중간 맞춤'], ['bottom', '아래 맞춤']], '세로 정렬', e.valign || (e.type === 'shape' ? 'middle' : 'top'), (v) => each((x) => (x.valign = v)));
              T.btn(App.icon('list', 16), '글머리 기호', () => { if (!rich('insertUnorderedList')) each((x) => { const d = document.createElement('div'); d.innerHTML = App.clean(x.html); const ul = d.querySelector('ul,ol'); x.html = ul ? [...ul.querySelectorAll('li')].map((l) => `<div>${l.innerHTML}</div>`).join('') : '<ul>' + (d.children.length ? [...d.childNodes].map((c) => `<li>${c.innerHTML ?? App.esc(c.textContent)}</li>`).join('') : `<li>${x.html || '<br>'}</li>`) + '</ul>'; }); });
              T.btn(App.icon('olist', 16), '번호 목록 (글 편집 중)', () => { if (!rich('insertOrderedList')) App.toast('글을 편집 중일 때 사용할 수 있습니다.'); });
              T.sep();
            }
            if (p.every((x) => x.type !== 'image')) {
              T.btn('채우기 ▾', '채우기 색', (b) => App.palettePop(b, (c) => each((x) => (x.fill = c)), { none: '채우기 없음' }), 'tbtn wide fill');
              T.btn('테두리 ▾', '테두리 색', (b) => App.palettePop(b, (c) => each((x) => { x.stroke = c; if (c && !x.sw) x.sw = 2; if (!c) x.sw = 0; }), { none: '테두리 없음' }), 'tbtn wide');
              T.sel([0, 1, 2, 3, 4, 6, 8, 12].map((n) => [n, n + 'px']), '테두리 두께', e.sw || 0, (v) => each((x) => { x.sw = +v; if (+v && !x.stroke) x.stroke = 'fg'; }));
              T.sep();
            }
            T.btn('맞춤 ▾', '개체 맞춤 (하나: 슬라이드 기준)', (b) => menuAt(b, [['l', '왼쪽'], ['c', '가로 가운데'], ['r', '오른쪽'], ['t', '위쪽'], ['m', '세로 가운데'], ['b', '아래쪽']].map(([v, l]) => ({ label: l, run: () => alignObj(v) }))), 'tbtn wide');
            T.btn('순서 ▾', '앞뒤 순서', (b) => menuAt(b, [['front', '맨 앞으로'], [1, '앞으로'], [-1, '뒤로'], ['back', '맨 뒤로']].map(([v, l]) => ({ label: l, run: () => order(v) }))), 'tbtn wide');
            T.btn(App.icon('trash', 15), '개체 삭제 (Delete)', del);
          }
          canvas.addEventListener('contextmenu', (ev) => {
            const n = ev.target.closest('.sel-el'); if (editing && n && n.dataset.id === editing) return;
            ev.preventDefault(); stopEdit(); if (n && !sel.includes(n.dataset.id)) select([n.dataset.id]); canvas.focus();
            App.ctxMenu(ev.clientX, ev.clientY, sel.length ? [
              { label: '잘라내기', run: () => { copy(); del(); } }, { label: '복사', run: copy }, { label: '붙여넣기', run: paste }, '-',
              { label: '맨 앞으로', run: () => order('front') }, { label: '맨 뒤로', run: () => order('back') }, '-', { label: '삭제', icon: 'trash', danger: true, run: del },
            ] : [{ label: '붙여넣기', run: paste }, { label: '이미지 삽입', icon: 'image', run: () => addImage() }, { label: '새 슬라이드', icon: 'plus', run: () => addSlide('content') }]);
          });

          /* ---- 파일 ---- */
          $('[data-a=play]').onclick = () => { stopEdit(); col.flush(); present(deck, idx); };
          $('[data-a=exp]').onclick = (ev) => {
            stopEdit();
            menuAt(ev.currentTarget, [
              { label: 'PowerPoint (.pptx)', icon: 'slides', run: async () => { try { App.saveFile((deck.title || '발표') + '.pptx', await App.pptx.build(deck), 'application/vnd.openxmlformats-officedocument.presentationml.presentation'); } catch (er) { console.error(er); App.toast('PowerPoint 파일을 만들지 못했습니다.'); } } },
              { label: '인쇄 / PDF', icon: 'print', run: () => printDeck(deck) },
            ]);
          };
          $('[data-a=imp]').onclick = async () => {
            const f = await App.pickBinary('.pptx'); if (!f) return;
            try {
              const slides = await App.pptx.parse(f.buf);
              const it = col.add({ title: f.name.replace(/\.\w+$/, ''), slides, folder: deck.folder });
              App.save('cur.decks', it.id); App.go('slides'); App.toast('새 프레젠테이션으로 가져왔습니다.');
            } catch (er) { console.error(er); App.toast('PowerPoint 파일을 읽을 수 없습니다.'); }
          };

          App.onResize = () => { if (canvas.isConnected) { stopEdit(); drawCanvas(); } };
          drawMainBar(); drawThumbs(); drawCanvas();
        },
      });
    },
  };
  App.creators.slides = () => col.add();
  App.order.push('slides');
})();
