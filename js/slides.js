/* 프레젠테이션 */
(function () {
  const W = 960, H = 540;
  const THEMES = [['#ffffff', '#1f2937'], ['#111827', '#f9fafb'], ['#1d4ed8', '#ffffff'], ['#065f46', '#ffffff'], ['#5b21b6', '#ffffff'], ['#fef3c7', '#78350f']];
  const col = App.collection('decks', () => ({ title: '제목 없는 프레젠테이션', slides: [newSlide('title')] }));
  App.regType({ key: 'decks', view: 'slides', icon: 'slides', label: '슬라이드', col });
  function newSlide(layout, from) {
    const t = from ? [from.bg, from.fg] : THEMES[0];
    return layout === 'title'
      ? { id: App.uid(), layout, title: '제목을 입력하세요', body: '<div>부제목</div>', bg: t[0], fg: t[1] }
      : { id: App.uid(), layout: 'content', title: '슬라이드 제목', body: '<ul><li>내용을 입력하세요</li></ul>', bg: t[0], fg: t[1] };
  }

  function slideEl(s, scale, editable, onEdit) {
    const stage = document.createElement('div');
    stage.className = 'stage'; stage.style.width = W * scale + 'px'; stage.style.height = H * scale + 'px';
    const sl = document.createElement('div');
    sl.className = 'slide layout-' + s.layout;
    sl.style.cssText = `width:${W}px;height:${H}px;transform:scale(${scale});background:${s.bg};color:${s.fg}`;
    const t = document.createElement('div'), b = document.createElement('div');
    t.className = 's-title'; b.className = 's-body';
    t.dataset.ph = '제목'; b.dataset.ph = '내용';
    t.textContent = s.title; b.innerHTML = App.clean(s.body);
    if (editable) {
      t.contentEditable = b.contentEditable = 'true'; t.spellcheck = b.spellcheck = false;
      t.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
      t.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\n/g, ' ')); });
      b.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
      t.addEventListener('input', () => { s.title = t.textContent; onEdit(); });
      b.addEventListener('input', () => { s.body = b.innerHTML; onEdit(); });
    }
    sl.append(t, b); stage.appendChild(sl);
    return stage;
  }

  function present(deck, start) {
    let i = start;
    const ov = document.createElement('div'); ov.className = 'present'; document.body.appendChild(ov);
    const draw = () => {
      ov.innerHTML = '';
      const k = Math.min(innerWidth / W, innerHeight / H);
      ov.appendChild(slideEl(deck.slides[i], k, false));
      const c = document.createElement('div'); c.className = 'p-count'; c.textContent = `${i + 1} / ${deck.slides.length}`; ov.appendChild(c);
    };
    const go = (n) => { i = Math.max(0, Math.min(deck.slides.length - 1, n)); draw(); };
    const close = () => { document.removeEventListener('keydown', key, true); removeEventListener('resize', draw); if (document.fullscreenElement) document.exitFullscreen(); ov.remove(); };
    function key(e) {
      if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(e.key)) go(i + 1);
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) go(i - 1);
      else if (e.key === 'Home') go(0); else if (e.key === 'End') go(deck.slides.length - 1);
      else if (e.key === 'Escape') close(); else return;
      e.preventDefault(); e.stopPropagation();
    }
    document.addEventListener('keydown', key, true); addEventListener('resize', draw);
    ov.onclick = (e) => { if (e.clientX < innerWidth / 4) go(i - 1); else go(i + 1); };
    ov.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) close(); });
    draw();
    if (ov.requestFullscreen) ov.requestFullscreen().then(draw).catch(() => {});
  }

  App.views.slides = {
    label: '슬라이드', icon: 'slides',
    mount(root) {
      App.fileView(root, {
        key: 'decks', col, icon: App.icon('slides', 16),
        ensure: () => ({ title: '첫 프레젠테이션', slides: [Object.assign(newSlide('title'), { title: '나만의 프레젠테이션', body: '<div>슬라이드를 클릭해 바로 편집하세요</div>' }), newSlide('content')] }),
        open(main, deck, refreshList) {
          let idx = Math.min(App.load('cur.slideidx.' + deck.id, 0), deck.slides.length - 1);
          main.innerHTML = `
            <div class="head"><input class="title-input" placeholder="제목 없는 슬라이드"><div class="grow"></div>
              <button class="btn primary" data-a="play">${App.icon('play', 14)}발표</button></div>
            <div class="toolbar">
              <button class="tbtn wide" data-a="add">${App.icon('plus', 15)}내용 슬라이드</button><button class="tbtn wide" data-a="addt">${App.icon('plus', 15)}제목 슬라이드</button>
              <button class="tbtn wide" data-a="dup">복제</button><button class="tbtn" data-a="up" title="위로 이동">↑</button><button class="tbtn" data-a="down" title="아래로 이동">↓</button>
              <button class="tbtn wide" data-a="del">삭제</button><span class="sep"></span>
              <span class="tlabel">테마</span><span class="swatches"></span><span class="sep"></span>
              <button class="tbtn wide" data-a="list">${App.icon('list', 16)}글머리 기호</button><button class="tbtn wide" data-a="img">${App.icon('image', 16)}이미지</button>
            </div>
            <div class="slides-body"><div class="thumbs"></div><div class="canvas"></div></div>
            <div class="statusbar"><span class="cnt"></span><span class="grow"></span><span>발표 중 ←/→ 이동 · Esc 종료</span></div>`;
          const title = main.querySelector('.title-input'), thumbs = main.querySelector('.thumbs'), canvas = main.querySelector('.canvas'), cnt = main.querySelector('.cnt');
          title.value = deck.title; title.oninput = () => { deck.title = title.value; col.touch(deck); refreshList(); };

          function drawThumbs() {
            thumbs.innerHTML = '';
            deck.slides.forEach((s, n) => {
              const w = document.createElement('div'); w.className = 'thumb' + (n === idx ? ' active' : '');
              w.innerHTML = `<span class="tn">${n + 1}</span>`; w.appendChild(slideEl(s, 0.2, false));
              w.onclick = () => { idx = n; App.save('cur.slideidx.' + deck.id, idx); drawThumbs(); drawCanvas(); };
              thumbs.appendChild(w);
            });
            cnt.textContent = `슬라이드 ${idx + 1} / ${deck.slides.length}`;
          }
          function drawCanvas() {
            canvas.innerHTML = '';
            const k = Math.max(0.3, Math.min((canvas.clientWidth - 48) / W, (canvas.clientHeight - 48) / H));
            const el = slideEl(deck.slides[idx], k, true, () => {
              col.touch(deck);
              const t = thumbs.children[idx]; if (t) { t.querySelector('.stage').replaceWith(slideEl(deck.slides[idx], 0.2, false)); }
            });
            el.classList.add('main-stage'); canvas.appendChild(el);
          }
          App.onResize = drawCanvas;
          const sw = main.querySelector('.swatches');
          THEMES.forEach(([bg, fg]) => {
            const b = document.createElement('button'); b.className = 'swatch'; b.style.background = bg; b.style.borderColor = fg; b.title = '테마 적용';
            b.onclick = () => { const s = deck.slides[idx]; s.bg = bg; s.fg = fg; col.touch(deck); drawThumbs(); drawCanvas(); };
            sw.appendChild(b);
          });
          const act = {
            add: () => { deck.slides.splice(idx + 1, 0, newSlide('content', deck.slides[idx])); idx++; },
            addt: () => { deck.slides.splice(idx + 1, 0, newSlide('title', deck.slides[idx])); idx++; },
            dup: () => { deck.slides.splice(idx + 1, 0, Object.assign(JSON.parse(JSON.stringify(deck.slides[idx])), { id: App.uid() })); idx++; },
            up: () => { if (idx > 0) { [deck.slides[idx - 1], deck.slides[idx]] = [deck.slides[idx], deck.slides[idx - 1]]; idx--; } },
            down: () => { if (idx < deck.slides.length - 1) { [deck.slides[idx + 1], deck.slides[idx]] = [deck.slides[idx], deck.slides[idx + 1]]; idx++; } },
            del: () => { if (deck.slides.length === 1) return App.toast('마지막 슬라이드는 삭제할 수 없습니다.'); deck.slides.splice(idx, 1); idx = Math.min(idx, deck.slides.length - 1); },
            list: () => { const s = deck.slides[idx]; s.body = s.body.includes('<ul') ? s.body.replace(/<\/?(ul|li)[^>]*>/g, (m) => (m.startsWith('</li') ? '<br>' : '')) : '<ul>' + (s.body.replace(/<[^>]+>/g, '').trim() ? '<li>' + s.body.replace(/<[^>]+>/g, '').trim() + '</li>' : '<li><br></li>') + '</ul>'; },
          };
          main.querySelector('[data-a=img]').onclick = async () => {
            const im = await App.pickImage(); if (!im) return;
            deck.slides[idx].body += `<div><img src="${im.src}" alt=""></div>`;
            col.touch(deck); drawThumbs(); drawCanvas();
          };
          main.querySelectorAll('[data-a]').forEach((b) => {
            const a = b.dataset.a;
            if (act[a]) b.onclick = () => { act[a](); col.touch(deck); App.save('cur.slideidx.' + deck.id, idx); drawThumbs(); drawCanvas(); };
          });
          main.querySelector('[data-a=play]').onclick = () => { col.flush(); present(deck, idx); };
          drawThumbs(); drawCanvas();
        },
      });
    },
  };
  App.creators.slides = () => col.add();
  App.order.push('slides');
})();
