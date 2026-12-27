/* PowerPoint(.pptx) 내보내기/가져오기 (PresentationML). 슬라이드 960×540px = 12192000×6858000 EMU, 1px = 1pt */
(function () {
  const X = App.xml, EMU = 12700;
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const CT = 'application/vnd.openxmlformats-officedocument.';
  const rels = (list) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((r, i) => `<Relationship Id="rId${i + 1}" Type="${REL}${r[0]}" Target="${X(r[1])}"${r[2] ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
  const PRST = { rect: 'rect', round: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', diamond: 'diamond', arrow: 'rightArrow', star: 'star5', bubble: 'wedgeRectCallout', line: 'line', linearrow: 'line' };
  const emu = (n) => Math.round(n * EMU);
  const fill = (c) => (c ? `<a:solidFill><a:srgbClr val="${c}"/></a:solidFill>` : '<a:noFill/>');

  /* HTML → DrawingML 문단 */
  function paragraphs(html, e, color) {
    const root = new DOMParser().parseFromString('<body>' + App.clean(html || '') + '</body>', 'text/html').body;
    const paras = []; let cur = null;
    const open = (o) => { cur = Object.assign({ runs: '', lvl: 0, list: null, al: null }, o); paras.push(cur); return cur; };
    const rpr = (s) => `<a:rPr lang="ko-KR" sz="${Math.round(s.size * 100)}" b="${s.b ? 1 : 0}" i="${s.i ? 1 : 0}"${s.u ? ' u="sng"' : ''}${s.strike ? ' strike="sngStrike"' : ''} dirty="0">${fill(s.color)}${s.font ? `<a:latin typeface="${X(s.font)}"/><a:ea typeface="${X(s.font)}"/>` : ''}</a:rPr>`;
    const walk = (n, s, ctx) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { const t = c.nodeValue.replace(/\s*\n\s*/g, ' '); if (t) { if (!cur) open(ctx); cur.runs += `<a:r>${rpr(s)}<a:t>${X(t)}</a:t></a:r>`; } continue; }
        if (c.nodeType !== 1) continue;
        const tag = c.tagName, st = c.style, ns = Object.assign({}, s);
        if (/^(B|STRONG|TH)$/.test(tag) || st.fontWeight === 'bold' || +st.fontWeight >= 600) ns.b = 1;
        if (/^(I|EM)$/.test(tag) || st.fontStyle === 'italic') ns.i = 1;
        if (tag === 'U' || /underline/.test(st.textDecoration)) ns.u = 1;
        if (/^(S|STRIKE)$/.test(tag)) ns.strike = 1;
        const col = App.hex6(st.color || c.getAttribute('color')); if (col) ns.color = col;
        const face = c.getAttribute('face') || st.fontFamily; if (face) ns.font = face.split(',')[0].replace(/["']/g, '');
        if (tag === 'BR') { if (c.nextSibling) { if (!cur) open(ctx); cur.runs += '<a:br/>'; } else if (!cur) open(ctx); continue; }
        if (tag === 'UL' || tag === 'OL') { cur = null; walk(c, ns, { lvl: ctx.list ? ctx.lvl + 1 : 0, list: tag, al: ctx.al }); cur = null; continue; }
        if (/^(DIV|P|LI|H[1-6]|TR)$/.test(tag)) { const cc = Object.assign({}, ctx, { al: st.textAlign || ctx.al }); cur = null; if (tag === 'LI') open(cc); walk(c, ns, cc); cur = null; continue; }
        if (tag === 'TD' || tag === 'TH') { if (cur && cur.runs) cur.runs += `<a:r>${rpr(ns)}<a:t>\t</a:t></a:r>`; }
        walk(c, ns, ctx);
      }
    };
    walk(root, { size: e.size || 24, b: e.bold, color, font: e.font }, {});
    if (!paras.length) open({});
    const algn = { center: 'ctr', right: 'r', justify: 'just', left: 'l' };
    return paras.map((p) => {
      const al = algn[p.al || e.align || 'left'] || 'l';
      const bullet = p.list ? `${p.list === 'OL' ? '<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod"/>' : '<a:buFont typeface="Arial"/><a:buChar char="•"/>'}` : '<a:buNone/>';
      const ind = p.list ? ` marL="${emu((e.size || 24) * (p.lvl + 1))}" indent="${-emu((e.size || 24) * 0.8)}"` : ' marL="0" indent="0"';
      return `<a:p><a:pPr algn="${al}" lvl="${Math.min(8, p.lvl)}"${ind}>${bullet}</a:pPr>${p.runs}<a:endParaRPr lang="ko-KR" sz="${Math.round((e.size || 24) * 100)}"/></a:p>`;
    }).join('');
  }

  async function build(deck) {
    const { colorOf } = App.slideKit, files = {}; let mediaN = 0; const exts = new Set();
    const hex = (c, s) => (c ? App.hex6(colorOf(c, s)) : null);
    deck.slides.forEach((s, n) => {
      const sr = [['slideLayout', '../slideLayouts/slideLayout1.xml']]; let id = 2, tree = '';
      const xfrm = (e, tag = 'a:xfrm') => `<${tag}${e.rot ? ` rot="${Math.round(e.rot * 60000)}"` : ''}><a:off x="${emu(e.x)}" y="${emu(e.y)}"/><a:ext cx="${emu(e.w)}" cy="${emu(e.h)}"/></${tag}>`;
      (s.els || []).forEach((e) => {
        const i = id++;
        if (e.type === 'image') {
          const d = App.dataUrlBytes(e.src); if (!d) return;
          const ext = d.mime.split('/')[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg'), name = `image${++mediaN}.${ext}`;
          files['ppt/media/' + name] = d.bytes; exts.add(ext); sr.push(['image', '../media/' + name]);
          tree += `<p:pic><p:nvPicPr><p:cNvPr id="${i}" name="Picture ${i}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId${sr.length}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(e)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
          return;
        }
        const tbl = /^\s*<table/i.test(e.html || '') && new DOMParser().parseFromString(App.clean(e.html), 'text/html').querySelector('table');
        const textColor = hex(e.color || (e.type === 'shape' && e.fill && e.fill !== 'bg' ? '#ffffff' : 'fg'), s);
        if (tbl) {
          const rows = [...tbl.querySelectorAll('tr')], cols = Math.max(1, ...rows.map((r) => r.cells.length)), cw = emu(e.w / cols), rh = emu(e.h / Math.max(1, rows.length));
          const line = (t) => `<a:${t} w="12700">${fill(hex('fg', s))}</a:${t}>`;
          tree += `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${i}" name="Table ${i}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${xfrm(e, 'p:xfrm')}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr/><a:tblGrid>${`<a:gridCol w="${cw}"/>`.repeat(cols)}</a:tblGrid>${rows.map((r) => `<a:tr h="${rh}">${Array.from({ length: cols }, (_, c) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${paragraphs(r.cells[c] ? r.cells[c].innerHTML : '', e, textColor)}</a:txBody><a:tcPr>${line('lnL')}${line('lnR')}${line('lnT')}${line('lnB')}<a:noFill/></a:tcPr></a:tc>`).join('')}</a:tr>`).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
          return;
        }
        const isLine = /^line/.test(e.shape || ''), geo = e.type === 'shape' ? PRST[e.shape] || 'rect' : 'rect';
        const box = isLine ? Object.assign({}, e, { y: e.y + e.h / 2, h: 0 }) : e;
        const sw = +e.sw || (isLine ? 3 : 0);
        const ln = sw ? `<a:ln w="${emu(sw)}">${fill(hex(e.stroke || 'fg', s))}${e.shape === 'linearrow' ? '<a:tailEnd type="triangle"/>' : ''}</a:ln>` : '';
        const anchor = { top: 't', middle: 'ctr', bottom: 'b' }[e.valign || (e.type === 'shape' ? 'middle' : 'top')];
        tree += `<p:sp><p:nvSpPr><p:cNvPr id="${i}" name="${e.type === 'shape' ? 'Shape' : 'TextBox'} ${i}"/><p:cNvSpPr${e.type === 'text' ? ' txBox="1"' : ''}/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(box)}<a:prstGeom prst="${geo}"><a:avLst/></a:prstGeom>${isLine ? '' : fill(hex(e.fill, s))}${ln}</p:spPr>${isLine ? '' : `<p:txBody><a:bodyPr wrap="square" lIns="${emu(8)}" rIns="${emu(8)}" tIns="${emu(4)}" bIns="${emu(4)}" anchor="${anchor}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paragraphs(e.html, e.type === 'shape' ? Object.assign({ align: 'center' }, e) : e, textColor)}</p:txBody>`}</p:sp>`;
      });
      const trans = { fade: '<p:fade/>', slide: '<p:push dir="l"/>', zoom: '<p:zoom dir="in"/>', flip: '<p:wipe dir="l"/>' }[s.trans];
      if (s.notes) {
        sr.push(['notesSlide', `../notesSlides/notesSlide${n + 1}.xml`]);
        files[`ppt/notesSlides/notesSlide${n + 1}.xml`] = `${HEAD}<p:notes ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${s.notes.split('\n').map((l) => `<a:p><a:r><a:rPr lang="ko-KR"/><a:t>${X(l)}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp></p:spTree></p:cSld></p:notes>`;
        files[`ppt/notesSlides/_rels/notesSlide${n + 1}.xml.rels`] = rels([['notesMaster', '../notesMasters/notesMaster1.xml'], ['slide', `../slides/slide${n + 1}.xml`]]);
      }
      files[`ppt/slides/slide${n + 1}.xml`] = `${HEAD}<p:sld ${NS}><p:cSld><p:bg><p:bgPr>${fill(App.hex6(s.bg) || 'FFFFFF')}<a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${trans ? `<p:transition spd="med">${trans}</p:transition>` : ''}</p:sld>`;
      files[`ppt/slides/_rels/slide${n + 1}.xml.rels`] = rels(sr);
    });

    const emptyTree = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree>';
    const clrMap = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
    const scheme = [['dk1', '000000'], ['lt1', 'FFFFFF'], ['dk2', '1F2937'], ['lt2', 'F3F4F6'], ['accent1', '5B5BD6'], ['accent2', 'E8590C'], ['accent3', '2F9E44'], ['accent4', 'F59F00'], ['accent5', '1098AD'], ['accent6', '9C36B5'], ['hlink', '1971C2'], ['folHlink', '7048E8']];
    const fonts = '<a:latin typeface="Malgun Gothic"/><a:ea typeface="Malgun Gothic"/><a:cs typeface=""/>';
    const x3 = (s) => s.repeat(3);
    files['ppt/theme/theme1.xml'] = `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Folio"><a:themeElements><a:clrScheme name="Folio">${scheme.map(([k, v]) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`).join('')}</a:clrScheme><a:fontScheme name="Folio"><a:majorFont>${fonts}</a:majorFont><a:minorFont>${fonts}</a:minorFont></a:fontScheme><a:fmtScheme name="Folio"><a:fillStyleLst>${x3('<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>')}</a:fillStyleLst><a:lnStyleLst>${x3('<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>')}</a:lnStyleLst><a:effectStyleLst>${x3('<a:effectStyle><a:effectLst/></a:effectStyle>')}</a:effectStyleLst><a:bgFillStyleLst>${x3('<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>')}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
    files['ppt/theme/theme2.xml'] = files['ppt/theme/theme1.xml'];
    files['ppt/slideMasters/slideMaster1.xml'] = `${HEAD}<p:sldMaster ${NS}><p:cSld>${emptyTree}</p:cSld>${clrMap}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`;
    files['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = rels([['slideLayout', '../slideLayouts/slideLayout1.xml'], ['theme', '../theme/theme1.xml']]);
    files['ppt/slideLayouts/slideLayout1.xml'] = `${HEAD}<p:sldLayout ${NS} type="blank"><p:cSld name="Blank">${emptyTree}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
    files['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = rels([['slideMaster', '../slideMasters/slideMaster1.xml']]);
    files['ppt/notesMasters/notesMaster1.xml'] = `${HEAD}<p:notesMaster ${NS}><p:cSld>${emptyTree}</p:cSld>${clrMap}</p:notesMaster>`;
    files['ppt/notesMasters/_rels/notesMaster1.xml.rels'] = rels([['theme', '../theme/theme2.xml']]);
    files['ppt/presentation.xml'] = `${HEAD}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>${deck.slides.map((s, n) => `<p:sldId id="${256 + n}" r:id="rId${n + 4}"/>`).join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;
    files['ppt/_rels/presentation.xml.rels'] = rels([['slideMaster', 'slideMasters/slideMaster1.xml'], ['notesMaster', 'notesMasters/notesMaster1.xml'], ['theme', 'theme/theme1.xml'], ...deck.slides.map((s, n) => ['slide', `slides/slide${n + 1}.xml`])]);
    files['_rels/.rels'] = rels([['officeDocument', 'ppt/presentation.xml']]);
    const over = (part, type) => `<Override PartName="/${part}" ContentType="${CT}${type}+xml"/>`;
    files['[Content_Types].xml'] = `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...exts].map((e) => `<Default Extension="${e}" ContentType="image/${e === 'jpg' ? 'jpeg' : e === 'svg' ? 'svg+xml' : e}"/>`).join('')}${over('ppt/presentation.xml', 'presentationml.presentation.main')}${over('ppt/slideMasters/slideMaster1.xml', 'presentationml.slideMaster')}${over('ppt/slideLayouts/slideLayout1.xml', 'presentationml.slideLayout')}${over('ppt/notesMasters/notesMaster1.xml', 'presentationml.notesMaster')}${over('ppt/theme/theme1.xml', 'theme')}${over('ppt/theme/theme2.xml', 'theme')}${deck.slides.map((s, n) => over(`ppt/slides/slide${n + 1}.xml`, 'presentationml.slide') + (s.notes ? over(`ppt/notesSlides/notesSlide${n + 1}.xml`, 'presentationml.notesSlide') : '')).join('')}</Types>`;
    return App.zip.write(files);
  }

  /* ---------- 가져오기 ---------- */
  const kids = (n, name) => (n ? [...n.children].filter((c) => c.localName === name) : []);
  const kid = (n, ...path) => path.reduce((x, name) => kids(x, name)[0], n);
  const all = (n, name) => (n ? [...n.getElementsByTagNameNS('*', name)] : []);
  const resolve = (base, target) => { if (target.startsWith('/')) return target.slice(1); const parts = base.split('/').slice(0, -1); target.split('/').forEach((p) => (p === '..' ? parts.pop() : parts.push(p))); return parts.join('/'); };

  async function parse(buf) {
    const z = await App.zip.read(buf), pres = z.xml('ppt/presentation.xml'); if (!pres) throw new Error('pptx');
    const relsOf = (part) => { const m = {}; const p = part.replace(/([^/]+)$/, '_rels/$1.rels'); all(z.xml(p), 'Relationship').forEach((r) => (m[r.getAttribute('Id')] = { type: r.getAttribute('Type').split('/').pop(), path: r.getAttribute('TargetMode') === 'External' ? r.getAttribute('Target') : resolve(part, r.getAttribute('Target')) })); return m; };
    const rid = (el, name = 'id') => el.getAttributeNS(REL.slice(0, -1), name) || el.getAttribute('r:' + name);
    const size = all(pres, 'sldSz')[0], kx = 960 / (+size.getAttribute('cx') || 12192000), ky = 540 / (+size.getAttribute('cy') || 6858000), ptpx = 960 / ((+size.getAttribute('cx') || 12192000) / EMU);
    const theme = {}; const th = z.xml('ppt/theme/theme1.xml');
    all(th, 'clrScheme')[0] && [...all(th, 'clrScheme')[0].children].forEach((c) => { const v = c.firstElementChild; theme[c.localName] = v.getAttribute('val') && v.localName === 'srgbClr' ? v.getAttribute('val') : v.getAttribute('lastClr'); });
    Object.assign(theme, { bg1: theme.lt1, tx1: theme.dk1, bg2: theme.lt2, tx2: theme.dk2 });
    const hex = (v) => (/^[0-9a-f]{6}$/i.test(v || '') ? '#' + v.toLowerCase() : null); // 파일의 색 값은 그대로 믿지 않음
    const color = (node) => { // solidFill → '#rrggbb'
      const f = kid(node, 'solidFill'); if (!f) return null; const c = f.firstElementChild; if (!c) return null;
      const v = c.localName === 'srgbClr' ? c.getAttribute('val') : c.localName === 'sysClr' ? c.getAttribute('lastClr') : theme[c.getAttribute('val')];
      return hex(v);
    };
    const presRels = relsOf('ppt/presentation.xml');
    const PH_DEF = { title: [60, 36, 840, 80, 44], ctrTitle: [80, 150, 800, 140, 60], subTitle: [120, 310, 720, 90, 28], body: [60, 144, 840, 350, 28] };
    const shapeName = Object.fromEntries(Object.entries(PRST).filter(([k]) => k !== 'linearrow').map(([k, v]) => [v, k]));

    return all(pres, 'sldId').map((sid) => {
      const path = presRels[rid(sid)].path, doc = z.xml(path), sr = relsOf(path);
      const layoutPath = (Object.values(sr).find((r) => r.type === 'slideLayout') || {}).path, layout = layoutPath && z.xml(layoutPath);
      const masterPath = layoutPath && (Object.values(relsOf(layoutPath)).find((r) => r.type === 'slideMaster') || {}).path, master = masterPath && z.xml(masterPath);
      const phOf = (sp) => all(kid(sp, 'nvSpPr') || kid(sp, 'nvPicPr'), 'ph')[0];
      const inherited = (ph) => { // 레이아웃/마스터의 자리표시자 위치
        for (const src of [layout, master]) {
          const hit = all(src, 'sp').find((sp) => { const p = phOf(sp); return p && ((ph.getAttribute('idx') && p.getAttribute('idx') === ph.getAttribute('idx')) || (ph.getAttribute('type') && p.getAttribute('type') === ph.getAttribute('type'))); });
          const x = hit && kid(hit, 'spPr', 'xfrm'); if (x) return x;
        }
        return null;
      };
      const geom = (x, tf) => {
        const off = kid(x, 'off'), ext = kid(x, 'ext'); if (!off || !ext) return null;
        return { x: Math.round((+off.getAttribute('x') * tf.sx + tf.dx) * kx), y: Math.round((+off.getAttribute('y') * tf.sy + tf.dy) * ky), w: Math.round(+ext.getAttribute('cx') * tf.sx * kx), h: Math.round(+ext.getAttribute('cy') * tf.sy * ky), rot: Math.round((+x.getAttribute('rot') || 0) / 60000) };
      };
      const textHtml = (body, defSize, bulletDef) => {
        let html = '', size = null, col = null, align = null; const open = [];
        const close = (n) => { while (open.length > n) html += `</${open.pop()}>`; };
        kids(body, 'p').forEach((p) => {
          const ppr = kid(p, 'pPr'), al = ppr && { ctr: 'center', r: 'right', just: 'justify' }[ppr.getAttribute('algn')]; if (al && !align) align = al;
          let inner = '';
          for (const r of p.children) {
            if (r.localName === 'br') { inner += '<br>'; continue; }
            if (r.localName !== 'r' && r.localName !== 'fld') continue;
            const rp = kid(r, 'rPr'); let t = App.esc(kid(r, 't') ? kid(r, 't').textContent : '');
            const sz = rp && +rp.getAttribute('sz') ? Math.round((+rp.getAttribute('sz') / 100) * ptpx) : null, c = rp && color(rp);
            if (sz && !size) size = sz; if (c && !col) col = c;
            const css = (sz && sz !== size ? `font-size:${sz}px;` : '') + (c && c !== col ? `color:${c};` : '');
            if (css) t = `<span style="${css}">${t}</span>`;
            if (rp && rp.getAttribute('b') === '1') t = `<b>${t}</b>`; if (rp && rp.getAttribute('i') === '1') t = `<i>${t}</i>`; if (rp && rp.getAttribute('u') && rp.getAttribute('u') !== 'none') t = `<u>${t}</u>`;
            inner += t;
          }
          const num = !!kid(ppr, 'buAutoNum'), bullet = inner && !kid(ppr, 'buNone') && (num || !!kid(ppr, 'buChar') || bulletDef), lvl = +((ppr && ppr.getAttribute('lvl')) || 0);
          if (bullet) {
            const tag = num ? 'ol' : 'ul'; close(lvl + 1); if (open.length === lvl + 1 && open[lvl] !== tag) close(lvl);
            while (open.length < lvl + 1) { html += `<${tag}>`; open.push(tag); }
            html += `<li>${inner}</li>`;
          } else { close(0); html += `<div>${inner || '<br>'}</div>`; }
        });
        close(0);
        return { html: html === '<div><br></div>' ? '' : html, size: size || defSize, color: col, align };
      };
      const els = [];
      const walk = (tree, tf) => {
        for (const n of tree.children) {
          if (n.localName === 'grpSp') {
            const x = kid(n, 'grpSpPr', 'xfrm'), o = kid(x, 'off'), e = kid(x, 'ext'), co = kid(x, 'chOff'), ce = kid(x, 'chExt');
            let t2 = tf; if (o && e && co && ce) { const sx = (+e.getAttribute('cx') / (+ce.getAttribute('cx') || 1)) * tf.sx, sy = (+e.getAttribute('cy') / (+ce.getAttribute('cy') || 1)) * tf.sy; t2 = { sx, sy, dx: tf.dx + +o.getAttribute('x') * tf.sx - +co.getAttribute('x') * sx, dy: tf.dy + +o.getAttribute('y') * tf.sy - +co.getAttribute('y') * sy }; }
            walk(n, t2);
          } else if (n.localName === 'sp' || n.localName === 'cxnSp') {
            const spPr = kid(n, 'spPr'), ph = phOf(n), type = ph ? ph.getAttribute('type') || 'body' : null;
            if (/^(dt|ftr|sldNum)$/.test(type || '')) continue;
            const x = kid(spPr, 'xfrm') || (ph && inherited(ph));
            const def = PH_DEF[type] || PH_DEF.body;
            const g = (x && geom(x, tf)) || (ph ? { x: def[0], y: def[1], w: def[2], h: def[3], rot: 0 } : null); if (!g) continue;
            const prst = kid(spPr, 'prstGeom'), name = n.localName === 'cxnSp' ? 'line' : shapeName[prst && prst.getAttribute('prst')] || 'rect';
            const ln = kid(spPr, 'ln'), isLine = name === 'line', style = kid(n, 'style');
            // 도형 색이 spPr에 없으면 테마 스타일(p:style)을 따름
            const ref = (tag) => { const r = kid(style, tag), c = r && r.firstElementChild; if (!c || r.getAttribute('idx') === '0') return null; return hex(c.localName === 'srgbClr' ? c.getAttribute('val') : theme[c.getAttribute('val')]); };
            const fc = color(spPr) || (!kid(spPr, 'noFill') && !kid(spPr, 'gradFill') && !kid(spPr, 'blipFill') ? ref('fillRef') : null);
            const lc = (ln && color(ln)) || (!kid(ln, 'noFill') ? ref('lnRef') : null);
            const body = kid(n, 'txBody'), t = body ? textHtml(body, ph ? def[4] : Math.round(18 * ptpx), type === 'body') : { html: '' };
            const anchor = { ctr: 'middle', b: 'bottom', t: 'top' }[body && kid(body, 'bodyPr') && kid(body, 'bodyPr').getAttribute('anchor')] || (type === 'ctrTitle' ? 'bottom' : type === 'title' ? 'middle' : null);
            const isText = !isLine && name === 'rect' && !fc && !lc;
            if (isText && !t.html) continue;
            const e = Object.assign({ id: App.uid(), type: isText ? 'text' : 'shape', html: t.html, size: t.size || 24, align: t.align || (type === 'ctrTitle' || type === 'subTitle' ? 'center' : isText ? 'left' : 'center') }, g);
            if (isLine && x && e.h > 4) { // 대각선은 회전한 선으로 변환
              const dx = ['1', 'true'].includes(x.getAttribute('flipH')) ? -e.w : e.w, dy = ['1', 'true'].includes(x.getAttribute('flipV')) ? -e.h : e.h;
              const cx = e.x + e.w / 2, cy = e.y + e.h / 2, len = Math.round(Math.hypot(dx, dy));
              Object.assign(e, { rot: Math.round((e.rot || 0) + (Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360, x: Math.round(cx - len / 2), y: Math.round(cy - 15), w: len, h: 30 });
            }
            if (anchor) e.valign = anchor; if (t.color || (t.html && ref('fontRef'))) e.color = t.color || ref('fontRef'); if (/title/i.test(type || '')) { e.bold = 1; e.ph = 'title'; }
            if (!isText) {
              const tail = ln && kid(ln, 'tailEnd');
              Object.assign(e, { shape: isLine && tail && tail.getAttribute('type') !== 'none' ? 'linearrow' : name, fill: fc || '', stroke: lc || '', sw: lc ? Math.max(1, Math.round((+(ln && ln.getAttribute('w')) || 12700) * kx)) : 0 });
              if (isLine && e.h < 24) { e.y -= Math.round((30 - e.h) / 2); e.h = 30; }
            }
            els.push(e);
          } else if (n.localName === 'pic') {
            const x = kid(n, 'spPr', 'xfrm'), blip = all(n, 'blip')[0], r = blip && sr[rid(blip, 'embed')]; if (!r) continue;
            const ph = phOf(n), g = (x && geom(x, tf)) || (ph && inherited(ph) && geom(inherited(ph), tf)); if (!g) continue;
            const ext = r.path.split('.').pop().toLowerCase(), mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' }[ext], bytes = z.bytes(r.path);
            if (mime && bytes) els.push(Object.assign({ id: App.uid(), type: 'image', src: App.bytesDataUrl(bytes, mime) }, g));
          } else if (n.localName === 'graphicFrame') {
            const tbl = all(n, 'tbl')[0], g = geom(kid(n, 'xfrm'), tf); if (!tbl || !g) continue;
            let size = null;
            const html = '<table><tbody>' + kids(tbl, 'tr').map((tr) => '<tr>' + kids(tr, 'tc').map((tc) => { const t = textHtml(kid(tc, 'txBody'), 20); size = size || t.size; return `<td>${t.html.replace(/^<div>([\s\S]*)<\/div>$/, (m, a) => (a.includes('<div>') ? m : a)) || '<br>'}</td>`; }).join('') + '</tr>').join('') + '</tbody></table>';
            els.push(Object.assign({ id: App.uid(), type: 'text', html, size: size || 20, align: 'left' }, g));
          }
        }
      };
      const tree = all(doc, 'spTree')[0]; if (tree) walk(tree, { sx: 1, sy: 1, dx: 0, dy: 0 });
      const bgOf = (d) => { const b = d && all(d, 'bgPr')[0]; return b ? color(b) : null; };
      const bg = bgOf(doc) || bgOf(layout) || bgOf(master) || '#ffffff';
      const h = App.hex6(bg), dark = parseInt(h.slice(0, 2), 16) * 0.299 + parseInt(h.slice(2, 4), 16) * 0.587 + parseInt(h.slice(4), 16) * 0.114 < 130;
      const notesPath = (Object.values(sr).find((r) => r.type === 'notesSlide') || {}).path;
      const noteSp = notesPath && all(z.xml(notesPath), 'sp').find((sp) => { const p = phOf(sp); return p && p.getAttribute('type') === 'body'; });
      const notes = noteSp ? kids(kid(noteSp, 'txBody'), 'p').map((p) => all(p, 't').map((t) => t.textContent).join('')).join('\n').trim() : '';
      const tr = all(doc, 'transition')[0], trName = tr && tr.firstElementChild && tr.firstElementChild.localName;
      return { id: App.uid(), bg, fg: dark ? '#f9fafb' : '#1f2937', accent: theme.accent1 ? '#' + theme.accent1 : '#5b5bd6', notes, trans: trName ? { fade: 'fade', push: 'slide', zoom: 'zoom', wipe: 'flip' }[trName] || 'fade' : '', els };
    });
  }

  App.pptx = { build, parse };
})();
