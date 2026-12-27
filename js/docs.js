/* 문서 편집기: 서식 · 표 · 체크리스트 · 개요 · 찾기/바꾸기 · Word 호환 */
(function () {
  const col = App.collection('docs', () => ({ title: '제목 없는 문서', html: '<p><br></p>' }));
  App.regType({ key: 'docs', view: 'docs', icon: 'doc', label: '문서', col });

  /* 공용 색상표 (문서·슬라이드) */
  const PAL = ['#000000', '#434343', '#666666', '#999999', '#b7b7b7', '#cccccc', '#d9d9d9', '#efefef', '#f3f3f3', '#ffffff',
    '#e03131', '#f76707', '#f59f00', '#fcc419', '#69db7c', '#2f9e44', '#1098ad', '#1971c2', '#5b5bd6', '#9c36b5',
    '#ffc9c9', '#ffd8a8', '#ffe8cc', '#fff3bf', '#d3f9d8', '#b2f2bb', '#c5f6fa', '#d0ebff', '#dbe4ff', '#eebefa'];
  App.palettePop = (anchor, onPick, { none = '색 없음' } = {}) => {
    document.querySelectorAll('.palette.pop').forEach((x) => x.remove());
    const p = document.createElement('div'); p.className = 'palette pop';
    p.innerHTML = '<div class="pgrid">' + PAL.map((c) => `<button data-c="${c}" title="${c}" style="background:${c}"></button>`).join('') + `</div><div class="pfoot"><button data-c="">${none}</button><label>직접 선택<input type="color"></label></div>`;
    document.body.appendChild(p);
    const r = anchor.getBoundingClientRect(); p.style.left = Math.max(6, Math.min(r.left, innerWidth - p.offsetWidth - 8)) + 'px'; p.style.top = Math.min(r.bottom + 4, innerHeight - p.offsetHeight - 8) + 'px';
    const close = () => { p.remove(); document.removeEventListener('mousedown', away, true); };
    const away = (e) => { if (!p.contains(e.target)) close(); };
    document.addEventListener('mousedown', away, true);
    p.onmousedown = (e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); };
    p.onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) { close(); onPick(b.dataset.c); } };
    p.querySelector('input').onchange = (e) => { close(); onPick(e.target.value); };
  };

  /* 마크다운 ↔ HTML (가져오기/내보내기용) */
  function toMarkdown(el) {
    const inline = (n) => [...n.childNodes].map((c) => {
      if (c.nodeType === 3) return c.nodeValue.replace(/\s*\n\s*/g, ' ');
      if (c.nodeType !== 1) return '';
      const t = c.tagName, s = inline(c);
      if (t === 'BR') return '\n'; if (t === 'IMG') return `![image](${c.getAttribute('src')})`;
      if (t === 'B' || t === 'STRONG') return s.trim() ? `**${s}**` : s; if (t === 'I' || t === 'EM') return s.trim() ? `*${s}*` : s;
      if (/^(S|STRIKE|DEL)$/.test(t)) return `~~${s}~~`; if (t === 'CODE') return '`' + s + '`';
      if (t === 'A') return `[${s}](${c.getAttribute('href') || ''})`;
      return s;
    }).join('');
    const list = (l, depth) => [...l.children].map((li, i) => {
      if (li.tagName !== 'LI') return list(li, depth + 1);
      const own = li.cloneNode(true); own.querySelectorAll(':scope>ul,:scope>ol').forEach((x) => x.remove());
      const mark = l.classList.contains('checklist') ? `- [${li.classList.contains('done') ? 'x' : ' '}]` : l.tagName === 'OL' ? `${i + 1}.` : '-';
      return '  '.repeat(depth) + mark + ' ' + inline(own).trim() + [...li.querySelectorAll(':scope>ul,:scope>ol')].map((s) => '\n' + list(s, depth + 1)).join('');
    }).join('\n');
    const block = (n) => [...n.childNodes].map((c) => {
      if (c.nodeType === 3) return c.nodeValue.trim();
      const t = c.tagName;
      if (/^H[1-6]$/.test(t)) return '#'.repeat(+t[1]) + ' ' + inline(c).trim();
      if (t === 'UL' || t === 'OL') return list(c, 0);
      if (t === 'BLOCKQUOTE') return inline(c).split('\n').map((l) => '> ' + l).join('\n');
      if (t === 'PRE') return '```\n' + c.innerText.replace(/\n$/, '') + '\n```';
      if (t === 'HR' || (c.classList && c.classList.contains('page-break'))) return '---';
      if (t === 'TABLE') { const rows = [...c.querySelectorAll('tr')].map((r) => '| ' + [...r.cells].map((x) => inline(x).replace(/\n/g, ' ').replace(/\|/g, '\\|').trim()).join(' | ') + ' |'); if (rows.length) rows.splice(1, 0, '|' + ' --- |'.repeat(c.querySelector('tr').cells.length)); return rows.join('\n'); }
      if (t === 'DIV' && c.querySelector('p,h1,h2,h3,ul,ol,table,div')) return block(c);
      return inline(c).trim();
    }).filter((x) => x !== '').join('\n\n');
    return block(el) + '\n';
  }
  function fromMarkdown(md) {
    const E = App.esc;
    const inline = (s) => E(s).replace(/!\[[^\]]*\]\((data:image\/[^)\s]+|https?:[^)\s]+)\)/g, '<img src="$1">').replace(/\[([^\]]+)\]\((https?:[^)\s]+|mailto:[^)\s]+)\)/g, '<a href="$2">$1</a>')
      .replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>').replace(/~~([^~]+)~~/g, '<s>$1</s>');
    const lines = md.replace(/\r/g, '').split('\n'); let out = '', i = 0;
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => inline(c.trim().replace(/\\\|/g, '|')));
    while (i < lines.length) {
      const l = lines[i]; let m;
      if (/^```/.test(l)) { const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; out += `<pre>${E(buf.join('\n'))}</pre>`; continue; }
      if ((m = /^(#{1,6})\s+(.*)/.exec(l))) { const h = Math.min(3, m[1].length); out += `<h${h}>${inline(m[2])}</h${h}>`; i++; continue; }
      if (/^\s*([-*+]|\d+\.)\s+/.test(l)) {
        const stack = [];
        while (i < lines.length && (m = /^(\s*)([-*+]|\d+\.)\s+(?:\[([ xX])\]\s+)?(.*)/.exec(lines[i]))) {
          const lv = Math.min(Math.floor(m[1].length / 2), stack.length), tag = /\d/.test(m[2]) ? 'ol' : 'ul', chk = m[3] !== undefined;
          while (stack.length > lv + 1) out += `</li></${stack.pop()}>`;
          if (stack.length === lv + 1) out += '</li>'; else { out += `<${tag}${chk ? ' class="checklist"' : ''}>`; stack.push(tag); }
          out += `<li${chk && m[3] !== ' ' ? ' class="done"' : ''}>${inline(m[4]) || '<br>'}`; i++;
        }
        while (stack.length) out += `</li></${stack.pop()}>`;
        continue;
      }
      if (l.includes('|') && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || '')) {
        const head = cells(l); i += 2; let body = '';
        while (i < lines.length && lines[i].includes('|')) body += '<tr>' + cells(lines[i++]).map((c) => `<td>${c}</td>`).join('') + '</tr>';
        out += '<table><tbody><tr>' + head.map((c) => `<th>${c}</th>`).join('') + '</tr>' + body + '</tbody></table>'; continue;
      }
      if (/^>/.test(l)) { const buf = []; while (i < lines.length && /^>/.test(lines[i])) buf.push(inline(lines[i++].replace(/^>\s?/, ''))); out += `<blockquote>${buf.join('<br>')}</blockquote>`; continue; }
      if (/^\s*(---|\*\*\*)\s*$/.test(l)) { out += '<hr>'; i++; continue; }
      if (l.trim()) out += `<p>${inline(l)}</p>`; i++;
    }
    return out || '<p><br></p>';
  }
  App.markdown = { toHtml: fromMarkdown, fromElement: toMarkdown };

  App.views.docs = {
    label: '문서', icon: 'doc',
    mount(root) {
      App.fileView(root, {
        key: 'docs', col, icon: App.icon('doc', 16),
        ensure: () => ({ title: '시작하기', html: '<h1>나만의 문서</h1><p>여기에 자유롭게 작성하세요. 내용은 이 브라우저에 자동 저장됩니다.</p><ul><li>상단 도구 모음으로 서식, 표, 체크리스트를 넣을 수 있어요</li><li>Word(.docx), HTML, 마크다운으로 내보내고 가져올 수 있어요</li></ul>' }),
        open(main, d, refreshList) {
          main.innerHTML = `
            <div class="head"><input class="title-input" placeholder="제목 없는 문서"><div class="grow"></div>
              <button class="btn" data-a="imp">${App.icon('upload', 15)}가져오기</button><button class="btn" data-a="exp">${App.icon('download', 15)}내보내기 ▾</button><button class="btn" data-a="print">${App.icon('print', 15)}인쇄 / PDF</button></div>
            <div class="toolbar"></div>
            <div class="findbar" hidden><input class="f-q" placeholder="찾을 내용"><input class="f-r" placeholder="바꿀 내용"><button class="btn" data-f="prev">↑</button><button class="btn" data-f="next">↓</button><button class="btn" data-f="one">바꾸기</button><button class="btn" data-f="all">모두 바꾸기</button><span class="f-n muted"></span><span class="grow"></span><button class="tbtn" data-f="x" title="닫기 (Esc)">${App.icon('x', 15)}</button></div>
            <div class="doc-body"><nav class="outline"></nav><div class="doc-scroll"><div class="page" contenteditable="true" spellcheck="false"></div></div></div>
            <div class="statusbar"><span class="wc"></span><span class="grow"></span><select class="zoom tsel" title="확대/축소">${[75, 90, 100, 125, 150].map((z) => `<option value="${z}">${z}%</option>`).join('')}</select><span class="saved">자동 저장됨</span></div>`;
          const $ = (s) => main.querySelector(s);
          const title = $('.title-input'), page = $('.page'), tb = $('.toolbar'), scroll = $('.doc-scroll'), outline = $('.outline');
          title.value = d.title; page.innerHTML = App.clean(d.html);
          document.execCommand('defaultParagraphSeparator', false, 'p');

          /* ---- 커서 저장/복원, 실행 취소 ---- */
          let range = null;
          const onSel = () => { if (!page.isConnected) return document.removeEventListener('selectionchange', onSel); const s = getSelection(); if (s.rangeCount && page.contains(s.anchorNode)) { range = s.getRangeAt(0).cloneRange(); stats(); } };
          document.addEventListener('selectionchange', onSel);
          const restoreSel = () => { page.focus({ preventScroll: true }); if (range && page.contains(range.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(range); } };
          const pathOf = (n) => { const p = []; while (n && n !== page) { p.unshift([...n.parentNode.childNodes].indexOf(n)); n = n.parentNode; } return p; };
          const nodeAt = (p) => p.reduce((n, i) => n && n.childNodes[i], page);
          const clean = () => { const c = page.cloneNode(true); c.querySelectorAll('img.picked').forEach((i) => i.classList.remove('picked')); return c.innerHTML; };
          const snap = () => { const r = range && page.contains(range.startContainer) ? { p: pathOf(range.startContainer), o: range.startOffset } : null; return { html: clean(), r }; };
          let hist = [snap()], hi = 0, htimer = null;
          const commit = () => { clearTimeout(htimer); htimer = null; const s = snap(); if (s.html === hist[hi].html) { hist[hi].r = s.r; return; } hist = hist.slice(0, hi + 1); hist.push(s); if (hist.length > 100) hist.shift(); hi = hist.length - 1; };
          const step = (dir) => {
            if (htimer) commit(); const s = hist[hi + dir]; if (!s) return; hi += dir; page.innerHTML = s.html; page.focus();
            const n = s.r && nodeAt(s.r.p); if (n) { const sl = getSelection(), r = document.createRange(); r.setStart(n, Math.min(s.r.o, n.nodeType === 3 ? n.length : n.childNodes.length)); r.collapse(true); sl.removeAllRanges(); sl.addRange(r); range = r.cloneRange(); }
            save();
          };
          function save() { d.html = clean(); col.touch(d); stats(); drawOutline(); saved.textContent = '자동 저장됨'; }
          function changed() { save(); clearTimeout(htimer); htimer = setTimeout(commit, 350); }
          const op = (fn) => { commit(); restoreSel(); fn(); changed(); commit(); };
          const cmd = (c, v) => op(() => document.execCommand(c, false, v));

          /* ---- 개요 / 통계 ---- */
          const saved = $('.saved'), wc = $('.wc');
          function stats() {
            const t = page.innerText.trim(), s = getSelection(), sel = s.rangeCount && page.contains(s.anchorNode) ? String(s).trim() : '';
            wc.textContent = `${t ? t.split(/\s+/).length : 0} 단어 · ${t.replace(/\s/g, '').length} 자` + (sel ? ` (선택 ${sel.replace(/\s/g, '').length} 자)` : '');
          }
          function drawOutline() {
            const hs = [...page.querySelectorAll('h1,h2,h3')];
            outline.innerHTML = '<b>개요</b>' + (hs.length ? '' : '<p>제목 스타일을 지정하면 목차가 여기에 표시됩니다.</p>');
            hs.forEach((h) => { const a = document.createElement('button'); a.className = 'ol-' + h.tagName.toLowerCase(); a.textContent = h.textContent || '(빈 제목)'; a.onclick = () => h.scrollIntoView({ behavior: 'smooth', block: 'start' }); outline.appendChild(a); });
          }
          const applyOutline = () => outline.hidden = !App.pref.get('doc.outline', false);

          /* ---- 도구 모음 ---- */
          const sep = () => { const s = document.createElement('span'); s.className = 'sep'; tb.appendChild(s); };
          const btn = (html, title_, fn, cls = 'tbtn') => { const b = document.createElement('button'); b.className = cls; b.innerHTML = html; b.title = title_; b.onmousedown = (e) => e.preventDefault(); b.onclick = () => fn(b); tb.appendChild(b); return b; };
          const sel = (opts, title_, fn) => { const s = document.createElement('select'); s.className = 'tsel'; s.title = title_; opts.forEach(([v, l]) => s.add(new Option(l, v))); s.onchange = () => { const v = s.value; s.selectedIndex = 0; if (v) fn(v); }; tb.appendChild(s); return s; };
          const caretNode = () => { const s = getSelection(); return s.rangeCount && page.contains(s.anchorNode) ? s.anchorNode : range && range.startContainer; }; // selectionchange는 비동기라 현재 선택을 우선
          const curBlock = () => { let n = caretNode(); while (n && n !== page && !(n.nodeType === 1 && /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE|TD|TH)$/.test(n.tagName))) n = n.parentNode; return n && n !== page ? n : null; };
          const selectedBlocks = () => { if (!range) return []; const all = [...page.querySelectorAll('p,div,h1,h2,h3,h4,li,blockquote,pre,td,th')].filter((b) => range.intersectsNode(b) && !b.querySelector('p,div,li,td')); return all.length ? all : [curBlock()].filter(Boolean); };
          btn(App.icon('undo', 16), '실행 취소 (Ctrl+Z)', () => step(-1)); btn(App.icon('redo', 16), '다시 실행 (Ctrl+Y)', () => step(1)); sep();
          sel([['', '문단 스타일'], ['p', '본문'], ['h1', '제목 1'], ['h2', '제목 2'], ['h3', '제목 3'], ['blockquote', '인용'], ['pre', '코드']], '문단 스타일', (v) => cmd('formatBlock', `<${v}>`));
          sel([['', '글꼴'], ['Malgun Gothic', '맑은 고딕'], ['Noto Sans KR', 'Noto Sans'], ['Batang', '바탕'], ['Gulim', '굴림'], ['Arial', 'Arial'], ['Georgia', 'Georgia'], ['Consolas', 'Consolas']], '글꼴', (v) => cmd('fontName', v));
          sel([['', '크기'], ['1', '10'], ['2', '13'], ['3', '16'], ['4', '18'], ['5', '24'], ['6', '32'], ['7', '48']], '글자 크기 (px)', (v) => cmd('fontSize', v)); sep();
          [['bold', '<b>B</b>', '굵게 (Ctrl+B)'], ['italic', '<i>I</i>', '기울임 (Ctrl+I)'], ['underline', '<u>U</u>', '밑줄 (Ctrl+U)'], ['strikeThrough', '<s>S</s>', '취소선'], ['superscript', 'x²', '위 첨자'], ['subscript', 'x₂', '아래 첨자']].forEach(([c, h, t]) => btn(h, t, () => cmd(c)));
          btn('<span class="cA">A</span>', '글자 색', (b) => App.palettePop(b, (c) => cmd('foreColor', c || '#1f2328'), { none: '기본색' }));
          btn('<span class="cH">A</span>', '형광펜', (b) => App.palettePop(b, (c) => cmd('hiliteColor', c || 'transparent')));
          sep();
          btn(App.icon('alignl', 16), '왼쪽 정렬', () => cmd('justifyLeft')); btn(App.icon('alignc', 16), '가운데 정렬', () => cmd('justifyCenter')); btn(App.icon('alignr', 16), '오른쪽 정렬', () => cmd('justifyRight')); btn('≡', '양쪽 정렬', () => cmd('justifyFull'));
          sel([['', '줄 간격'], ['1.2', '1.2'], ['1.5', '1.5'], ['1.8', '1.8'], ['2.2', '2.2']], '줄 간격', (v) => op(() => selectedBlocks().forEach((b) => (b.style.lineHeight = v)))); sep();
          btn(App.icon('list', 16), '글머리 기호', () => cmd('insertUnorderedList')); btn(App.icon('olist', 16), '번호 목록', () => cmd('insertOrderedList'));
          const checklist = () => op(() => {
            let l = curBlock() && curBlock().closest('ul,ol');
            if (l && page.contains(l)) { l.classList.toggle('checklist'); return; }
            document.execCommand('insertUnorderedList');
            const s = getSelection(), at = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentNode), li = at && at.closest('li');
            l = li && li.parentNode; if (!l || !page.contains(l) || l.classList.contains('checklist')) return;
            if (l.children.length === 1) { l.classList.add('checklist'); return; }
            // 브라우저가 앞뒤의 일반 목록과 합친 경우: 현재 항목만 떼어 체크리스트로
            const tail = []; for (let n = li.nextElementSibling; n; n = n.nextElementSibling) tail.push(n);
            const own = document.createElement('ul'); own.className = 'checklist'; l.after(own); own.appendChild(li);
            if (tail.length) { const rest = l.cloneNode(false); own.after(rest); rest.append(...tail); }
            if (!l.children.length) l.remove();
            const r = document.createRange(); r.selectNodeContents(li); r.collapse(false); s.removeAllRanges(); s.addRange(r);
          });
          btn(App.icon('check', 16), '체크리스트', checklist);
          btn(App.icon('outdent', 16), '내어쓰기', () => cmd('outdent')); btn(App.icon('indent', 16), '들여쓰기', () => cmd('indent')); sep();
          btn(App.icon('link', 16), '링크 (Ctrl+K)', link);
          async function link() { commit(); const u = await App.prompt('링크 주소(URL)', 'https://'); if (!u) return; if (!/^(https?:|mailto:)/i.test(u)) return App.toast('http(s):// 또는 mailto: 주소만 사용할 수 있습니다.'); op(() => { if (getSelection().isCollapsed) document.execCommand('insertHTML', false, `<a href="${App.esc(u)}">${App.esc(u)}</a>`); else document.execCommand('createLink', false, u); }); }

          /* ---- 표 ---- */
          const gridPicker = (anchor) => {
            const p = document.createElement('div'); p.className = 'palette pop tpick';
            p.innerHTML = '<div class="tgrid">' + Array.from({ length: 64 }, (_, i) => `<i data-r="${Math.floor(i / 8) + 1}" data-c="${(i % 8) + 1}"></i>`).join('') + '</div><div class="tl">표 크기 선택</div>';
            document.body.appendChild(p); const r = anchor.getBoundingClientRect(); p.style.left = Math.min(r.left, innerWidth - p.offsetWidth - 8) + 'px'; p.style.top = r.bottom + 4 + 'px';
            const close = () => { p.remove(); document.removeEventListener('mousedown', away, true); }; const away = (e) => { if (!p.contains(e.target)) close(); }; document.addEventListener('mousedown', away, true);
            p.onmousedown = (e) => e.preventDefault();
            p.onmouseover = (e) => { const c = e.target.closest('i'); if (!c) return; p.querySelectorAll('i').forEach((i) => i.classList.toggle('on', +i.dataset.r <= +c.dataset.r && +i.dataset.c <= +c.dataset.c)); p.querySelector('.tl').textContent = `${c.dataset.r} × ${c.dataset.c}`; };
            p.onclick = (e) => { const c = e.target.closest('i'); if (!c) return; close(); op(() => {
              const rows = +c.dataset.r, cols = +c.dataset.c;
              const t = document.createElement('table'); t.innerHTML = '<tbody>' + Array.from({ length: rows }, (_, r) => '<tr>' + `<${r ? 'td' : 'th'}><br></${r ? 'td' : 'th'}>`.repeat(cols) + '</tr>').join('') + '</tbody>';
              let at = curBlock(); while (at && at.parentNode !== page) at = at.parentNode;
              if (at) at.after(t); else page.appendChild(t);
              if (at && at.tagName === 'P' && !at.textContent.trim() && !at.querySelector('img')) at.remove();
              if (!t.nextSibling) { const np = document.createElement('p'); np.innerHTML = '<br>'; t.after(np); }
              caretTo(t.querySelector('th,td'));
            }); };
          };
          const caretTo = (el) => { const r = document.createRange(), s = getSelection(); r.selectNodeContents(el); r.collapse(true); s.removeAllRanges(); s.addRange(r); range = r.cloneRange(); };
          btn(App.icon('table', 16) + '표', '표 삽입 / 편집', (b) => { const cell = curCell(); if (cell) { const r = b.getBoundingClientRect(); tableMenu(cell, r.left, r.bottom + 4); } else gridPicker(b); }, 'tbtn wide');
          const curCell = () => { let n = caretNode(); while (n && n !== page) { if (n.nodeType === 1 && (n.tagName === 'TD' || n.tagName === 'TH')) return page.contains(n) ? n : null; n = n.parentNode; } return null; };
          function tableMenu(cell, x, y) {
            const tr = cell.parentNode, table = cell.closest('table'), ci = cell.cellIndex;
            const rows = () => [...table.querySelectorAll('tr')].filter((r) => r.closest('table') === table);
            const addRow = (after) => { const n = document.createElement('tr'); n.innerHTML = '<td><br></td>'.repeat(tr.cells.length); if (after) tr.after(n); else tr.before(n); };
            const addCol = (off) => rows().forEach((r) => { const ref = r.cells[ci + off] || null, c = document.createElement(r.cells[0] && r.cells[0].tagName === 'TH' ? 'th' : 'td'); c.innerHTML = '<br>'; r.insertBefore(c, ref); });
            const item = (label, fn, o = {}) => Object.assign({ label, run: () => op(fn) }, o);
            App.ctxMenu(x, y, [
              item('위에 행 삽입', () => addRow(false)), item('아래에 행 삽입', () => addRow(true)), item('왼쪽에 열 삽입', () => addCol(0)), item('오른쪽에 열 삽입', () => addCol(1)), '-',
              item('오른쪽 셀과 병합', () => { const n = cell.nextElementSibling; if (!n) return App.toast('오른쪽에 셀이 없습니다.'); if (n.textContent.trim()) cell.append(' ', ...n.childNodes); cell.colSpan += n.colSpan; n.remove(); }),
              { label: '셀 배경색', icon: 'palette', run: () => App.palettePop(cell, (c) => op(() => (cell.style.backgroundColor = c))) }, '-',
              item('행 삭제', () => { tr.remove(); if (!rows().length) table.remove(); }, { icon: 'trash' }), item('열 삭제', () => { rows().forEach((r) => r.cells[ci] && r.cells[ci].remove()); if (!rows().some((r) => r.cells.length)) table.remove(); }, { icon: 'trash' }),
              item('표 삭제', () => table.remove(), { icon: 'trash', danger: true }),
            ]);
          }
          page.addEventListener('contextmenu', (e) => { const c = e.target.closest('td,th'); if (c && page.contains(c)) { e.preventDefault(); tableMenu(c, e.clientX, e.clientY); } });

          /* ---- 이미지 ---- */
          let picked = null;
          const insertImg = ({ src }) => op(() => document.execCommand('insertImage', false, src));
          btn(App.icon('image', 16) + '이미지', '이미지 삽입 (붙여넣기/끌어놓기도 가능)', () => App.pickImage().then(insertImg), 'tbtn wide');
          sel([['', '이미지 크기'], ['25%', '25%'], ['50%', '50%'], ['75%', '75%'], ['100%', '100%']], '선택한 이미지의 크기', (v) => { if (!picked || !picked.isConnected) return App.toast('먼저 문서의 이미지를 클릭해 선택하세요.'); commit(); picked.style.width = v; changed(); });
          btn(App.icon('minus', 16), '구분선', () => cmd('insertHorizontalRule'));
          btn('⤓ 페이지', '페이지 나누기 (인쇄·Word에서 새 쪽)', () => op(() => document.execCommand('insertHTML', false, '<div class="page-break" contenteditable="false"></div><p><br></p>')), 'tbtn wide');
          btn('Tx', '서식 지우기', () => cmd('removeFormat')); sep();
          btn(App.icon('search', 16), '찾기 / 바꾸기 (Ctrl+F)', () => openFind());
          btn(App.icon('list', 16) + '개요', '개요(목차) 패널', () => { App.pref.set('doc.outline', !App.pref.get('doc.outline', false)); applyOutline(); }, 'tbtn wide');

          /* ---- 입력 처리 ---- */
          page.addEventListener('click', (e) => {
            page.querySelectorAll('img.picked').forEach((i) => i.classList.remove('picked')); picked = e.target.tagName === 'IMG' ? e.target : null; if (picked) picked.classList.add('picked');
            const li = e.target.closest('ul.checklist>li'); if (li && e.clientX < li.getBoundingClientRect().left) { commit(); li.classList.toggle('done'); changed(); }
            if ((e.ctrlKey || e.metaKey) && e.target.closest('a')) window.open(e.target.closest('a').href, '_blank', 'noopener');
          });
          const imgFrom = (dt) => [...(dt.files || [])].find((f) => f.type.startsWith('image/'));
          page.addEventListener('drop', (e) => { const f = imgFrom(e.dataTransfer); if (f) { e.preventDefault(); App.readImage(f).then(insertImg).catch(() => {}); } });
          page.addEventListener('input', changed);
          page.addEventListener('paste', (e) => { // 이미지는 삽입, 서식 있는 내용은 정리 후 유지, 그 외는 텍스트
            e.preventDefault();
            const f = imgFrom(e.clipboardData); if (f) return App.readImage(f).then(insertImg).catch(() => {});
            const html = e.clipboardData.getData('text/html'), text = e.clipboardData.getData('text/plain');
            commit();
            if (html && !(curBlock() && curBlock().tagName === 'PRE')) {
              const doc = new DOMParser().parseFromString(App.clean(html), 'text/html');
              doc.body.querySelectorAll('*').forEach((el) => { ['class', 'id'].forEach((a) => el.removeAttribute(a)); if (el.style.length) { const keep = ['font-weight', 'font-style', 'text-decoration', 'text-align'].map((p) => (el.style.getPropertyValue(p) ? `${p}:${el.style.getPropertyValue(p)}` : '')).filter(Boolean).join(';'); if (keep) el.setAttribute('style', keep); else el.removeAttribute('style'); } });
              document.execCommand('insertHTML', false, doc.body.innerHTML);
            } else document.execCommand('insertText', false, text);
            changed(); commit();
          });
          page.addEventListener('keydown', (e) => {
            const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
            if (mod && k === 'z') { e.preventDefault(); step(e.shiftKey ? 1 : -1); return; }
            if (mod && k === 'y') { e.preventDefault(); step(1); return; }
            if (mod && k === 'k') { e.preventDefault(); e.stopPropagation(); link(); return; }
            if (mod && (k === 'f' || k === 'h')) { e.preventDefault(); openFind(); return; }
            if (e.key === 'Tab') {
              e.preventDefault(); const cell = curCell();
              if (cell) {
                const table = cell.closest('table'), cells = [...table.querySelectorAll('td,th')].filter((c) => c.closest('table') === table); let i = cells.indexOf(cell) + (e.shiftKey ? -1 : 1);
                if (i >= cells.length) { commit(); const tr = document.createElement('tr'); tr.innerHTML = '<td><br></td>'.repeat(cell.parentNode.cells.length); cell.parentNode.parentNode.appendChild(tr); changed(); caretTo(tr.cells[0]); } else if (i >= 0) caretTo(cells[i]);
              } else if (curBlock() && curBlock().closest('li')) cmd(e.shiftKey ? 'outdent' : 'indent'); else cmd('insertText', '\u00a0\u00a0\u00a0\u00a0');
              return;
            }
            if (e.key === ' ' && !mod) { // 마크다운 단축 입력: "# " "- " "1. " "[] " "> "
              const b = curBlock(), s = getSelection(); if (!b || !/^(P|DIV)$/.test(b.tagName) || !s.isCollapsed) return;
              const before = document.createRange(); before.selectNodeContents(b); before.setEnd(s.anchorNode, s.anchorOffset);
              const m = { '#': 'h1', '##': 'h2', '###': 'h3', '-': 'ul', '*': 'ul', '1.': 'ol', '[]': 'check', '>': 'blockquote' }[before.toString()];
              if (!m) return;
              e.preventDefault(); commit(); before.deleteContents(); if (!b.textContent && !b.querySelector('br')) b.innerHTML = '<br>'; caretTo(b);
              if (m === 'ul') cmd('insertUnorderedList'); else if (m === 'ol') cmd('insertOrderedList'); else if (m === 'check') checklist(); else cmd('formatBlock', `<${m}>`);
            }
          });

          /* ---- 찾기 / 바꾸기 ---- */
          const fbar = $('.findbar'), fq = $('.f-q'), fr = $('.f-r'), fn = $('.f-n');
          const findAll = () => {
            const q = fq.value.toLowerCase(), out = []; if (!q) return out;
            const w = document.createTreeWalker(page, NodeFilter.SHOW_TEXT); let n;
            while ((n = w.nextNode())) { const t = n.nodeValue.toLowerCase(); for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + q.length); out.push(r); } }
            return out;
          };
          let fi = -1;
          const find = (dir) => { const m = findAll(); if (!m.length) { fn.textContent = '없음'; return; } fi = (fi + dir + m.length) % m.length; const s = getSelection(); s.removeAllRanges(); s.addRange(m[fi]); range = m[fi].cloneRange(); m[fi].startContainer.parentElement.scrollIntoView({ block: 'center' }); fn.textContent = `${fi + 1} / ${m.length}`; };
          function openFind() { const s = String(getSelection()); fbar.hidden = false; if (s && s.length < 60) fq.value = s; fq.focus(); fq.select(); fi = -1; fn.textContent = fq.value ? `${findAll().length}개` : ''; }
          fq.oninput = () => { fi = -1; fn.textContent = fq.value ? `${findAll().length}개` : ''; };
          fbar.onclick = (e) => {
            const b = e.target.closest('[data-f]'); if (!b) return; const a = b.dataset.f;
            if (a === 'next') find(1); else if (a === 'prev') find(-1); else if (a === 'x') { fbar.hidden = true; page.focus(); }
            else if (a === 'one') { const s = getSelection(); if (fq.value && String(s).toLowerCase() === fq.value.toLowerCase() && page.contains(s.anchorNode)) { commit(); const r = s.getRangeAt(0); r.deleteContents(); r.insertNode(document.createTextNode(fr.value)); changed(); commit(); fi--; } find(1); }
            else if (a === 'all') { const m = findAll(); if (!m.length) return App.toast('바꿀 내용이 없습니다.'); commit(); for (let i = m.length - 1; i >= 0; i--) { m[i].deleteContents(); m[i].insertNode(document.createTextNode(fr.value)); } changed(); commit(); App.toast(`${m.length}곳을 바꿨습니다.`); fn.textContent = ''; }
          };
          fbar.onkeydown = (e) => { if (e.key === 'Escape') { fbar.hidden = true; page.focus(); } else if (e.key === 'Enter') { e.preventDefault(); find(e.shiftKey ? -1 : 1); } };

          /* ---- 확대 / 내보내기 / 가져오기 ---- */
          const zoom = $('.zoom'); zoom.value = App.pref.get('doc.zoom', 100); const applyZoom = () => (page.style.zoom = zoom.value / 100); zoom.onchange = () => { App.pref.set('doc.zoom', +zoom.value); applyZoom(); }; applyZoom();
          title.addEventListener('input', () => { d.title = title.value; col.touch(d); refreshList(); });
          const name = () => d.title || '문서';
          $('[data-a=exp]').onclick = (e) => {
            const r = e.currentTarget.getBoundingClientRect();
            App.ctxMenu(r.left, r.bottom + 4, [
              { label: 'Word 문서 (.docx)', icon: 'doc', run: async () => { try { App.saveFile(name() + '.docx', await App.docx.build(clean(), name()), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); } catch (er) { console.error(er); App.toast('Word 파일을 만들지 못했습니다.'); } } },
              { label: '웹 문서 (.html)', icon: 'code', run: () => App.download(name() + '.html', `<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><title>${App.esc(d.title)}</title><style>body{max-width:780px;margin:40px auto;font:16px/1.7 sans-serif}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px 8px}img{max-width:100%}ul.checklist{list-style:'☐ '}ul.checklist li.done{list-style:'☑ '}.page-break{break-after:page}</style><body>${App.clean(clean())}</body></html>`, 'text/html') },
              { label: '마크다운 (.md)', icon: 'memo', run: () => App.download(name() + '.md', toMarkdown(page), 'text/markdown') },
              { label: '텍스트 (.txt)', icon: 'list', run: () => App.download(name() + '.txt', page.innerText, 'text/plain') },
            ]);
          };
          $('[data-a=imp]').onclick = async () => {
            const f = await App.pickBinary('.docx,.html,.htm,.md,.txt'); if (!f) return;
            try {
              const ext = f.name.split('.').pop().toLowerCase(), text = () => new TextDecoder().decode(f.buf);
              const html = ext === 'docx' ? await App.docx.parse(f.buf) : ext === 'md' ? fromMarkdown(text()) : /^html?$/.test(ext) ? App.clean(new DOMParser().parseFromString(text(), 'text/html').body.innerHTML) : text().split(/\r?\n/).map((l) => `<p>${App.esc(l) || '<br>'}</p>`).join('');
              const it = col.add({ title: f.name.replace(/\.\w+$/, ''), html: App.clean(html), folder: d.folder });
              App.save('cur.docs', it.id); App.go('docs'); App.toast('새 문서로 가져왔습니다.');
            } catch (er) { console.error(er); App.toast('파일을 읽을 수 없습니다.'); }
          };
          $('[data-a=print]').onclick = () => { document.body.classList.add('print-doc'); window.print(); setTimeout(() => document.body.classList.remove('print-doc'), 500); };
          applyOutline(); drawOutline(); stats();
        },
      });
    },
  };
  App.creators.docs = () => col.add();
  App.order.push('docs');
})();
