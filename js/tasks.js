/* 할 일: 목록(프로젝트) · 하위 항목 · 반복 · 태그 · 보드 보기 */
(function () {
  let tasks = [], lists = [], keptOpen = null;
  const persist = () => App.save('tasks', tasks);
  const saveLists = () => App.save('tasklists', lists);
  const load = () => { tasks = App.load('tasks', []); lists = App.load('tasklists', []); return tasks; };
  const PRI = ['보통', '중요', '긴급'];
  const REPEAT = { '': '반복 안 함', daily: '매일', weekday: '평일마다', weekly: '매주', monthly: '매월', yearly: '매년' };
  const STATUS = [['todo', '할 일'], ['doing', '진행 중'], ['done', '완료']];

  /* 반복 날짜: base에서 n번째 뒤 날짜 (월/년 반복은 말일을 넘기지 않음) */
  const toDate = (s) => new Date(s + 'T00:00:00');
  App.addPeriod = (iso, rule, n = 1) => {
    const d = toDate(iso);
    if (rule === 'daily') d.setDate(d.getDate() + n);
    else if (rule === 'weekly') d.setDate(d.getDate() + 7 * n);
    else if (rule === 'weekday') { for (let i = 0; i < n; i++) do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6); }
    else if (rule === 'monthly' || rule === 'yearly') {
      const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + (rule === 'monthly' ? n : 12 * n));
      d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    }
    return App.iso(d);
  };
  App.REPEAT = REPEAT;

  function setDone(t, done) {
    t.done = done; t.doing = false; t.doneAt = done ? Date.now() : 0;
    if (done && t.repeat && !t.spawned) { // 반복 항목은 다음 회차를 새로 만듦
      let due = t.due || App.today(), k = 1; const today = App.today();
      let next = App.addPeriod(due, t.repeat, k); while (next < today && k < 2000) next = App.addPeriod(due, t.repeat, ++k);
      tasks.push(Object.assign(JSON.parse(JSON.stringify(t)), { id: App.uid(), due: next, done: false, doneAt: 0, subs: (t.subs || []).map((s) => ({ text: s.text, done: false })) }));
      t.spawned = true; App.toast(`다음 회차(${next})를 만들었습니다.`);
    }
  }
  App.tasks = {
    all: () => tasks, reload: load,
    toggle(id) { const t = tasks.find((x) => x.id === id); if (t) { setDone(t, !t.done); persist(); } },
    add(text, due = '') { load(); tasks.push({ id: App.uid(), text, due, pri: 0, done: false }); persist(); },
  };

  App.views.tasks = {
    label: '할 일', icon: 'tasks',
    mount(root) {
      load();
      let view = App.pref.get('task.view', 'all'), mode = App.pref.get('task.mode', 'list'), sort = App.pref.get('task.sort', 'due'), q = '', open = App.redrawing ? keptOpen : null, showDone = false;
      root.innerHTML = `
        <div class="tk-wrap"><nav class="tk-side"></nav>
          <div class="tk-main"><div class="tk-inner">
            <div class="tk-head"><h1 class="page-title"></h1><span class="grow"></span><input class="tk-q" type="search" placeholder="검색 (#태그)">
              <select class="tsel tk-sort" title="정렬"><option value="due">마감일순</option><option value="pri">우선순위순</option><option value="new">최근 추가순</option><option value="manual">직접 정렬</option></select>
              <span class="seg"><button type="button" data-m="list">목록</button><button type="button" data-m="board">보드</button></span></div>
            <form class="task-add"><input name="text" placeholder="새 할 일 · #태그 !중요 !!긴급 오늘/내일" autocomplete="off" required>
              <input type="date" name="due" title="마감일"><select name="pri">${PRI.map((p, i) => `<option value="${i}">${p}</option>`).join('')}</select>
              <button class="btn primary">추가</button></form>
            <div class="tk-body"></div></div></div>
          <aside class="tk-detail" hidden></aside></div>`;
      const $ = (s) => root.querySelector(s);
      const side = $('.tk-side'), body = $('.tk-body'), detail = $('.tk-detail'), form = $('.task-add');
      const today = () => App.today();
      const listName = (id) => (lists.find((l) => l.id === id) || {}).name;
      $('.tk-sort').value = sort; $('.tk-sort').onchange = (e) => { sort = e.target.value; App.pref.set('task.sort', sort); render(); };
      $('.tk-q').oninput = (e) => { q = e.target.value.trim().toLowerCase(); render(); };
      root.querySelector('.seg').onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; mode = b.dataset.m; App.pref.set('task.mode', mode); render(); };

      const SMART = [['today', '오늘', 'sun', (t) => !t.done && t.due && t.due <= today()], ['next', '예정 (7일)', 'calendar', (t) => !t.done && t.due && t.due <= App.addPeriod(today(), 'daily', 7)],
        ['all', '전체', 'tasks', (t) => !t.done], ['flag', '중요', 'pin', (t) => !t.done && t.pri > 0], ['done', '완료', 'check', (t) => t.done]];
      const inView = (t) => {
        const s = SMART.find((x) => x[0] === view);
        if (s) return s[3](t);
        if (view.startsWith('#')) return (t.tags || []).includes(view.slice(1));
        return t.list === view;
      };
      const match = (t) => !q || (q.startsWith('#') ? (t.tags || []).some((g) => g.toLowerCase().startsWith(q.slice(1))) : (t.text + ' ' + (t.note || '')).toLowerCase().includes(q));
      const sorter = { due: (a, b) => ((a.due || '9999') > (b.due || '9999') ? 1 : (a.due || '9999') < (b.due || '9999') ? -1 : b.pri - a.pri), pri: (a, b) => b.pri - a.pri, new: (a, b) => tasks.indexOf(b) - tasks.indexOf(a), manual: (a, b) => tasks.indexOf(a) - tasks.indexOf(b) };

      function drawSide() {
        side.innerHTML = '';
        const item = (id, label, icon, count, menu) => {
          const b = document.createElement('button'); b.className = 'tk-nav' + (view === id ? ' on' : ''); b.innerHTML = `${App.icon(icon, 16)}<span>${App.esc(label)}</span><small>${count || ''}</small>`;
          b.onclick = () => { view = id; App.pref.set('task.view', view); open = null; render(); };
          if (menu) b.oncontextmenu = (e) => { e.preventDefault(); menu(e); };
          side.appendChild(b); return b;
        };
        SMART.forEach(([id, label, icon, f]) => item(id, label, icon, id === 'done' ? '' : tasks.filter(f).length));
        const h = document.createElement('div'); h.className = 'tk-group'; h.innerHTML = '<span>목록</span><button title="새 목록">＋</button>'; side.appendChild(h);
        h.querySelector('button').onclick = async () => { const n = await App.prompt('새 목록 이름', '', { placeholder: '예: 업무, 집' }); if (n && n.trim()) { const l = { id: App.uid(), name: n.trim() }; lists.push(l); saveLists(); view = l.id; render(); } };
        lists.forEach((l) => {
          const menu = (e) => App.ctxMenu(e.clientX, e.clientY, [
            { label: '이름 바꾸기', icon: 'memo', run: async () => { const n = await App.prompt('목록 이름', l.name); if (n && n.trim()) { l.name = n.trim(); saveLists(); render(); } } },
            { label: '삭제', icon: 'trash', danger: true, run: async () => { if (await App.confirm(`"${l.name}" 목록을 삭제합니다.\n안의 할 일은 삭제하지 않고 목록에서만 뺍니다.`, { ok: '삭제', danger: true })) { lists = lists.filter((x) => x !== l); tasks.forEach((t) => { if (t.list === l.id) t.list = ''; }); saveLists(); persist(); if (view === l.id) view = 'all'; render(); } } },
          ]);
          const b = item(l.id, l.name, 'list', tasks.filter((t) => !t.done && t.list === l.id).length, menu);
          b.ondragover = (e) => { e.preventDefault(); b.classList.add('over'); }; b.ondragleave = () => b.classList.remove('over');
          b.ondrop = (e) => { e.preventDefault(); const t = tasks.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (t) { t.list = l.id; persist(); render(); } };
        });
        const tags = [...new Set(tasks.filter((t) => !t.done).flatMap((t) => t.tags || []))].sort();
        if (tags.length) { const th = document.createElement('div'); th.className = 'tk-group'; th.innerHTML = '<span>태그</span>'; side.appendChild(th); tags.forEach((g) => item('#' + g, g, 'link', tasks.filter((t) => !t.done && (t.tags || []).includes(g)).length)); }
      }

      function card(t, board) {
        const li = document.createElement(board ? 'div' : 'li');
        li.className = 'task' + (t.done ? ' done' : '') + (open === t.id ? ' sel' : ''); li.draggable = true;
        const over = t.due && !t.done && t.due < today(), subs = t.subs || [];
        li.innerHTML = `<input type="checkbox" ${t.done ? 'checked' : ''}><div class="t-main"><span class="t-text">${App.esc(t.text)}</span><div class="t-meta">
          ${t.pri ? `<span class="badge p${t.pri}">${PRI[t.pri]}</span>` : ''}${t.due ? `<span class="due${over ? ' over' : ''}">${t.due}${t.due === today() ? ' (오늘)' : over ? ' (지남)' : ''}</span>` : ''}
          ${t.repeat ? `<span>↻ ${REPEAT[t.repeat]}</span>` : ''}${subs.length ? `<span>☑ ${subs.filter((s) => s.done).length}/${subs.length}</span>` : ''}${t.note ? '<span>메모</span>' : ''}
          ${(t.tags || []).map((g) => `<span class="tag">#${App.esc(g)}</span>`).join('')}${t.list && view !== t.list ? `<span>${App.esc(listName(t.list) || '')}</span>` : ''}</div></div>
          <button class="lp-del" title="삭제">${App.icon('x', 15)}</button>`;
        li.querySelector('input').onclick = (e) => e.stopPropagation();
        li.querySelector('input').onchange = () => { setDone(t, !t.done); persist(); render(); };
        li.querySelector('.lp-del').onclick = (e) => { e.stopPropagation(); remove(t); };
        li.onclick = () => { open = t.id; render(); };
        li.ondragstart = (e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; };
        if (!board) {
          li.ondragover = (e) => { e.preventDefault(); li.classList.add('over'); }; li.ondragleave = () => li.classList.remove('over');
          li.ondrop = (e) => { e.preventDefault(); const s = tasks.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (!s || s === t) return; tasks.splice(tasks.indexOf(s), 1); tasks.splice(tasks.indexOf(t), 0, s); persist(); sort = 'manual'; App.pref.set('task.sort', sort); $('.tk-sort').value = sort; render(); };
        }
        return li;
      }
      function remove(t) { tasks = tasks.filter((x) => x !== t); if (open === t.id) open = null; persist(); render(); }

      function drawBody() {
        body.innerHTML = '';
        if (mode === 'board') {
          const scope = tasks.filter((t) => match(t) && (view === 'done' || SMART.some((x) => x[0] === view) ? (view === 'all' || view === 'done' ? true : inView(Object.assign({}, t, { done: false }))) : inView(t))).sort(sorter[sort]);
          const board = document.createElement('div'); board.className = 'tk-board';
          STATUS.forEach(([key, label]) => {
            const colTasks = scope.filter((t) => (t.done ? 'done' : t.doing ? 'doing' : 'todo') === key).slice(0, key === 'done' ? 30 : 500);
            const c = document.createElement('section'); c.className = 'tk-col'; c.dataset.s = key; c.innerHTML = `<h4>${label} <small>${colTasks.length}</small></h4>`;
            colTasks.forEach((t) => c.appendChild(card(t, true)));
            c.ondragover = (e) => { e.preventDefault(); c.classList.add('over'); }; c.ondragleave = () => c.classList.remove('over');
            c.ondrop = (e) => { e.preventDefault(); const t = tasks.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (!t) return; if (key === 'done') { if (!t.done) setDone(t, true); } else { t.done = false; t.doing = key === 'doing'; } persist(); render(); };
            board.appendChild(c);
          });
          body.appendChild(board); return;
        }
        const list = tasks.filter((t) => inView(t) && match(t)).sort(sorter[sort]);
        const ul = document.createElement('ul'); ul.className = 'task-list';
        list.forEach((t) => ul.appendChild(card(t)));
        if (!list.length) ul.innerHTML = '<li class="empty">해당하는 할 일이 없습니다.</li>';
        body.appendChild(ul);
        // 사용자 목록·태그에서는 완료 항목을 접어서 표시
        if (!SMART.some((x) => x[0] === view)) {
          const done = tasks.filter((t) => t.done && match(t) && (view.startsWith('#') ? (t.tags || []).includes(view.slice(1)) : t.list === view));
          if (done.length) { const b = document.createElement('button'); b.className = 'btn ghost tk-more'; b.textContent = `${showDone ? '▾' : '▸'} 완료 ${done.length}개`; b.onclick = () => { showDone = !showDone; render(); }; body.appendChild(b); if (showDone) { const u = document.createElement('ul'); u.className = 'task-list'; done.forEach((t) => u.appendChild(card(t))); body.appendChild(u); } }
        }
        if (view === 'done' && list.length) { const b = document.createElement('button'); b.className = 'btn tk-more'; b.textContent = '완료 항목 모두 삭제'; b.onclick = async () => { if (await App.confirm('완료된 항목을 모두 삭제합니다.', { title: '완료 항목 정리', ok: '삭제', danger: true })) { tasks = tasks.filter((t) => !t.done); open = null; persist(); render(); } }; body.appendChild(b); }
      }

      function drawDetail() {
        keptOpen = open; const t = tasks.find((x) => x.id === open); detail.hidden = !t; detail.innerHTML = ''; if (!t) return;
        t.subs = t.subs || [];
        detail.innerHTML = `<div class="td-head"><input type="checkbox" class="d-done" ${t.done ? 'checked' : ''}><input class="d-text" value="${App.esc(t.text)}"><button class="tbtn d-x" title="닫기">${App.icon('x', 16)}</button></div>
          <label>마감일<input type="date" class="d-due" value="${t.due || ''}"></label>
          <label>우선순위<select class="d-pri">${PRI.map((p, i) => `<option value="${i}" ${t.pri === i ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
          <label>반복<select class="d-rep">${Object.entries(REPEAT).map(([v, l]) => `<option value="${v}" ${(t.repeat || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label>목록<select class="d-list"><option value="">없음</option>${lists.map((l) => `<option value="${l.id}" ${t.list === l.id ? 'selected' : ''}>${App.esc(l.name)}</option>`).join('')}</select></label>
          <label>태그<input class="d-tags" value="${App.esc((t.tags || []).join(', '))}" placeholder="쉼표로 구분"></label>
          <b class="d-sec">하위 항목</b><ul class="d-subs"></ul><input class="d-sub" placeholder="하위 항목 추가 후 Enter">
          <b class="d-sec">메모</b><textarea class="d-note" rows="5"></textarea>
          <button class="btn d-del">${App.icon('trash', 14)}할 일 삭제</button>`;
        const d = (s) => detail.querySelector(s);
        const upd = () => { persist(); drawSide(); drawBody(); };
        d('.d-note').value = t.note || '';
        d('.d-done').onchange = () => { setDone(t, !t.done); persist(); render(); };
        d('.d-text').onchange = (e) => { t.text = e.target.value.trim() || t.text; upd(); };
        d('.d-due').onchange = (e) => { t.due = e.target.value; t.spawned = false; upd(); };
        d('.d-pri').onchange = (e) => { t.pri = +e.target.value; upd(); };
        d('.d-rep').onchange = (e) => { t.repeat = e.target.value; t.spawned = false; if (t.repeat && !t.due) { t.due = today(); d('.d-due').value = t.due; } upd(); };
        d('.d-list').onchange = (e) => { t.list = e.target.value; upd(); };
        d('.d-tags').onchange = (e) => { t.tags = [...new Set(e.target.value.split(/[,\s]+/).map((s) => s.replace(/^#/, '')).filter(Boolean))]; upd(); };
        d('.d-note').oninput = (e) => { t.note = e.target.value; persist(); };
        d('.d-x').onclick = () => { open = null; render(); };
        d('.d-del').onclick = () => remove(t);
        const subs = d('.d-subs');
        t.subs.forEach((s, i) => {
          const li = document.createElement('li'); li.className = s.done ? 'done' : '';
          li.innerHTML = `<input type="checkbox" ${s.done ? 'checked' : ''}><span class="grow">${App.esc(s.text)}</span><button class="lp-del">${App.icon('x', 14)}</button>`;
          li.querySelector('input').onchange = () => { s.done = !s.done; upd(); drawDetail(); };
          li.querySelector('button').onclick = () => { t.subs.splice(i, 1); upd(); drawDetail(); };
          subs.appendChild(li);
        });
        d('.d-sub').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing && e.target.value.trim()) { t.subs.push({ text: e.target.value.trim(), done: false }); upd(); drawDetail(); detail.querySelector('.d-sub').focus(); } };
      }

      function render() {
        if (!SMART.some((x) => x[0] === view) && !view.startsWith('#') && !lists.some((l) => l.id === view)) view = 'all';
        const s = SMART.find((x) => x[0] === view);
        $('.page-title').textContent = s ? (view === 'all' ? '할 일' : s[1]) : view.startsWith('#') ? view : listName(view);
        root.querySelectorAll('.seg [data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
        $('.tk-inner').classList.toggle('wide', mode === 'board');
        drawSide(); drawBody(); drawDetail();
      }

      form.onsubmit = (e) => {
        e.preventDefault();
        const f = new FormData(form); let text = f.get('text').trim(), due = f.get('due'), pri = +f.get('pri'); const tags = [];
        text = text.replace(/(^|\s)#([^\s#]+)/g, (m, sp, g) => { tags.push(g); return sp; })
          .replace(/(^|\s)(!{1,2})(중요|긴급)?(?=\s|$)/g, (m, sp, b, w) => { pri = w === '긴급' || b.length > 1 ? 2 : 1; return sp; })
          .replace(/(^|\s)(오늘|내일|모레)(?=\s|$)/, (m, sp, w) => { if (!due) due = App.addPeriod(today(), 'daily', { 오늘: 0, 내일: 1, 모레: 2 }[w]); return sp; })
          .replace(/\s+/g, ' ').trim();
        if (!text) return;
        const t = { id: App.uid(), text, due, pri, done: false, tags };
        if (lists.some((l) => l.id === view)) t.list = view;
        if (view.startsWith('#') && !tags.includes(view.slice(1))) tags.push(view.slice(1));
        if (view === 'today' && !due) t.due = today(); if (view === 'flag' && !pri) t.pri = 1;
        if (view === 'done') view = 'all';
        tasks.push(t); persist(); form.text.value = ''; render(); form.text.focus();
      };
      render();
    },
  };
  App.order.push('tasks');
})();
