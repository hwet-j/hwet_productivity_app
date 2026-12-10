/* UI 기반: 아이콘, 대화상자, 명령 팔레트(Ctrl/⌘+K) */
(function () {
  App.name = 'Folio';
  App.creators = {};
  // 화면 설정(패널 접힘 등)은 동기 저장되는 localStorage에 보관 (새로고침 직전에도 유실되지 않음)
  App.pref = {
    get: (k, d) => { try { const v = localStorage.getItem('office-ui:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem('office-ui:' + k, JSON.stringify(v)); } catch (e) { /* 무시 */ } },
  };
  App.sidebarToggle = null; // 현재 화면의 보조 패널 토글 (화면이 등록)
  App.focusMode = (on) => {
    const b = document.body; const v = on === undefined ? !b.classList.contains('focus') : on;
    b.classList.toggle('focus', v); App.toast(v ? '집중 모드: Ctrl+Shift+\\ 로 해제합니다.' : '집중 모드를 해제했습니다.');
  };

  /* 라인 아이콘 (24px 격자, stroke 기반) */
  const P = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>',
    doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h6"/>',
    sheet: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
    slides: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>',
    tasks: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>',
    memo: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    install: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 7.5v5m-2.5-2.5L12 12.5l2.5-2.5M8 20h8"/>',
    download: '<path d="M12 4v11m-5-5 5 5 5-5"/><path d="M5 20h14"/>',
    upload: '<path d="M12 16V5m-5 5 5-5 5 5"/><path d="M5 20h14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
    archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11h14V8M10 12h4"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m21 16-5-5-8 8"/>',
    play: '<path d="M7 4.5v15L19.5 12z"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
    restore: '<path d="M4 12a8 8 0 1 0 3-6.2"/><path d="M4 4v5h5"/>',
    quote: '<path d="M7 8h4v4H7zM13 8h4v4h-4z"/><path d="M7 12c0 2-1 3-2 3M13 12c0 2-1 3-2 3"/>',
    code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
    olist: '<path d="M10 6h10M10 12h10M10 18h10M4 5l1.5-1v4M4 12h2l-2 3h2"/>',
    check: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>',
    heading: '<path d="M6 4v16M18 4v16M6 12h12"/>',
    bold: '<path d="M7 4h6a4 4 0 0 1 0 8H7zM7 12h7a4 4 0 0 1 0 8H7z"/>',
    italic: '<path d="M14 4h-4M14 20h-4M15 4 9 20"/>',
    strike: '<path d="M4 12h16M16 6.5C15.5 5 14 4 12 4c-2.5 0-4 1.3-4 3 0 1.3 1 2.2 2.5 2.7M8 17.5C8.7 19 10.2 20 12.2 20c2.5 0 4-1.3 4-3 0-1-.6-1.7-1.5-2.2"/>',
    chart: '<path d="M4 20V4"/><path d="M4 20h16"/><rect x="7.5" y="11" width="3" height="6" rx=".6"/><rect x="12.5" y="7" width="3" height="10" rx=".6"/><rect x="17.5" y="13" width="2" height="4" rx=".6"/>',
    filter: '<path d="M3 5h18l-7 8.5V20l-4-2v-4.5z"/>',
    merge: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M8 12h8M10 10l-2 2 2 2M14 10l2 2-2 2"/>',
    freeze: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16" stroke-width="2.4"/>',
    table: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M9 5v14"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    chevl: '<path d="m15 5-7 7 7 7"/>',
    chevr: '<path d="m9 5 7 7-7 7"/>',
    sigma: '<path d="M18 5H6l7 7-7 7h12"/>',
    print: '<path d="M7 9V3h10v6M7 17H4v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6h-3"/><rect x="7" y="14" width="10" height="7" rx="1"/>',
    sort: '<path d="M7 4v16m-3-3 3 3 3-3M17 20V4m-3 3 3-3 3 3"/>',
    command: '<path d="M9 9V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z"/>',
    alignl: '<path d="M4 6h16M4 12h10M4 18h14"/>',
    alignc: '<path d="M4 6h16M7 12h10M5 18h14"/>',
    alignr: '<path d="M4 6h16M10 12h10M6 18h14"/>',
    indent: '<path d="M4 6h16M11 12h9M4 18h16M4 9l3 3-3 3"/>',
    outdent: '<path d="M4 6h16M11 12h9M4 18h16M7 9l-3 3 3 3"/>',
    minus: '<path d="M4 12h16"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.8 1.2-1.6-.4-1 .1-2.4 1.5-2.4H17a4 4 0 0 0 4-4c0-5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
    rowplus: '<rect x="3" y="4" width="18" height="7" rx="1.5"/><path d="M12 15v6M9 18h6"/>',
    sidebar: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>',
    focus: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    folderplus: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10.5v5M9.5 13h5"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
    sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  };
  App.icon = (n, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;

  /* ---- 대화상자 (브라우저 기본 confirm/prompt 대체) ---- */
  function overlay(inner, onKey) {
    const back = document.createElement('div'); back.className = 'overlay';
    back.innerHTML = inner; document.body.appendChild(back);
    requestAnimationFrame(() => back.classList.add('in'));
    const close = () => { back.classList.remove('in'); document.removeEventListener('keydown', key, true); setTimeout(() => back.remove(), 140); };
    const key = (e) => { const all = document.querySelectorAll('.overlay'); if (all[all.length - 1] !== back) return; onKey(e, close); };
    document.addEventListener('keydown', key, true);
    return { back, close };
  }
  App.overlay = overlay;
  App.confirm = (msg, { ok = '확인', danger = false, title = '' } = {}) => new Promise((res) => {
    const { back, close } = overlay(`<div class="dlg" role="dialog" aria-modal="true">${title ? `<h3>${App.esc(title)}</h3>` : ''}<p>${App.esc(msg)}</p><div class="dlg-actions"><button class="btn" data-r="0">취소</button><button class="btn ${danger ? 'danger-fill' : 'primary'}" data-r="1">${App.esc(ok)}</button></div></div>`,
      (e, close) => { if (e.key === 'Escape') { e.stopPropagation(); close(); res(false); } else if (e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); close(); res(true); } });
    back.onclick = (e) => { const b = e.target.closest('[data-r]'); if (b) { close(); res(b.dataset.r === '1'); } else if (e.target === back) { close(); res(false); } };
    back.querySelector('[data-r="1"]').focus();
  });
  App.prompt = (msg, def = '', { placeholder = '', ok = '확인' } = {}) => new Promise((res) => {
    const { back, close } = overlay(`<div class="dlg" role="dialog" aria-modal="true"><p>${App.esc(msg)}</p><input class="dlg-in" placeholder="${App.esc(placeholder)}"><div class="dlg-actions"><button class="btn" data-r="0">취소</button><button class="btn primary" data-r="1">${App.esc(ok)}</button></div></div>`,
      (e, close) => { if (e.key === 'Escape') { e.stopPropagation(); close(); res(null); } else if (e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); const v = back.querySelector('input').value; close(); res(v); } });
    const inp = back.querySelector('input'); inp.value = def; inp.focus(); inp.select();
    back.onclick = (e) => { const b = e.target.closest('[data-r]'); if (b) { const v = inp.value; close(); res(b.dataset.r === '1' ? v : null); } else if (e.target === back) { close(); res(null); } };
  });

  /* ---- 명령 팔레트 ---- */
  const SRC = [['docs', 'docs', 'doc', '문서'], ['sheets', 'sheet', 'sheet', '시트'], ['decks', 'slides', 'slides', '슬라이드'], ['memos', 'memo', 'memo', '메모']];
  function commands() {
    const c = [];
    App.order.forEach((id) => c.push({ label: `${App.views[id].label} 열기`, hint: '이동', icon: App.views[id].icon, run: () => App.go(id), hay: App.views[id].label + ' ' + id }));
    [['docs', '새 문서', 'doc'], ['sheet', '새 시트', 'sheet'], ['slides', '새 슬라이드 덱', 'slides'], ['memo', '새 메모', 'memo']].forEach(([v, l, ic]) => {
      if (App.creators[v]) c.push({ label: l, hint: '만들기', icon: 'plus', run: () => { const it = App.creators[v](); App.save('cur.' + { docs: 'docs', sheet: 'sheets', slides: 'decks', memo: 'memo' }[v], it.id); App.go(v); }, hay: l + ' new' });
    });
    c.push({ label: '할 일 추가하기', hint: '만들기', icon: 'tasks', run: () => { App.go('tasks'); setTimeout(() => { const i = document.querySelector('input[name=text]'); i && i.focus(); }, 60); }, hay: '할 일 추가 task' });
    c.push({ label: '집중 모드 전환 (모든 패널 숨김)', hint: '보기', icon: 'focus', run: () => App.focusMode(), hay: '집중 모드 패널 숨김 focus' });
    c.push({ label: '목록 패널 열기/닫기', hint: '보기', icon: 'sidebar', run: () => App.sidebarToggle && App.sidebarToggle(), hay: '사이드바 목록 패널 접기 펴기' });
    c.push({ label: '테마 전환 (라이트/다크)', hint: '설정', icon: 'moon', run: () => document.getElementById('btn-theme').click(), hay: '테마 다크 라이트 dark' });
    c.push({ label: '데이터 백업 내보내기', hint: '설정', icon: 'download', run: () => document.getElementById('btn-export').click(), hay: '백업 내보내기 export' });
    c.push({ label: '백업 파일 복원', hint: '설정', icon: 'upload', run: () => document.getElementById('btn-import').click(), hay: '복원 가져오기 import' });
    return c;
  }
  function entries() {
    App.flushAll();
    const out = [];
    SRC.forEach(([key, view, icon, kind]) => App.load(key, []).filter((i) => !i.trashed).forEach((it) => out.push({ label: it.title || '제목 없음', hint: kind + (it.folder && App.folders && App.folders.exists(it.folder) ? ' · ' + App.folders.path(it.folder).join(' / ') : ''), icon, upd: it.updated || 0, hay: (it.title || '') + ' ' + (view === 'memo' ? (it.text || '') + ' ' + (it.tags || []).join(' ') : ''), run: () => { App.save('cur.' + (key === 'memos' ? 'memo' : key), it.id); App.go(view); } })));
    App.load('tasks', []).forEach((t) => out.push({ label: t.text, hint: t.done ? '할 일 · 완료' : '할 일', icon: 'tasks', upd: 0, hay: t.text, run: () => App.go('tasks') }));
    App.load('events', []).forEach((e) => out.push({ label: e.title, hint: `일정 · ${e.date}`, icon: 'calendar', upd: 0, hay: e.title + ' ' + e.date, run: () => App.go('calendar') }));
    return out;
  }
  let palOpen = false;
  App.palette = () => {
    if (palOpen) return; palOpen = true;
    const cmds = commands(), items = entries();
    let active = 0, shown = [];
    const { back, close } = overlay(`<div class="palette" role="dialog" aria-modal="true"><div class="pal-in">${App.icon('search', 18)}<input placeholder="문서, 메모, 할 일 검색 또는 명령 입력…" spellcheck="false"><kbd>Esc</kbd></div><div class="pal-list"></div><div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> 이동</span><span><kbd>Enter</kbd> 실행</span></div></div>`,
      (e, close) => {
        if (e.key === 'Escape') { e.stopPropagation(); finish(); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(shown.length - 1, active + 1); draw(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); draw(); }
        else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); run(shown[active]); }
      });
    const input = back.querySelector('input'), list = back.querySelector('.pal-list');
    const finish = () => { palOpen = false; close(); };
    const run = (it) => { if (!it) return; finish(); setTimeout(it.run, 30); };
    function search() {
      const q = input.value.trim().toLowerCase();
      if (!q) return [...cmds.slice(0, 9), ...items.filter((i) => i.upd).sort((a, b) => b.upd - a.upd).slice(0, 6)];
      const score = (x) => { const l = x.label.toLowerCase(), h = (x.hay || l).toLowerCase(); return l.startsWith(q) ? 0 : l.includes(q) ? 1 : h.includes(q) ? 2 : 9; };
      return [...cmds.map((x) => ({ x, s: score(x) })), ...items.map((x) => ({ x, s: score(x) + 0.5 }))].filter((r) => r.s < 9).sort((a, b) => a.s - b.s).slice(0, 30).map((r) => r.x);
    }
    function draw() {
      list.innerHTML = shown.length ? '' : '<div class="pal-empty">일치하는 항목이 없습니다</div>';
      let last = '';
      shown.forEach((it, i) => {
        const grp = cmds.includes(it) ? '명령' : '항목';
        if (grp !== last) { last = grp; list.insertAdjacentHTML('beforeend', `<div class="pal-grp">${grp}</div>`); }
        const r = document.createElement('div'); r.className = 'pal-row' + (i === active ? ' on' : '');
        r.innerHTML = `${App.icon(it.icon, 17)}<span class="pal-l">${App.esc(it.label)}</span><span class="pal-h">${App.esc(it.hint)}</span>`;
        r.onmouseenter = () => { active = i; list.querySelectorAll('.pal-row').forEach((x, j) => x.classList.toggle('on', j === i)); };
        r.onclick = () => run(it); list.appendChild(r);
      });
      const on = list.querySelector('.pal-row.on'); if (on) on.scrollIntoView({ block: 'nearest' });
    }
    input.oninput = () => { active = 0; shown = search(); draw(); };
    back.addEventListener('mousedown', (e) => { if (e.target === back) finish(); });
    shown = search(); draw(); input.focus();
  };
  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); App.palette(); }
    else if (mod && (e.key === '\\' || e.code === 'Backslash')) { e.preventDefault(); if (e.shiftKey) App.focusMode(); else if (App.sidebarToggle) App.sidebarToggle(); }
  });
  const fe = document.createElement('button');
  fe.className = 'btn focus-exit'; fe.innerHTML = App.icon('sidebar', 16) + '패널 보기'; fe.title = '집중 모드 해제 (Ctrl+Shift+\\)';
  fe.onclick = () => App.focusMode(false); document.body.appendChild(fe);
})();
