/* 메모: 마크다운 + 미리보기, #태그 자동 분류, 고정/보관/휴지통, 검색·정렬, 이미지, 내보내기/가져오기 */
(function () {
  const COLORS = ['#fef9c3', '#dcfce7', '#dbeafe', '#fce7f3', '#f3f4f6'];
  const col = App.collection('memos', () => ({ title: '새 메모', text: '', color: COLORS[4], pinned: false, archived: false, trashed: 0, tags: [], assets: {}, created: Date.now(), v: 2 }));
  const TAG_RE = /(^|\s)#([\p{L}\p{N}_/-]+)/gu;
  const stripCode = (t) => t.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const tagsOf = (t) => [...new Set([...stripCode(t).matchAll(TAG_RE)].map((m) => m[2]))];
  const titleOf = (t) => { const l = t.split('\n').find((x) => x.trim()); return l ? l.replace(/^[#>\-*\s\d.\[\]x]+/i, '').trim().slice(0, 80) || '새 메모' : '새 메모'; };
  const snippet = (t) => { const ls = t.split('\n').filter((x) => x.trim()); return ls.slice(1).join(' ').replace(/[#*`>\[\]!_~]/g, '').slice(0, 90); };

  /* ---- 마크다운 렌더러 (HTML 이스케이프 후 변환) ---- */
  function render(text, memo) {
    const E = App.esc;
    const inline = (raw) => {
      const codes = [];
      let s = E(raw).replace(/\u0000/g, '').replace(/`([^`]+)`/g, (m, c) => { codes.push('<code>' + c + '</code>'); return '\u0000' + (codes.length - 1) + '\u0000'; }); // 코드 안은 변환하지 않음
      // 만든 태그(이미지·링크)는 따로 보관해 뒤의 굵게·태그 변환이 주소나 속성을 건드리지 않게 함
      const keep = (html) => { codes.push(html); return '\u0000' + (codes.length - 1) + '\u0000'; };
      const style = (x) => x.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>').replace(/~~([^~]+)~~/g, '<s>$1</s>');
      s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, al, u) => {
        if ((al + u).includes('\u0000')) return m; // 보관해 둔 태그가 속성 안으로 들어가면 따옴표가 깨짐
        const src = u.startsWith('img:') ? (memo.assets[u.slice(4)] || '') : /^(https?:\/\/|data:image\/)/.test(u) ? u : '';
        return src ? keep(`<img alt="${al}" src="${src}">`) : '';
      });
      s = s.replace(/\[\[([^\]]+)\]\]/g, (m, t) => (t.includes('\u0000') ? m : keep(`<a class="wiki" data-t="${t}">${t}</a>`)));
      s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => (!u.includes('\u0000') && /^(https?:\/\/|mailto:)/.test(u) ? keep(`<a href="${u}" target="_blank" rel="noopener">${style(t)}</a>`) : t));
      s = s.replace(/https?:\/\/[^\s<\u0000]+/g, (u) => { const tail = /[*~.,)]*$/.exec(u)[0]; return keep(u.slice(0, u.length - tail.length)) + tail; });
      s = style(s);
      s = s.replace(TAG_RE, '$1<span class="tag">#$2</span>');
      const restore = (x) => x.replace(/\u0000(\d+)\u0000/g, (m, i) => restore(codes[+i]));
      return restore(s);
    };
    const lines = text.replace(/\r/g, '').split('\n'), out = []; let i = 0, stack = [], ck = 0, para = [];
    const flushPara = () => { if (para.length) { out.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = []; } };
    const closeList = () => { while (stack.length) out.push('</li></' + stack.pop() + '>'); };
    const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l || '') && (l || '').includes('-');
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    while (i < lines.length) {
      const l = lines[i]; let m;
      if (/^```/.test(l)) { flushPara(); closeList(); const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; out.push('<pre><code>' + E(buf.join('\n')) + '</code></pre>'); continue; }
      if ((m = /^(\s*)([-*+]|\d+\.)\s+(?:\[( |x|X)\]\s+)?(.*)$/.exec(l))) {
        flushPara();
        const lv = Math.min(Math.floor(m[1].replace(/\t/g, '  ').length / 2), stack.length), tag = /\d/.test(m[2]) ? 'ol' : 'ul';
        while (stack.length > lv + 1) out.push('</li></' + stack.pop() + '>');
        if (stack.length === lv + 1) { out.push('</li>'); if (stack[lv] !== tag) { out.push('</' + stack.pop() + '>'); out.push('<' + tag + '>'); stack.push(tag); } }
        else { out.push('<' + tag + '>'); stack.push(tag); }
        if (m[3] !== undefined) { const on = m[3] !== ' '; out.push(`<li class="mtask${on ? ' done' : ''}"><input type="checkbox" data-i="${ck++}"${on ? ' checked' : ''}> ${inline(m[4])}`); }
        else out.push('<li>' + inline(m[4]));
        i++; continue;
      }
      closeList();
      if (!l.trim()) { flushPara(); i++; continue; }
      if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) { flushPara(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); i++; continue; }
      if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(l)) { flushPara(); out.push('<hr>'); i++; continue; }
      if (/^>/.test(l)) { flushPara(); const buf = []; while (i < lines.length && /^>/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, '')); out.push('<blockquote>' + buf.map(inline).join('<br>') + '</blockquote>'); continue; }
      if (l.includes('|') && isTableSep(lines[i + 1])) {
        flushPara(); const head = cells(l); i += 2; const body = [];
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) body.push(cells(lines[i++]));
        out.push('<table><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>' + body.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>');
        continue;
      }
      para.push(l); i++;
    }
    flushPara(); closeList();
    return out.join('');
  }
  function toggleCheck(text, n) { // n번째 체크박스 토글 (코드블록 제외)
    let fence = false, k = 0;
    return text.split('\n').map((l) => {
      if (/^```/.test(l)) { fence = !fence; return l; }
      if (!fence && /^\s*([-*+]|\d+\.)\s+\[( |x|X)\]/.test(l)) { if (k++ === n) return l.replace(/\[( |x|X)\]/, (m, c) => (c === ' ' ? '[x]' : '[ ]')); }
      return l;
    }).join('\n');
  }

  const fmtDate = (t) => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }); };

  App.views.memo = {
    label: '메모', icon: 'memo',
    mount(root) {
      // 구버전 메모 변환 + 휴지통 30일 자동 비우기
      col.items.forEach((m) => {
        if (m.v === 2) return;
        if (m.title && !/^\s*#/.test(m.text || '')) m.text = '# ' + m.title + '\n\n' + (m.text || '');
        Object.assign(m, { v: 2, archived: !!m.archived, trashed: m.trashed || 0, assets: m.assets || {}, created: m.created || m.updated, tags: tagsOf(m.text || ''), color: m.color || COLORS[4] });
      });
      const old = Date.now() - 30 * 864e5;
      if (col.items.some((m) => m.trashed && m.trashed < old)) { col.items.filter((m) => m.trashed && m.trashed < old).forEach((m) => col.remove(m.id)); }
      col.flush();
      if (!col.items.length) col.add({ text: '# 첫 메모\n\n**마크다운**으로 빠르게 적어보세요 #시작\n\n- [ ] 체크리스트도 됩니다\n- [x] 완료 항목은 미리보기에서 클릭\n\n이미지는 붙여넣기(Ctrl+V)로 넣을 수 있고, `[[메모 제목]]`으로 다른 메모와 연결됩니다.', title: '첫 메모', tags: ['시작'] });

      const st = { view: 'all', tag: null, folder: null, q: '', sort: App.load('memo.sort', 'updated'), mode: App.load('memo.mode', 'split'), cur: App.load('cur.memo', null) };
      root.innerHTML = `
        <div class="memo-app">
          <aside class="memo-nav">
            <button class="btn primary" data-a="new" style="justify-content:center">${App.icon('plus', 16)}새 메모</button>
            <input type="search" class="mq" placeholder="제목, 내용, #태그 검색">
            <div class="mviews"></div><div class="mfolders"><div class="mt-title"><span>폴더</span><button class="mf-add" title="새 폴더" aria-label="새 폴더">${App.icon('folderplus', 15)}</button></div><div class="mf-tree"></div></div><div class="mtags"></div>
            <div class="mnav-foot"><button class="btn" data-a="exp">${App.icon('download', 15)}전체 내보내기 (.md)</button><button class="btn" data-a="imp">${App.icon('upload', 15)}가져오기 (.md, .txt)</button></div>
          </aside>
          <section class="memo-list"><div class="ml-head"><span class="ml-count"></span><select class="msort"><option value="updated">수정일순</option><option value="created">생성일순</option><option value="title">제목순</option></select></div><div class="ml-items"></div></section>
          <section class="memo-edit"></section>
        </div>`;
      const $ = (s) => root.querySelector(s);
      const treeEl = $('.mf-tree'), viewsEl = $('.mviews'), tagsEl = $('.mtags'), listEl = $('.ml-items'), edit = $('.memo-edit'), cnt = $('.ml-count');
      $('.msort').value = st.sort;

      const live = () => col.items.filter((m) => !m.trashed);
      const inView = (m) => {
        if (st.view === 'trash') return !!m.trashed;
        if (m.trashed) return false;
        if (st.view === 'archive') return m.archived;
        if (m.archived) return false;
        return st.view === 'pinned' ? m.pinned : true;
      };
      const folderOf = (m) => (m.folder && App.folders.exists(m.folder) ? m.folder : null);
      const inFolder = (m) => !st.folder || App.folders.subtree(st.folder).includes(folderOf(m));
      const visible = () => {
        const q = st.q.trim().toLowerCase();
        return col.items.filter((m) => inView(m) && inFolder(m) && (!st.tag || (m.tags || []).includes(st.tag)) && (!q || (m.text + ' ' + (m.tags || []).join(' ')).toLowerCase().includes(q.replace(/^#/, ''))))
          .sort((a, b) => (b.pinned - a.pinned) || (st.sort === 'title' ? a.title.localeCompare(b.title, 'ko') : (b[st.sort] || 0) - (a[st.sort] || 0)));
      };
      function renderTree() {
        treeEl.innerHTML = '';
        if (!App.folders.all().length) { treeEl.innerHTML = '<div class="mf-empty">폴더로 메모를 정리해 보세요.</div>'; return; }
        const all = document.createElement('button'); all.className = 'mv' + (!st.folder ? ' on' : ''); all.innerHTML = `<span class="ml">${App.icon('memo', 16)}모든 폴더</span>`;
        all.onclick = () => selectFolder(null); treeEl.appendChild(all);
        App.renderFolderTree(treeEl, {
          key: 'memos', selected: () => st.folder, onSelect: (id) => selectFolder(id),
          countOf: (id) => col.items.filter((m) => !m.trashed && !m.archived && folderOf(m) === id).length,
          onMoveItem: (d, fid) => { const m = col.find(d.id); if (m) moveMemo(m, fid); }, changed: () => { if (st.folder && !App.folders.exists(st.folder)) st.folder = null; renderList(); },
        });
      }
      function selectFolder(id) { st.folder = id; if (st.view === 'trash') st.view = 'all'; renderList(); const v = visible(); if (!v.some((x) => x.id === st.cur)) open(v[0] ? v[0].id : null); }
      function moveMemo(m, fid) { if (fid) m.folder = fid; else delete m.folder; col.touch(m); col.flush(); if (m.id === st.cur) open(m.id); else renderList(); }
      function renderNav() {
        renderTree();
        const n = (f) => col.items.filter(f).length;
        viewsEl.innerHTML = [['all', App.icon('memo', 16) + '전체', n((m) => !m.trashed && !m.archived)], ['pinned', App.icon('pin', 16) + '고정', n((m) => !m.trashed && !m.archived && m.pinned)], ['archive', App.icon('archive', 16) + '보관함', n((m) => !m.trashed && m.archived)], ['trash', App.icon('trash', 16) + '휴지통', n((m) => m.trashed)]]
          .map(([v, l, c]) => `<button class="mv${st.view === v ? ' on' : ''}" data-v="${v}"><span class="ml">${l}</span><span class="n">${c}</span></button>`).join('');
        const counts = {}; live().filter((m) => !m.archived).forEach((m) => (m.tags || []).forEach((t) => (counts[t] = (counts[t] || 0) + 1)));
        const tags = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'));
        tagsEl.innerHTML = tags.length ? '<div class="mt-title">태그</div>' + tags.map(([t, c]) => `<button class="mv tg${st.tag === t ? ' on' : ''}" data-t="${App.esc(t)}"><span class="ml"># ${App.esc(t)}</span><span class="n">${c}</span></button>`).join('') : '';
      }
      App.refreshList = () => renderList(); // 다른 탭에서 다른 메모가 바뀐 경우
      function renderList() {
        const items = visible(); cnt.textContent = `${items.length}개`;
        listEl.innerHTML = items.length ? '' : `<div class="empty">${st.view === 'trash' ? '휴지통이 비어 있습니다.' : '메모가 없습니다.'}</div>`;
        items.forEach((m) => {
          const d = document.createElement('div'); d.className = 'mcard' + (m.id === st.cur ? ' active' : ''); d.style.borderLeftColor = m.color;
          d.innerHTML = `<div class="mc-top"><b>${m.pinned ? App.icon('pin', 13) + ' ' : ''}${App.esc(m.title || '새 메모')}</b><small>${fmtDate(m.updated)}</small></div><div class="mc-snip">${App.esc(snippet(m.text)) || '<i>내용 없음</i>'}</div>${(m.tags || []).length ? '<div class="mc-tags">' + m.tags.slice(0, 4).map((t) => `<span class="tag">#${App.esc(t)}</span>`).join('') + '</div>' : ''}`;
          d.draggable = !m.trashed; d.addEventListener('dragstart', (e) => { App._drag = { t: 'item', key: 'memos', id: m.id }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', m.title); }); d.addEventListener('dragend', () => { App._drag = null; });
          d.onclick = () => open(m.id); listEl.appendChild(d);
        });
        renderNav();
      }
      function open(id) {
        st.cur = id; App.save('cur.memo', id);
        const m = col.find(id); if (!m) { edit.innerHTML = '<div class="empty big">메모를 선택하거나 새로 만드세요.</div>'; return renderList(); }
        const trashed = !!m.trashed;
        edit.innerHTML = `
          <div class="mtool">
            <button data-pane="nav" title="폴더·태그 패널 열기/닫기">${App.icon('sidebar', 18)}</button><button data-pane="list" title="메모 목록 열기/닫기 (Ctrl+\\)">${App.icon('list', 18)}</button><span class="sep"></span>
            ${trashed ? '' : `<button data-f="**" title="굵게 (Ctrl+B)">${App.icon('bold', 16)}</button><button data-f="*" title="기울임 (Ctrl+I)">${App.icon('italic', 16)}</button><button data-f="~~" title="취소선">${App.icon('strike', 16)}</button>
            <button data-p="# " title="제목">${App.icon('heading', 16)}</button><button data-p="- " title="목록">${App.icon('list', 16)}</button><button data-p="1. " title="번호 목록">${App.icon('olist', 16)}</button><button data-p="- [ ] " title="체크리스트">${App.icon('check', 16)}</button><button data-p="> " title="인용">${App.icon('quote', 16)}</button>
            <button data-f="\`" title="코드">${App.icon('code', 16)}</button><button data-a="link" title="링크 (Ctrl+K)">${App.icon('link', 16)}</button><button data-a="img" title="이미지 (붙여넣기도 가능)">${App.icon('image', 16)}</button><button data-a="date" title="오늘 날짜">${App.icon('cal', 16)}</button><button data-a="table" title="표">${App.icon('table', 16)}</button>`}
            <span class="grow"></span>
            <span class="seg"><button data-m="edit">편집</button><button data-m="split">분할</button><button data-m="preview">미리보기</button></span>
          </div>
          <div class="mbar">
            ${trashed ? `<button class="btn" data-a="restore">${App.icon('restore', 15)}복원</button><button class="btn danger" data-a="purge">${App.icon('trash', 15)}영구 삭제</button><span class="muted">30일 후 자동으로 삭제됩니다.</span>`
              : `<span class="swatches"></span><button class="btn" data-a="folder" title="폴더로 이동">${App.icon('folder', 15)}${App.esc(App.folders.path(folderOf(m)).join(' / ') || '폴더 없음')}</button><button class="btn" data-a="pin">${App.icon('pin', 15)}${m.pinned ? '고정 해제' : '고정'}</button><button class="btn" data-a="arch">${App.icon('archive', 15)}${m.archived ? '보관 해제' : '보관'}</button><button class="btn" data-a="md">${App.icon('download', 15)}내보내기 (.md)</button><button class="btn danger" data-a="trash">${App.icon('trash', 15)}삭제</button>`}
          </div>
          <div class="mbody m-${st.mode}"><textarea class="mtext" spellcheck="false" placeholder="여기에 입력하세요. 마크다운과 #태그를 지원합니다." ${trashed ? 'readonly' : ''}></textarea><div class="mprev"></div></div>
          <div class="statusbar"><span class="cc"></span><span class="grow"></span><span>만든 날 ${new Date(m.created).toLocaleDateString('ko-KR')} · 수정 ${new Date(m.updated).toLocaleString('ko-KR')}</span></div>`;
        const ta = edit.querySelector('textarea'), pv = edit.querySelector('.mprev'), body = edit.querySelector('.mbody'), cc = edit.querySelector('.cc');
        ta.value = m.text; ta.style.background = 'var(--panel)';
        edit.querySelectorAll('.seg button').forEach((b) => { b.classList.toggle('on', b.dataset.m === st.mode); b.onclick = () => { st.mode = b.dataset.m; App.save('memo.mode', st.mode); body.className = 'mbody m-' + st.mode; edit.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b)); }; });
        const drawPrev = () => { pv.innerHTML = render(m.text, m); pv.style.borderTopColor = m.color; };
        let timer; const save = () => {
          m.text = ta.value; m.title = titleOf(m.text); m.tags = tagsOf(m.text); col.touch(m);
          cc.textContent = `${m.text.length}자 · ${(m.text.match(/\S+/g) || []).length}단어`;
          clearTimeout(timer); timer = setTimeout(() => { drawPrev(); renderList(); }, 200);
        };
        ta.oninput = save; cc.textContent = `${m.text.length}자 · ${(m.text.match(/\S+/g) || []).length}단어`; drawPrev();
        pv.onclick = async (e) => {
          const c = e.target.closest('input[type=checkbox]');
          if (c) { m.text = toggleCheck(m.text, +c.dataset.i); ta.value = m.text; col.touch(m); drawPrev(); return; }
          const w = e.target.closest('a.wiki');
          if (w) { const t = w.dataset.t.toLowerCase(), f = live().find((x) => x.title.toLowerCase() === t); if (f) { st.view = 'all'; st.tag = null; open(f.id); } else if (await App.confirm(`"${w.dataset.t}" 메모가 아직 없습니다.\n새로 만드시겠습니까?`, { ok: '만들기' })) { const n = col.add({ text: '# ' + w.dataset.t + '\n\n', title: w.dataset.t }); open(n.id); } return; }
          const t = e.target.closest('.tag'); if (t) { st.tag = t.textContent.slice(1); st.view = 'all'; renderList(); }
        };
        // 편집 도우미
        const sel = () => [ta.selectionStart, ta.selectionEnd];
        const put = (s, e, text, cs, ce) => { ta.focus(); ta.setRangeText(text, s, e, 'end'); ta.setSelectionRange(cs ?? s + text.length, ce ?? cs ?? s + text.length); save(); };
        const wrapSel = (f) => { const [s, e] = sel(), t = ta.value.slice(s, e) || '텍스트'; put(s, e, f + t + f, s + f.length, s + f.length + t.length); };
        const prefix = (p) => { let [s, e] = sel(); const a = ta.value.lastIndexOf('\n', s - 1) + 1; const block = ta.value.slice(a, e); const rep = block.split('\n').map((l) => (l.startsWith(p) ? l.slice(p.length) : p + l)).join('\n'); put(a, e, rep, a, a + rep.length); };
        edit.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => wrapSel(b.dataset.f)));
        edit.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => prefix(b.dataset.p)));
        const insertImage = ({ src }) => { const id = 'i' + App.uid(); m.assets[id] = src; const [s, e] = sel(); put(s, e, `\n![이미지](img:${id})\n`); };
        const act = {
          link: async () => { const [s, e] = sel(), t = ta.value.slice(s, e) || '링크'; const u = await App.prompt('링크 주소(URL)', 'https://'); if (u) put(s, e, `[${t}](${u})`); },
          img: () => App.pickImage().then(insertImage),
          date: () => { const [s, e] = sel(); put(s, e, App.today()); },
          table: () => { const [s, e] = sel(); put(s, e, '\n| 제목1 | 제목2 | 제목3 |\n| --- | --- | --- |\n| | | |\n'); },
          folder: async () => { const r = await App.pickFolder(m.folder); if (r !== undefined) moveMemo(m, r); },
          pin: () => { m.pinned = !m.pinned; col.touch(m); open(m.id); },
          arch: () => { m.archived = !m.archived; col.touch(m); App.toast(m.archived ? '보관함으로 이동했습니다.' : '보관함에서 꺼냈습니다.'); next(); },
          trash: () => { m.trashed = Date.now(); col.touch(m); App.toast('휴지통으로 이동했습니다. 30일간 보관됩니다.'); next(); },
          restore: () => { m.trashed = 0; col.touch(m); st.view = 'all'; open(m.id); },
          purge: async () => { if (await App.confirm('이 메모를 영구 삭제합니다.\n되돌릴 수 없습니다.', { title: '영구 삭제', ok: '삭제', danger: true })) { col.remove(m.id); next(); } },
          md: () => App.download((m.title || '메모') + '.md', toMd(m), 'text/markdown'),
        };
        const next = () => { const v = visible().filter((x) => x.id !== m.id); st.cur = v[0] && v[0].id; open(st.cur); };
        edit.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => act[b.dataset.a]()));
        const sw = edit.querySelector('.swatches');
        if (sw) COLORS.forEach((c) => { const b = document.createElement('button'); b.className = 'swatch' + (c === m.color ? ' cur' : ''); b.style.background = c; b.title = '색상'; b.onclick = () => { m.color = c; col.touch(m); open(m.id); }; sw.appendChild(b); });
        ta.addEventListener('keydown', (e) => {
          const mod = e.ctrlKey || e.metaKey;
          if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); wrapSel('**'); }
          else if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); wrapSel('*'); }
          else if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); act.link(); }
          else if (e.key === 'Tab') { // 목록 들여쓰기/내어쓰기
            e.preventDefault(); const [s, en] = sel(), a = ta.value.lastIndexOf('\n', s - 1) + 1, block = ta.value.slice(a, en);
            const rep = block.split('\n').map((l) => (e.shiftKey ? l.replace(/^( {1,2}|\t)/, '') : '  ' + l)).join('\n'); put(a, en, rep, a, a + rep.length);
          } else if (e.key === 'Enter' && !e.shiftKey && !mod) { // 목록 자동 이어쓰기
            const [s, en] = sel(); if (s !== en) return;
            const a = ta.value.lastIndexOf('\n', s - 1) + 1, line = ta.value.slice(a, s), mm = /^(\s*)([-*+]|\d+\.)\s+(\[[ xX]\]\s+)?(.*)$/.exec(line);
            if (!mm) return; e.preventDefault();
            if (!mm[4]) return put(a, s, '', a); // 빈 항목에서 Enter → 목록 종료
            const mark = /\d/.test(mm[2]) ? parseInt(mm[2]) + 1 + '.' : mm[2];
            put(s, s, '\n' + mm[1] + mark + ' ' + (mm[3] ? '[ ] ' : ''));
          }
        });
        ta.addEventListener('paste', (e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); App.readImage(f).then(insertImage).catch(() => {}); } });
        ta.addEventListener('drop', (e) => { const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); App.readImage(f).then(insertImage).catch(() => {}); } });
        renderList();
        if (!trashed && !m.text) ta.focus();
      }
      const toMd = (m) => m.text.replace(/\(img:(\w+)\)/g, (x, id) => `(${m.assets[id] || ''})`);
      function create() {
        st.view = st.view === 'trash' || st.view === 'archive' ? 'all' : st.view; st.tag = null;
        const m = col.add(Object.assign({ text: '', title: '새 메모' }, st.folder ? { folder: st.folder } : {})); st.q = ''; $('.mq').value = ''; open(m.id); edit.querySelector('textarea').focus();
      }
      $('[data-a=new]').onclick = create;
      $('.mf-add').onclick = async () => { const n = await App.prompt(st.folder ? `"${App.folders.path(st.folder).join(' / ')}" 안에 만들 폴더 이름` : '새 폴더 이름', '', { placeholder: '예: 업무' }); if (n && n.trim()) { const f = App.folders.add(n, st.folder); if (f) { const op = App.pref.get('fold.open', {}); if (st.folder) op[st.folder] = true; App.pref.set('fold.open', op); renderList(); } } };
      $('.mq').oninput = (e) => { st.q = e.target.value; renderList(); };
      $('.msort').onchange = (e) => { st.sort = e.target.value; App.save('memo.sort', st.sort); renderList(); };
      viewsEl.onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; st.view = b.dataset.v; st.tag = null; renderList(); const v = visible(); if (!visible().some((x) => x.id === st.cur)) open(v[0] ? v[0].id : null); };
      tagsEl.onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; st.tag = st.tag === b.dataset.t ? null : b.dataset.t; st.view = 'all'; renderList(); const v = visible(); if (!v.some((x) => x.id === st.cur)) open(v[0] ? v[0].id : null); };
      $('[data-a=exp]').onclick = () => {
        const all = live().map((m) => toMd(m)).join('\n\n---\n\n');
        App.download(`memos-${App.today()}.md`, all, 'text/markdown');
      };
      $('[data-a=imp]').onclick = async () => {
        const fs = await App.pickFiles('.md,.txt,text/markdown,text/plain', true); if (!fs.length) return;
        fs.forEach((f) => { const text = f.text.replace(/\r/g, ''); const m = col.add({ text, title: titleOf(text) === '새 메모' ? f.name.replace(/\.\w+$/, '') : titleOf(text), tags: tagsOf(text) }); st.cur = m.id; });
        App.toast(`${fs.length}개의 메모를 가져왔습니다.`); st.view = 'all'; open(st.cur);
      };
      const appEl = $('.memo-app');
      const applyPanes = () => { appEl.classList.toggle('nav-hidden', !!App.pref.get('memo.nav', false)); appEl.classList.toggle('list-hidden', !!App.pref.get('memo.list', false)); };
      const togglePane = (k) => { App.pref.set('memo.' + k, !App.pref.get('memo.' + k, false)); applyPanes(); };
      App.sidebarToggle = () => { const both = App.pref.get('memo.nav', false) && App.pref.get('memo.list', false); App.pref.set('memo.nav', !both); App.pref.set('memo.list', !both); applyPanes(); };
      edit.addEventListener('click', (e) => { const b = e.target.closest('[data-pane]'); if (b) togglePane(b.dataset.pane); });
      applyPanes();
      const first = col.find(st.cur) && inView(col.find(st.cur)) ? st.cur : (visible()[0] || {}).id;
      open(first);
    },
  };
  App.creators.memo = (text = '') => col.add({ text, title: text ? titleOf(text) : '새 메모', tags: tagsOf(text) });
  App.order.push('memo');
})();
