/* 메모 */
(function () {
  const COLORS = ['#fef9c3', '#dcfce7', '#dbeafe', '#fce7f3', '#f3f4f6'];
  const col = App.collection('memos', () => ({ title: '새 메모', text: '', color: COLORS[0], pinned: false }));
  // 고정된 메모를 먼저 정렬하기 위해 표시용 정렬 사용
  App.views.memo = {
    label: '메모', icon: '🗒️',
    mount(root) {
      if (!col.items.length) col.add({ title: '첫 메모', text: '가볍게 적어두세요. 색상과 고정(📌)을 지원합니다.' });
      let cur = App.load('cur.memo', null); if (!col.find(cur)) cur = col.items[0].id;
      let q = '';
      root.innerHTML = `<div class="split"><aside><div class="lp-search"><input type="search" placeholder="메모 검색"></div><div class="lp-host"></div></aside><section class="pane-main"></section></div>`;
      const host = root.querySelector('.lp-host'), main = root.querySelector('.pane-main');
      const sorted = () => ({ get items() { return [...col.items].sort((a, b) => b.pinned - a.pinned); } });
      const list = App.listPane(host, sorted(), {
        icon: '', getCur: () => cur, query: () => q, search: (m) => m.title + ' ' + m.text,
        onSelect: (m) => show(m.id), onNew: () => show(col.add().id),
        onDelete: (m) => { col.remove(m.id); if (!col.items.length) col.add(); show(cur === m.id ? col.items[0].id : cur); },
      });
      // 목록 아이콘에 색/고정 표시
      const decorate = () => host.querySelectorAll('.lp-item').forEach((el, i) => {
        const m = sorted().items.filter((x) => !q || (x.title + ' ' + x.text).toLowerCase().includes(q.toLowerCase()))[i];
        if (m) el.querySelector('.lp-icon').innerHTML = `<span class="dot" style="background:${m.color}"></span>${m.pinned ? '📌' : ''}`;
      });
      root.querySelector('.lp-search input').oninput = (e) => { q = e.target.value; list.render(); decorate(); };
      function show(id) {
        cur = id; App.save('cur.memo', id); const m = col.find(id);
        main.innerHTML = `
          <div class="head"><input class="title-input" placeholder="제목"><div class="grow"></div>
            <span class="swatches"></span><button class="btn" data-a="pin"></button></div>
          <textarea class="memo-text" placeholder="내용을 입력하세요"></textarea>
          <div class="statusbar"><span class="cc"></span><span class="grow"></span><span>자동 저장됨</span></div>`;
        const t = main.querySelector('.title-input'), ta = main.querySelector('textarea'), pin = main.querySelector('[data-a=pin]');
        t.value = m.title; ta.value = m.text; ta.style.background = m.color;
        const paintPin = () => (pin.textContent = m.pinned ? '📌 고정됨' : '📌 고정');
        paintPin();
        const cc = main.querySelector('.cc'); const count = () => (cc.textContent = `${ta.value.length} 자`); count();
        t.oninput = () => { m.title = t.value; col.touch(m); list.render(); decorate(); };
        ta.oninput = () => { m.text = ta.value; col.touch(m); count(); };
        pin.onclick = () => { m.pinned = !m.pinned; col.touch(m); paintPin(); list.render(); decorate(); };
        const sw = main.querySelector('.swatches');
        COLORS.forEach((c) => { const b = document.createElement('button'); b.className = 'swatch'; b.style.background = c; b.onclick = () => { m.color = c; ta.style.background = c; col.touch(m); list.render(); decorate(); }; sw.appendChild(b); });
        list.render(); decorate();
      }
      show(cur);
    },
  };
  App.order.push('memo');
})();
