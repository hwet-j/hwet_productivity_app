/* Excel(.xlsx) 내보내기/가져오기: 여러 시트 · 수식 · 서식 · 병합 · 틀 고정 · 열 너비 · 필터 */
(function () {
  const X = App.xml, L = () => App.sheetLib;
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
  // 시트 이름 제약 (Excel: 31자, []:*?/\ 불가)
  const sheetName = (n, used) => {
    let base = String(n || 'Sheet').replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Sheet', s = base, i = 2;
    while (used.has(s.toLowerCase())) s = base.slice(0, 27) + ' ' + i++;
    used.add(s.toLowerCase()); return s;
  };

  function numFmtCode(f) {
    const dec = f.dec, z = (d) => (d > 0 ? '.' + '0'.repeat(d) : '');
    switch (f.nf) {
      case 'number': return '#,##0' + z(dec ?? 2);
      case 'currency': return '"₩"#,##0' + z(dec ?? 0);
      case 'percent': return '0' + z(dec ?? 0) + '%';
      case 'date': return 'yyyy-mm-dd';
      case 'time': return (f.el ? '[h]' : 'hh') + ':mm' + (f.sec ? ':ss' : '');
      case 'datetime': return 'yyyy-mm-dd hh:mm' + (f.sec ? ':ss' : '');
      case 'text': return '@';
      default: return dec != null ? '0' + z(dec) : null;
    }
  }

  function styleBook() {
    const fonts = ['<font><sz val="11"/><name val="Malgun Gothic"/></font>'], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
    const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'], fmts = [], xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
    const idx = (arr, x) => { let i = arr.indexOf(x); if (i < 0) i = arr.push(x) - 1; return i; };
    const cache = new Map(), dxfs = [];
    return {
      dxfs,
      of(f) {
        if (!f || !Object.keys(f).length) return 0;
        const key = JSON.stringify(f); if (cache.has(key)) return cache.get(key);
        const col = App.hex6(f.color), bg = App.hex6(f.bg);
        const font = idx(fonts, `<font>${f.b ? '<b/>' : ''}${f.i ? '<i/>' : ''}${f.u ? '<u/>' : ''}<sz val="11"/>${col ? `<color rgb="FF${col}"/>` : ''}<name val="Malgun Gothic"/></font>`);
        const fill = bg ? idx(fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${bg}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
        const side = (n, on) => (on ? `<${n} style="thin"><color rgb="FF333333"/></${n}>` : `<${n}/>`);
        const border = idx(borders, `<border>${side('left', f.bd || f.bl)}${side('right', f.bd || f.br)}${side('top', f.bd || f.bt)}${side('bottom', f.bd || f.bb)}<diagonal/></border>`);
        const code = numFmtCode(f); let num = 0;
        if (code === '@') num = 49; else if (code) num = 164 + idx(fmts, code);
        const align = f.al && f.al !== 'auto' || f.wrap ? `<alignment${f.al && f.al !== 'auto' ? ` horizontal="${f.al}"` : ''}${f.wrap ? ' wrapText="1"' : ''} vertical="center"/>` : '';
        const id = idx(xfs, `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"${num ? ' applyNumberFormat="1"' : ''} applyFont="1" applyFill="1" applyBorder="1"${align ? ' applyAlignment="1">' + align + '</xf>' : '/>'}`);
        cache.set(key, id); return id;
      },
      xml: () => `${HEAD}<styleSheet ${NS}>${fmts.length ? `<numFmts count="${fmts.length}">${fmts.map((c, i) => `<numFmt numFmtId="${164 + i}" formatCode="${X(c)}"/>`).join('')}</numFmts>` : ''}<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${dxfs.length ? `<dxfs count="${dxfs.length}">${dxfs.join('')}</dxfs>` : ''}</styleSheet>`,
    };
  }

  // 표 스타일은 셀 서식으로 옮겨 담음
  const TABLE = { blue: ['#4263eb', '#edf2ff'], green: ['#2f9e44', '#ebfbee'], orange: ['#f76707', '#fff4e6'], gray: ['#495057', '#f1f3f5'] };
  function withTables(pg) {
    const fmt = Object.assign({}, pg.fmt);
    (pg.tables || []).forEach((t) => {
      const s = TABLE[t.style]; if (!s) return;
      for (let r = t.r1; r <= t.r2; r++) for (let c = t.c1; c <= t.c2; c++) {
        const ref = L().refOf(c, r), f = fmt[ref] || {};
        if (r === t.r1) fmt[ref] = Object.assign({ bg: s[0], color: '#ffffff', b: 1 }, f);
        else if (t.banded !== false && (r - t.r1) % 2 === 1) fmt[ref] = Object.assign({ bg: s[1] }, f);
      }
    });
    return fmt;
  }

  /* doc: 시트 문서(d), values(pageId) → (ref) => 계산값 */
  function build(doc, values) {
    const { parseRef, refOf, colName, mapRefs } = L();
    const pages = doc.pages.map((p) => (p.id === doc.active ? Object.assign({}, doc, { id: p.id, name: p.name }) : p));
    const used = new Set(), names = pages.map((p) => sheetName(p.name, used));
    const renamed = new Map(pages.map((p, i) => [p.name.toLowerCase(), names[i]]));
    const st = styleBook(), files = {}, defined = [];
    const count = { drawing: 0, chart: 0, media: 0, exts: new Set() }; let skipped = 0;
    pages.forEach((pg, n) => {
      const fmt = withTables(pg), val = values(pg.id), rows = new Map();
      const refs = new Set([...Object.keys(pg.cells || {}), ...Object.keys(fmt)]);
      refs.forEach((ref) => { const p = parseRef(ref); if (!p) return; if (!rows.has(p.r)) rows.set(p.r, []); rows.get(p.r).push([p.c, ref]); });
      let data = '';
      const hid = pg.hidden || { r: [], c: [] };
      hid.r.forEach((r) => { if (!rows.has(r)) rows.set(r, []); });
      [...rows.keys()].sort((a, b) => a - b).forEach((r) => {
        data += `<row r="${r + 1}"${hid.r.includes(r) ? ' hidden="1"' : ''}>`;
        rows.get(r).sort((a, b) => a[0] - b[0]).forEach(([, ref]) => {
          const raw = (pg.cells || {})[ref], f = fmt[ref], s = st.of(f), sa = s ? ` s="${s}"` : '';
          if (raw == null || raw === '') { data += `<c r="${ref}"${sa}/>`; return; }
          const v = val(ref);
          if (typeof raw === 'string' && raw[0] === '=') {
            let formula = mapRefs(raw.slice(1), (c, row, ac, ar, sn) => (sn !== null && renamed.has(sn.toLowerCase()) && renamed.get(sn.toLowerCase()) !== sn ? { c, r: row, sn: renamed.get(sn.toLowerCase()) } : false));
            // Excel 2010 이후 함수는 파일에 _xlfn. 접두사가 있어야 인식됨 (문자열 안은 바꾸지 않음)
            formula = formula.split(/("[^"]*")/).map((part, i) => (i % 2 ? part : part.replace(/\bAVG\(/gi, 'AVERAGE(').replace(/(?<![A-Za-z0-9_.])(CONCAT|CONCATENATE|TEXTJOIN|IFS|SWITCH|MAXIFS|MINIFS|XLOOKUP)\(/gi, (m, fn) => '_xlfn.' + (/^concatenate$/i.test(fn) ? 'CONCAT' : fn.toUpperCase()) + '('))).join('');
            const t = typeof v === 'number' ? '' : typeof v === 'boolean' ? ' t="b"' : String(v).startsWith('#') ? ' t="e"' : ' t="str"';
            data += `<c r="${ref}"${sa}${t}><f>${X(formula)}</f><v>${X(typeof v === 'boolean' ? +v : v)}</v></c>`;
          } else if (typeof v === 'number') data += `<c r="${ref}"${sa}><v>${v}</v></c>`;
          else data += `<c r="${ref}"${sa} t="inlineStr"><is><t xml:space="preserve">${X(String(raw).replace(/^'/, ''))}</t></is></c>`;
        });
        data += '</row>';
      });
      const cols = [...new Set([...Object.keys(pg.colw || {}).map(Number), ...hid.c])].map((c) => [c, (pg.colw || {})[c] || 100]).sort((a, b) => a[0] - b[0]);
      const fz = pg.freeze || {}, pane = fz.r || fz.c ? `<pane${fz.c ? ` xSplit="${fz.c}"` : ''}${fz.r ? ` ySplit="${fz.r}"` : ''} topLeftCell="${refOf(fz.c || 0, fz.r || 0)}" activePane="${fz.r && fz.c ? 'bottomRight' : fz.r ? 'bottomLeft' : 'topRight'}" state="frozen"/>` : '';
      const rg = (g) => `${refOf(g.c1, g.r1)}:${refOf(g.c2, g.r2)}`;
      const filter = (pg.tables || []).find((t) => t.filter);
      if (filter) defined.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${n}" hidden="1">${X("'" + names[n].replace(/'/g, "''") + "'")}!$${colName(filter.c1)}$${filter.r1 + 1}:$${colName(filter.c2)}$${filter.r2 + 1}</definedName>`);
      const dr = App.xlsxDraw.drawing(pg, names[n], val, files, count); skipped += dr.skipped;
      if (dr.n) files[`xl/worksheets/_rels/sheet${n + 1}.xml.rels`] = `${HEAD}<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}drawing" Target="../drawings/drawing${dr.n}.xml"/></Relationships>`;
      const valid = (pg.valid || []).filter((v) => v.list.join(',').length < 250);
      files[`xl/worksheets/sheet${n + 1}.xml`] = `${HEAD}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"${n === 0 ? ' tabSelected="1"' : ''}>${pane}</sheetView></sheetViews><sheetFormatPr defaultColWidth="13.6" defaultRowHeight="19.5" customHeight="1"/>${cols.length ? `<cols>${cols.map(([c, w]) => `<col min="${c + 1}" max="${c + 1}" width="${(Math.max(w - 5, 1) / 7).toFixed(2)}" customWidth="1"${hid.c.includes(c) ? ' hidden="1"' : ''}/>`).join('')}</cols>` : ''}<sheetData>${data}</sheetData>${filter ? `<autoFilter ref="${rg(filter)}"/>` : ''}${(pg.merges || []).length ? `<mergeCells count="${pg.merges.length}">${pg.merges.map((m) => `<mergeCell ref="${rg(m)}"/>`).join('')}</mergeCells>` : ''}${App.xlsxDraw.cfXml(pg.cf, st.dxfs)}${valid.length ? `<dataValidations count="${valid.length}">${valid.map((v) => `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${rg(v)}"><formula1>"${X(v.list.join(','))}"</formula1></dataValidation>`).join('')}</dataValidations>` : ''}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>${dr.n ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
    });
    files['xl/workbook.xml'] = `${HEAD}<workbook ${NS}><bookViews><workbookView activeTab="0"/></bookViews><sheets>${names.map((n, i) => `<sheet name="${X(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${defined.length ? `<definedNames>${defined.join('')}</definedNames>` : ''}<calcPr fullCalcOnLoad="1"/></workbook>`;
    files['xl/styles.xml'] = st.xml();
    files['xl/_rels/workbook.xml.rels'] = `${HEAD}<Relationships xmlns="${PKG}">${names.map((n, i) => `<Relationship Id="rId${i + 1}" Type="${REL}worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="${REL}styles" Target="styles.xml"/></Relationships>`;
    files['_rels/.rels'] = `${HEAD}<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    files['[Content_Types].xml'] = `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...count.exts].map((e) => `<Default Extension="${e}" ContentType="image/${e}"/>`).join('')}${Array.from({ length: count.drawing }, (_, i) => `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`).join('')}${Array.from({ length: count.chart }, (_, i) => `<Override PartName="/xl/charts/chart${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join('')}<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${names.map((n, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
    App.xlsx.lastSkipped = skipped;
    return App.zip.write(files);
  }

  /* ---------- 가져오기 ---------- */
  const all = (n, name) => (n ? [...n.getElementsByTagNameNS('*', name)] : []);
  const one = (n, name) => all(n, name)[0];
  const kids = (n, name) => (n ? [...n.children].filter((c) => c.localName === name) : []);
  const BUILTIN = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 18: 'h:mm', 19: 'h:mm:ss', 20: 'h:mm', 21: 'h:mm:ss', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss', 14: 'yyyy-mm-dd', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 22: 'yyyy-mm-dd hh:mm', 49: '@' };
  function fmtFromCode(code) {
    if (!code || code === 'General') return {};
    if (code === '@') return { nf: 'text' };
    const plain = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    const dec = (/\.(0+)/.exec(plain) || [, ''])[1].length;
    const elapsed = /\[h+\]/i.test(code), body = code.replace(/"[^"]*"|\\./g, '').replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, '');
    if (/h|s/i.test(body.replace(/General/i, '')) && !/[0#?]/.test(body.replace(/s\.0+/i, 's'))) {
      const o = { nf: /[yd]/i.test(body) ? 'datetime' : 'time' }; if (elapsed) o.el = 1; if (/s/i.test(body)) o.sec = 1; return o;
    }
    if (/[ymd]/i.test(plain) && !/[0#]/.test(plain)) return { nf: 'date' };
    if (plain.includes('%')) return { nf: 'percent', dec };
    if (/₩|\$|\\\\|€|¥/.test(code)) return { nf: 'currency', dec };
    if (plain.includes(',')) return { nf: 'number', dec };
    return dec ? { dec } : {};
  }
  const rgb = (c) => { const v = ((c && c.getAttribute('rgb')) || '').slice(-6); return /^[0-9a-f]{6}$/i.test(v) ? '#' + v.toLowerCase() : null; };

  async function parse(buf) {
    const { parseRef, refOf, shiftFormula, MAXC, MAXR } = L();
    const z = await App.zip.read(buf), wb = z.xml('xl/workbook.xml'); if (!wb) throw new Error('xlsx');
    const rels = {}; all(z.xml('xl/_rels/workbook.xml.rels'), 'Relationship').forEach((r) => (rels[r.getAttribute('Id')] = r.getAttribute('Target')));
    const shared = all(z.xml('xl/sharedStrings.xml'), 'si').map((si) => all(si, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join(''));
    const styles = z.xml('xl/styles.xml'), codes = {};
    all(styles, 'numFmt').forEach((n) => (codes[n.getAttribute('numFmtId')] = n.getAttribute('formatCode')));
    const fonts = kids(one(styles, 'fonts'), 'font'), fills = kids(one(styles, 'fills'), 'fill'), borders = kids(one(styles, 'borders'), 'border');
    const xfs = kids(one(styles, 'cellXfs'), 'xf').map((x) => {
      const f = {}, font = fonts[+x.getAttribute('fontId')], fill = fills[+x.getAttribute('fillId')], bd = borders[+x.getAttribute('borderId')];
      if (font) { if (one(font, 'b')) f.b = 1; if (one(font, 'i')) f.i = 1; if (one(font, 'u')) f.u = 1; const c = rgb(one(font, 'color')); if (c && c !== '#000000') f.color = c; }
      const pat = one(fill, 'patternFill'); if (pat && pat.getAttribute('patternType') === 'solid') { const c = rgb(one(pat, 'fgColor')); if (c) f.bg = c; }
      if (bd) { const has = (n) => { const e = kids(bd, n)[0]; return !!(e && e.getAttribute('style')); }; const t = has('top'), b = has('bottom'), l = has('left'), r = has('right'); if (t && b && l && r) f.bd = true; else { if (t) f.bt = 1; if (b) f.bb = 1; if (l) f.bl = 1; if (r) f.br = 1; } }
      const id = x.getAttribute('numFmtId'); Object.assign(f, fmtFromCode(codes[id] || BUILTIN[id]));
      const al = one(x, 'alignment'); if (al) { const h = al.getAttribute('horizontal'); if (['left', 'center', 'right'].includes(h)) f.al = h; if (al.getAttribute('wrapText') === '1') f.wrap = 1; }
      return f;
    });
    const range = (s) => { const [a, b] = String(s).replace(/\$/g, '').split(':'), p = parseRef(a), q = parseRef(b || a); return p && q ? { c1: p.c, r1: p.r, c2: q.c, r2: q.r } : null; };
    let skipped = 0, extras = 0;
    const pages = all(wb, 'sheet').map((s, n) => {
      const target = rels[s.getAttributeNS(REL.slice(0, -1), 'id') || s.getAttribute('r:id')] || `worksheets/sheet${n + 1}.xml`;
      const part = target.startsWith('/') ? target.slice(1) : 'xl/' + target, x = z.xml(part);
      const pg = { id: App.uid() + n, name: s.getAttribute('name'), cells: {}, fmt: {}, colw: {}, images: [], cols: 26, rows: 100, tables: [], merges: [], cf: [], valid: [], charts: [], freeze: { r: 0, c: 0 } };
      const sharedF = {}; let mc = 0, mr = 0;
      all(x, 'c').forEach((c) => {
        const ref = c.getAttribute('r'), p = parseRef(ref || ''); if (!p) { if (ref) skipped++; return; }
        const f = xfs[+c.getAttribute('s') || 0]; if (f && Object.keys(f).length) pg.fmt[ref] = Object.assign({}, f);
        const t = c.getAttribute('t'), v = kids(c, 'v')[0], fe = kids(c, 'f')[0];
        let raw = null;
        if (fe) {
          const si = fe.getAttribute('si');
          if (fe.textContent) { raw = '=' + fe.textContent.replace(/_xlfn\./g, ''); if (si !== null) sharedF[si] = { raw, p }; }
          else if (si !== null && sharedF[si]) raw = shiftFormula(sharedF[si].raw, p.c - sharedF[si].p.c, p.r - sharedF[si].p.r);
        }
        if (raw === null) {
          if (t === 's') raw = shared[+(v && v.textContent)] ?? '';
          else if (t === 'inlineStr') raw = all(c, 't').map((e) => e.textContent).join('');
          else if (t === 'b') raw = v && v.textContent === '1' ? 'TRUE' : 'FALSE';
          else raw = v ? v.textContent : '';
        }
        // 파일에서 '문자'인 값은 수식이나 숫자로 바뀌지 않게 표시
        if (!fe && (t === 's' || t === 'inlineStr' || t === 'str') && (raw[0] === '=' || raw[0] === "'" || (raw.trim() !== '' && !isNaN(Number(raw))))) raw = "'" + raw;
        if (raw !== '') { pg.cells[ref] = raw; mc = Math.max(mc, p.c); mr = Math.max(mr, p.r); }
      });
      const hid = { r: all(x, 'row').filter((e) => /^(1|true)$/.test(e.getAttribute('hidden'))).map((e) => +e.getAttribute('r') - 1).filter((r) => r >= 0 && r < MAXR), c: [] };
      all(x, 'col').forEach((e) => { if (/^(1|true)$/.test(e.getAttribute('hidden'))) for (let i = +e.getAttribute('min') - 1; i < Math.min(+e.getAttribute('max'), MAXC); i++) hid.c.push(i); });
      // 필터로 숨겨진 행은 필터 조건이 옮겨지지 않으므로 표시함
      if (one(x, 'filterColumn')) hid.r = [];
      if (hid.r.length || hid.c.length) pg.hidden = hid;
      all(x, 'col').forEach((e) => { const w = +e.getAttribute('width'); if (!w) return; for (let i = +e.getAttribute('min') - 1; i < Math.min(+e.getAttribute('max'), 60); i++) pg.colw[i] = Math.round(w * 7 + 5); });
      all(x, 'mergeCell').forEach((e) => { const g = range(e.getAttribute('ref')); if (g) pg.merges.push(g); });
      const pane = one(x, 'pane'); if (pane && /frozen/.test(pane.getAttribute('state') || '')) pg.freeze = { r: +pane.getAttribute('ySplit') || 0, c: +pane.getAttribute('xSplit') || 0 };
      const af = one(x, 'autoFilter'); if (af) { const g = range(af.getAttribute('ref')); if (g) pg.tables.push(Object.assign({ id: App.uid(), style: 'none', filter: true, banded: false, hid: {} }, g)); }
      all(x, 'dataValidation').forEach((e) => { const f1 = one(e, 'formula1'), m = f1 && /^"(.*)"$/.exec(f1.textContent); if (e.getAttribute('type') === 'list' && m) String(e.getAttribute('sqref')).split(' ').forEach((s2) => { const g = range(s2); if (g) pg.valid.push(Object.assign({ id: App.uid(), list: m[1].split(',') }, g)); }); });
      const cf = App.xlsxDraw.readCf(x, styles); pg.cf = cf.rules; extras += cf.skipped + App.xlsxDraw.readDrawing(z, part, x, pg);
      pg.rows = Math.min(MAXR, Math.max(100, mr + 20)); pg.cols = Math.min(MAXC, Math.max(26, mc + 4));
      return pg;
    });
    if (!pages.length) throw new Error('xlsx');
    return { pages, skipped, extras, maxRows: MAXR, colName: refOf };
  }

  App.xlsx = { build, parse };
})();
