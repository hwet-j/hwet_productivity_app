/* 캘린더 (일정 + 마감일이 있는 할 일 표시) */
(function () {
  const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];
  let events = [];
  const persist = () => App.save('events', events);
  App.events = { reload: () => (events = App.load('events', [])), all: () => events };
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];

  App.views.calendar = {
    label: '캘린더', icon: 'calendar',
    mount(root) {
      events = App.load('events', []); App.tasks.reload();
      const now = new Date();
      let y = now.getFullYear(), m = now.getMonth(), selected = App.today();
      root.innerHTML = `
        <div class="cal-wrap"><div class="cal-main">
          <div class="head"><button class="btn ghost" data-n="-1" aria-label="이전 달">${App.icon('chevl', 16)}</button><h2 class="cal-title"></h2><button class="btn ghost" data-n="1" aria-label="다음 달">${App.icon('chevr', 16)}</button>
            <button class="btn" data-n="0">오늘</button></div>
          <div class="cal-grid"></div></div>
          <aside class="cal-side"><h3 class="side-title"></h3><ul class="day-list"></ul>
            <form class="ev-add"><input name="title" placeholder="일정 제목을 입력하세요" required autocomplete="off">
              <div class="row"><input type="time" name="time"><select name="color">${COLORS.map((c, i) => `<option value="${c}" style="color:${c}">● 색상 ${i + 1}</option>`).join('')}</select></div>
              <button class="btn primary" style="justify-content:center">일정 추가</button></form></aside></div>`;
      const grid = root.querySelector('.cal-grid'), title = root.querySelector('.cal-title');
      const sideTitle = root.querySelector('.side-title'), dayList = root.querySelector('.day-list');

      function items(date) {
        const ev = events.filter((e) => e.date === date).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
        const tk = App.tasks.all().filter((t) => t.due === date);
        return { ev, tk };
      }
      function render() {
        title.textContent = `${y}년 ${m + 1}월`;
        grid.innerHTML = DOW.map((d, i) => `<div class="dow${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}">${d}</div>`).join('');
        const first = new Date(y, m, 1), start = new Date(y, m, 1 - first.getDay()), today = App.today();
        for (let i = 0; i < 42; i++) {
          const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), iso = App.iso(d);
          const { ev, tk } = items(iso);
          const cell = document.createElement('div');
          cell.className = 'day' + (d.getMonth() !== m ? ' other' : '') + (iso === today ? ' today' : '') + (iso === selected ? ' selected' : '');
          const chips = [...ev.map((e) => `<div class="chip" style="background:${e.color}">${e.time ? e.time + ' ' : ''}${App.esc(e.title)}</div>`),
            ...tk.map((t) => `<div class="chip task${t.done ? ' done' : ''}">${App.esc(t.text)}</div>`)];
          cell.innerHTML = `<div class="dn">${d.getDate()}</div>${chips.slice(0, 3).join('')}${chips.length > 3 ? `<div class="more">+${chips.length - 3}개 더</div>` : ''}`;
          cell.onclick = () => { selected = iso; if (d.getMonth() !== m) { y = d.getFullYear(); m = d.getMonth(); } render(); };
          grid.appendChild(cell);
        }
        renderDay();
      }
      function renderDay() {
        const d = new Date(selected + 'T00:00:00');
        sideTitle.textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`;
        const { ev, tk } = items(selected);
        dayList.innerHTML = ev.length + tk.length ? '' : '<li class="empty">등록된 일정이 없습니다.</li>';
        ev.forEach((e) => {
          const li = document.createElement('li');
          li.innerHTML = `<span class="dot" style="background:${e.color}"></span><span class="grow">${e.time ? `<b>${e.time}</b> ` : ''}${App.esc(e.title)}</span><button class="lp-del">${App.icon('x', 15)}</button>`;
          li.querySelector('button').onclick = () => { events = events.filter((x) => x !== e); persist(); render(); };
          dayList.appendChild(li);
        });
        tk.forEach((t) => {
          const li = document.createElement('li');
          li.innerHTML = `<input type="checkbox" ${t.done ? 'checked' : ''}><span class="grow${t.done ? ' done-text' : ''}">${App.esc(t.text)} <small>(할 일)</small></span>`;
          li.querySelector('input').onchange = () => { App.tasks.toggle(t.id); render(); };
          dayList.appendChild(li);
        });
      }
      root.querySelector('.head').onclick = (e) => {
        const nb = e.target.closest('[data-n]'); if (!nb) return; const n = nb.dataset.n;
        if (n === '0') { const t = new Date(); y = t.getFullYear(); m = t.getMonth(); selected = App.today(); }
        else { m += +n; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } }
        render();
      };
      const form = root.querySelector('.ev-add');
      form.onsubmit = (e) => {
        e.preventDefault(); const f = new FormData(form);
        events.push({ id: App.uid(), date: selected, title: f.get('title').trim(), time: f.get('time'), color: f.get('color') });
        persist(); form.title.value = ''; render();
      };
      render();
    },
  };
  App.order.push('calendar');
})();
