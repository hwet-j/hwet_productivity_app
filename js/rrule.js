/* iCalendar 반복 규칙(RFC 5545 RRULE) 전개: 날짜 단위 (DAILY/WEEKLY/MONTHLY/YEARLY) */
(function () {
  const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const KNOWN = ['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'BYSETPOS', 'WKST'];
  const mk = (y, m, d) => new Date(Date.UTC(y, m, d));
  const iso = (t) => t.toISOString().slice(0, 10);
  const add = (t, n) => mk(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + n);

  function parse(rule) {
    const r = {};
    for (const part of String(rule || '').toUpperCase().split(';')) {
      if (!part) continue;
      const [k, v] = part.split('=');
      if (!KNOWN.includes(k) || !v) return null;
      r[k] = v;
    }
    if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(r.FREQ)) return null;
    const nums = (v) => (v ? v.split(',').map(Number) : null);
    const byday = r.BYDAY ? r.BYDAY.split(',').map((x) => { const m = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x); return m && { n: +m[1] || 0, d: DAYS.indexOf(m[2]) }; }) : null;
    if (byday && byday.some((x) => !x)) return null;
    const u = /^(\d{4})(\d\d)(\d\d)/.exec(r.UNTIL || '');
    return { freq: r.FREQ, interval: Math.max(1, +r.INTERVAL || 1), count: +r.COUNT || 0, until: u ? `${u[1]}-${u[2]}-${u[3]}` : '',
      byday, bymonthday: nums(r.BYMONTHDAY), bymonth: nums(r.BYMONTH), bysetpos: nums(r.BYSETPOS), wkst: Math.max(0, DAYS.indexOf(r.WKST || 'MO')) };
  }

  /* 목록(날짜순) 안에서 요일·순번(n번째, 음수는 뒤에서)이 맞는 날 */
  const pickDays = (days, byday) => days.filter((t) => byday.some(({ n, d }) => {
    if (t.getUTCDay() !== d) return false;
    if (!n) return true;
    const same = days.filter((x) => x.getUTCDay() === d), i = same.findIndex((x) => +x === +t);
    return n > 0 ? i === n - 1 : i === same.length + n;
  }));
  const monthDays = (y, m) => Array.from({ length: mk(y, m + 1, 0).getUTCDate() }, (_, i) => mk(y, m, i + 1));
  const matchDay = (t, list) => { const last = mk(t.getUTCFullYear(), t.getUTCMonth() + 1, 0).getUTCDate(), d = t.getUTCDate(); return list.some((n) => (n > 0 ? d === n : d === last + n + 1)); };
  function inMonth(r, y, m, startDay) {
    let days = monthDays(y, m);
    if (r.bymonthday) days = days.filter((t) => matchDay(t, r.bymonthday));
    if (r.byday) { const ok = new Set(pickDays(monthDays(y, m), r.byday).map(Number)); days = days.filter((t) => ok.has(+t)); }
    if (!r.bymonthday && !r.byday) days = days.filter((t) => t.getUTCDate() === startDay);
    return days;
  }

  function period(r, s, k) {
    const y = s.getUTCFullYear(), m = s.getUTCMonth(), d = s.getUTCDate(), step = k * r.interval;
    const okMonth = (t) => !r.bymonth || r.bymonth.includes(t.getUTCMonth() + 1);
    if (r.freq === 'DAILY') {
      const t = add(s, step);
      return [t].filter((x) => okMonth(x) && (!r.bymonthday || matchDay(x, r.bymonthday)) && (!r.byday || r.byday.some((b) => b.d === x.getUTCDay())));
    }
    if (r.freq === 'WEEKLY') {
      const first = add(s, -((s.getUTCDay() - r.wkst + 7) % 7) + step * 7), want = r.byday ? r.byday.map((b) => b.d) : [s.getUTCDay()];
      return Array.from({ length: 7 }, (_, i) => add(first, i)).filter((t) => want.includes(t.getUTCDay()) && okMonth(t));
    }
    if (r.freq === 'MONTHLY') { const t = mk(y, m + step, 1); return okMonth(t) ? inMonth(r, t.getUTCFullYear(), t.getUTCMonth(), d) : []; }
    const year = y + step;
    if (r.bymonth) return [...r.bymonth].sort((a, b) => a - b).flatMap((mm) => inMonth(r, year, mm - 1, d));
    const all = () => Array.from({ length: 12 }, (_, i) => monthDays(year, i)).flat();
    if (r.bymonthday) { const days = all().filter((t) => matchDay(t, r.bymonthday)); return r.byday ? days.filter((t) => r.byday.some((b) => b.d === t.getUTCDay())) : days; }
    if (r.byday) return pickDays(all(), r.byday);
    return [mk(year, m, d)].filter((t) => t.getUTCMonth() === m);
  }

  /* start(YYYY-MM-DD)에서 시작하는 규칙의 회차 중 to 이하의 날짜 목록. from 은 결과를 거르는 하한 */
  function expand(rule, start, from, to) {
    const r = parse(rule); if (!r) return [start].filter((x) => x >= from && x <= to);
    const s = new Date(start + 'T00:00:00Z'), end = r.until && r.until < to ? r.until : to, out = [];
    let count = 0;
    for (let k = 0, empty = 0; k < 40000 && empty < 1000; k++) {
      let days = period(r, s, k);
      if (r.bysetpos) days = r.bysetpos.map((n) => days[n > 0 ? n - 1 : days.length + n]).filter(Boolean).sort((a, b) => a - b);
      empty = days.length ? 0 : empty + 1;
      for (const t of days) {
        const x = iso(t); if (x < start) continue;
        if (x > end || (r.count && count >= r.count)) return out;
        count++; if (x >= from) out.push(x);
      }
      // 이번 구간의 시작이 끝 날짜를 지나면 종료
      if (iso(r.freq === 'YEARLY' ? mk(s.getUTCFullYear() + k * r.interval, 0, 1) : r.freq === 'MONTHLY' ? mk(s.getUTCFullYear(), s.getUTCMonth() + k * r.interval, 1) : add(s, (k * r.interval - 1) * (r.freq === 'WEEKLY' ? 7 : 1))) > end) break;
    }
    return out;
  }

  App.rrule = { parse, expand };
})();
