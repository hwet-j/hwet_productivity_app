/* Word(.docx) 내보내기/가져오기 (WordprocessingML) */
(function () {
  const X = App.xml;
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const FONT_PX = { 1: 10, 2: 13, 3: 16, 4: 18, 5: 24, 6: 32, 7: 48 };
  const BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|TABLE|BLOCKQUOTE|PRE|HR)$/;

  const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

  async function build(html, title) {
    const body = new DOMParser().parseFromString('<body>' + App.clean(html) + '</body>', 'text/html').body;
    const rels = [], media = {}, nums = []; let relN = 10, picN = 0;
    const rel = (type, target, ext) => { const id = 'rId' + relN++; rels.push(`<Relationship Id="${id}" Type="${REL}${type}" Target="${X(target)}"${ext ? ' TargetMode="External"' : ''}/>`); return id; };

    const rpr = (s) => {
      let p = '';
      if (s.font) p += `<w:rFonts w:ascii="${X(s.font)}" w:hAnsi="${X(s.font)}" w:eastAsia="${X(s.font)}"/>`;
      if (s.b) p += '<w:b/>'; if (s.i) p += '<w:i/>'; if (s.strike) p += '<w:strike/>';
      if (s.color) p += `<w:color w:val="${s.color}"/>`;
      if (s.size) p += `<w:sz w:val="${s.size}"/><w:szCs w:val="${s.size}"/>`;
      if (s.u) p += '<w:u w:val="single"/>';
      if (s.shade) p += `<w:shd w:val="clear" w:color="auto" w:fill="${s.shade}"/>`;
      if (s.va) p += `<w:vertAlign w:val="${s.va}"/>`;
      return p ? `<w:rPr>${p}</w:rPr>` : '';
    };
    const textRun = (t, s) => `<w:r>${rpr(s)}<w:t xml:space="preserve">${X(t)}</w:t></w:r>`;
    async function image(el) {
      const d = App.dataUrlBytes(el.getAttribute('src')); if (!d) return '';
      const im = await loadImg(el.getAttribute('src')); if (!im) return '';
      const ext = d.mime.split('/')[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg'), name = `image${++picN}.${ext}`;
      media['word/media/' + name] = d.bytes;
      const id = rel('image', 'media/' + name);
      const pct = /([\d.]+)%/.exec(el.style.width || ''), px = /([\d.]+)px/.exec(el.style.width || '');
      let w = pct ? (620 * +pct[1]) / 100 : px ? +px[1] : +el.getAttribute('width') || im.width; w = Math.min(620, w || 300);
      const h = w * (im.height / im.width || 0.75), cx = Math.round(w * 9525), cy = Math.round(h * 9525);
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${picN}" name="Picture ${picN}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${picN}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    }
    const styleOf = (el, s) => {
      const n = Object.assign({}, s), t = el.tagName, st = el.style;
      if (t === 'B' || t === 'STRONG' || t === 'TH' || st.fontWeight === 'bold' || +st.fontWeight >= 600) n.b = 1;
      if (t === 'I' || t === 'EM' || st.fontStyle === 'italic') n.i = 1;
      const deco = st.textDecorationLine || st.textDecoration || '';
      if (t === 'U' || deco.includes('underline')) n.u = 1;
      if (/^(S|STRIKE|DEL)$/.test(t) || deco.includes('line-through')) n.strike = 1;
      if (t === 'SUP') n.va = 'superscript'; if (t === 'SUB') n.va = 'subscript';
      if (t === 'CODE' || t === 'PRE') n.font = 'Consolas';
      const col = App.hex6(st.color || el.getAttribute('color')); if (col) n.color = col;
      const bg = /^T[DH]$/.test(t) ? null : App.hex6(st.backgroundColor); if (bg) n.shade = bg; else if (t === 'MARK') n.shade = 'FFF3BF';
      const face = el.getAttribute('face') || st.fontFamily; if (face) n.font = face.split(',')[0].replace(/["']/g, '').trim();
      const fs = el.getAttribute('size') ? FONT_PX[el.getAttribute('size')] : parseFloat(st.fontSize) || 0; if (fs) n.size = Math.round(fs * 1.5);
      return n;
    };
    async function inline(node, s) {
      if (node.nodeType === 3) { const t = node.nodeValue; if (s.pre) return t.split('\n').map((l, i) => (i ? '<w:r><w:br/></w:r>' : '') + (l ? textRun(l, s) : '')).join(''); return t ? textRun(t.replace(/\s*\n\s*/g, ' '), s) : ''; }
      if (node.nodeType !== 1) return '';
      const t = node.tagName;
      if (t === 'BR') return node.nextSibling ? '<w:r><w:br/></w:r>' : ''; // 끝의 자리채움 br은 제외
      if (t === 'IMG') return image(node);
      if (t === 'INPUT') return textRun(node.hasAttribute('checked') ? '☑ ' : '☐ ', s);
      const n = styleOf(node, s);
      let out = ''; for (const c of node.childNodes) out += await inline(c, n);
      if (t === 'A' && /^(https?:|mailto:)/i.test(node.getAttribute('href') || '')) {
        const id = rel('hyperlink', node.getAttribute('href'), true);
        return `<w:hyperlink r:id="${id}">${out.replace(/<w:r>(<w:rPr>)?/g, (m, p) => (p ? '<w:r><w:rPr><w:rStyle w:val="Hyperlink"/>' : '<w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr>'))}</w:hyperlink>`;
      }
      return out;
    }
    const para = (runs, o = {}) => {
      let p = '';
      if (o.style) p += `<w:pStyle w:val="${o.style}"/>`;
      if (o.num) p += `<w:numPr><w:ilvl w:val="${o.lvl}"/><w:numId w:val="${o.num}"/></w:numPr>`;
      if (o.line) p += `<w:spacing w:line="${Math.round(o.line * 240)}" w:lineRule="auto"/>`;
      if (o.indent) p += `<w:ind w:left="${o.indent}"/>`;
      if (o.align) p += `<w:jc w:val="${o.align}"/>`;
      return `<w:p>${p ? `<w:pPr>${p}</w:pPr>` : ''}${runs}</w:p>`;
    };
    const alignOf = (el, a) => ({ center: 'center', right: 'right', justify: 'both', left: 'left' }[el.style.textAlign || el.getAttribute('align')] || a);

    async function blocks(parent, ctx) {
      let out = '', buf = '';
      const flush = () => { if (buf) { out += para(buf, ctx.p); buf = ''; } };
      for (const node of parent.childNodes) {
        const t = node.nodeType === 1 ? node.tagName : '';
        if (node.nodeType === 1 && node.classList.contains('page-break')) { flush(); out += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'; continue; }
        if (!BLOCK.test(t)) { if (node.nodeType === 3 && !node.nodeValue.trim() && !ctx.s.pre) continue; buf += await inline(node, ctx.s); continue; }
        flush();
        const p = Object.assign({}, ctx.p, { align: alignOf(node, ctx.p.align) });
        if (node.style.lineHeight) p.line = parseFloat(node.style.lineHeight);
        if (t === 'HR') out += '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="999999"/></w:pBdr></w:pPr></w:p>';
        else if (t === 'UL' || t === 'OL') {
          const check = node.classList.contains('checklist');
          let num = 0; if (!check) { nums.push(t === 'OL' ? 1 : 0); num = nums.length; }
          const lvl = ctx.lvl === undefined ? 0 : ctx.lvl + 1;
          for (const li of node.children) {
            if (li.tagName !== 'LI') { out += await blocks({ childNodes: [li] }, { ...ctx, lvl }); continue; }
            const own = [...li.childNodes].filter((c) => !/^(UL|OL)$/.test(c.tagName));
            let runs = check ? textRun(li.classList.contains('done') ? '☑ ' : '☐ ', ctx.s) : '';
            for (const c of own) runs += await inline(c, ctx.s);
            out += para(runs, { ...p, num: check ? 0 : num, lvl: Math.min(lvl, 8), align: alignOf(li, p.align) });
            for (const sub of li.children) if (/^(UL|OL)$/.test(sub.tagName)) out += await blocks({ childNodes: [sub] }, { ...ctx, lvl });
          }
        } else if (t === 'TABLE') {
          const rows = [...node.querySelectorAll('tr')].filter((r) => r.closest('table') === node);
          const cols = Math.max(1, ...rows.map((r) => [...r.cells].reduce((n, c) => n + c.colSpan, 0)));
          const cw = Math.floor(9350 / cols);
          let tbl = `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((k) => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${cw}"/>`.repeat(cols)}</w:tblGrid>`;
          for (const r of rows) {
            tbl += '<w:tr>';
            for (const c of r.cells) {
              const s = styleOf(c, ctx.s);
              let inner = await blocks(c, { s, p: { align: alignOf(c) }, lvl: undefined });
              if (!/<\/w:p>$|<w:p\/>$/.test(inner)) inner += '<w:p/>';
              const fill = App.hex6(c.style.backgroundColor) || (c.tagName === 'TH' ? 'F1F3F5' : '');
              tbl += `<w:tc><w:tcPr><w:tcW w:w="${cw * c.colSpan}" w:type="dxa"/>${c.colSpan > 1 ? `<w:gridSpan w:val="${c.colSpan}"/>` : ''}${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}</w:tcPr>${inner}</w:tc>`;
            }
            tbl += '</w:tr>';
          }
          out += tbl + '</w:tbl><w:p/>';
        } else {
          if (/^H[1-6]$/.test(t)) p.style = 'Heading' + Math.min(3, +t[1]);
          if (t === 'BLOCKQUOTE') p.style = 'Quote';
          if (t === 'PRE') p.style = 'Code';
          if (node.style.marginLeft) p.indent = Math.round(parseFloat(node.style.marginLeft) * 15);
          const s = styleOf(node, ctx.s); if (t === 'PRE') s.pre = 1;
          if ([...node.childNodes].some((c) => c.nodeType === 1 && BLOCK.test(c.tagName))) out += await blocks(node, { ...ctx, s, p });
          else { let runs = ''; for (const c of node.childNodes) runs += await inline(c, s); out += para(runs, p); }
        }
      }
      flush();
      return out;
    }

    const content = await blocks(body, { s: {}, p: {} });
    const heading = (id, name, size, lvl) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="${lvl}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;
    const styles = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Malgun Gothic" w:hAnsi="Malgun Gothic" w:eastAsia="Malgun Gothic"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${heading('Heading1', 'heading 1', 40, 0)}${heading('Heading2', 'heading 2', 32, 1)}${heading('Heading3', 'heading 3', 26, 2)}<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567"/></w:pPr><w:rPr><w:i/><w:color w:val="666666"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F1F3F5"/><w:spacing w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="19"/></w:rPr></w:style><w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="1D4ED8"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`;
    const level = (i, ol) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${ol ? ['decimal', 'lowerLetter', 'lowerRoman'][i % 3] : 'bullet'}"/><w:lvlText w:val="${ol ? `%${i + 1}.` : ['•', '◦', '▪'][i % 3]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
    const numbering = `${HEAD}<w:numbering ${NS}>${[0, 1].map((ol) => `<w:abstractNum w:abstractNumId="${ol}">${Array.from({ length: 9 }, (_, i) => level(i, ol)).join('')}</w:abstractNum>`).join('')}${nums.map((ol, i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${ol}"/>${ol ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : ''}</w:num>`).join('')}</w:numbering>`;
    const exts = [...new Set(Object.keys(media).map((n) => n.split('.').pop()))];
    const files = {
      '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${exts.map((e) => `<Default Extension="${e}" ContentType="image/${e === 'jpg' ? 'jpeg' : e}"/>`).join('')}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`,
      '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}officeDocument" Target="word/document.xml"/></Relationships>`,
      'word/document.xml': `${HEAD}<w:document ${NS}><w:body>${content || '<w:p/>'}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1270" w:bottom="1440" w:left="1270" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
      'word/styles.xml': styles,
      'word/numbering.xml': numbering,
      'word/_rels/document.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}numbering" Target="numbering.xml"/>${rels.join('')}</Relationships>`,
    };
    return App.zip.write(Object.assign(files, media));
  }

  /* ---------- 가져오기 ---------- */
  const kids = (n, name) => (n ? [...n.children].filter((c) => c.localName === name) : []);
  const kid = (n, name) => kids(n, name)[0];
  const attr = (n, name) => { if (!n) return null; const a = [...n.attributes].find((x) => x.localName === name); return a ? a.value : null; };
  const val = (n, name) => attr(kid(n, name), 'val');
  const on = (n, name) => { const c = kid(n, name); return !!c && !['0', 'false', 'none'].includes(attr(c, 'val')); };

  async function parse(buf) {
    const z = await App.zip.read(buf), doc = z.xml('word/document.xml'); if (!doc) throw new Error('docx');
    const relMap = {}; const rx = z.xml('word/_rels/document.xml.rels');
    if (rx) [...rx.documentElement.children].forEach((r) => (relMap[r.getAttribute('Id')] = r.getAttribute('Target')));
    const styleNames = {}; const sx = z.xml('word/styles.xml');
    if (sx) kids(sx.documentElement, 'style').forEach((s) => (styleNames[attr(s, 'styleId')] = (val(s, 'name') || '').toLowerCase()));
    const numFmt = {}; const nx = z.xml('word/numbering.xml');
    if (nx) { const abs = {}; kids(nx.documentElement, 'abstractNum').forEach((a) => (abs[attr(a, 'abstractNumId')] = val(kid(a, 'lvl'), 'numFmt'))); kids(nx.documentElement, 'num').forEach((n) => (numFmt[attr(n, 'numId')] = abs[val(n, 'abstractNumId')])); }

    const run = (r) => {
      const p = kid(r, 'rPr'); let inner = '';
      for (const c of r.children) {
        if (c.localName === 't') inner += App.esc(c.textContent);
        else if (c.localName === 'tab') inner += '&emsp;';
        else if (c.localName === 'br') inner += attr(c, 'type') === 'page' ? '<div class="page-break" contenteditable="false"></div>' : '<br>';
        else if (c.localName === 'drawing' || c.localName === 'pict') {
          const blip = c.getElementsByTagNameNS('*', 'blip')[0], id = blip && attr(blip, 'embed'), target = id && relMap[id];
          if (target) {
            const path = target.startsWith('/') ? target.slice(1) : 'word/' + target, bytes = z.bytes(path), ext = path.split('.').pop().toLowerCase();
            const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml' }[ext];
            const ext2 = c.getElementsByTagNameNS('*', 'extent')[0], w = ext2 ? Math.round(+attr(ext2, 'cx') / 9525) : 0;
            if (bytes && mime) inner += `<img src="${App.bytesDataUrl(bytes, mime)}"${w ? ` style="width:${w}px"` : ''}>`;
          }
        }
      }
      if (!inner || !p) return inner;
      let css = '';
      const face = attr(kid(p, 'rFonts'), 'ascii'); if (face && !/^(Malgun Gothic|맑은 고딕|Calibri|Consolas)$/.test(face)) css += `font-family:${face.replace(/["';<>]/g, '')};`;
      const col = val(p, 'color'); if (col && col !== 'auto') css += `color:#${col};`;
      const fill = attr(kid(p, 'shd'), 'fill'); if (fill && fill !== 'auto') css += `background-color:#${fill};`;
      if (kid(p, 'highlight')) css += `background-color:${val(p, 'highlight')};`;
      const sz = val(p, 'sz'); if (sz && +sz !== 22 && +sz !== 20 && +sz !== 21) css += `font-size:${Math.round((+sz / 1.5) * 10) / 10}px;`;
      if (css) inner = `<span style="${App.esc(css)}">${inner}</span>`;
      if (on(p, 'b')) inner = `<b>${inner}</b>`; if (on(p, 'i')) inner = `<i>${inner}</i>`;
      if (on(p, 'u')) inner = `<u>${inner}</u>`; if (on(p, 'strike')) inner = `<s>${inner}</s>`;
      const va = val(p, 'vertAlign'); if (va === 'superscript') inner = `<sup>${inner}</sup>`; if (va === 'subscript') inner = `<sub>${inner}</sub>`;
      return inner;
    };
    const runs = (n) => {
      let out = '';
      for (const c of n.children) {
        if (c.localName === 'r') out += run(c);
        else if (c.localName === 'hyperlink') { const url = relMap[attr(c, 'id')]; const inner = runs(c); out += url && /^(https?:|mailto:)/i.test(url) ? `<a href="${App.esc(url)}">${inner}</a>` : inner; }
        else if (['ins', 'smartTag', 'sdt', 'sdtContent', 'fldSimple'].includes(c.localName)) out += runs(c);
      }
      return out;
    };
    function blocks(parent) {
      let out = ''; const stack = []; // 열려 있는 목록
      const closeTo = (n) => { while (stack.length > n) out += `</li></${stack.pop()}>`; };
      for (const el of parent.children) {
        if (el.localName === 'p') {
          if (el.previousElementSibling && el.previousElementSibling.localName === 'tbl' && !el.getElementsByTagNameNS('*', 't').length && !el.getElementsByTagNameNS('*', 'br').length && !el.getElementsByTagNameNS('*', 'drawing').length) continue;
          const pp = kid(el, 'pPr'), np = kid(pp, 'numPr'), sid = val(pp, 'pStyle'), sname = styleNames[sid] || (sid || '').toLowerCase();
          const jc = val(pp, 'jc'), align = { center: 'center', right: 'right', end: 'right', both: 'justify' }[jc];
          const sp = kid(pp, 'spacing'), line = +attr(sp, 'line'), left = +(attr(kid(pp, 'ind'), 'left') || attr(kid(pp, 'ind'), 'start') || 0);
          const rules = (align ? `text-align:${align};` : '') + (line && line !== 300 && line !== 240 && line !== 276 && line !== 259 && (attr(sp, 'lineRule') || 'auto') === 'auto' ? `line-height:${Math.round((line / 240) * 100) / 100};` : '') + (left && !np && !/quote/.test(sname) ? `margin-left:${Math.round(left / 15)}px;` : '');
          const css = rules ? ` style="${rules}"` : '';
          const inner = runs(el);
          if (np && val(np, 'numId') !== '0') {
            const lvl = +(val(np, 'ilvl') || 0), tag = numFmt[val(np, 'numId')] === 'bullet' ? 'ul' : 'ol';
            closeTo(lvl + 1);
            if (stack.length === lvl + 1) { if (stack[lvl] !== tag) { closeTo(lvl); out += `<${tag}>`; stack.push(tag); } else out += '</li>'; }
            while (stack.length < lvl + 1) { out += `<${tag}>`; stack.push(tag); if (stack.length < lvl + 1) out += '<li>'; }
            out += `<li${css}>${inner || '<br>'}`; continue;
          }
          closeTo(0);
          const h = /^heading ?([1-6])$/.exec(sname) || (sname === 'title' ? [0, 1] : null);
          if (kid(kid(pp, 'pBdr'), 'bottom') && !inner) out += '<hr>';
          else if (inner.startsWith('<div class="page-break"')) out += inner;
          else { const tag = h ? 'h' + Math.min(3, +h[1]) : sname.includes('quote') ? 'blockquote' : sname === 'code' ? 'pre' : 'p'; out += `<${tag}${css}>${inner || '<br>'}</${tag}>`; }
        } else if (el.localName === 'tbl') {
          closeTo(0);
          out += '<table><tbody>' + kids(el, 'tr').map((tr) => '<tr>' + kids(tr, 'tc').map((tc) => {
            const pr = kid(tc, 'tcPr'), span = +val(pr, 'gridSpan') || 1, fill = attr(kid(pr, 'shd'), 'fill');
            const inner = blocks(tc).replace(/^<p>([\s\S]*)<\/p>$/, (m, a) => (a.includes('<p>') ? m : a));
            return `<td${span > 1 ? ` colspan="${span}"` : ''}${fill && fill !== 'auto' ? ` style="background-color:#${fill}"` : ''}>${inner || '<br>'}</td>`;
          }).join('') + '</tr>').join('') + '</tbody></table>';
        } else if (el.localName === 'sdt') { closeTo(0); out += blocks(kid(el, 'sdtContent') || el); }
      }
      closeTo(0);
      return out;
    }
    // ☐/☑ 로 시작하는 문단은 체크리스트로 복원
    const out = new DOMParser().parseFromString('<body>' + blocks(kid(doc.documentElement, 'body')) + '</body>', 'text/html').body;
    let list = null;
    [...out.children].forEach((el) => {
      const m = el.tagName === 'P' && /^([☐☑])\s?/.exec(el.textContent);
      if (!m) { list = null; return; }
      if (!list) { list = out.ownerDocument.createElement('ul'); list.className = 'checklist'; el.before(list); }
      const li = out.ownerDocument.createElement('li'); if (m[1] === '☑') li.className = 'done';
      const w = out.ownerDocument.createTreeWalker(el, 4), t = w.nextNode(); if (t) t.nodeValue = t.nodeValue.replace(/^[☐☑]\s?/, '');
      li.append(...el.childNodes); list.appendChild(li); el.remove();
    });
    return App.clean(out.innerHTML);
  }

  App.docx = { build, parse };
})();
