/* xlsx 부가 요소: 조건부 서식 · 차트 · 이미지 (내보내기/가져오기) */
(function () {
  const X = App.xml, L = () => App.sheetLib;
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const A = 'http://schemas.openxmlformats.org/drawingml/2006/main', C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
  const XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
  // 화면 격자 크기(px): 행 머리글 너비, 열 머리글 높이, 행 높이, 기본 열 너비
  const HW = 44, HH = 26, RH = 26, CW = 100, EMU = 9525;
  const OPS = { gt: 'greaterThan', lt: 'lessThan', ge: 'greaterThanOrEqual', le: 'lessThanOrEqual', eq: 'equal', ne: 'notEqual', between: 'between' };
  const EXT = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif' };
  const COLORS = ['4263EB', 'F76707', '2F9E44', 'E03131', '7048E8', '1098AD', 'F59F00', 'D6336C'];

  const all = (n, name) => (n ? [...n.getElementsByTagNameNS('*', name)] : []);
  const one = (n, name) => all(n, name)[0];
  const kids = (n, name) => (n ? [...n.children].filter((c) => c.localName === name) : []);
  const kid = (n, name) => kids(n, name)[0];
  const rangeOf = (s) => {
    const [a, b] = String(s).replace(/\$/g, '').split(':'), p = L().parseRef(a), q = L().parseRef(b || a);
    return p && q ? { c1: Math.min(p.c, q.c), r1: Math.min(p.r, q.r), c2: Math.max(p.c, q.c), r2: Math.max(p.r, q.r) } : null;
  };
  const refs = (g) => L().refOf(g.c1, g.r1) + ':' + L().refOf(g.c2, g.r2);

  /* ---------- 조건부 서식 ---------- */
  function cfXml(rules, dxfs) {
    const list = rules || [];
    const dxf = (r) => {
      const fg = App.hex6(r.color), bg = App.hex6(r.bg);
      const x = `<dxf><font>${r.bold ? '<b/>' : ''}${fg ? `<color rgb="FF${fg}"/>` : ''}</font>${bg ? `<fill><patternFill patternType="solid"><bgColor rgb="FF${bg}"/></patternFill></fill>` : ''}</dxf>`;
      let i = dxfs.indexOf(x); if (i < 0) i = dxfs.push(x) - 1; return i;
    };
    const lit = (v) => (v !== '' && !isNaN(Number(v)) ? String(Number(v)) : '"' + String(v).replace(/"/g, '""') + '"');
    return list.map((r, i) => {
      const first = L().refOf(r.c1, r.r1), pri = `priority="${list.length - i}"`; // 화면은 뒤 규칙이 우선
      let rule = '';
      if (r.type === 'cmp' && OPS[r.op]) rule = `<cfRule type="cellIs" dxfId="${dxf(r)}" ${pri} operator="${OPS[r.op]}"><formula>${X(lit(r.v1))}</formula>${r.op === 'between' ? `<formula>${X(lit(r.v2))}</formula>` : ''}</cfRule>`;
      else if (r.type === 'text') rule = `<cfRule type="containsText" dxfId="${dxf(r)}" ${pri} operator="containsText" text="${X(r.v1)}"><formula>${X(`NOT(ISERROR(SEARCH("${String(r.v1).replace(/"/g, '""')}",${first})))`)}</formula></cfRule>`;
      else if (r.type === 'blank') rule = `<cfRule type="containsBlanks" dxfId="${dxf(r)}" ${pri}><formula>LEN(TRIM(${first}))=0</formula></cfRule>`;
      else if (r.type === 'dup') rule = `<cfRule type="duplicateValues" dxfId="${dxf(r)}" ${pri}/>`;
      else if (r.type === 'bar') rule = `<cfRule type="dataBar" ${pri}><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FF${App.hex6(r.strong) || '339AF0'}"/></dataBar></cfRule>`;
      else if (r.type === 'scale') rule = `<cfRule type="colorScale" ${pri}><colorScale><cfvo type="min"/><cfvo type="max"/><color rgb="FFFFFFFF"/><color rgb="FF${App.hex6(r.strong) || '51CF66'}"/></colorScale></cfRule>`;
      return rule ? `<conditionalFormatting sqref="${refs(r)}">${rule}</conditionalFormatting>` : '';
    }).join('');
  }

  function readCf(sheetXml, styles) {
    const dxfs = kids(one(styles, 'dxfs'), 'dxf'), rgb = (e) => { const v = ((e && e.getAttribute('rgb')) || '').slice(-6); return /^[0-9a-f]{6}$/i.test(v) ? '#' + v.toLowerCase() : null; };
    const found = []; let skipped = 0;
    all(sheetXml, 'conditionalFormatting').forEach((cf) => {
      String(cf.getAttribute('sqref') || '').split(/\s+/).forEach((sq) => {
        const g = rangeOf(sq); if (!g) return;
        kids(cf, 'cfRule').forEach((e) => {
          const type = e.getAttribute('type'), d = dxfs[+e.getAttribute('dxfId')], f = kids(e, 'formula').map((x) => x.textContent);
          const fill = one(d, 'patternFill'), font = one(d, 'font');
          const bg = rgb(one(fill, 'bgColor')) || rgb(one(fill, 'fgColor')) || '';
          const r = Object.assign({ id: App.uid() + found.length, bg, color: rgb(one(font, 'color')) || (bg ? '#1f2328' : ''), bold: !!one(font, 'b'), op: '', v1: '', v2: '' }, g);
          const unq = (s) => (/^".*"$/.test(s || '') ? s.slice(1, -1).replace(/""/g, '"') : s);
          const op = Object.keys(OPS).find((k) => OPS[k] === e.getAttribute('operator'));
          if (type === 'cellIs' && op && f.length && f.every((s) => /^(-?[\d.]+|".*")$/.test(s))) Object.assign(r, { type: 'cmp', op, v1: unq(f[0]), v2: unq(f[1] || '') });
          else if (type === 'containsText') Object.assign(r, { type: 'text', v1: e.getAttribute('text') || '' });
          else if (type === 'containsBlanks' || (type === 'expression' && /^LEN\(TRIM\([A-Z$0-9]+\)\)=0$/i.test(f[0] || ''))) r.type = 'blank';
          else if (type === 'duplicateValues') r.type = 'dup';
          else if (type === 'dataBar') Object.assign(r, { type: 'bar', strong: rgb(one(e, 'color')) || '#339af0' });
          else if (type === 'colorScale') { const cs = all(e, 'color'); Object.assign(r, { type: 'scale', strong: rgb(cs[cs.length - 1]) || '#51cf66' }); }
          else { skipped++; return; }
          found.push({ r, pri: +e.getAttribute('priority') || 0 });
        });
      });
    });
    return { rules: found.sort((a, b) => b.pri - a.pri).map((x) => x.r), skipped };
  }

  /* ---------- 차트 ---------- */
  function chartXml(ch, sheet, val) {
    const { refOf, colName } = L(), isNum = (v) => typeof v === 'number';
    const rows = []; for (let r = ch.r1; r <= ch.r2; r++) { const row = []; for (let c = ch.c1; c <= ch.c2; c++) row.push(val(refOf(c, r))); rows.push(row); }
    const header = rows[0].slice(1).some((v) => typeof v === 'string' && v !== '') && rows.length > 1 && !rows[0].slice(1).some(isNum);
    const body = header ? rows.slice(1) : rows, labelCol = body.length && body.every((r) => !isNum(r[0])) && rows[0].length > 1;
    const top = ch.r1 + (header ? 1 : 0), q = "'" + sheet.replace(/'/g, "''") + "'";
    const col = (c) => `${q}!$${colName(c)}$${top + 1}:$${colName(c)}$${ch.r2 + 1}`;
    const strCache = (a) => `<c:strCache><c:ptCount val="${a.length}"/>${a.map((v, i) => `<c:pt idx="${i}"><c:v>${X(v)}</c:v></c:pt>`).join('')}</c:strCache>`;
    const numCache = (a) => `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${a.length}"/>${a.map((v, i) => `<c:pt idx="${i}"><c:v>${isNum(v) ? v : 0}</c:v></c:pt>`).join('')}</c:numCache>`;
    const cat = labelCol ? `<c:cat><c:strRef><c:f>${X(col(ch.c1))}</c:f>${strCache(body.map((r) => String(r[0])))}</c:strRef></c:cat>` : '';
    const fill = (rgb) => `<c:spPr><a:solidFill><a:srgbClr val="${rgb}"/></a:solidFill></c:spPr>`;
    const stroke = (rgb) => `<c:spPr><a:ln w="28575"><a:solidFill><a:srgbClr val="${rgb}"/></a:solidFill></a:ln></c:spPr>`;
    let ser = '', n = 0;
    for (let c = ch.c1 + (labelCol ? 1 : 0); c <= ch.c2; c++, n++) {
      if (ch.type === 'pie' && n) break;
      const k = c - ch.c1, rgb = COLORS[n % COLORS.length];
      const tx = header ? `<c:tx><c:strRef><c:f>${X(`${q}!$${colName(c)}$${ch.r1 + 1}`)}</c:f>${strCache([String(rows[0][k])])}</c:strRef></c:tx>` : '';
      const style = ch.type === 'pie' ? '' : ch.type === 'line' ? stroke(rgb) : fill(rgb);
      const pts = ch.type === 'pie' ? body.map((_, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/>${fill(COLORS[i % COLORS.length])}</c:dPt>`).join('') : '';
      ser += `<c:ser><c:idx val="${n}"/><c:order val="${n}"/>${tx}${style}${ch.type === 'bar' ? '<c:invertIfNegative val="0"/>' : ''}${pts}${cat}<c:val><c:numRef><c:f>${X(col(c))}</c:f>${numCache(body.map((r) => r[k]))}</c:numRef></c:val>${ch.type === 'line' ? '<c:smooth val="0"/>' : ''}</c:ser>`;
    }
    const ax = '<c:axId val="1"/><c:axId val="2"/>';
    const plot = ch.type === 'pie' ? `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`
      : ch.type === 'line' ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/>${ax}</c:lineChart>`
        : ch.type === 'area' ? `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}${ax}</c:areaChart>`
          : `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${ser}${ax}</c:barChart>`;
    const axes = ch.type === 'pie' ? '' : '<c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="1"/><c:crossAx val="2"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:numFmt formatCode="General" sourceLinked="1"/><c:crossAx val="1"/></c:valAx>';
    const title = ch.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${X(ch.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>';
    const legend = ch.type === 'pie' || n > 1 ? '<c:legend><c:legendPos val="t"/><c:overlay val="0"/></c:legend>' : '';
    return `${HEAD}<c:chartSpace xmlns:c="${C}" xmlns:a="${A}" xmlns:r="${REL.slice(0, -1)}"><c:chart>${title}<c:plotArea><c:layout/>${plot}${axes}</c:plotArea>${legend}<c:plotVisOnly val="1"/></c:chart></c:chartSpace>`;
  }

  /* 한 시트의 그림·차트 파트를 files 에 추가하고, 시트에서 연결할 drawing 번호를 돌려줌 */
  function drawing(pg, sheet, val, files, count) {
    const width = (c) => (pg.colw || {})[c] || CW;
    const from = (x, y) => {
      let c = 0, cx = Math.max(0, x - HW); while (cx >= width(c) && c < 16000) cx -= width(c++);
      const cy = Math.max(0, y - HH), r = Math.floor(cy / RH);
      return `<xdr:from><xdr:col>${c}</xdr:col><xdr:colOff>${Math.round(cx * EMU)}</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>${Math.round((cy - r * RH) * EMU)}</xdr:rowOff></xdr:from>`;
    };
    const anchor = (o, body) => `<xdr:oneCellAnchor>${from(o.x, o.y)}<xdr:ext cx="${Math.round(o.w * EMU)}" cy="${Math.round(o.h * EMU)}"/>${body}<xdr:clientData/></xdr:oneCellAnchor>`;
    let body = '', skipped = 0; const rels = [];
    const link = (type, target) => 'rId' + rels.push(`<Relationship Id="rId${rels.length + 1}" Type="${REL}${type}" Target="${target}"/>`);
    let id = 1;
    (pg.images || []).forEach((im) => {
      const data = App.dataUrlBytes(im.src), ext = data && EXT[data.mime]; if (!ext) { skipped++; return; }
      const name = `image${++count.media}.${ext}`; files['xl/media/' + name] = data.bytes; count.exts.add(ext);
      const rid = link('image', '../media/' + name); id++;
      body += anchor(im, `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="Picture ${id}"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${Math.round(im.w * EMU)}" cy="${Math.round(im.h * EMU)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>`);
    });
    (pg.charts || []).forEach((ch) => {
      const n = ++count.chart; files[`xl/charts/chart${n}.xml`] = chartXml(ch, sheet, val);
      const rid = link('chart', `../charts/chart${n}.xml`); id++;
      body += anchor(ch, `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="Chart ${id}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${C}"><c:chart xmlns:c="${C}" r:id="${rid}"/></a:graphicData></a:graphic></xdr:graphicFrame>`);
    });
    if (!body) return { n: 0, skipped };
    const n = ++count.drawing;
    files[`xl/drawings/drawing${n}.xml`] = `${HEAD}<xdr:wsDr xmlns:xdr="${XDR}" xmlns:a="${A}" xmlns:r="${REL.slice(0, -1)}">${body}</xdr:wsDr>`;
    files[`xl/drawings/_rels/drawing${n}.xml.rels`] = `${HEAD}<Relationships xmlns="${PKG}">${rels.join('')}</Relationships>`;
    return { n, skipped };
  }

  const resolve = (base, target) => {
    if (target.startsWith('/')) return target.slice(1);
    const out = base.split('/').slice(0, -1);
    target.split('/').forEach((s) => { if (s === '..') out.pop(); else if (s !== '.') out.push(s); });
    return out.join('/');
  };
  const relsOf = (z, part) => {
    const i = part.lastIndexOf('/'), m = {};
    all(z.xml(part.slice(0, i) + '/_rels/' + part.slice(i + 1) + '.rels'), 'Relationship').forEach((r) => (m[r.getAttribute('Id')] = resolve(part, r.getAttribute('Target'))));
    return m;
  };
  const relId = (e, name) => e && (e.getAttributeNS(REL.slice(0, -1), name) || e.getAttribute('r:' + name));

  function readChart(xml, sheet) {
    const plot = one(xml, 'plotArea'); if (!plot) return null;
    const type = one(plot, 'barChart') ? 'bar' : one(plot, 'lineChart') ? 'line' : one(plot, 'areaChart') ? 'area' : one(plot, 'pieChart') || one(plot, 'doughnutChart') ? 'pie' : null;
    if (!type) return null;
    const boxes = [];
    for (const f of all(plot, 'f')) {
      const m = /^(?:'((?:[^']|'')+)'|([^'!]+))!(.+)$/.exec(f.textContent.trim()); if (!m) return null;
      if ((m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2]).toLowerCase() !== sheet.toLowerCase()) return null; // 다른 시트 데이터는 지원하지 않음
      const g = rangeOf(m[3]); if (!g) return null; boxes.push(g);
    }
    if (!boxes.length) return null;
    const g = boxes.reduce((a, b) => ({ c1: Math.min(a.c1, b.c1), r1: Math.min(a.r1, b.r1), c2: Math.max(a.c2, b.c2), r2: Math.max(a.r2, b.r2) }));
    const title = all(kid(one(xml, 'chart'), 'title'), 't').map((t) => t.textContent).join('');
    return Object.assign({ id: App.uid(), type, title }, g);
  }

  function readDrawing(z, sheetPart, sheetXml, pg) {
    const d = one(sheetXml, 'drawing'); if (!d) return 0;
    const part = relsOf(z, sheetPart)[relId(d, 'id')], xml = part && z.xml(part); if (!xml) return 0;
    const rels = relsOf(z, part); let skipped = 0;
    const width = (c) => pg.colw[c] || CW;
    const point = (e) => {
      const n = (k) => +((kid(e, k) || {}).textContent || 0);
      let x = HW + n('colOff') / EMU; for (let c = 0; c < n('col'); c++) x += width(c);
      return { x: Math.round(x), y: Math.round(HH + n('row') * RH + n('rowOff') / EMU) };
    };
    [...xml.documentElement.children].forEach((a, i) => {
      let at, w, h; const ext = kid(a, 'ext');
      if (a.localName === 'absoluteAnchor') { const p = kid(a, 'pos'); at = { x: HW + Math.round(+p.getAttribute('x') / EMU), y: HH + Math.round(+p.getAttribute('y') / EMU) }; } else if (kid(a, 'from')) at = point(kid(a, 'from')); else return;
      if (ext) { w = +ext.getAttribute('cx') / EMU; h = +ext.getAttribute('cy') / EMU; } else if (kid(a, 'to')) { const to = point(kid(a, 'to')); w = to.x - at.x; h = to.y - at.y; }
      const own = one(kid(a, 'pic'), 'xfrm'), oe = own && kid(own, 'ext'); // 그림은 자체 크기가 열 너비 계산보다 정확함
      if (oe && +oe.getAttribute('cx') > 0) { w = +oe.getAttribute('cx') / EMU; h = +oe.getAttribute('cy') / EMU; }
      const box = Object.assign({}, at, { w: Math.max(20, Math.round(w || 200)), h: Math.max(20, Math.round(h || 150)) });
      const blip = one(a, 'blip'), cref = one(one(a, 'graphicData'), 'chart');
      if (blip) {
        const path = rels[relId(blip, 'embed')], bytes = path && z.bytes(path), type = path && path.split('.').pop().toLowerCase();
        const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif' }[type];
        if (bytes && mime) pg.images.push(Object.assign({ id: App.uid() + i, src: App.bytesDataUrl(bytes, mime) }, box)); else skipped++;
      } else if (cref) {
        const path = rels[relId(cref, 'id')], cx = path && z.xml(path), ch = cx && readChart(cx, pg.name);
        if (ch) pg.charts.push(Object.assign(ch, { id: ch.id + i }, box)); else skipped++;
      } else skipped++;
    });
    return skipped;
  }

  App.xlsxDraw = { cfXml, readCf, drawing, readDrawing };
})();
