/* 문서 편집기 */
(function () {
  const col = App.collection('docs', () => ({ title: '제목 없는 문서', html: '<p><br></p>' }));
  App.regType({ key: 'docs', view: 'docs', icon: 'doc', label: '문서', col });
  const BTN = [
    ['bold', '<b>B</b>', '굵게 (Ctrl+B)'], ['italic', '<i>I</i>', '기울임 (Ctrl+I)'],
    ['underline', '<u>U</u>', '밑줄 (Ctrl+U)'], ['strikeThrough', '<s>S</s>', '취소선'], '|',
    ['insertUnorderedList', App.icon('list', 16), '글머리 기호'], ['insertOrderedList', App.icon('olist', 16), '번호 목록'],
    ['outdent', App.icon('outdent', 16), '내어쓰기'], ['indent', App.icon('indent', 16), '들여쓰기'], '|',
    ['justifyLeft', App.icon('alignl', 16), '왼쪽 정렬'], ['justifyCenter', App.icon('alignc', 16), '가운데 정렬'], ['justifyRight', App.icon('alignr', 16), '오른쪽 정렬'], '|',
    ['createLink', App.icon('link', 16), '링크'], ['insertHorizontalRule', App.icon('minus', 16), '구분선'], ['removeFormat', 'Tx', '서식 지우기'],
  ];

  App.views.docs = {
    label: '문서', icon: 'doc',
    mount(root) {
      App.fileView(root, {
        key: 'docs', col, icon: App.icon('doc', 16),
        ensure: () => ({ title: '시작하기', html: '<h1>나만의 문서</h1><p>여기에 자유롭게 작성하세요. 내용은 이 브라우저에 자동 저장됩니다.</p><ul><li>상단 도구 모음으로 서식을 지정할 수 있어요</li><li>HTML 저장 / 인쇄(PDF)로 내보낼 수 있어요</li></ul>' }),
        open(main, d, refreshList) {
          main.innerHTML = `
            <div class="head"><input class="title-input" placeholder="제목 없는 문서"><div class="grow"></div>
              <button class="btn" data-a="html">${App.icon('download', 15)}HTML 저장</button><button class="btn" data-a="print">${App.icon('print', 15)}인쇄 / PDF</button></div>
            <div class="toolbar"></div>
            <div class="doc-scroll"><div class="page" contenteditable="true" spellcheck="false"></div></div>
            <div class="statusbar"><span class="wc"></span><span class="grow"></span><span class="saved">자동 저장됨</span></div>`;
          const title = main.querySelector('.title-input'), page = main.querySelector('.page'), tb = main.querySelector('.toolbar');
          title.value = d.title; page.innerHTML = App.clean(d.html);

          const sel = (opts, cls, fn) => {
            const s = document.createElement('select'); s.className = cls;
            opts.forEach(([v, l]) => s.add(new Option(l, v)));
            s.onchange = () => { fn(s.value); s.selectedIndex = 0; page.focus(); };
            return s;
          };
          const blk = sel([['', '문단 스타일'], ['<p>', '본문'], ['<h1>', '제목 1'], ['<h2>', '제목 2'], ['<h3>', '제목 3'], ['<blockquote>', '인용'], ['<pre>', '코드']], 'tsel', (v) => v && document.execCommand('formatBlock', false, v));
          const size = sel([['', '글자 크기'], ['2', '작게'], ['3', '보통'], ['5', '크게'], ['6', '더 크게'], ['7', '최대']], 'tsel', (v) => v && document.execCommand('fontSize', false, v));
          tb.append(blk, size);
          BTN.forEach((b) => {
            if (b === '|') { const s = document.createElement('span'); s.className = 'sep'; tb.appendChild(s); return; }
            const el = document.createElement('button'); el.className = 'tbtn'; el.innerHTML = b[1]; el.title = b[2];
            el.onmousedown = (e) => e.preventDefault();
            el.onclick = async () => {
              if (b[0] === 'createLink') { const u = await App.prompt('링크 주소(URL)', 'https://'); if (!u) return; if (!/^(https?:|mailto:)/i.test(u)) return App.toast('http(s):// 또는 mailto: 주소만 사용할 수 있습니다.'); document.execCommand('createLink', false, u); }
              else document.execCommand(b[0], false, null);
              page.focus(); changed();
            };
            tb.appendChild(el);
          });
          let range = null, picked = null;
          document.addEventListener('selectionchange', () => { const sl = getSelection(); if (sl.rangeCount && page.contains(sl.anchorNode)) range = sl.getRangeAt(0).cloneRange(); });
          const insertImg = ({ src }) => {
            page.focus();
            if (range) { const sl = getSelection(); sl.removeAllRanges(); sl.addRange(range); }
            document.execCommand('insertImage', false, src); changed();
          };
          const ib = document.createElement('button'); ib.className = 'tbtn wide'; ib.innerHTML = App.icon('image', 16) + '이미지'; ib.title = '이미지 삽입 (붙여넣기/끌어놓기도 가능)';
          ib.onmousedown = (e) => e.preventDefault(); ib.onclick = () => App.pickImage().then(insertImg); tb.appendChild(ib);
          const isz = sel([['', '이미지 크기'], ['25%', '25%'], ['50%', '50%'], ['75%', '75%'], ['100%', '100%']], 'tsel', (v) => { if (v && picked) { picked.style.width = v; changed(); } else if (v) App.toast('먼저 문서의 이미지를 클릭해 선택하세요.'); });
          tb.appendChild(isz);
          page.addEventListener('click', (e) => { page.querySelectorAll('img.picked').forEach((i) => i.classList.remove('picked')); picked = e.target.tagName === 'IMG' ? e.target : null; if (picked) picked.classList.add('picked'); });
          const imgFrom = (dt) => [...(dt.files || [])].find((f) => f.type.startsWith('image/'));
          page.addEventListener('drop', (e) => { const f = imgFrom(e.dataTransfer); if (f) { e.preventDefault(); App.readImage(f).then(insertImg).catch(() => {}); } });
          const color = document.createElement('input'); color.type = 'color'; color.value = '#dc2626'; color.title = '글자 색';
          color.className = 'tcolor'; color.oninput = () => { document.execCommand('foreColor', false, color.value); changed(); };
          tb.appendChild(color);

          const wc = main.querySelector('.wc'), saved = main.querySelector('.saved');
          function stats() {
            const t = page.innerText.trim();
            wc.textContent = `${t ? t.split(/\s+/).length : 0} 단어 · ${t.replace(/\s/g, '').length} 자`;
          }
          function changed() {
            page.querySelectorAll('img.picked').forEach((i) => i.classList.remove('picked')); d.html = page.innerHTML; if (picked) picked.classList.add('picked'); col.touch(d); stats();
            saved.textContent = '자동 저장됨';
          }
          page.addEventListener('input', changed);
          page.addEventListener('paste', (e) => { // 이미지는 삽입, 그 외는 텍스트로
            e.preventDefault();
            const f = imgFrom(e.clipboardData); if (f) return App.readImage(f).then(insertImg).catch(() => {});
            document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
          });
          title.addEventListener('input', () => { d.title = title.value; col.touch(d); refreshList(); });
          main.querySelector('[data-a=html]').onclick = () =>
            App.download((d.title || '문서') + '.html', `<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><title>${App.esc(d.title)}</title><body style="max-width:780px;margin:40px auto;font:16px/1.7 sans-serif">${App.clean(d.html)}</body></html>`, 'text/html');
          main.querySelector('[data-a=print]').onclick = () => { document.body.classList.add('print-doc'); window.print(); setTimeout(() => document.body.classList.remove('print-doc'), 500); };
          stats();
        },
      });
    },
  };
  App.creators.docs = () => col.add();
  App.order.push('docs');
})();
