/* 홈: 오늘 요약 */
(function () {
  App.views.home = {
    label: '홈', icon: '🏠',
    mount(root) {
      App.tasks.reload(); App.events.reload();
      const today = App.today(), d = new Date();
      const dow = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
      const tasks = App.tasks.all().filter((t) => !t.done && t.due && t.due <= today);
      const evs = App.events.all().filter((e) => e.date === today).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      const recent = [['docs', '📝', 'docs', '문서'], ['sheets', '📊', 'sheet', '시트'], ['decks', '🎞️', 'slides', '프레젠테이션'], ['memos', '🗒️', 'memo', '메모']]
        .flatMap(([key, icon, view, kind]) => App.load(key, []).map((it) => ({ it, icon, view, kind, key })))
        .sort((a, b) => b.it.updated - a.it.updated).slice(0, 6);
      const hour = d.getHours();
      root.innerHTML = `<div class="page-wrap"><h2>${hour < 12 ? '좋은 아침이에요' : hour < 18 ? '안녕하세요' : '좋은 저녁이에요'} 👋</h2>
        <p class="muted">${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${dow}요일</p>
        <div class="cards">
          <section class="card"><h3>오늘 일정</h3>${evs.length ? '<ul>' + evs.map((e) => `<li><span class="dot" style="background:${e.color}"></span>${e.time ? `<b>${e.time}</b> ` : ''}${App.esc(e.title)}</li>`).join('') + '</ul>' : '<p class="empty">일정이 없습니다</p>'}<a href="#calendar">캘린더 열기 →</a></section>
          <section class="card"><h3>오늘까지 마감할 일</h3>${tasks.length ? '<ul>' + tasks.map((t) => `<li>${App.esc(t.text)} <small class="${t.due < today ? 'over' : ''}">${t.due < today ? '지남 ' : ''}${t.due}</small></li>`).join('') + '</ul>' : '<p class="empty">마감이 임박한 할 일이 없습니다 🎉</p>'}<a href="#tasks">할 일 열기 →</a></section>
          <section class="card wide"><h3>최근 작업</h3>${recent.length ? '<ul class="recent">' + recent.map((r) => `<li><a href="#${r.view}" data-key="${r.key}" data-id="${r.it.id}">${r.icon} ${App.esc(r.it.title || '제목 없음')}</a> <small>${r.kind} · ${new Date(r.it.updated).toLocaleDateString('ko-KR')}</small></li>`).join('') + '</ul>' : '<p class="empty">아직 작업이 없습니다. 왼쪽 메뉴에서 시작해 보세요.</p>'}</section>
        </div></div>`;
      root.querySelectorAll('.recent a').forEach((a) => (a.onclick = () => { App.save('cur.' + a.dataset.key, a.dataset.id); }));
    },
  };
  App.order.unshift('home');
})();
