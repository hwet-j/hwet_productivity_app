/* 홈: 빠른 기록, 새로 만들기, 오늘 요약, 최근 작업 */
(function () {
  const KINDS = [['docs', 'doc', 'docs', '문서'], ['sheets', 'sheet', 'sheet', '시트'], ['decks', 'slides', 'slides', '슬라이드'], ['memos', 'memo', 'memo', '메모']];
  const rel = (t) => {
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return '방금'; if (m < 60) return `${m}분 전`; if (m < 1440) return `${Math.round(m / 60)}시간 전`;
    return new Date(t).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
  };
  App.views.home = {
    label: '홈', icon: 'home',
    mount(root) {
      App.tasks.reload(); App.events.reload();
      const today = App.today(), d = new Date(), hour = d.getHours();
      const tasks = App.tasks.all().filter((t) => !t.done && t.due && t.due <= today).sort((a, b) => (a.due > b.due ? 1 : -1));
      const evs = App.events.all().filter((e) => e.date === today).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      const recent = KINDS.flatMap(([key, icon, view, kind]) => App.load(key, []).filter((i) => !i.trashed).map((it) => ({ it, icon, view, kind, key })))
        .sort((a, b) => (b.it.updated || 0) - (a.it.updated || 0)).slice(0, 6);
      const greet = hour < 5 ? '늦은 시간입니다' : hour < 12 ? '좋은 아침입니다' : hour < 18 ? '좋은 오후입니다' : '좋은 저녁입니다';
      const date = d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
      const tile = (v, ic, t, s) => `<button class="tile" data-new="${v}"><span class="ti">${App.icon(ic, 19)}</span><span><b>${t}</b><small>${s}</small></span></button>`;
      root.innerHTML = `<div class="home">
        <header class="hero"><div><p class="eyebrow">${date}</p><h1>${greet}.</h1></div>
          <button class="cmd-trigger" data-a="pal">${App.icon('search', 16)}<span>검색 또는 명령</span><kbd>${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd></button></header>
        <form class="quick"><span class="muted">${App.icon('sparkle', 18)}</span>
          <input name="q" placeholder="떠오른 생각이나 해야 할 일을 바로 기록하세요" autocomplete="off">
          <span class="seg"><button type="button" data-t="memo" class="on">메모</button><button type="button" data-t="task">할 일</button></span>
          <button class="btn primary">추가</button></form>
        <section class="tiles">
          ${tile('docs', 'doc', '새 문서', '글과 보고서')}${tile('sheet', 'sheet', '새 시트', '표와 계산')}${tile('slides', 'slides', '새 슬라이드', '발표 자료')}${tile('memo', 'memo', '새 메모', '빠른 기록')}
        </section>
        <div class="cards">
          <section class="card"><h3>${App.icon('calendar', 16)}오늘 일정</h3>${evs.length ? '<ul>' + evs.map((e) => `<li><span class="dot" style="background:${e.color}"></span>${e.time ? `<b>${e.time}</b>` : ''}<span>${App.esc(e.title)}</span></li>`).join('') + '</ul>' : '<p class="none">예정된 일정이 없습니다.</p>'}<a class="go" href="#calendar">캘린더 열기 ${App.icon('chevr', 14)}</a></section>
          <section class="card"><h3>${App.icon('tasks', 16)}마감이 임박한 할 일</h3>${tasks.length ? '<ul>' + tasks.slice(0, 5).map((t) => `<li><span>${App.esc(t.text)}</span><small class="${t.due < today ? 'over' : ''}" style="margin-left:auto">${t.due < today ? '기한 경과 · ' : ''}${t.due.slice(5).replace('-', '/')}</small></li>`).join('') + '</ul>' : '<p class="none">오늘까지 마감할 일이 없습니다.</p>'}<a class="go" href="#tasks">할 일 열기 ${App.icon('chevr', 14)}</a></section>
          <section class="card wide"><h3>${App.icon('restore', 16)}최근 작업</h3>${recent.length ? '<ul class="recent">' + recent.map((r) => `<li><a href="#${r.view}" data-key="${r.key}" data-id="${r.it.id}">${App.icon(r.icon, 17)}<span>${App.esc(r.it.title || '제목 없음')}</span></a><small>${r.kind} · ${rel(r.it.updated || 0)}</small></li>`).join('') + '</ul>' : '<p class="none">아직 작업이 없습니다. 위에서 새로 만들어 보세요.</p>'}</section>
        </div></div>`;
      root.querySelectorAll('.recent a').forEach((a) => (a.onclick = () => { App.save('cur.' + (a.dataset.key === 'memos' ? 'memo' : a.dataset.key), a.dataset.id); }));
      root.querySelector('[data-a=pal]').onclick = () => App.palette();
      root.querySelectorAll('[data-new]').forEach((b) => (b.onclick = () => {
        const v = b.dataset.new, it = App.creators[v]();
        App.save('cur.' + { docs: 'docs', sheet: 'sheets', slides: 'decks', memo: 'memo' }[v], it.id); App.go(v);
      }));
      let type = 'memo';
      const form = root.querySelector('.quick'), inp = form.q;
      form.querySelectorAll('.seg button').forEach((b) => (b.onclick = () => { type = b.dataset.t; form.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b)); inp.focus(); }));
      form.onsubmit = (e) => {
        e.preventDefault(); const v = inp.value.trim(); if (!v) return;
        if (type === 'memo') { App.creators.memo(v); App.toast('메모에 저장했습니다.'); }
        else { App.tasks.add(v); App.toast('할 일에 추가했습니다.'); }
        inp.value = ''; App.tasks.reload(); setTimeout(() => App.views.home.mount(root), 0);
      };
    },
  };
  App.order.unshift('home');
})();
