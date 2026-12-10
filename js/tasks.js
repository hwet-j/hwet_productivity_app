/* 할 일 */
(function () {
  let tasks = [];
  const persist = () => App.save('tasks', tasks);
  App.tasks = { all: () => tasks, reload: () => (tasks = App.load('tasks', [])), toggle(id) { const t = tasks.find((x) => x.id === id); if (t) { t.done = !t.done; persist(); } },
    add(text, due = '') { tasks = App.load('tasks', []); tasks.push({ id: App.uid(), text, due, pri: 0, done: false }); persist(); } };
  const PRI = ['보통', '중요', '긴급'];

  App.views.tasks = {
    label: '할 일', icon: 'tasks',
    mount(root) {
      tasks = App.load('tasks', []);
      let filter = 'active';
      root.innerHTML = `
        <div class="page-wrap"><h1 class="page-title">할 일</h1><p class="page-sub">마감일과 우선순위로 정리하세요. 항목을 더블클릭하면 수정할 수 있습니다.</p>
          <form class="task-add"><input name="text" placeholder="새 할 일을 입력하고 Enter" autocomplete="off" required>
            <input type="date" name="due" title="마감일"><select name="pri">${PRI.map((p, i) => `<option value="${i}">${p}</option>`).join('')}</select>
            <button class="btn primary">추가</button></form>
          <div class="chips"><button data-f="active">진행 중</button><button data-f="done">완료</button><button data-f="all">전체</button><span class="grow"></span><button data-f="clear" class="danger">완료 항목 정리</button></div>
          <ul class="task-list"></ul></div>`;
      const ul = root.querySelector('.task-list'), form = root.querySelector('form');
      const today = App.today();
      function render() {
        root.querySelectorAll('.chips [data-f]').forEach((b) => b.classList.toggle('on', b.dataset.f === filter));
        const list = tasks.filter((t) => filter === 'all' || (filter === 'done') === t.done)
          .sort((a, b) => (a.done - b.done) || ((a.due || '9999') > (b.due || '9999') ? 1 : -1) || b.pri - a.pri);
        ul.innerHTML = list.length ? '' : '<li class="empty">해당하는 할 일이 없습니다.</li>';
        list.forEach((t) => {
          const li = document.createElement('li');
          li.className = 'task' + (t.done ? ' done' : '');
          const over = t.due && !t.done && t.due < today;
          li.innerHTML = `<input type="checkbox" ${t.done ? 'checked' : ''}><span class="t-text">${App.esc(t.text)}</span>
            ${t.pri ? `<span class="badge p${t.pri}">${PRI[t.pri]}</span>` : ''}
            ${t.due ? `<span class="due${over ? ' over' : ''}">${t.due}${t.due === today ? ' (오늘)' : over ? ' (지남)' : ''}</span>` : ''}
            <button class="lp-del" title="삭제">${App.icon('x', 15)}</button>`;
          li.querySelector('input').onchange = () => { t.done = !t.done; persist(); render(); };
          li.querySelector('.lp-del').onclick = () => { tasks = tasks.filter((x) => x !== t); persist(); render(); };
          li.querySelector('.t-text').ondblclick = async () => { const n = await App.prompt('할 일 수정', t.text); if (n && n.trim()) { t.text = n.trim(); persist(); render(); } };
          ul.appendChild(li);
        });
      }
      form.onsubmit = (e) => {
        e.preventDefault();
        const f = new FormData(form);
        tasks.push({ id: App.uid(), text: f.get('text').trim(), due: f.get('due'), pri: +f.get('pri'), done: false });
        persist(); form.text.value = ''; render(); form.text.focus();
      };
      root.querySelector('.chips').onclick = async (e) => {
        const f = e.target.dataset.f; if (!f) return;
        if (f === 'clear') { if (tasks.some((t) => t.done) && await App.confirm('완료된 항목을 모두 삭제합니다.', { title: '완료 항목 정리', ok: '삭제', danger: true })) { tasks = tasks.filter((t) => !t.done); persist(); } }
        else filter = f;
        render();
      };
      render();
    },
  };
  App.order.push('tasks');
})();
