/* 스프레드시트: 수식 엔진(eval 미사용) + 서식 + 실행 취소 + 행/열 편집 + 이미지 */
(function () {
  const MAXC = 200, MAXR = 2000;
  const colName = (i) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)));
  const refOf = (c, r) => colName(c) + (r + 1);
  const colIdx = (s) => (s.length === 1 ? s.charCodeAt(0) - 65 : (s.charCodeAt(0) - 64) * 26 + s.charCodeAt(1) - 65);
  function parseRef(s) {
    const m = /^\$?([A-Z]{1,2})\$?(\d+)$/.exec(s);
    if (!m) return null;
    const c = colIdx(m[1]), r = +m[2] - 1;
    return c < MAXC && r >= 0 && r < MAXR ? { c, r } : null;
  }
  /* 날짜: 1899-12-30 기준 일련번호 */
  const D0 = Date.UTC(1899, 11, 30);
  // 00123, 전화번호, 19자리 번호처럼 숫자로 바꾸면 원문이 깨지는 값은 문자로 취급
  const isNumText = (raw) => {
    const s = String(raw).trim();
    if (s === '' || isNaN(Number(s)) || /^[+-]?0[0-9xob]/i.test(s)) return false;
    return s.replace(/e.*$/i, '').replace(/\D/g, '').replace(/^0+/, '').length <= 15 || s.includes('.');
  };
  const serial = (y, m, d) => Math.round((Date.UTC(y, m - 1, d) - D0) / 864e5);
  const dateOf = (n) => new Date(D0 + Math.floor(n) * 864e5);

  /* ---------- 토크나이저 / 파서 ---------- */
  function tokenize(s) {
    const t = []; let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }
      const rest = s.slice(i); let m;
      if (rest.startsWith('#REF!')) { t.push({ t: 'err', v: '#REF!' }); i += 5; continue; }
      if ((m = /^(?:'((?:[^']|'')+)'|([A-Za-z0-9_\u00C0-\uFFFF.]+))!/.exec(rest))) { t.push({ t: 'sheet', v: m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2] }); i += m[0].length; continue; }
      if ((m = /^\$?\d+:\$?\d+(?![A-Za-z0-9_.$!(])/.exec(rest))) { t.push({ t: 'rows', v: m[0].replace(/\$/g, '').split(':') }); i += m[0].length; continue; }
      if ((m = /^(\d+(\.\d+)?|\.\d+)/.exec(rest))) { t.push({ t: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
      if (ch === '"') {
        let j = i + 1, str = '';
        while (j < s.length && s[j] !== '"') str += s[j++];
        if (j >= s.length) throw '#ERR!';
        t.push({ t: 'str', v: str }); i = j + 1; continue;
      }
      if ((m = /^\$?[A-Za-z]{1,2}:\$?[A-Za-z]{1,2}(?![A-Za-z0-9_$(!])/.exec(rest))) { t.push({ t: 'cols', v: m[0].toUpperCase().replace(/\$/g, '').split(':') }); i += m[0].length; continue; }
      if ((m = /^\$?[A-Za-z]{1,2}\$?\d+(?![A-Za-z0-9_(])/.exec(rest))) { t.push({ t: 'ref', v: m[0].toUpperCase() }); i += m[0].length; continue; }
      if ((m = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(rest))) { t.push({ t: 'id', v: m[0].toUpperCase() }); i += m[0].length; continue; }
      const two = s.substr(i, 2);
      if (['<=', '>=', '<>'].includes(two)) { t.push({ t: 'op', v: two }); i += 2; continue; }
      if ('+-*/^&=<>(),:%;'.includes(ch)) { t.push({ t: 'op', v: ch === ';' ? ',' : ch }); i++; continue; }
      throw '#ERR!';
    }
    return t;
  }

  const sc = (v) => (Array.isArray(v) ? v[0] : v);
  const num = (v) => {
    v = sc(v);
    if (v === '' || v == null) return 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'number') return v;
    const n = Number(v);
    if (String(v).trim() === '' || isNaN(n)) throw '#VALUE!';
    return n;
  };
  const str = (v) => { v = sc(v); return typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v ?? ''); };
  const flat = (args) => args.flatMap((a) => (Array.isArray(a) ? a : [a]));
  const nums = (args) => flat(args).filter((v) => typeof v === 'number');
  const truthy = (v) => { v = sc(v); return typeof v === 'string' ? v !== '' && v.toUpperCase() !== 'FALSE' : !!v; };
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const rnd = (n, d, f) => { const p = 10 ** d; return f(n * p) / p; };
  const roundHalf = (x) => Math.sign(x) * Math.round(Math.abs(x) + Number.EPSILON);

  // 조건 함수는 '007' 같은 숫자 모양 문자도 숫자로 비교 (엑셀의 COUNTIF 와 같음)
  const asNum = (v) => (typeof v === 'string' && v.length <= 15 && /^\s*-?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : v);
  function crit(c) {
    c = sc(c);
    if (typeof c === 'number') return (v) => (typeof asNum(v) === 'number' ? asNum(v) === c : String(v).toLowerCase() === String(c));
    const m = /^(<=|>=|<>|<|>|=)?([\s\S]*)$/.exec(String(c)), op = m[1] || '=', rhs = m[2];
    // 16자리 넘는 번호(카드·계좌)는 숫자로 바꾸면 값이 달라지므로 글자 그대로 비교
    const n = rhs.trim() !== '' && !isNaN(Number(rhs)) && !/^\s*-?\d{16,}\s*$/.test(rhs) ? Number(rhs) : null;
    const re = /[*?]/.test(rhs) ? new RegExp('^' + rhs.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i') : null;
    return (raw) => {
      let v = raw;
      if (n !== null) {
        v = asNum(raw);
        if (typeof v !== 'number') return op === '<>';
        return { '=': v === n, '<>': v !== n, '<': v < n, '>': v > n, '<=': v <= n, '>=': v >= n }[op];
      }
      const s = String(v ?? ''), eq = re ? re.test(s) : s.toLowerCase() === rhs.toLowerCase();
      return op === '=' ? eq : op === '<>' ? !eq : false;
    };
  }
  function textFmt(v, f) {
    f = str(f);
    if (/[ymd]/i.test(f) && !/[0#]/.test(f)) {
      const d = dateOf(num(v));
      return f.replace(/yyyy|yy|mm|dd|m|d/gi, (t) => ({ yyyy: d.getUTCFullYear(), yy: String(d.getUTCFullYear()).slice(2), mm: App.pad(d.getUTCMonth() + 1), dd: App.pad(d.getUTCDate()), m: d.getUTCMonth() + 1, d: d.getUTCDate() }[t.toLowerCase()]));
    }
    const pct = f.includes('%'), dec = (f.split('.')[1] || '').replace(/[^0#]/g, '').length;
    return (num(v) * (pct ? 100 : 1)).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: f.includes(',') }) + (pct ? '%' : '');
  }
  const need = (a, n) => { if (a.length < n) throw '#ERR!'; };
  const FN = {
    SUM: (a) => sum(nums(a)),
    AVERAGE: (a) => { const n = nums(a); if (!n.length) throw '#DIV/0!'; return sum(n) / n.length; },
    MIN: (a) => { const n = nums(a); return n.length ? Math.min(...n) : 0; },
    MAX: (a) => { const n = nums(a); return n.length ? Math.max(...n) : 0; },
    COUNT: (a) => nums(a).length,
    COUNTA: (a) => flat(a).filter((v) => v !== '').length,
    COUNTBLANK: (a) => flat(a).filter((v) => v === '').length,
    PRODUCT: (a) => nums(a).reduce((x, y) => x * y, 1),
    SUMPRODUCT: (a) => { const L = a[0].length; return Array.from({ length: L }, (_, i) => a.reduce((p, r) => p * (typeof r[i] === 'number' ? r[i] : 0), 1)).reduce((x, y) => x + y, 0); },
    MEDIAN: (a) => { const n = nums(a).sort((x, y) => x - y); if (!n.length) throw '#NUM!'; const h = n.length >> 1; return n.length % 2 ? n[h] : (n[h - 1] + n[h]) / 2; },
    LARGE: (a) => { const n = nums([a[0]]).sort((x, y) => y - x), k = num(a[1]); if (k < 1 || k > n.length) throw '#NUM!'; return n[k - 1]; },
    SMALL: (a) => { const n = nums([a[0]]).sort((x, y) => x - y), k = num(a[1]); if (k < 1 || k > n.length) throw '#NUM!'; return n[k - 1]; },
    STDEV: (a) => { const n = nums(a); if (n.length < 2) throw '#DIV/0!'; const m = sum(n) / n.length; return Math.sqrt(sum(n.map((x) => (x - m) ** 2)) / (n.length - 1)); },
    ROUND: (a) => rnd(num(a[0]), a[1] === undefined ? 0 : num(a[1]), roundHalf),
    ROUNDUP: (a) => rnd(num(a[0]), a[1] === undefined ? 0 : num(a[1]), (x) => Math.sign(x) * Math.ceil(Math.abs(x) - 1e-12)),
    ROUNDDOWN: (a) => rnd(num(a[0]), a[1] === undefined ? 0 : num(a[1]), Math.trunc),
    TRUNC: (a) => rnd(num(a[0]), a[1] === undefined ? 0 : num(a[1]), Math.trunc),
    CEILING: (a) => { const s = num(a[1] ?? 1); return s ? Math.ceil(num(a[0]) / s) * s : 0; },
    FLOOR: (a) => { const s = num(a[1] ?? 1); return s ? Math.floor(num(a[0]) / s) * s : 0; },
    ABS: (a) => Math.abs(num(a[0])), INT: (a) => Math.floor(num(a[0])), SIGN: (a) => Math.sign(num(a[0])),
    SQRT: (a) => { const n = num(a[0]); if (n < 0) throw '#NUM!'; return Math.sqrt(n); },
    POWER: (a) => num(a[0]) ** num(a[1]), EXP: (a) => Math.exp(num(a[0])),
    LN: (a) => { const n = num(a[0]); if (n <= 0) throw '#NUM!'; return Math.log(n); },
    LOG: (a) => { const n = num(a[0]); if (n <= 0) throw '#NUM!'; return Math.log(n) / Math.log(a[1] === undefined ? 10 : num(a[1])); },
    LOG10: (a) => { const n = num(a[0]); if (n <= 0) throw '#NUM!'; return Math.log10(n); },
    PI: () => Math.PI, RAND: () => Math.random(),
    RANDBETWEEN: (a) => { const lo = Math.ceil(num(a[0])), hi = Math.floor(num(a[1])); return lo + Math.floor(Math.random() * (hi - lo + 1)); },
    MOD: (a) => { const d = num(a[1]); if (!d) throw '#DIV/0!'; const n = num(a[0]); return n - d * Math.floor(n / d); },
    NOT: (a) => !truthy(a[0]), AND: (a) => flat(a).every(truthy), OR: (a) => flat(a).some(truthy),
    ISNUMBER: (a) => typeof sc(a[0]) === 'number', ISTEXT: (a) => typeof sc(a[0]) === 'string' && sc(a[0]) !== '', ISBLANK: (a) => sc(a[0]) === '',
    CONCAT: (a) => flat(a).map(str).join(''),
    TEXTJOIN: (a) => flat(a.slice(2)).filter((v) => !truthy(a[1]) || v !== '').map(str).join(str(a[0])),
    LEN: (a) => str(a[0]).length, UPPER: (a) => str(a[0]).toUpperCase(), LOWER: (a) => str(a[0]).toLowerCase(),
    PROPER: (a) => str(a[0]).toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase()),
    TRIM: (a) => str(a[0]).trim().replace(/\s+/g, ' '),
    LEFT: (a) => str(a[0]).slice(0, a[1] === undefined ? 1 : num(a[1])),
    RIGHT: (a) => { const s = str(a[0]), n = a[1] === undefined ? 1 : num(a[1]); return n ? s.slice(-n) : ''; },
    MID: (a) => str(a[0]).substr(num(a[1]) - 1, num(a[2])),
    FIND: (a) => { const i = str(a[1]).indexOf(str(a[0]), a[2] === undefined ? 0 : num(a[2]) - 1); if (i < 0) throw '#VALUE!'; return i + 1; },
    SEARCH: (a) => { const i = str(a[1]).toLowerCase().indexOf(str(a[0]).toLowerCase(), a[2] === undefined ? 0 : num(a[2]) - 1); if (i < 0) throw '#VALUE!'; return i + 1; },
    SUBSTITUTE: (a) => str(a[0]).split(str(a[1])).join(str(a[2])),
    REPT: (a) => str(a[0]).repeat(Math.max(0, num(a[1]))),
    VALUE: (a) => { const s = str(a[0]).replace(/,/g, '').trim(); if (s === '' || isNaN(Number(s))) throw '#VALUE!'; return Number(s); },
    TEXT: (a) => textFmt(a[0], a[1]),
    TODAY: () => { const n = new Date(); return serial(n.getFullYear(), n.getMonth() + 1, n.getDate()); },
    NOW: () => { const n = new Date(); return serial(n.getFullYear(), n.getMonth() + 1, n.getDate()) + (n.getHours() * 3600 + n.getMinutes() * 60 + n.getSeconds()) / 86400; },
    DATE: (a) => serial(num(a[0]), num(a[1]), num(a[2])),
    YEAR: (a) => dateOf(num(a[0])).getUTCFullYear(), MONTH: (a) => dateOf(num(a[0])).getUTCMonth() + 1, DAY: (a) => dateOf(num(a[0])).getUTCDate(),
    WEEKDAY: (a) => dateOf(num(a[0])).getUTCDay() + 1,
    SUMIF: (a) => { need(a, 2); const f = crit(a[1]), s = a[2] || a[0]; return sum(a[0].map((v, i) => (f(v) && typeof s[i] === 'number' ? s[i] : 0))); },
    COUNTIF: (a) => { need(a, 2); const f = crit(a[1]); return flat([a[0]]).filter(f).length; },
    AVERAGEIF: (a) => { need(a, 2); const f = crit(a[1]), s = a[2] || a[0], x = a[0].map((v, i) => (f(v) ? s[i] : null)).filter((v) => typeof v === 'number'); if (!x.length) throw '#DIV/0!'; return sum(x) / x.length; },
    MATCH: (a) => {
      const arr = flat([a[1]]), t = sc(a[0]), mt = a[2] === undefined ? 1 : num(a[2]);
      const eq = (v) => (typeof v === 'string' && typeof t === 'string' ? v.toLowerCase() === t.toLowerCase() : v === t);
      if (mt === 0) { const i = arr.findIndex(eq); if (i < 0) throw '#N/A'; return i + 1; }
      let best = -1; arr.forEach((v, i) => { if (v !== '' && typeof v === typeof t && (mt > 0 ? v <= t : v >= t)) best = i; });
      if (best < 0) throw '#N/A'; return best + 1;
    },
    INDEX: (a) => { const arr = a[0], w = arr.w || arr.length, r = num(a[1]), c = a[2] === undefined ? (arr.h === 1 ? 0 : 1) : num(a[2]); const rr = arr.h === 1 && a[2] === undefined ? 1 : r, cc = arr.h === 1 && a[2] === undefined ? r : c; if (rr < 1 || cc < 1 || cc > w || rr > (arr.h || 1)) throw '#REF!'; return arr[(rr - 1) * w + cc - 1]; },
    VLOOKUP: (a) => {
      need(a, 3); const t = sc(a[0]), arr = a[1], w = arr.w || 1, h = arr.h || arr.length, col = num(a[2]), exact = a[3] !== undefined && !truthy(a[3]);
      if (col < 1 || col > w) throw '#REF!';
      let row = -1;
      for (let r = 0; r < h; r++) { const v = arr[r * w]; if (typeof v === 'string' && typeof t === 'string' ? v.toLowerCase() === t.toLowerCase() : v === t) { row = r; break; } if (!exact && v !== '' && typeof v === typeof t && v <= t) row = r; }
      if (row < 0) throw '#N/A'; return arr[row * w + col - 1];
    },
    HLOOKUP: (a) => {
      need(a, 3); const t = sc(a[0]), arr = a[1], w = arr.w || arr.length, row = num(a[2]), exact = a[3] !== undefined && !truthy(a[3]);
      if (row < 1 || row > (arr.h || 1)) throw '#REF!';
      let cc = -1;
      for (let c = 0; c < w; c++) { const v = arr[c]; if (v === t || (typeof v === 'string' && typeof t === 'string' && v.toLowerCase() === t.toLowerCase())) { cc = c; break; } if (!exact && v !== '' && typeof v === typeof t && v <= t) cc = c; }
      if (cc < 0) throw '#N/A'; return arr[(row - 1) * w + cc];
    },
  };
  const condRows = (pairs) => { // [범위, 조건, 범위, 조건…] 을 모두 만족하는 위치
    if (!pairs.length || pairs.length % 2) throw '#VALUE!';
    const tests = []; for (let i = 0; i < pairs.length; i += 2) tests.push([flat([pairs[i]]), crit(pairs[i + 1])]);
    if (tests.some((t) => t[0].length !== tests[0][0].length)) throw '#VALUE!';
    return tests[0][0].map((_, i) => i).filter((i) => tests.every(([r, f]) => f(r[i])));
  };
  const picks = (values, pairs) => { const v = flat([values]); return condRows(pairs).map((i) => v[i]).filter((x) => typeof x === 'number'); };
  Object.assign(FN, {
    TRUE: () => true, FALSE: () => false, NA: () => { throw '#N/A'; },
    SUMIFS: (a) => sum(picks(a[0], a.slice(1))), COUNTIFS: (a) => condRows(a).length,
    AVERAGEIFS: (a) => { const n = picks(a[0], a.slice(1)); if (!n.length) throw '#DIV/0!'; return sum(n) / n.length; },
    MAXIFS: (a) => { const n = picks(a[0], a.slice(1)); return n.length ? Math.max(...n) : 0; },
    MINIFS: (a) => { const n = picks(a[0], a.slice(1)); return n.length ? Math.min(...n) : 0; },
    IFS: (a) => { for (let i = 0; i + 1 < a.length; i += 2) if (truthy(a[i])) return a[i + 1]; throw '#N/A'; },
    SWITCH: (a) => { const t = sc(a[0]); let i = 1; for (; i + 1 < a.length; i += 2) if (sc(a[i]) === t) return a[i + 1]; if (i < a.length) return a[i]; throw '#N/A'; },
    XLOOKUP: (a) => {
      need(a, 3); const t = sc(a[0]), keys = flat([a[1]]), vals = flat([a[2]]), low = (v) => (typeof v === 'string' ? v.toLowerCase() : v);
      const i = keys.findIndex((k) => low(k) === low(t)); if (i >= 0) return vals[i];
      if (a.length > 3) return a[3]; throw '#N/A';
    },
  });
  FN.AVG = FN.AVERAGE; FN.CONCATENATE = FN.CONCAT;
  const FN_GROUPS = {
    '수학': 'SUM AVERAGE MIN MAX COUNT COUNTA COUNTBLANK PRODUCT SUMPRODUCT MEDIAN LARGE SMALL STDEV ROUND ROUNDUP ROUNDDOWN CEILING FLOOR ABS INT MOD POWER SQRT EXP LN LOG10 PI RAND RANDBETWEEN',
    '조건': 'IF IFS IFERROR SWITCH AND OR NOT SUMIF SUMIFS COUNTIF COUNTIFS AVERAGEIF AVERAGEIFS MAXIFS MINIFS ISNUMBER ISTEXT ISBLANK ISERROR',
    '찾기': 'VLOOKUP XLOOKUP HLOOKUP INDEX MATCH',
    '텍스트': 'CONCAT TEXTJOIN LEN LEFT RIGHT MID FIND SEARCH SUBSTITUTE UPPER LOWER PROPER TRIM REPT VALUE TEXT',
    '날짜': 'TODAY NOW DATE YEAR MONTH DAY WEEKDAY',
  };

  function compile(src) {
    const tk = tokenize(src); let p = 0;
    const isOp = (...v) => tk[p] && tk[p].t === 'op' && v.includes(tk[p].v);
    function expr() {
      let l = cat();
      while (isOp('=', '<>', '<', '>', '<=', '>=')) {
        const op = tk[p++].v, L = l, R = cat();
        l = (c) => {
          let a = sc(L(c)), b = sc(R(c));
          if (typeof a === 'string' && typeof b === 'string') { a = a.toLowerCase(); b = b.toLowerCase(); }
          if (a === '' && typeof b === 'number') a = 0;
          if (b === '' && typeof a === 'number') b = 0;
          return { '=': a === b, '<>': a !== b, '<': a < b, '>': a > b, '<=': a <= b, '>=': a >= b }[op];
        };
      }
      return l;
    }
    function cat() { let l = add(); while (isOp('&')) { tk[p++]; const L = l, R = add(); l = (c) => str(L(c)) + str(R(c)); } return l; }
    function add() {
      let l = mul();
      while (isOp('+', '-')) { const op = tk[p++].v, L = l, R = mul(); l = op === '+' ? (c) => num(L(c)) + num(R(c)) : (c) => num(L(c)) - num(R(c)); }
      return l;
    }
    function mul() {
      let l = pow();
      while (isOp('*', '/')) {
        const op = tk[p++].v, L = l, R = pow();
        l = op === '*' ? (c) => num(L(c)) * num(R(c)) : (c) => { const d = num(R(c)); if (d === 0) throw '#DIV/0!'; return num(L(c)) / d; };
      }
      return l;
    }
    function pow() { let l = unary(); while (isOp('^')) { tk[p++]; const L = l, R = unary(); l = (c) => num(L(c)) ** num(R(c)); } return l; }
    function unary() {
      if (isOp('-')) { tk[p++]; const u = unary(); return (c) => -num(u(c)); }
      if (isOp('+')) { tk[p++]; return unary(); }
      let v = primary();
      while (isOp('%')) { tk[p++]; const V = v; v = (c) => num(V(c)) / 100; }
      return v;
    }
    function primary() {
      const t = tk[p++];
      if (!t) throw '#ERR!';
      if (t.t === 'err') throw t.v;
      if (t.t === 'num' || t.t === 'str') return () => t.v;
      if (t.t === 'sheet') {
        const a = tk[p++]; if (a && a.t === 'cols') return (c) => c.cols(a.v[0], a.v[1], t.v);
        if (a && a.t === 'rows') return (c) => c.rows(a.v[0], a.v[1], t.v);
        if (!a || a.t !== 'ref') throw '#ERR!';
        if (isOp(':')) { tk[p++]; const e = tk[p++]; if (!e || e.t !== 'ref') throw '#ERR!'; return (c) => c.range(a.v, e.v, t.v); }
        return (c) => c.cell(a.v, t.v);
      }
      if (t.t === 'cols') return (c) => c.cols(t.v[0], t.v[1]);
      if (t.t === 'rows') return (c) => c.rows(t.v[0], t.v[1]);
      if (t.t === 'ref') {
        if (isOp(':')) { tk[p++]; const e = tk[p++]; if (!e || e.t !== 'ref') throw '#ERR!'; return (c) => c.range(t.v, e.v); }
        return (c) => c.cell(t.v);
      }
      if (t.t === 'id') {
        if (isOp('(')) {
          tk[p++]; const args = [];
          if (!isOp(')')) { do { args.push(expr()); } while (isOp(',') && tk[p++]); }
          if (!isOp(')')) throw '#ERR!';
          tk[p++];
          if (t.v === 'IF') return (c) => (truthy(args[0](c)) ? (args[1] ? args[1](c) : true) : args[2] ? args[2](c) : false);
          if (t.v === 'IFERROR') return (c) => { try { const v = args[0](c); return isErr(sc(v)) ? args[1](c) : v; } catch (e) { return args[1] ? args[1](c) : ''; } };
          if (t.v === 'ISERROR') return (c) => { try { args[0](c); return false; } catch (e) { return true; } };
          const f = FN[t.v]; if (!f) throw '#NAME?';
          return (c) => f(args.map((a) => a(c)));
        }
        if (t.v === 'TRUE') return () => true;
        if (t.v === 'FALSE') return () => false;
        throw '#NAME?';
      }
      if (t.v === '(') { const e = expr(); if (!isOp(')')) throw '#ERR!'; tk[p++]; return e; }
      throw '#ERR!';
    }
    const f = expr();
    if (p < tk.length) throw '#ERR!';
    return f;
  }
  const ccache = new Map();
  const getCompiled = (src) => {
    let f = ccache.get(src);
    if (!f) { try { f = compile(src); } catch (e) { const er = typeof e === 'string' ? e : '#ERR!'; f = () => { throw er; }; } ccache.set(src, f); }
    return f;
  };
  const isErr = (v) => typeof v === 'string' && /^#[A-Z0\/!?]+$/.test(v);

  const extent = (cells) => Object.keys(cells || {}).reduce((n, k) => { const p = cells[k] === '' ? null : parseRef(k); return p ? { r: Math.max(n.r, p.r + 1), c: Math.max(n.c, p.c) } : n; }, { r: 1, c: 0 });
  function engine(cells, fmts, other, usedSize) { // usedSize: 열·행 전체 참조가 훑는 크기 (모든 시트 공통이라 범위 길이가 같음)
    let size = null;
    const used = () => size || (size = usedSize ? usedSize() : extent(cells));
    const memo = new Map(), stack = new Set();
    const ctx = {
      cell(ref, sheet) {
        let v;
        if (sheet != null) { const o = other && other(sheet); if (!o) throw '#REF!'; v = o.val(ref); } else v = val(ref);
        if (isErr(v)) throw v; return v;
      },
      range(a, b, sheet) {
        const A = parseRef(a.replace(/\$/g, '')), B = parseRef(b.replace(/\$/g, ''));
        if (!A || !B) throw '#REF!';
        const out = [], c1 = Math.min(A.c, B.c), c2 = Math.max(A.c, B.c), r1 = Math.min(A.r, B.r), r2 = Math.max(A.r, B.r);
        for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) out.push(ctx.cell(refOf(c, r), sheet));
        out.w = c2 - c1 + 1; out.h = r2 - r1 + 1; return out;
      },
      cols(a, b, sheet) {
        return ctx.range(a + '1', b + used().r, sheet);
      },
      rows(a, b, sheet) { return ctx.range('A' + a, colName(used().c) + b, sheet); },
    };
    function val(ref) {
      ref = ref.replace(/\$/g, '');
      if (!parseRef(ref)) return '#REF!';
      if (memo.has(ref)) return memo.get(ref);
      if (stack.has(ref)) return '#CYCLE!';
      const raw = cells[ref]; let v;
      if (raw == null || raw === '') v = '';
      else if (typeof raw === 'string' && raw[0] === "'") v = raw.slice(1); // Excel 방식의 문자 표시
      else if (typeof raw === 'string' && raw[0] === '=') {
        stack.add(ref);
        try { v = sc(getCompiled(raw.slice(1))(ctx)); } catch (e) { v = typeof e === 'string' ? e : '#ERR!'; }
        stack.delete(ref);
      } else if (isNumText(raw) && !(fmts && fmts[ref] && fmts[ref].nf === 'text')) v = Number(raw);
      else v = raw;
      memo.set(ref, v); return v;
    }
    return { val };
  }
  /* 통합 문서: 시트(탭)별 엔진을 묶어 `시트이름!A1` 참조를 계산 */
  function makeBook(d) {
    let max = null;
    const usedSize = () => max || (max = d.pages.map((p) => extent(p.id === d.active ? d.cells : p.cells)).reduce((x, y) => ({ r: Math.max(x.r, y.r), c: Math.max(x.c, y.c) })));
    const engs = new Map(), find = (n) => d.pages.find((p) => p.name.toLowerCase() === String(n).toLowerCase());
    const get = (pg) => {
      let e = engs.get(pg.id);
      if (!e) { const src = pg.id === d.active ? d : pg; e = engine(src.cells || {}, src.fmt || {}, (n) => { const q = find(n); return q ? get(q) : null; }, usedSize); engs.set(pg.id, e); }
      return e;
    };
    const root = get(d.pages.find((p) => p.id === d.active));
    return { val: root.val, page: (id) => get(d.pages.find((p) => p.id === id)) };
  }
  function display(v, f) {
    if (v === '' || v == null) return '';
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    if (typeof v !== 'number') return String(v);
    if (!isFinite(v)) return '#NUM!';
    const nf = (f && f.nf) || 'general', dec = f && f.dec;
    const loc = (n, d) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    switch (nf) {
      case 'number': return loc(v, dec ?? 2);
      case 'currency': return (v < 0 ? '-' : '') + '₩' + loc(Math.abs(v), dec ?? 0);
      case 'percent': return loc(v * 100, dec ?? 0) + '%';
      case 'date': { const d = dateOf(v); return `${d.getUTCFullYear()}-${App.pad(d.getUTCMonth() + 1)}-${App.pad(d.getUTCDate())}`; }
      case 'time': case 'datetime': {
        const sec = Math.round(v * 86400), day = Math.floor(sec / 86400), rest = sec - day * 86400;
        const hh = f.el ? Math.floor(sec / 3600) : Math.floor(rest / 3600), tail = `:${App.pad(Math.floor(rest / 60) % 60)}${f.sec ? ':' + App.pad(rest % 60) : ''}`;
        if (nf === 'time') return (f.el ? String(hh) : App.pad(hh)) + tail;
        const d = dateOf(day); return `${d.getUTCFullYear()}-${App.pad(d.getUTCMonth() + 1)}-${App.pad(d.getUTCDate())} ${App.pad(hh)}${tail}`;
      }
      default: return dec != null ? v.toFixed(dec) : String(+v.toPrecision(12));
    }
  }
  App.sheetEngine = { engine, display, FN_GROUPS };

  /* 수식 안의 셀 참조 변환 (채우기/붙여넣기/행·열 삽입 삭제) */
  const SHEET_PFX = "(?:'(?:[^']|'')+'|[A-Za-z0-9_\\u00C0-\\uFFFF.]+)!";
  const quoteSheet = (n) => (/^[A-Za-z0-9_À-￿.]+$/.test(n) && !/^\d/.test(n) ? n : "'" + n.replace(/'/g, "''") + "'");
  // fn(c, r, 절대열, 절대행, 시트이름|null) → {c,r[,sn]} | null(=#REF!) | false(변경 없음)
  // 열 전체(A:C)는 r=-1, 행 전체(1:3)는 c=-1 로 넘김. shrink: 행/열 삭제 때 범위의 끝이 지워지면 범위를 줄임
  function mapRefs(src, fn, { shrink = false } = {}) {
    const CELL = '(\\$?)([A-Za-z]{1,2})(\\$?)(\\d+)';
    const re = new RegExp(`(?<![A-Za-z0-9_$.'])(${SHEET_PFX})?(?:${CELL}(?::${CELL})?(?![A-Za-z0-9_(])|(\\$?)([A-Za-z]{1,2}):(\\$?)([A-Za-z]{1,2})(?![A-Za-z0-9_$(!])|(\\$?)(\\d+):(\\$?)(\\d+)(?![A-Za-z0-9_.$!(]))`, 'g');
    const col = (x) => colIdx(x.toUpperCase());
    const text = (e, o) => (e.c < 0 ? '' : (e.ac ? '$' : '') + colName(o.c)) + (e.r < 0 ? '' : (e.ar ? '$' : '') + (o.r + 1));
    return src.split(/("[^"]*")/).map((part, i) => {
      if (i % 2) return part;
      return part.replace(re, (m, pfx, ca, cl, ra, rw, ca2, cl2, ra2, rw2, x1, c1, x2, c2, y1, r1, y2, r2) => {
        let sn = null;
        if (pfx) { sn = pfx.slice(0, -1); if (sn[0] === "'") sn = sn.slice(1, -1).replace(/''/g, "'"); }
        const ends = cl !== undefined ? [{ c: col(cl), r: +rw - 1, ac: !!ca, ar: !!ra }].concat(cl2 !== undefined ? [{ c: col(cl2), r: +rw2 - 1, ac: !!ca2, ar: !!ra2 }] : [])
          : c1 !== undefined ? [{ c: col(c1), r: -1, ac: !!x1, ar: true }, { c: col(c2), r: -1, ac: !!x2, ar: true }]
            : [{ c: -1, r: +r1 - 1, ac: true, ar: !!y1 }, { c: -1, r: +r2 - 1, ac: true, ar: !!y2 }];
        const call = (e) => { const o = fn(e.c, e.r, e.ac, e.ar, sn); return o === false ? { c: e.c, r: e.r, same: true } : o; };
        const out = ends.map(call);
        if (out.every((o) => o && o.same)) return m;
        if (shrink && ends.length === 2) out.forEach((o, k) => { // 지워진 끝은 반대쪽 끝을 향해 한 칸 당김
          if (o) return;
          const e = ends[k], other = ends[1 - k];
          for (const dim of ['r', 'c']) {
            if (e[dim] < 0 || e[dim] === other[dim]) continue;
            const q = call(Object.assign({}, e, { [dim]: e[dim] + Math.sign(other[dim] - e[dim]) }));
            if (q) { out[k] = q; return; }
          }
        });
        if (out.some((o) => !o)) return '#REF!';
        const renamed = out.find((o) => o.sn !== undefined);
        const head = !renamed ? pfx || '' : renamed.sn ? quoteSheet(renamed.sn) + '!' : '';
        return head + ends.map((e, k) => text(e, out[k])).join(':');
      });
    }).join('');
  }
  const shiftFormula = (raw, dc, dr) => (typeof raw === 'string' && raw[0] === '='
    ? '=' + mapRefs(raw.slice(1), (c, r, ac, ar) => { const nc = ac || c < 0 ? c : c + dc, nr = ar || r < 0 ? r : r + dr; return (c >= 0 && (nc < 0 || nc >= MAXC)) || (r >= 0 && (nr < 0 || nr >= MAXR)) ? null : { c: nc, r: nr }; })
    : raw);

  /* CSV */
  function parseCSV(text) {
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  const csvCell = (s) => (/[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);

  /* ---------- UI ---------- */
  const col = App.collection('sheets', () => ({ title: '제목 없는 시트', cells: {}, fmt: {}, colw: {}, images: [], cols: 26, rows: 100 }));
  App.regType({ key: 'sheets', view: 'sheet', icon: 'sheet', label: '시트', col });
  const NF = [['general', '일반'], ['number', '숫자 (1,234.50)'], ['currency', '통화 (₩)'], ['percent', '백분율 (%)'], ['date', '날짜'], ['time', '시간'], ['datetime', '날짜+시간'], ['text', '텍스트']];

  App.sheetLib = { refOf, colName, parseRef, display, shiftFormula, mapRefs, MAXR, MAXC };
  App.sheetExt = []; // 확장 기능(sheet-x.js)이 등록

  App.views.sheet = {
    label: '시트', icon: 'sheet',
    mount(root) {
      App.fileView(root, {
        key: 'sheets', col, icon: App.icon('sheet', 16),
        ensure: () => ({
          title: '예산 예시', cols: 26, rows: 100, images: [], colw: { 0: 120 },
          cells: { A1: '항목', B1: '금액', C1: '비율', A2: '식비', B2: '300000', A3: '교통', B3: '80000', A4: '주거', B4: '700000', A5: '합계', B5: '=SUM(B2:B4)', C2: '=B2/$B$5', C3: '=B3/$B$5', C4: '=B4/$B$5', C5: '=SUM(C2:C4)', A7: '최대 지출', B7: '=INDEX(A2:A4,MATCH(MAX(B2:B4),B2:B4,0))' },
          fmt: { A1: { b: 1, bg: '#dbeafe' }, B1: { b: 1, bg: '#dbeafe', al: 'right' }, C1: { b: 1, bg: '#dbeafe', al: 'right' }, B2: { nf: 'currency' }, B3: { nf: 'currency' }, B4: { nf: 'currency' }, B5: { nf: 'currency', b: 1 }, A5: { b: 1 }, C2: { nf: 'percent', dec: 1 }, C3: { nf: 'percent', dec: 1 }, C4: { nf: 'percent', dec: 1 }, C5: { nf: 'percent', dec: 1, b: 1 } },
        }),
        open(main, d, refreshList) {
          d.cells = d.cells || {}; d.fmt = d.fmt || {}; d.colw = d.colw || {}; d.images = d.images || []; d.cols = d.cols || 26; d.rows = d.rows || 100;
          if (!d.pages || !d.pages.length) { d.pages = [{ id: d.id + '-1', name: '시트1' }]; d.active = d.pages[0].id; }
          if (!d.pages.some((p) => p.id === d.active)) d.active = d.pages[0].id;
          d.tables = d.tables || []; d.merges = d.merges || []; d.cf = d.cf || []; d.valid = d.valid || []; d.charts = d.charts || []; d.freeze = d.freeze || { r: 0, c: 0 };
          main.innerHTML = `
            <div class="head"><input class="title-input" placeholder="제목 없는 시트"><div class="grow"></div>
              <button class="btn" data-a="imp">${App.icon('upload', 15)}가져오기</button><button class="btn" data-a="exp">${App.icon('download', 15)}내보내기 ▾</button><button class="btn" data-a="print">${App.icon('print', 15)}인쇄</button></div>
            <div class="toolbar stb"></div><div class="toolbar stb stb2"></div>
            <div class="fxbar"><span class="fx-ref">A1</span><span class="fx-eq">fx</span><input class="fx-val" spellcheck="false" placeholder="값 또는 =수식"></div>
            <div class="grid-wrap" tabindex="0"><div class="grid-host"></div><div class="img-layer"></div></div>
            <div class="statusbar"><span class="stat"></span><span class="grow"></span><span class="hint">Ctrl+Z 실행취소 · Ctrl+D/R 채우기 · 열 경계 드래그로 너비 조절</span></div>`;
          const $ = (s) => main.querySelector(s);
          const title = $('.title-input'), wrap = $('.grid-wrap'), host = $('.grid-host'), imgLayer = $('.img-layer'), tb = $('.stb'), tb2 = $('.stb2');
          const fxRef = $('.fx-ref'), fx = $('.fx-val'), stat = $('.stat');
          title.value = d.title; title.oninput = () => { d.title = title.value; col.touch(d); refreshList(); };

          let a = { c: 0, r: 0 }, b = { c: 0, r: 0 }, editing = false, editRef = null, shown = new Set(), selCells = [], eng = null, tbody, colEls = [];
          let undo = [], redo = [], clip = null, selImg = null;
          const H = { pre: [], paint: [], paint2: [], post: [], refs: [], grid: [], recalc: [], sel: [], struct: [], step: null, fix: null };
          const editor = document.createElement('input'); editor.className = 'cell-editor'; editor.style.display = 'none'; wrap.appendChild(editor);
          const td = (c, r) => tbody.rows[r].cells[c + 1];
          const rng = () => {
            const g = { c1: Math.min(a.c, b.c), c2: Math.max(a.c, b.c), r1: Math.min(a.r, b.r), r2: Math.max(a.r, b.r) };
            for (let ch = d.merges.length > 0; ch;) { // 선택 영역이 병합 셀의 일부를 걸치면 병합 전체로 확장
              ch = false;
              d.merges.forEach((m) => { if (m.c1 <= g.c2 && m.c2 >= g.c1 && m.r1 <= g.r2 && m.r2 >= g.r1 && (m.c1 < g.c1 || m.c2 > g.c2 || m.r1 < g.r1 || m.r2 > g.r2)) { g.c1 = Math.min(g.c1, m.c1); g.c2 = Math.max(g.c2, m.c2); g.r1 = Math.min(g.r1, m.r1); g.r2 = Math.max(g.r2, m.r2); ch = true; } });
            }
            return g;
          };
          const eachSel = (fn) => { const g = rng(); for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) fn(c, r, refOf(c, r)); };

          /* --- 그리드 생성 --- */
          function buildGrid() {
            const hc = (d.hidden && d.hidden.c) || [], cw = (c) => (hc.includes(c) ? 3 : d.colw[c] || 100);
            let w = 44, h = '<table class="grid"><colgroup><col style="width:44px">';
            for (let c = 0; c < d.cols; c++) { w += cw(c); h += `<col style="width:${cw(c)}px">`; }
            h += '</colgroup><thead><tr><th class="corner" data-all="1"></th>';
            for (let c = 0; c < d.cols; c++) h += `<th data-col="${c}">${colName(c)}<i class="rz" data-c="${c}"></i></th>`;
            h += '</tr></thead><tbody>';
            for (let r = 0; r < d.rows; r++) {
              h += `<tr><th class="rh" data-row="${r}">${r + 1}</th>`;
              for (let c = 0; c < d.cols; c++) h += `<td data-c="${c}" data-r="${r}"></td>`;
              h += '</tr>';
            }
            host.innerHTML = h + '</tbody></table>';
            host.firstChild.style.width = w + 'px';
            tbody = host.querySelector('tbody'); colEls = [...host.querySelectorAll('col')].slice(1);
            shown = new Set(); selCells = [];
            H.grid.forEach((fn) => fn());
          }
          function paint(ref, p) {
            const t = td(p.c, p.r), f = d.fmt[ref] || {}, v = eng.val(ref), s = display(v, f);
            if (t._text !== s || t.textContent !== s) t.textContent = s; // 바뀐 셀만 다시 써야 큰 시트가 느려지지 않음
            t._text = s;
            let st = '';
            H.paint.forEach((fn) => { st += fn(ref, p, v, f) || ''; });
            if (f.b) st += 'font-weight:700;'; if (f.i) st += 'font-style:italic;'; if (f.u) st += 'text-decoration:underline;';
            if (f.color) st += `color:${f.color};`; if (f.bg) st += `background:${f.bg};`;
            if (f.bg && !f.color) { const h = App.hex6(f.bg); if (h) st += `color:${parseInt(h.slice(0, 2), 16) * 0.299 + parseInt(h.slice(2, 4), 16) * 0.587 + parseInt(h.slice(4), 16) * 0.114 > 150 ? '#1f2328' : '#ffffff'};`; } // 채우기 색에 맞춰 글자색 (다크 모드 대비) if (f.al) st += `text-align:${f.al};`;
            const sh = []; if (f.bd) sh.push('inset 0 0 0 1px #333'); if (f.bt) sh.push('inset 0 1px 0 0 #333'); if (f.bb) sh.push('inset 0 -1px 0 0 #333'); if (f.bl) sh.push('inset 1px 0 0 0 #333'); if (f.br) sh.push('inset -1px 0 0 0 #333');
            if (sh.length) st += 'box-shadow:' + sh.join(',') + ';';
            if (f.wrap) st += 'white-space:normal;overflow-wrap:anywhere;text-overflow:clip;';
            H.paint2.forEach((fn) => { st += fn(ref, p, v, f) || ''; });
            if (t._css !== st) { t.style.cssText = st; t._css = st; t._fzbg = false; }
            const cls = (typeof v === 'number' ? 'num' : '') + (typeof v === 'string' && isErr(v) ? ' err' : '') + (t.classList.contains('sel') ? ' sel' : '') + (t.classList.contains('active') ? ' active' : '');
            if (t.className !== cls) t.className = cls;
            H.post.forEach((fn) => fn(t, p.c, p.r, v));
            if (s !== '' || Object.keys(f).length) shown.add(ref);
          }
          function recalc() {
            eng = makeBook(d);
            H.pre.forEach((fn) => fn());
            const refs = new Set([...shown, ...Object.keys(d.cells), ...Object.keys(d.fmt)]);
            H.refs.forEach((fn) => fn().forEach((x) => refs.add(x)));
            shown = new Set(); selCells.forEach((t) => t.classList.remove('sel', 'active')); selCells = [];
            refs.forEach((ref) => { const p = parseRef(ref); if (p && p.c < d.cols && p.r < d.rows) paint(ref, p); });
            H.recalc.forEach((fn) => fn());
            updateSel();
          }
          function updateSel() {
            selCells.forEach((t) => t.classList.remove('sel', 'active')); selCells = [];
            const g = rng();
            for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) { const t = td(c, r); t.classList.add('sel'); selCells.push(t); }
            td(a.c, a.r).classList.add('active');
            park();
            const ref = refOf(a.c, a.r), one = a.c === b.c && a.r === b.r;
            fxRef.textContent = one ? ref : `${refOf(g.c1, g.r1)}:${refOf(g.c2, g.r2)}`;
            if (document.activeElement !== fx && !editing) fx.value = editText(ref);
            const vals = []; let n = 0;
            eachSel((c, r, rf) => { n++; if (n < 5000) { const v = eng.val(rf); if (typeof v === 'number') vals.push(v); } });
            stat.textContent = n > 1 && vals.length ? `개수 ${vals.length} · 합계 ${display(sum(vals))} · 평균 ${display(sum(vals) / vals.length)} · 최소 ${display(Math.min(...vals))} · 최대 ${display(Math.max(...vals))}` : '수식 예: =SUM(A1:A5)  =IF(B2>100,"큼","작음")  =VLOOKUP(A1,D1:E9,2,0)';
            syncToolbar();
            const t = td(a.c, a.r), rect = t.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
            if (rect.bottom > wr.bottom) wrap.scrollTop += rect.bottom - wr.bottom + 4;
            if (rect.top < wr.top + 28) wrap.scrollTop -= wr.top + 28 - rect.top;
            if (rect.right > wr.right) wrap.scrollLeft += rect.right - wr.right + 4;
            if (rect.left < wr.left + 44) wrap.scrollLeft -= wr.left + 44 - rect.left;
            if (originPage() && originPage() !== d.active) { // 다른 시트에서 참조를 고르는 중: 편집창은 숨기고 입력 내용은 수식 입력줄로 보여 줌
              fxRef.textContent = pgName(originPage()) + '!' + (editing ? editRef : fxRefT) + ' 편집 중';
              if (editing) { editor.style.opacity = '0'; editor.style.pointerEvents = 'none'; }
            } else if (editing) { editor.style.opacity = ''; editor.style.pointerEvents = ''; }
            paintPt();
            H.sel.forEach((fn) => fn());
          }
          const editText = (ref) => {
            const raw = d.cells[ref], f = d.fmt[ref] || {};
            if (raw == null) return '';
            if (typeof raw === 'string' && raw[0] !== '=' && isNumText(raw)) {
              if (f.nf === 'date' || f.nf === 'time' || f.nf === 'datetime') return display(Number(raw), f);
              if (f.nf === 'percent') return +(Number(raw) * 100).toPrecision(12) + '%';
            }
            return raw;
          };

          /* --- 변경 / 실행 취소 --- */
          const snap = () => ({ s: JSON.stringify({ cells: d.cells, fmt: d.fmt, colw: d.colw, cols: d.cols, rows: d.rows, tables: d.tables, merges: d.merges, cf: d.cf, valid: d.valid, charts: d.charts, freeze: d.freeze, hidden: d.hidden || null, pivot: d.pivot || null, pages: d.pages.length > 1 ? d.pages : undefined }), images: d.images.map((i) => ({ ...i })) });
          function mutate(fn) { undo.push(snap()); if (undo.length > 60) undo.shift(); redo = []; fn(); col.touch(d); recalc(); }
          function restore(x) { const o = JSON.parse(x.s); if (!o.pages) delete o.pages; Object.assign(d, o); d.images = x.images.map((i) => ({ ...i })); selImg = null; buildGrid(); col.touch(d); recalc(); renderImages(); }
          const doUndo = () => { if (undo.length) { redo.push(snap()); restore(undo.pop()); } };
          const doRedo = () => { if (redo.length) { undo.push(snap()); restore(redo.pop()); } };

          function setEntry(ref, text) {
            if (text === '') { delete d.cells[ref]; return; }
            let t = text; const f = d.fmt[ref] || {}; let patch = null, m;
            if (t[0] !== '=' && f.nf !== 'text') {
              const s = t.trim();
              if ((m = /^(-?\d+(?:\.\d+)?)%$/.exec(s))) { t = String(+(m[1] / 100).toPrecision(12)); patch = { nf: 'percent', dec: (m[1].split('.')[1] || '').length }; }
              else if ((m = /^₩\s*(-?[\d,]+(?:\.\d+)?)$/.exec(s))) { t = m[1].replace(/,/g, ''); patch = { nf: 'currency' }; }
              else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) { t = s.replace(/,/g, ''); patch = { nf: 'number', dec: (t.split('.')[1] || '').length }; }
              else if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s))) { t = String(serial(+m[1], +m[2], +m[3])); patch = { nf: 'date' }; }
            }
            d.cells[ref] = t;
            if (patch && !f.nf) d.fmt[ref] = Object.assign({}, f, patch);
          }
          function grow(c, r) {
            let ch = false;
            if (r >= d.rows && d.rows < MAXR) { d.rows = Math.min(MAXR, r + 30); ch = true; }
            if (c >= d.cols && d.cols < MAXC) { d.cols = Math.min(MAXC, c + 6); ch = true; }
            if (ch) { buildGrid(); col.touch(d); recalc(); }
          }
          const isHidden = (c, r) => !!((tbody.rows[r] && tbody.rows[r].style.display === 'none') || (d.hidden && d.hidden.c.includes(c)));
          const hidCol = (c) => !!(d.hidden && d.hidden.c.includes(c)), hidRow = (r) => !!(tbody.rows[r] && tbody.rows[r].style.display === 'none');
          const stepTo = (dc, dr, ext, from = a) => { // 숨긴 행·열은 건너뛰고, 병합 셀은 한 덩어리로 지나감
            const m = H.span && H.span(from.c, from.r);
            let { c, r } = from;
            if (m) {
              if (dc) { c = dc > 0 ? m.c2 : m.c1; while (hidRow(r) && r < m.r2) r++; }
              else { r = dr > 0 ? m.r2 : m.r1; while (hidCol(c) && c < m.c2) c++; }
            }
            do { c += dc; r += dr; } while (c >= 0 && r >= 0 && c < MAXC && r < MAXR && (hidCol(c) || hidRow(r)));
            if (c >= 0 && r >= 0 && c < MAXC && r < MAXR) select(c, r, ext);
          };
          const firstCol = () => { let c = 0; while (hidCol(c)) c++; return c; };
          const firstRow = () => { let r = 0; while (hidRow(r)) r++; return r; };
          const selectStart = () => select(firstCol(), firstRow());
          function select(c, r, extend) {
            c = Math.max(0, Math.min(MAXC - 1, c)); r = Math.max(0, Math.min(MAXR - 1, r)); grow(c, r);
            if (H.fix) { const q = H.fix(c, r); if (q) { c = q.c; r = q.r; } }
            if (extend) b = { c, r }; else { a = { c, r }; b = { c, r }; }
            updateSel();
          }

          /* --- 수식 입력 중 셀 클릭으로 참조 넣기 (다른 시트 탭 포함) --- */
          let editPage = null, fxPage = null, pt = null, ptDrag = null, ptCol = null, ptRow = null, ptEls = [];
          const pgName = (id) => (d.pages.find((x) => x.id === id) || {}).name || '';
          const inputNow = () => (editing ? editor : fxRefT ? fx : null);
          const originPage = () => (editing ? editPage : fxRefT ? fxPage : null);
          function canPoint() {
            const el = inputNow(); if (!el || el.value[0] !== '=') return false;
            if (pt && el.selectionStart === pt.end && el.selectionEnd === pt.end) return true; // 방금 넣은 참조는 다시 클릭해 교체
            return /[=(,+\-*\/^&<>:;]$/.test(el.value.slice(0, el.selectionStart).trimEnd());
          }
          function paintPt() {
            ptEls.forEach((t) => t.classList.remove('pt')); ptEls = [];
            if (!pt || pt.page !== d.active) return;
            for (let r = pt.g.r1; r <= pt.g.r2; r++) for (let c = pt.g.c1; c <= pt.g.c2; c++) { const t = tbody.rows[r] && tbody.rows[r].cells[c + 1]; if (t) { t.classList.add('pt'); ptEls.push(t); } }
          }
          function insertRef(g) {
            const el = inputNow(); if (!el) return;
            const txt = (d.active !== originPage() ? quoteSheet(pgName(d.active)) + '!' : '') + (g.cols ? colName(g.c1) + ':' + colName(g.c2) : g.rows ? g.r1 + 1 + ':' + (g.r2 + 1) : g.c1 === g.c2 && g.r1 === g.r2 ? refOf(g.c1, g.r1) : refOf(g.c1, g.r1) + ':' + refOf(g.c2, g.r2));
            const replace = pt && el.selectionStart === pt.end && el.selectionEnd === pt.end;
            const s0 = replace ? pt.start : el.selectionStart, e0 = replace ? pt.end : el.selectionEnd;
            el.value = el.value.slice(0, s0) + txt + el.value.slice(e0);
            const pos = s0 + txt.length; el.setSelectionRange(pos, pos);
            pt = { start: s0, end: pos, g, page: d.active };
            if (el === editor) fx.value = editor.value;
            paintPt();
          }
          const norm = (p, q) => ({ c1: Math.min(p.c, q.c), c2: Math.max(p.c, q.c), r1: Math.min(p.r, q.r), r2: Math.max(p.r, q.r) });
          function goPage(pg, ref) { // 수식을 입력하던 원래 시트로 돌아가 값을 저장
            if (H.gotoPage) H.gotoPage(pg);
            const q = parseRef(ref); if (q) { a = { c: q.c, r: q.r }; b = { c: q.c, r: q.r }; updateSel(); }
          }

          /* --- 편집 --- */
          // 한글 IME는 입력창에 포커스가 있어야 조합을 시작하므로, 마우스/키보드 환경에서는 선택 중에도 투명한 편집기가 포커스를 가짐
          // (터치 기기는 셀을 누를 때마다 화상 키보드가 뜨지 않도록 격자가 포커스를 가짐)
          const touchOnly = window.matchMedia('(pointer: coarse)').matches;
          function park() {
            if (editing || touchOnly) return;
            const t = td(a.c, a.r); if (!t) return;
            const tr = t.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
            Object.assign(editor.style, { display: 'block', opacity: '0', pointerEvents: 'none', left: tr.left - wr.left + wrap.scrollLeft + 'px', top: tr.top - wr.top + wrap.scrollTop + 'px', width: Math.max(tr.width, 120) + 'px', height: tr.height + 'px' });
            editor.value = '';
          }
          wrap.addEventListener('focus', () => { if (!touchOnly && !editing) { park(); editor.focus({ preventScroll: true }); } });
          function beginTyping() { // 대기 중인 편집기에 글자가 들어오면 그대로 편집 상태로 전환 (값·포커스는 건드리지 않음)
            if (editing) return;
            editRef = refOf(a.c, a.r); editPage = d.active; pt = null; editing = true; enterMode = true;
            editor.style.opacity = ''; editor.style.pointerEvents = '';
          }
          editor.addEventListener('compositionstart', beginTyping);
          function startEdit(initial) {
            const t = td(a.c, a.r), tr = t.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
            editor.style.display = 'block';
            editor.style.left = tr.left - wr.left + wrap.scrollLeft + 'px'; editor.style.top = tr.top - wr.top + wrap.scrollTop + 'px';
            editor.style.width = Math.max(tr.width, 120) + 'px'; editor.style.height = tr.height + 'px';
            editor.value = initial ?? editText(refOf(a.c, a.r));
            editRef = refOf(a.c, a.r); // 편집 시작한 셀을 기억 (이후 선택이 바뀌어도 이 셀에 저장)
            editPage = d.active; pt = null; editor.style.opacity = ''; editor.style.pointerEvents = '';
            editing = true; enterMode = initial != null; editor.focus(); // 바로 타이핑해 시작하면 방향키가 셀 이동/참조 선택
            if (initial == null) editor.setSelectionRange(editor.value.length, editor.value.length);
          }
          function endEdit(save) {
            if (!editing) return; editing = false;
            const v = editor.value; editor.style.display = 'none'; if (!touchOnly) queueMicrotask(park);
            const ref = editRef, pg = editPage; editRef = null; editPage = null; pt = null; paintPt();
            editor.style.opacity = ''; editor.style.pointerEvents = '';
            if (pg && d.pages && !d.pages.some((p) => p.id === pg)) return App.toast('편집하던 시트가 삭제되어 입력을 반영하지 않았습니다.');
            if (pg && d.pages && pg !== d.active) goPage(pg, ref);
            if (save && ref && v !== editText(ref)) mutate(() => setEntry(ref, v));
          }
          let enterMode = false;
          const ARROW = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
          function arrowPoint(dc, dr, extend) { // 방향키로 참조 고르기 (Shift: 범위)
            const moving = pt && pt.page === d.active && editor.selectionEnd === pt.end;
            const clamp = (p) => ({ c: Math.max(0, Math.min(d.cols - 1, p.c)), r: Math.max(0, Math.min(d.rows - 1, p.r)) });
            const from = moving && pt.cur ? pt.cur : a, cur = clamp({ c: from.c + dc, r: from.r + dr }), anchor = extend && moving && pt.anchor ? pt.anchor : cur;
            insertRef(norm(anchor, cur)); pt.cur = cur; pt.anchor = anchor;
            td(cur.c, cur.r).scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
          function cycleAbs(el) { // F4: A1 → $A$1 → A$1 → $A1
            const at = el.selectionStart, re = /(\$?)([A-Za-z]{1,2})(\$?)(\d+)/g; let m;
            while ((m = re.exec(el.value))) {
              if (at < m.index || at > m.index + m[0].length) continue;
              const [ca, ra] = { '00': ['$', '$'], 11: ['', '$'], '01': ['$', ''], 10: ['', ''] }[`${m[1] ? 1 : 0}${m[3] ? 1 : 0}`];
              const txt = ca + m[2].toUpperCase() + ra + m[4];
              el.value = el.value.slice(0, m.index) + txt + el.value.slice(m.index + m[0].length); el.setSelectionRange(m.index + txt.length, m.index + txt.length);
              pt = null; paintPt(); if (el === editor) fx.value = el.value; return;
            }
          }
          editor.addEventListener('mousedown', () => { enterMode = false; });
          editor.addEventListener('keydown', (e) => {
            if (!editing) return; // 대기 상태의 키는 격자 단축키가 처리
            if (e.key === 'F4') { e.preventDefault(); e.stopPropagation(); cycleAbs(editor); return; }
            if (e.key === 'F2') { e.preventDefault(); e.stopPropagation(); enterMode = !enterMode; return; }
            if (enterMode && ARROW[e.key] && !e.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey) {
              const [dc, dr] = ARROW[e.key];
              e.preventDefault(); e.stopPropagation();
              if (canPoint()) return arrowPoint(dc, dr, e.shiftKey);
              endEdit(true); stepTo(dc, dr); wrap.focus(); return;
            }
            if (e.key === 'Enter') { e.preventDefault(); endEdit(true); stepTo(0, 1); wrap.focus(); }
            else if (e.key === 'Tab') { e.preventDefault(); endEdit(true); stepTo(e.shiftKey ? -1 : 1, 0); wrap.focus(); }
            else if (e.key === 'Escape') { endEdit(false); wrap.focus(); updateSel(); }
            e.stopPropagation();
          });
          editor.addEventListener('input', () => { beginTyping(); fx.value = editor.value; pt = null; paintPt(); });
          fx.addEventListener('input', () => { pt = null; paintPt(); });
          editor.addEventListener('blur', () => endEdit(true));
          let fxRefT = null, fxOrig = '';
          const fxCommit = () => { const ref = fxRefT, pg = fxPage; fxRefT = null; fxPage = null; pt = null; paintPt(); if (pg && d.pages && !d.pages.some((p) => p.id === pg)) return; if (pg && pg !== d.active) goPage(pg, ref); if (ref && fx.value !== fxOrig) { const v = fx.value; mutate(() => setEntry(ref, v)); } };
          fx.addEventListener('focus', () => { fxRefT = refOf(a.c, a.r); fxPage = d.active; fxOrig = fx.value; pt = null; });
          fx.addEventListener('blur', () => { fxCommit(); fx.value = editText(refOf(a.c, a.r)); });
          fx.addEventListener('keydown', (e) => {
            if (e.key === 'F4') { e.preventDefault(); cycleAbs(fx); }
            else if (e.key === 'Enter') { e.preventDefault(); fxCommit(); stepTo(0, 1); wrap.focus(); }
            else if (e.key === 'Escape') { fx.value = fxOrig; const pg = fxPage, ref = fxRefT; fxRefT = null; fxPage = null; pt = null; paintPt(); if (pg && pg !== d.active) goPage(pg, ref); wrap.focus(); }
            e.stopPropagation();
          });

          /* --- 마우스/키보드 --- */
          let dragging = false;
          host.addEventListener('mousedown', (e) => {
            const pcell = e.button === 0 && e.target.closest('td');
            if (pcell && !e.target.closest('.fbtn') && canPoint()) { // 수식 입력 중: 클릭한 셀(드래그하면 범위)을 참조로 삽입
              e.preventDefault(); const q = { c: +pcell.dataset.c, r: +pcell.dataset.r }; ptDrag = q; insertRef(norm(q, q)); return;
            }
            const head = e.button === 0 && !e.target.classList.contains('rz') && e.target.closest('th[data-col]');
            if (head && canPoint()) { e.preventDefault(); ptCol = +head.dataset.col; insertRef(colsRange(ptCol, ptCol)); return; } // 열 머리글: A:A 참조
            const rh = e.button === 0 && e.target.closest('th[data-row]');
            if (rh && canPoint()) { e.preventDefault(); ptRow = +rh.dataset.row; insertRef(rowsRange(ptRow, ptRow)); return; } // 행 머리글: 1:1 참조
            if (editing) endEdit(true); // 선택을 바꾸기 전에 먼저 편집 내용을 확정
            selectImg(null);
            if (e.target.classList.contains('rz')) return startResize(e);
            const t = e.target.closest('td,th'); if (!t) return;
            if (t.tagName === 'TD') { select(+t.dataset.c, +t.dataset.r, e.shiftKey); dragging = true; }
            else if (t.dataset.col != null) { const c = +t.dataset.col; a = { c, r: 0 }; b = { c, r: d.rows - 1 }; updateSel(); wrap.focus(); }
            else if (t.dataset.row != null) { const r = +t.dataset.row; a = { c: 0, r }; b = { c: d.cols - 1, r }; updateSel(); wrap.focus(); }
            else if (t.dataset.all) { a = { c: 0, r: 0 }; b = { c: d.cols - 1, r: d.rows - 1 }; updateSel(); wrap.focus(); }
          });
          const colsRange = (x, y) => ({ cols: true, c1: Math.min(x, y), c2: Math.max(x, y), r1: 0, r2: d.rows - 1 });
          const rowsRange = (x, y) => ({ rows: true, c1: 0, c2: d.cols - 1, r1: Math.min(x, y), r2: Math.max(x, y) });
          host.addEventListener('mouseover', (e) => { const h = ptRow !== null && e.target.closest('th[data-row]'); if (h) insertRef(rowsRange(ptRow, +h.dataset.row)); });
          host.addEventListener('mouseover', (e) => { const h = ptCol !== null && e.target.closest('th[data-col]'); if (h) insertRef(colsRange(ptCol, +h.dataset.col)); });
          host.addEventListener('mouseover', (e) => { const t = e.target.closest('td'); if (ptDrag && t) insertRef(norm(ptDrag, { c: +t.dataset.c, r: +t.dataset.r })); else if (dragging && t) select(+t.dataset.c, +t.dataset.r, true); });
          const up = () => { dragging = false; ptDrag = null; ptCol = null; ptRow = null; }; document.addEventListener('mouseup', up);
          host.addEventListener('dblclick', (e) => { if (e.target.closest('td')) startEdit(); });
          function startResize(e) {
            e.preventDefault(); e.stopPropagation();
            const c = +e.target.dataset.c, x0 = e.clientX, w0 = d.colw[c] || 100, before = snap();
            const table = host.firstChild, tw0 = parseFloat(table.style.width);
            const mv = (ev) => { const w = Math.max(30, w0 + ev.clientX - x0); d.colw[c] = w; colEls[c].style.width = w + 'px'; table.style.width = tw0 + (w - w0) + 'px'; };
            const end = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', end); if ((d.colw[c] || 100) !== w0) { undo.push(before); redo = []; col.touch(d); } };
            document.addEventListener('mousemove', mv); document.addEventListener('mouseup', end);
          }
          wrap.addEventListener('keydown', (e) => {
            if (editing) return;
            const k = e.key, ext = e.shiftKey, mod = e.ctrlKey || e.metaKey;
            if (selImg && (k === 'Delete' || k === 'Backspace')) { e.preventDefault(); mutate(() => { d.images = d.images.filter((i) => i !== selImg); selImg = null; }); renderImages(); return; }
            if (mod) {
              const lk = k.toLowerCase();
              if (lk === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
              else if (lk === 'y') { e.preventDefault(); doRedo(); }
              else if (lk === 'b') { e.preventDefault(); toggleFmt('b'); } else if (lk === 'i') { e.preventDefault(); toggleFmt('i'); } else if (lk === 'u') { e.preventDefault(); toggleFmt('u'); }
              else if (lk === 'd') { e.preventDefault(); fill('down'); } else if (lk === 'r') { e.preventDefault(); fill('right'); }
              else if (lk === 'a') { e.preventDefault(); a = { c: 0, r: 0 }; b = { c: d.cols - 1, r: d.rows - 1 }; updateSel(); }
              return;
            }
            const nav = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[k];
            if (nav) { e.preventDefault(); const base = ext ? b : a; stepTo(nav[0], nav[1], ext, base); }
            else if (k === 'Tab') { e.preventDefault(); stepTo(ext ? -1 : 1, 0); }
            else if (k === 'Enter') { e.preventDefault(); if (ext) stepTo(0, -1); else startEdit(); }
            else if (k === 'F2') { e.preventDefault(); startEdit(); }
            else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); clearSel(); }
            else if (k === 'Home') { e.preventDefault(); select(firstCol(), a.r); }
            else if (k === 'PageDown') { e.preventDefault(); let r = a.r + 20; while (hidRow(r)) r++; select(a.c, r); } else if (k === 'PageUp') { e.preventDefault(); let r = a.r - 20; while (r > 0 && hidRow(r)) r--; select(a.c, Math.max(r, firstRow())); }
            else if (e.target === editor) { /* 글자·IME 입력은 편집기에 그대로 들어감 */ }
            else if (k.length === 1 && !e.altKey) { e.preventDefault(); startEdit(k); }
            else if (k === 'Process' || e.keyCode === 229) { startEdit(''); } // 한글 등 IME 입력: 편집기로 넘겨 조합을 이어감
          });
          function clearSel() { mutate(() => eachSel((c, r, ref) => delete d.cells[ref])); }

          /* --- 복사 / 붙여넣기 (수식 참조 자동 이동, 서식 포함) --- */
          const tsv = () => { const g = rng(), rows = []; for (let r = g.r1; r <= g.r2; r++) { const row = []; for (let c = g.c1; c <= g.c2; c++) row.push(display(eng.val(refOf(c, r)), d.fmt[refOf(c, r)])); rows.push(row.join('\t')); } return rows.join('\n'); };
          function copySel(e) {
            const g = rng(), cells = [], fmts = [];
            for (let r = g.r1; r <= g.r2; r++) { const cr = [], fr = []; for (let c = g.c1; c <= g.c2; c++) { cr.push(d.cells[refOf(c, r)] ?? ''); fr.push(d.fmt[refOf(c, r)] ? { ...d.fmt[refOf(c, r)] } : null); } cells.push(cr); fmts.push(fr); }
            clip = { text: tsv(), cells, fmts, c: g.c1, r: g.r1, merges: d.merges.filter((m) => m.c1 >= g.c1 && m.c2 <= g.c2 && m.r1 >= g.r1 && m.r2 <= g.r2).map((m) => ({ c1: m.c1 - g.c1, c2: m.c2 - g.c1, r1: m.r1 - g.r1, r2: m.r2 - g.r1 })) };
            e.preventDefault(); e.clipboardData.setData('text/plain', clip.text);
          }
          wrap.addEventListener('copy', (e) => { if (!editing) copySel(e); });
          wrap.addEventListener('cut', (e) => { if (!editing) { copySel(e); clearSel(); } });
          wrap.addEventListener('paste', async (e) => {
            if (editing) return; e.preventDefault();
            const img = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
            if (img) { App.readImage(img).then(addImage).catch(() => {}); return; }
            const text = e.clipboardData.getData('text/plain');
            mutate(() => {
              if (clip && clip.text === text) {
                const dc = a.c - clip.c, dr = a.r - clip.r;
                const dest = { c1: a.c, r1: a.r, c2: a.c + clip.cells[0].length - 1, r2: a.r + clip.cells.length - 1 };
                d.merges = d.merges.filter((m) => !(m.c1 <= dest.c2 && m.c2 >= dest.c1 && m.r1 <= dest.r2 && m.r2 >= dest.r1));
                (clip.merges || []).forEach((m) => d.merges.push({ c1: m.c1 + a.c, c2: m.c2 + a.c, r1: m.r1 + a.r, r2: m.r2 + a.r }));
                clip.cells.forEach((row, i) => row.forEach((raw, j) => {
                  const c = a.c + j, r = a.r + i; if (c >= MAXC || r >= MAXR) return; grow(c, r);
                  const ref = refOf(c, r), v = shiftFormula(raw, dc, dr);
                  if (v === '') delete d.cells[ref]; else d.cells[ref] = v;
                  if (clip.fmts[i][j]) d.fmt[ref] = { ...clip.fmts[i][j] }; else delete d.fmt[ref];
                }));
              } else {
                const lines = text.replace(/\r/g, '').replace(/\n$/, '').split('\n');
                if (a.r + lines.length > MAXR || lines.some((l) => a.c + l.split('\t').length > MAXC)) App.toast(`시트 한도(${MAXR.toLocaleString()}행 ${MAXC}열)를 넘는 부분은 붙여넣지 않았습니다.`);
                lines.forEach((line, i) => line.split('\t').forEach((v, j) => { const c = a.c + j, r = a.r + i; if (c < MAXC && r < MAXR) { grow(c, r); setEntry(refOf(c, r), v); } }));
              }
            });
          });
          function fill(dir) {
            const g = rng();
            mutate(() => {
              if (dir === 'down') for (let r = g.r1 + 1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) copyCell(c, g.r1, c, r);
              else for (let c = g.c1 + 1; c <= g.c2; c++) for (let r = g.r1; r <= g.r2; r++) copyCell(g.c1, r, c, r);
            });
          }
          function copyCell(c0, r0, c1, r1) {
            const s = refOf(c0, r0), t = refOf(c1, r1), v = shiftFormula(d.cells[s] ?? '', c1 - c0, r1 - r0);
            if (v === '') delete d.cells[t]; else d.cells[t] = v;
            if (d.fmt[s]) d.fmt[t] = { ...d.fmt[s] }; else delete d.fmt[t];
          }

          /* --- 서식 --- */
          function applyFmt(patch) {
            mutate(() => eachSel((c, r, ref) => {
              const f = Object.assign({}, d.fmt[ref], patch);
              Object.keys(f).forEach((k) => (f[k] === undefined || f[k] === false || f[k] === '' || (k === 'al' && f[k] === 'auto')) && delete f[k]);
              if (Object.keys(f).length) d.fmt[ref] = f; else delete d.fmt[ref];
            }));
          }
          const toggleFmt = (k) => applyFmt({ [k]: !(d.fmt[refOf(a.c, a.r)] || {})[k] });
          const changeDec = (n) => { const f = d.fmt[refOf(a.c, a.r)] || {}; const base = f.dec ?? (f.nf === 'number' ? 2 : 0); applyFmt({ dec: Math.max(0, Math.min(10, base + n)), nf: f.nf || 'number' }); };

          /* --- 구조 편집 (행/열 삽입·삭제, 수식 참조 갱신) --- */
          function structural(kind, n) {
            const idx = kind === 'row' ? a.r : a.c;
            if (n > 0 && (kind === 'row' ? d.rows >= MAXR : d.cols >= MAXC)) return App.toast('더 이상 추가할 수 없습니다.');
            if (n < 0 && (kind === 'row' ? d.rows <= 1 : d.cols <= 1)) return;
            const mp = (c, r) => (kind === 'row'
              ? (n > 0 ? { c, r: r >= idx ? r + 1 : r } : r === idx ? null : { c, r: r > idx ? r - 1 : r })
              : (n > 0 ? { c: c >= idx ? c + 1 : c, r } : c === idx ? null : { c: c > idx ? c - 1 : c, r }));
            mutate(() => {
              const nc = {}, nf = {};
              const myName = (d.pages.find((x) => x.id === d.active) || {}).name || '', same = (sn) => sn === null || String(sn).toLowerCase() === myName.toLowerCase();
              Object.entries(d.cells).forEach(([ref, raw]) => { const p = parseRef(ref), q = p && mp(p.c, p.r); if (q) nc[refOf(q.c, q.r)] = typeof raw === 'string' && raw[0] === '=' ? '=' + mapRefs(raw.slice(1), (c, r, ac, ar, sn) => (same(sn) ? mp(c, r) : false), { shrink: true }) : raw; });
              d.pages.forEach((pg) => { // 다른 시트에서 이 시트를 참조하는 수식도 함께 보정
                if (pg.id === d.active || !pg.cells) return;
                Object.keys(pg.cells).forEach((k) => { const raw = pg.cells[k]; if (typeof raw === 'string' && raw[0] === '=') pg.cells[k] = '=' + mapRefs(raw.slice(1), (c, r, ac, ar, sn) => (sn !== null && sn.toLowerCase() === myName.toLowerCase() ? mp(c, r) : false), { shrink: true }); });
              });
              Object.entries(d.fmt).forEach(([ref, f]) => { const p = parseRef(ref), q = p && mp(p.c, p.r); if (q) nf[refOf(q.c, q.r)] = f; });
              d.cells = nc; d.fmt = nf;
              H.struct.forEach((fn) => fn(kind, idx, n));
              if (kind === 'row') d.rows += n;
              else { const w = {}; Object.entries(d.colw).forEach(([c, v]) => { const q = mp(+c, 0); if (q) w[q.c] = v; }); d.colw = w; d.cols += n; }
              buildGrid();
            });
            select(Math.min(a.c, d.cols - 1), Math.min(a.r, d.rows - 1));
          }
          function sortSel(dir) {
            const g = rng();
            if (g.r1 === g.r2) return App.toast('정렬할 행 범위를 드래그로 선택하세요. 기준은 활성 셀이 있는 열입니다.');
            if (d.merges.some((m) => m.c1 <= g.c2 && m.c2 >= g.c1 && m.r1 <= g.r2 && m.r2 >= g.r1)) return App.toast('병합된 셀이 있어 정렬할 수 없습니다. 병합을 해제한 뒤 시도하세요.');
            const rows = []; for (let r = g.r1; r <= g.r2; r++) rows.push(r);
            const key = (r) => eng.val(refOf(a.c, r));
            const sorted = [...rows].sort((x, y) => {
              const A = key(x), B = key(y);
              if (A === '' && B !== '') return 1; if (B === '' && A !== '') return -1;
              const c = typeof A === 'number' && typeof B === 'number' ? A - B : String(A).localeCompare(String(B), 'ko', { numeric: true });
              return dir * c;
            });
            mutate(() => {
              const oc = {}, of = {};
              rows.forEach((r) => { for (let c = g.c1; c <= g.c2; c++) { oc[refOf(c, r)] = d.cells[refOf(c, r)]; of[refOf(c, r)] = d.fmt[refOf(c, r)]; } });
              sorted.forEach((src, i) => { const r = rows[i]; for (let c = g.c1; c <= g.c2; c++) { const s = refOf(c, src), t = refOf(c, r); if (oc[s] === undefined) delete d.cells[t]; else d.cells[t] = shiftFormula(oc[s], 0, r - src); if (of[s]) d.fmt[t] = of[s]; else delete d.fmt[t]; } });
            });
          }
          function autoSum() {
            const col0 = a.c; let r = a.r - 1, n = 0;
            while (r >= 0 && typeof eng.val(refOf(col0, r)) === 'number') { r--; n++; }
            if (n) return mutate(() => setEntry(refOf(a.c, a.r), `=SUM(${refOf(col0, r + 1)}:${refOf(col0, a.r - 1)})`));
            let c = a.c - 1; n = 0;
            while (c >= 0 && typeof eng.val(refOf(c, a.r)) === 'number') { c--; n++; }
            if (n) return mutate(() => setEntry(refOf(a.c, a.r), `=SUM(${refOf(c + 1, a.r)}:${refOf(a.c - 1, a.r)})`));
            App.toast('위쪽 또는 왼쪽에 합계할 숫자가 없습니다.');
          }

          /* --- 이미지 (셀 위에 떠 있는 이미지: 이동/크기 조절/삭제) --- */
          function selectImg(img) { selImg = img; imgLayer.querySelectorAll('.sheet-img').forEach((el) => el.classList.toggle('sel', el._img === img)); }
          function renderImages() {
            imgLayer.innerHTML = '';
            d.images.forEach((im) => {
              const el = document.createElement('div'); el._img = im; el.className = 'sheet-img' + (im === selImg ? ' sel' : '');
              el.style.cssText = `left:${im.x}px;top:${im.y}px;width:${im.w}px;height:${im.h}px`;
              el.innerHTML = `<img src="${App.esc(im.src)}" draggable="false" alt=""><i class="ih"></i>`;
              el.onmousedown = (e) => {
                e.stopPropagation(); selectImg(im); wrap.focus({ preventScroll: true });
                const x0 = e.clientX, y0 = e.clientY, ox = im.x, oy = im.y, ow = im.w, oh = im.h, resize = e.target.classList.contains('ih'), ratio = ow / oh;
                e.preventDefault(); const before = snap();
                const mv = (ev) => {
                  if (resize) { im.w = Math.max(30, ow + ev.clientX - x0); im.h = im.w / ratio; }
                  else { im.x = Math.max(0, ox + ev.clientX - x0); im.y = Math.max(0, oy + ev.clientY - y0); }
                  el.style.cssText = `left:${im.x}px;top:${im.y}px;width:${im.w}px;height:${im.h}px`;
                };
                const end = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', end); if (im.x !== ox || im.y !== oy || im.w !== ow) { before.images = before.images.map((i) => (i.id === im.id ? { ...i, x: ox, y: oy, w: ow, h: oh } : i)); undo.push(before); redo = []; } col.touch(d); };
                document.addEventListener('mousemove', mv); document.addEventListener('mouseup', end);
              };
              imgLayer.appendChild(el);
            });
          }
          function addImage({ src, w, h }) {
            const k = Math.min(1, 360 / w), t = td(a.c, a.r);
            const im = { id: App.uid(), src, x: t.offsetLeft, y: t.offsetTop, w: Math.round(w * k), h: Math.round(h * k) };
            mutate(() => d.images.push(im)); selImg = im; renderImages(); wrap.focus({ preventScroll: true });
          }

          /* --- 도구 모음 --- */
          const btn = (html, title, fn, cls = 'tbtn') => { const el = document.createElement('button'); el.className = cls; el.innerHTML = html; el.title = title; el.onmousedown = (e) => e.preventDefault(); el.onclick = () => { fn(); if (!editing) wrap.focus({ preventScroll: true }); }; tb.appendChild(el); return el; };
          const sepEl = () => { const s = document.createElement('span'); s.className = 'sep'; tb.appendChild(s); };
          const select_ = (opts, title, fn) => { const s = document.createElement('select'); s.className = 'tsel'; s.title = title; opts.forEach(([v, l, g]) => s.add(new Option(l, v))); s.onchange = () => { fn(s.value); wrap.focus({ preventScroll: true }); }; tb.appendChild(s); return s; };
          const PAL = [
            ['#000000', '#434343', '#666666', '#999999', '#b7b7b7', '#cccccc', '#d9d9d9', '#efefef', '#f3f3f3', '#ffffff'],
            ['#e03131', '#f76707', '#f59f00', '#fcc419', '#69db7c', '#2f9e44', '#1098ad', '#1971c2', '#5b5bd6', '#9c36b5'],
            ['#ffc9c9', '#ffd8a8', '#ffe8cc', '#fff3bf', '#d3f9d8', '#b2f2bb', '#c5f6fa', '#d0ebff', '#dbe4ff', '#eebefa'],
            ['#c92a2a', '#d9480f', '#e67700', '#5c940d', '#2b8a3e', '#0b7285', '#1864ab', '#364fc7', '#862e9c', '#a61e4d'],
          ];
          let palEl = null; const closePal = () => { if (palEl) { palEl.remove(); palEl = null; document.removeEventListener('mousedown', palAway, true); } };
          const palAway = (e) => { if (palEl && !palEl.contains(e.target) && !e.target.closest('.cpick')) closePal(); };
          // 셀을 먼저 선택한 뒤 색을 누르면 그 즉시 선택 영역에 적용 (색 버튼은 마지막으로 쓴 색을 바로 다시 적용)
          const colorIn = (title, prop, def, label) => {
            let cur = def;
            const w = document.createElement('span'); w.className = 'cpick';
            const main = document.createElement('button'); main.className = 'tbtn cmain'; main.title = title + ' 적용'; main.onmousedown = (e) => e.preventDefault();
            const paint = () => { main.innerHTML = `<span class="cl">${label}</span><i style="background:${cur}"></i>`; };
            const apply = (v) => { cur = v; paint(); applyFmt({ [prop]: v }); if (!editing) wrap.focus({ preventScroll: true }); };
            const more = document.createElement('button'); more.className = 'tbtn cmore'; more.title = title + ' 선택'; more.innerHTML = App.icon('chevr', 11); more.onmousedown = (e) => e.preventDefault();
            main.onclick = () => apply(cur);
            more.onclick = () => {
              if (palEl) return closePal();
              palEl = document.createElement('div'); palEl.className = 'palette';
              palEl.innerHTML = PAL.map((r) => '<div class="prow">' + r.map((c) => `<button data-c="${c}" title="${c}" style="background:${c}"></button>`).join('') + '</div>').join('') + `<div class="pfoot"><button data-c="">${App.icon('x', 13)} 색 없음</button><label>직접 선택…<input type="color" value="${cur}"></label></div>`;
              palEl.onmousedown = (e) => { if (!e.target.closest('input')) e.preventDefault(); };
              palEl.onclick = (e) => { const b = e.target.closest('button[data-c]'); if (!b) return; closePal(); if (b.dataset.c) apply(b.dataset.c); else { applyFmt({ [prop]: undefined }); if (!editing) wrap.focus({ preventScroll: true }); } };
              palEl.querySelector('input').oninput = (e) => { cur = e.target.value; paint(); applyFmt({ [prop]: cur }); };
              palEl.querySelector('input').onchange = () => closePal();
              document.body.appendChild(palEl);
              const r = w.getBoundingClientRect(); palEl.style.left = Math.min(r.left, innerWidth - palEl.offsetWidth - 8) + 'px'; palEl.style.top = r.bottom + 4 + 'px';
              document.addEventListener('mousedown', palAway, true);
            };
            paint(); w.append(main, more); tb.appendChild(w);
          };
          const bUndo = btn(App.icon('undo', 16), '실행 취소 (Ctrl+Z)', doUndo), bRedo = btn(App.icon('redo', 16), '다시 실행 (Ctrl+Y)', doRedo); sepEl();
          const fsel = document.createElement('select'); fsel.className = 'tsel'; fsel.title = '함수 삽입';
          fsel.add(new Option('fx 함수', ''));
          Object.entries(FN_GROUPS).forEach(([g, list]) => { const og = document.createElement('optgroup'); og.label = g; list.split(' ').forEach((f) => og.appendChild(new Option(f, f))); fsel.appendChild(og); });
          fsel.onchange = () => { if (fsel.value) { const f = fsel.value; fsel.selectedIndex = 0; startEdit('=' + f + '('); } };
          tb.appendChild(fsel);
          btn(App.icon('sigma', 16), '자동 합계', autoSum); sepEl();
          const bB = btn('<b>B</b>', '굵게 (Ctrl+B)', () => toggleFmt('b')), bI = btn('<i>I</i>', '기울임 (Ctrl+I)', () => toggleFmt('i')), bU = btn('<u>U</u>', '밑줄 (Ctrl+U)', () => toggleFmt('u'));
          colorIn('글자색', 'color', '#e03131', 'A'); colorIn('채우기 색', 'bg', '#fff3bf', App.icon('palette', 16));
          btn(App.icon('x', 15), '글자·채우기 색 지우기', () => applyFmt({ color: undefined, bg: undefined }));
          sepEl();
          const bL = btn(App.icon('alignl', 16), '왼쪽 정렬', () => applyFmt({ al: 'left' })), bC = btn(App.icon('alignc', 16), '가운데 정렬', () => applyFmt({ al: 'center' })), bR = btn(App.icon('alignr', 16), '오른쪽 정렬', () => applyFmt({ al: 'right' }));
          const bd = select_([['', '테두리'], ['all', '모든 테두리'], ['outer', '바깥쪽 테두리'], ['top', '위쪽'], ['bottom', '아래쪽'], ['left', '왼쪽'], ['right', '오른쪽'], ['none', '테두리 없음']], '테두리', (v) => { if (v) applyBorder(v); bd.selectedIndex = 0; });
          function applyBorder(v) {
            if (v === 'all') return applyFmt({ bd: true, bt: undefined, bb: undefined, bl: undefined, br: undefined });
            if (v === 'none') return applyFmt({ bd: undefined, bt: undefined, bb: undefined, bl: undefined, br: undefined });
            const g = rng();
            mutate(() => eachSel((c, r, ref) => {
              const f = Object.assign({}, d.fmt[ref]); delete f.bd;
              if ((v === 'outer' || v === 'top') && r === g.r1) f.bt = 1; if ((v === 'outer' || v === 'bottom') && r === g.r2) f.bb = 1;
              if ((v === 'outer' || v === 'left') && c === g.c1) f.bl = 1; if ((v === 'outer' || v === 'right') && c === g.c2) f.br = 1;
              d.fmt[ref] = f;
            }));
          }
          btn('줄바꿈', '셀 안에서 줄바꿈 (긴 글을 여러 줄로)', () => { const f = d.fmt[refOf(a.c, a.r)] || {}; applyFmt({ wrap: f.wrap ? undefined : 1 }); }, 'tbtn wide');
          sepEl();
          const nfSel = select_(NF, '표시 형식', (v) => applyFmt({ nf: v === 'general' ? undefined : v, dec: undefined }));
          btn('.0←', '소수 자릿수 줄이기', () => changeDec(-1)); btn('.00→', '소수 자릿수 늘리기', () => changeDec(1)); sepEl();
          btn('행＋', '위에 행 삽입', () => structural('row', 1)); btn('행－', '행 삭제', () => structural('row', -1));
          btn('열＋', '왼쪽에 열 삽입', () => structural('col', 1)); btn('열－', '열 삭제', () => structural('col', -1)); sepEl();
          btn('A→Z', '오름차순 정렬 (선택 범위, 활성 셀 열 기준)', () => sortSel(1)); btn('Z→A', '내림차순 정렬', () => sortSel(-1)); sepEl();
          btn(App.icon('image', 16) + '이미지', '이미지 삽입 (붙여넣기도 가능)', () => App.pickImage().then(addImage), 'tbtn wide');
          btn('내용 지우기', '선택 영역 내용 지우기', clearSel, 'tbtn wide');
          function syncToolbar() {
            const f = d.fmt[refOf(a.c, a.r)] || {};
            bB.classList.toggle('on', !!f.b); bI.classList.toggle('on', !!f.i); bU.classList.toggle('on', !!f.u);
            bL.classList.toggle('on', f.al === 'left'); bC.classList.toggle('on', f.al === 'center'); bR.classList.toggle('on', f.al === 'right');
            nfSel.value = f.nf || 'general'; bUndo.disabled = !undo.length; bRedo.disabled = !redo.length;
          }

          const exportCsv = () => {
            let maxC = 0, maxR = 0;
            Object.keys(d.cells).forEach((k) => { const p = parseRef(k); if (p) { maxC = Math.max(maxC, p.c); maxR = Math.max(maxR, p.r); } });
            const lines = [];
            for (let r = 0; r <= maxR; r++) { const row = []; for (let c = 0; c <= maxC; c++) row.push(csvCell(display(eng.val(refOf(c, r)), d.fmt[refOf(c, r)]))); lines.push(row.join(',')); }
            App.download((d.title || '시트') + '.csv', '﻿' + lines.join('\r\n'), 'text/csv');
          };
          $('[data-a=exp]').onclick = (e) => {
            const r = e.currentTarget.getBoundingClientRect();
            App.ctxMenu(r.left, r.bottom + 4, [
              { label: 'Excel 통합 문서 (.xlsx)', icon: 'sheet', run: () => {
                try {
                  recalc(); const book = eng;
                  App.saveFile((d.title || '시트') + '.xlsx', App.xlsx.build(d, (id) => (ref) => book.page(id).val(ref)), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
                  if (App.xlsx.lastSkipped) App.toast(`Excel이 지원하지 않는 이미지 형식 ${App.xlsx.lastSkipped}개는 제외했습니다.`);
                } catch (er) { console.error(er); App.toast('Excel 파일을 만들지 못했습니다.'); }
              } },
              { label: 'CSV (현재 시트)', icon: 'list', run: exportCsv },
            ]);
          };
          $('[data-a=print]').onclick = () => { // 사용 영역만 표로 만들어 인쇄
            recalc(); let maxC = -1, maxR = -1;
            Object.keys(d.cells).forEach((k) => { const p = parseRef(k); if (p && p.c < d.cols && p.r < d.rows) { maxC = Math.max(maxC, p.c); maxR = Math.max(maxR, p.r); } });
            if (maxR < 0) return App.toast('인쇄할 내용이 없습니다.');
            let h = `<h3>${App.esc(d.title || '시트')}</h3><table class="print-grid">`;
            for (let r = 0; r <= maxR; r++) { h += '<tr>'; for (let c = 0; c <= maxC; c++) { const t = td(c, r); if (t.style.display !== 'none') h += `<td${t.colSpan > 1 ? ` colspan="${t.colSpan}"` : ''}${t.rowSpan > 1 ? ` rowspan="${t.rowSpan}"` : ''} class="${t.className.includes('num') ? 'num' : ''}" style="${App.esc(t.style.cssText.replace(/position[^;]*;/g, ''))}">${App.esc(display(eng.val(refOf(c, r)), d.fmt[refOf(c, r)]))}</td>`; } h += '</tr>'; }
            App.printArea(h + '</table>');
          };
          async function importXlsx(f) {
            try {
              const x = await App.xlsx.parse(f.buf), first = x.pages[0];
              const it = col.add(Object.assign({}, first, { id: App.uid(), title: f.name.replace(/\.\w+$/, ''), folder: d.folder, active: first.id, pages: x.pages.map((pg, i) => (i ? pg : { id: pg.id, name: pg.name })) }));
              delete it.name; App.save('cur.sheets', it.id); App.go('sheet');
              App.toast(x.skipped ? `가져왔습니다. 범위를 벗어난 ${x.skipped}개 셀은 제외했습니다.` : x.extras ? `가져왔습니다. 지원하지 않는 차트·서식·도형 ${x.extras}개는 제외했습니다.` : '새 시트 문서로 가져왔습니다.');
            } catch (er) { console.error(er); App.toast('Excel 파일을 읽을 수 없습니다.'); }
          }
          $('[data-a=imp]').onclick = async () => {
            const bin = await App.pickBinary('.xlsx,.csv,text/csv'); if (!bin) return;
            if (/\.xlsx$/i.test(bin.name)) return importXlsx(bin);
            let text = new TextDecoder('utf-8').decode(bin.buf);
            if (text.includes('\ufffd')) { try { text = new TextDecoder('euc-kr').decode(bin.buf); } catch (e) { /* utf-8 유지 */ } } // 한글 Excel의 CP949 CSV
            const f = { text };
            const parsed = parseCSV(f.text.replace(/^\uFEFF/, '')), wide = parsed.reduce((n, r) => Math.max(n, r.length), 0);
            const cut = parsed.length > MAXR || wide > MAXC ? `\n\n⚠ 파일은 ${parsed.length.toLocaleString()}행 ${wide}열입니다. 시트 한도(${MAXR.toLocaleString()}행 ${MAXC}열)를 넘는 부분은 잘립니다.` : '';
            if (!(await App.confirm('현재 시트 내용이 가져온 CSV로 대체됩니다.\n실행 취소(Ctrl+Z)로 되돌릴 수 있습니다.' + cut, { title: 'CSV 가져오기', ok: '가져오기' }))) return;
            mutate(() => {
              d.cells = {}; d.fmt = {}; d.tables = []; d.merges = []; d.cf = []; d.valid = []; d.charts = []; d.freeze = { r: 0, c: 0 };
              const rows = parsed.slice(0, MAXR);
              rows.forEach((row, r) => row.slice(0, MAXC).forEach((v, c) => setEntry(refOf(c, r), v)));
              d.rows = Math.max(100, Math.min(MAXR, rows.length + 20)); d.cols = Math.max(26, Math.min(MAXC, wide + 4));
              buildGrid();
            });
          };
          const ctx = {
            d, col, main, wrap, host, imgLayer, tb, tb2, H, mutate, recalc, buildGrid, rng, eachSel, td, select, setEntry, applyFmt, startEdit, refOf,
            get eng() { return eng; }, get a() { return a; }, get b() { return b; }, set sel(v) { a = v.a; b = v.b; updateSel(); }, get editing() { return editing; }, get single() { return a.c === b.c && a.r === b.r; }, pointingOK: () => canPoint(), get editPageId() { return originPage(); },
            clearUndo() { undo = []; redo = []; }, resetView() { undo = []; redo = []; selImg = null; a = { c: 0, r: 0 }; b = { c: 0, r: 0 }; buildGrid(); recalc(); renderImages(); selectStart(); }, get colEls() { return colEls; }, updateSel,
          };
          App.busy = () => editing || !!fxRefT; // 셀 입력 중에는 다른 탭의 변경을 미룸
          App.commitEditing = () => { if (editing) endEdit(true); else if (document.activeElement === fx) fxCommit(); };
          App.sheetExt.forEach((fn) => fn(ctx));
          buildGrid(); recalc(); renderImages(); selectStart(); wrap.focus({ preventScroll: true });
        },
      });
    },
  };
  App.creators.sheet = () => col.add();
  App.order.push('sheet');
})();
