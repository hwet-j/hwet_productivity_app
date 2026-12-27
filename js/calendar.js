/* 캘린더: 월/주/일/목록 보기 · 종일·기간·반복 일정 · 끌어서 이동 · 알림 · .ics */
(function () {
  const COLORS = [['#3b82f6', '파랑'], ['#10b981', '초록'], ['#f59e0b', '노랑'], ['#ef4444', '빨강'], ['#8b5cf6', '보라'], ['#64748b', '회색']];
  const RULES = { '': '반복 안 함', daily: '매일', weekday: '평일마다', weekly: '매주', monthly: '매월', yearly: '매년' };
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];
  const HOUR = 48; // 주/일 보기의 1시간 높이(px)
  let events = [];
  const persist = () => App.save('events', events);
  const reload = () => (events = App.load('events', []));
  let keptDay = null;
  const toDate = (s) => new Date(s + 'T00:00:00');
  const addDays = (s, n) => App.addPeriod(s, 'daily', n);
  const diff = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
  const mins = (t) => (t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : 0);
  const hm = (m) => `${App.pad(Math.floor(m / 60))}:${App.pad(m % 60)}`;

  /* 기간 [from, to]에 걸치는 일정(반복 전개 포함) → { e, start, end } */
  function range(from, to) {
    const out = [];
    events.forEach((e) => {
      const len = e.end && e.end > e.date ? diff(e.date, e.end) : 0;
      const push = (s) => { const end = len ? addDays(s, len) : s; if (end >= from && s <= to && !(e.ex || []).includes(s)) out.push({ e, start: s, end }); };
      if (!e.repeat) return push(e.date);
      const stop = e.until && e.until < to ? e.until : to; let k = 0;
      if (e.repeat === 'rule') return App.rrule.expand(e.rule, e.date, len ? addDays(from, -len) : from, stop).forEach(push);
      if (e.repeat === 'daily' || e.repeat === 'weekly') k = Math.max(0, Math.floor((diff(e.date, from) - len) / (e.repeat === 'daily' ? 1 : 7)));
      if (e.repeat === 'weekday') { let s = e.date; for (let i = 0; s <= stop && i < 8000; i++, s = App.addPeriod(s, 'weekday')) push(s); return; }
      for (let i = 0, s = App.addPeriod(e.date, e.repeat, k); s <= stop && i < 4000; i++, s = App.addPeriod(e.date, e.repeat, ++k)) push(s);
    });
    return out.sort((a, b) => a.start.localeCompare(b.start) || (a.e.time || '').localeCompare(b.e.time || ''));
  }
  const on = (date) => range(date, date).map((o) => o.e).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  App.events = { reload, all: () => events, range, on };

  /* ---- .ics ---- */
  const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const icsDate = (s) => s.replace(/-/g, '');
  const fold = (line) => { const out = []; let cur = '', n = 0; for (const ch of line) { const b = new TextEncoder().encode(ch).length; if (n + b > 74) { out.push(cur); cur = ' '; n = 1; } cur += ch; n += b; } out.push(cur); return out.join('\r\n'); };
  function toIcs(list) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Folio//Calendar//KO', 'CALSCALE:GREGORIAN'];
    list.forEach((e) => {
      const last = e.end && e.end > e.date ? e.end : e.date;
      L.push('BEGIN:VEVENT', `UID:${e.id}@folio`, `DTSTAMP:${stamp}`);
      if (e.time) {
        const endT = e.endTime || hm(Math.min(mins(e.time) + 60, 1439));
        L.push(`DTSTART:${icsDate(e.date)}T${e.time.replace(':', '')}00`, `DTEND:${icsDate(last)}T${endT.replace(':', '')}00`);
      } else L.push(`DTSTART;VALUE=DATE:${icsDate(e.date)}`, `DTEND;VALUE=DATE:${icsDate(addDays(last, 1))}`);
      if (e.repeat) {
        const until = e.until ? `;UNTIL=${icsDate(e.until)}${e.time ? 'T235959' : ''}` : '';
        if (e.repeat === 'rule') L.push('RRULE:' + (e.until ? e.rule.split(';').filter((x) => !/^(UNTIL|COUNT)=/.test(x)).join(';') + until : e.rule));
        else if (e.repeat === 'monthly' && +e.date.slice(8) > 28) L.push(`RRULE:FREQ=MONTHLY;BYMONTHDAY=${Array.from({ length: +e.date.slice(8) - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1` + until);
        else if (e.repeat === 'yearly' && e.date.slice(5) === '02-29') L.push('RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1' + until);
        else L.push('RRULE:' + (e.repeat === 'weekday' ? 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' : `FREQ=${e.repeat.toUpperCase()}`) + until);
        (e.ex || []).forEach((x) => L.push(e.time ? `EXDATE:${icsDate(x)}T${e.time.replace(':', '')}00` : `EXDATE;VALUE=DATE:${icsDate(x)}`));
      }
      L.push(`SUMMARY:${icsText(e.title)}`); if (e.loc) L.push(`LOCATION:${icsText(e.loc)}`); if (e.note) L.push(`DESCRIPTION:${icsText(e.note)}`);
      if (e.remind !== undefined && e.remind !== '') L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(e.title)}`, `TRIGGER:-PT${+e.remind}M`, 'END:VALARM');
      L.push('END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }
  function fromIcs(text) {
    const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
    const unesc = (s) => s.replace(/\\n/gi, '\n').replace(/\\([\\;,])/g, '$1');
    const when = (v) => {
      let m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d\d(Z)?)?/.exec(v); if (!m) return null;
      if (m[6]) { const d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5])); return { date: App.iso(d), time: hm(d.getHours() * 60 + d.getMinutes()) }; }
      return { date: `${m[1]}-${m[2]}-${m[3]}`, time: m[4] ? `${m[4]}:${m[5]}` : '' };
    };
    // TZID 가 붙은 시각을 이 기기의 현지 시각으로 (알 수 없는 시간대 이름은 그대로 읽음)
    const zoned = (v, tz) => {
      const w = when(v); if (!w || !w.time || !tz || /Z$/.test(v)) return w;
      try {
        const [y, mo, d, h, mi] = [...w.date.split('-'), ...w.time.split(':')].map(Number), wall = Date.UTC(y, mo - 1, d, h, mi);
        const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
        const offset = (t) => { const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t; };
        const local = new Date(wall - offset(wall - offset(wall)));
        return { date: App.iso(local), time: hm(local.getHours() * 60 + local.getMinutes()), wall: w };
      } catch (e) { return w; }
    };
    const out = [], byUid = new Map(), overrides = []; let ev = null, alarm = false, skipped = 0;
    lines.forEach((line) => {
      if (line === 'BEGIN:VEVENT') ev = {};
      else if (line === 'BEGIN:VALARM') alarm = true;
      else if (line === 'END:VALARM') alarm = false;
      else if (line === 'END:VEVENT' && ev) {
        if (ev.start && ev.rule && ev.start.wall && ev.start.wall.date !== ev.start.date) { ev.start = ev.start.wall; if (ev.end && ev.end.wall) ev.end = ev.end.wall; } // 반복 요일이 어긋나지 않게
        if (ev.cancel) { // 취소된 일정: 반복의 한 회차면 그 날짜만 제외
          if (ev.uid && ev.rid) overrides.push([ev.uid, ev.rid]);
          ev = null; return;
        }
        if (ev.start && !ev.end && ev.duration) {
          const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(ev.duration);
          if (m) {
            const days = (+m[1] || 0) * 7 + (+m[2] || 0), minutes = (+m[3] || 0) * 60 + (+m[4] || 0);
            if (ev.start.time) { const t = mins(ev.start.time) + minutes; ev.end = { date: addDays(ev.start.date, days + Math.floor(t / 1440)), time: hm(t % 1440) }; }
            else if (days) ev.end = { date: addDays(ev.start.date, days), time: '' };
          }
        }
        if (ev.start) {
          const e = { id: App.uid(), date: ev.start.date, time: ev.start.time, title: ev.title || '제목 없음', color: COLORS[0][0], loc: ev.loc || '', note: ev.note || '' };
          if (ev.end) { if (!e.time) { const last = addDays(ev.end.date, -1); if (last > e.date) e.end = last; } else { e.endTime = ev.end.time; if (ev.end.date > e.date) e.end = ev.end.date; } }
          if (ev.rule) {
            const r = Object.fromEntries(ev.rule.split(';').map((x) => x.split('=')));
            const simple = !r.INTERVAL || r.INTERVAL === '1', only = (keys) => Object.keys(r).every((k) => ['FREQ', 'INTERVAL', 'WKST', 'UNTIL', 'COUNT'].concat(keys).includes(k));
            const freq = (r.FREQ || '').toLowerCase();
            if (simple && r.FREQ === 'WEEKLY' && r.BYDAY === 'MO,TU,WE,TH,FR' && only(['BYDAY']) && !r.COUNT) e.repeat = 'weekday';
            else if (simple && only([]) && RULES[freq] && !(freq === 'monthly' && +e.date.slice(8) > 28) && !(freq === 'yearly' && e.date.slice(5) === '02-29')) e.repeat = freq;
            else if (App.rrule.parse(ev.rule)) { e.repeat = 'rule'; e.rule = ev.rule.toUpperCase(); }
            else skipped++;
            if (e.repeat && e.repeat !== 'rule' && r.UNTIL) e.until = when(r.UNTIL).date;
            if (e.repeat && e.repeat !== 'rule' && r.COUNT) e.until = App.addPeriod(e.date, e.repeat, +r.COUNT - 1);
            if (e.repeat && ev.ex) e.ex = ev.ex;
          }
          if (ev.remind !== undefined) e.remind = ev.remind;
          out.push(e);
          (ev.rdate || []).filter((d) => d !== e.date).forEach((d) => { // 추가 날짜는 한 번짜리 일정으로
            const x = Object.assign({}, e, { id: App.uid() + d, date: d }); delete x.repeat; delete x.rule; delete x.until; delete x.ex;
            if (e.end) x.end = addDays(d, diff(e.date, e.end));
            out.push(x);
          });
          if (ev.uid && ev.rid) overrides.push([ev.uid, ev.rid]); else if (ev.uid) byUid.set(ev.uid, e);
        }
        ev = null;
      } else if (ev) {
        const head = /^(?:"[^"]*"|[^":])*/.exec(line)[0], i = head.length; if (line[i] !== ':') return;
        const key = line.slice(0, i).split(';')[0].toUpperCase(), v = line.slice(i + 1);
        if (alarm) { const m = /^-P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(v); if (key === 'TRIGGER' && m) ev.remind = (+m[1] || 0) * 10080 + (+m[2] || 0) * 1440 + (+m[3] || 0) * 60 + (+m[4] || 0); return; }
        const tzm = /;TZID=(?:"([^"]*)"|([^;:]*))/i.exec(head), tz = tzm && (tzm[1] || tzm[2]);
        if (key === 'DTSTART') ev.start = zoned(v, tz); else if (key === 'DTEND') ev.end = zoned(v, tz);
        else if (key === 'STATUS') ev.cancel = v.trim().toUpperCase() === 'CANCELLED';
        else if (key === 'DURATION') ev.duration = v;
        else if (key === 'RDATE') ev.rdate = (ev.rdate || []).concat(v.split(',').map((x) => (when(x) || {}).date).filter(Boolean));
        else if (key === 'UID') ev.uid = v; else if (key === 'RECURRENCE-ID') ev.rid = (when(v) || {}).date;
        else if (key === 'SUMMARY') ev.title = unesc(v); else if (key === 'LOCATION') ev.loc = unesc(v); else if (key === 'DESCRIPTION') ev.note = unesc(v);
        else if (key === 'RRULE') ev.rule = v; else if (key === 'EXDATE') ev.ex = (ev.ex || []).concat(v.split(',').map((x) => (when(x) || {}).date).filter(Boolean));
      }
    });
    // 반복 중 한 회차만 바꾼 일정: 원래 회차는 빼고 바뀐 일정만 남김
    overrides.forEach(([uid, date]) => { const m = byUid.get(uid); if (m && date) (m.ex = m.ex || []).push(date); });
    return { events: out, skipped };
  }
  App.ics = { build: toIcs, parse: fromIcs };

  /* ---- 알림 (앱이 열려 있는 동안) ---- */
  const fired = new Set();
  setInterval(() => {
    const now = new Date(), today = App.iso(now);
    reload();
    range(today, addDays(today, 2)).forEach(({ e, start }) => {
      if (e.remind === undefined || e.remind === '') return;
      const at = toDate(start).getTime() + (e.time ? mins(e.time) : 9 * 60) * 60000 - e.remind * 60000, key = e.id + start;
      if (fired.has(key) || Date.now() < at || Date.now() > at + 5 * 60000) return;
      fired.add(key);
      const msg = `${e.time ? e.time + ' ' : ''}${e.title}`;
      App.toast('알림: ' + msg);
      if (window.Notification && Notification.permission === 'granted') {
        const opt = { body: msg, icon: 'icons/icon-192.png', tag: key };
        try { new Notification('일정 알림', opt); } catch (er) { if (navigator.serviceWorker) navigator.serviceWorker.ready.then((r) => r.showNotification('일정 알림', opt)); }
      }
    });
  }, 20000);

  /* ---- 일정 편집 창 ---- */
  function editEvent(ev, occ, done) {
    const isNew = !events.includes(ev);
    const opts = (o, cur) => Object.entries(o).map(([v, l]) => `<option value="${v}" ${String(cur ?? '') === v ? 'selected' : ''}>${l}</option>`).join('');
    const { back, close } = App.overlay(`<form class="dlg ev-dlg" role="dialog" aria-modal="true"><h3>${isNew ? '새 일정' : '일정 편집'}</h3>
      <input name="title" placeholder="제목" autocomplete="off" required>
      <label class="chk"><input type="checkbox" name="allday"> 종일</label>
      <div class="row"><label>시작<input type="date" name="date" required></label><label class="tm">시간<input type="time" name="time"></label></div>
      <div class="row"><label>종료<input type="date" name="end"></label><label class="tm">시간<input type="time" name="endTime"></label></div>
      <div class="row"><label>반복<select name="repeat">${opts(ev.rule ? Object.assign({}, RULES, { rule: '사용자 지정 (가져온 규칙)' }) : RULES, ev.repeat)}</select></label><label>반복 종료<input type="date" name="until"></label></div>
      <div class="row"><label>알림<select name="remind">${opts(Object.assign({ '': '없음', 0: '시작 시각', 5: '5분 전', 10: '10분 전', 30: '30분 전', 60: '1시간 전', 1440: '1일 전' }, ev.remind > 0 && ![5, 10, 30, 60, 1440].includes(ev.remind) ? { [ev.remind]: ev.remind % 10080 === 0 ? `${ev.remind / 10080}주 전` : `${ev.remind}분 전` } : {}), ev.remind)}</select></label><label>색상<select name="color">${COLORS.map(([c, n]) => `<option value="${c}" ${ev.color === c ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <input name="loc" placeholder="장소"><textarea name="note" rows="3" placeholder="설명"></textarea>
      <div class="dlg-actions">${isNew ? '' : `<button type="button" class="btn danger" data-x="del">${ev.repeat ? '반복 전체 삭제' : '삭제'}</button>${ev.repeat ? '<button type="button" class="btn" data-x="one">이 날짜만 삭제</button>' : ''}<span class="grow"></span>`}<button type="button" class="btn" data-x="cancel">취소</button><button class="btn primary">저장</button></div></form>`,
      (k, cl) => { if (k.key === 'Escape') { k.stopPropagation(); cl(); } });
    const f = back.querySelector('form'), el = f.elements;
    ['title', 'date', 'time', 'end', 'endTime', 'until', 'loc', 'note'].forEach((n) => (el[n].value = ev[n] || ''));
    if (!isNew && ev.repeat && occ && occ !== ev.date) el.title.title = '반복 일정의 모든 회차가 함께 수정됩니다.';
    el.allday.checked = !ev.time;
    const sync = () => f.querySelectorAll('.tm').forEach((x) => (x.style.visibility = el.allday.checked ? 'hidden' : 'visible'));
    el.allday.onchange = () => { if (!el.allday.checked && !el.time.value) { el.time.value = '09:00'; el.endTime.value = '10:00'; } sync(); }; sync();
    el.title.focus();
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
    f.onclick = (e) => {
      const x = e.target.dataset && e.target.dataset.x; if (!x) return;
      if (x === 'del') events = events.filter((v) => v !== ev);
      if (x === 'one') (ev.ex = ev.ex || []).push(occ || ev.date);
      close(); if (x !== 'cancel') { persist(); done(); }
    };
    f.onsubmit = (e) => {
      e.preventDefault(); const title = el.title.value.trim(); if (!title) return;
      const all = el.allday.checked, time = all ? '' : el.time.value;
      let end = el.end.value, endTime = time ? el.endTime.value : '';
      if (end && end < el.date.value) end = '';
      if (time && endTime && (!end || end === el.date.value) && mins(endTime) <= mins(time)) endTime = hm(Math.min(mins(time) + 60, 1439));
      Object.assign(ev, { title, date: el.date.value, time, end: end === el.date.value ? '' : end, endTime, repeat: el.repeat.value, until: el.repeat.value ? el.until.value : '', remind: el.remind.value === '' ? '' : +el.remind.value, color: el.color.value, loc: el.loc.value.trim(), note: el.note.value });
      if (ev.remind !== '' && window.Notification && Notification.permission === 'default') Notification.requestPermission();
      if (isNew) events.push(ev);
      persist(); close(); done(ev.date);
    };
  }

  App.views.calendar = {
    label: '캘린더', icon: 'calendar',
    mount(root) {
      reload(); App.tasks.reload();
      let selected = App.redrawing && keptDay ? keptDay : App.today(), view = App.pref.get('cal.view', 'month');
      root.innerHTML = `
        <div class="cal-wrap"><div class="cal-main">
          <div class="head"><button class="btn ghost" data-n="-1" aria-label="이전">${App.icon('chevl', 16)}</button><h2 class="cal-title"></h2><button class="btn ghost" data-n="1" aria-label="다음">${App.icon('chevr', 16)}</button>
            <button class="btn" data-n="0">오늘</button><div class="grow"></div>
            <span class="seg">${[['month', '월'], ['week', '주'], ['day', '일'], ['list', '목록']].map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('')}</span>
            <button class="btn" data-a="imp" title=".ics 가져오기">${App.icon('upload', 15)}</button><button class="btn" data-a="exp" title=".ics 내보내기">${App.icon('download', 15)}</button></div>
          <div class="cal-body"></div></div>
          <aside class="cal-side"><h3 class="side-title"></h3><ul class="day-list"></ul>
            <form class="ev-add"><input name="title" placeholder="일정 제목을 입력하세요" required autocomplete="off">
              <div class="row"><input type="time" name="time"><select name="color">${COLORS.map(([c, n]) => `<option value="${c}">${n}</option>`).join('')}</select></div>
              <button class="btn primary" style="justify-content:center">빠른 추가</button><button type="button" class="btn" data-a="detail" style="justify-content:center">상세 일정 추가</button></form></aside></div>`;
      const body = root.querySelector('.cal-body'), title = root.querySelector('.cal-title');
      const sideTitle = root.querySelector('.side-title'), dayList = root.querySelector('.day-list');
      const newEvent = (date, time) => editEvent({ id: App.uid(), date, time: time || '', endTime: time ? hm(Math.min(mins(time) + 60, 1439)) : '', title: '', color: COLORS[0][0] }, date, (d) => { if (d) selected = d; render(); });
      const edit = (e, occ) => editEvent(e, occ, (d) => { if (d && !e.repeat) selected = d; render(); });
      const moveTo = (e, occStart, date, time) => { // 반복 일정은 전체를 같은 간격만큼 이동
        const delta = diff(occStart, date);
        if (delta && e.repeat === 'rule') return App.toast('가져온 사용자 지정 반복 일정은 끌어서 옮길 수 없습니다.');
        if (delta) { e.date = addDays(e.date, delta); if (e.end) e.end = addDays(e.end, delta); if (e.until) e.until = addDays(e.until, delta); if (e.ex) e.ex = e.ex.map((x) => addDays(x, delta)); }
        if (time !== undefined && e.time) { const len = e.endTime ? mins(e.endTime) - mins(e.time) : 60; e.time = time; e.endTime = hm(Math.max(0, Math.min(1439, mins(time) + len))); }
        persist(); selected = date; render();
      };

      let dragged = null;
      function chip(o, showTime = true) {
        const c = document.createElement('div'); c.className = 'chip'; c.style.background = o.e.color; c.draggable = true;
        c.textContent = `${showTime && o.e.time ? o.e.time + ' ' : ''}${o.e.title}${o.e.repeat ? ' ↻' : ''}`; c.title = c.textContent;
        c.onclick = (ev) => { ev.stopPropagation(); edit(o.e, o.start); };
        c.ondragstart = (ev) => { dragged = o; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', o.e.id); };
        return c;
      }
      const dropDay = (el, iso) => { el.ondragover = (ev) => ev.preventDefault(); el.ondrop = (ev) => { ev.preventDefault(); if (!dragged) return; const o = dragged; dragged = null; moveTo(o.e, o.start, iso); }; };

      function month() {
        const s = toDate(selected), y = s.getFullYear(), m = s.getMonth();
        title.textContent = `${y}년 ${m + 1}월`;
        const grid = document.createElement('div'); grid.className = 'cal-grid';
        grid.innerHTML = DOW.map((d, i) => `<div class="dow${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}">${d}</div>`).join('');
        const first = new Date(y, m, 1), start = App.iso(new Date(y, m, 1 - first.getDay())), occ = range(start, addDays(start, 41)), today = App.today();
        for (let i = 0; i < 42; i++) {
          const iso = addDays(start, i), d = toDate(iso);
          const cell = document.createElement('div');
          cell.className = 'day' + (d.getMonth() !== m ? ' other' : '') + (iso === today ? ' today' : '') + (iso === selected ? ' selected' : ''); cell.dataset.date = iso;
          cell.innerHTML = `<div class="dn">${d.getDate()}</div>`;
          const chips = [...occ.filter((o) => o.start <= iso && o.end >= iso).map((o) => chip(o, o.start === iso)),
            ...App.tasks.all().filter((t) => t.due === iso).map((t) => { const c = document.createElement('div'); c.className = 'chip task' + (t.done ? ' done' : ''); c.textContent = t.text; return c; })];
          chips.slice(0, 3).forEach((c) => cell.appendChild(c));
          if (chips.length > 3) cell.insertAdjacentHTML('beforeend', `<div class="more">+${chips.length - 3}개 더</div>`);
          cell.onclick = () => { selected = iso; render(); };
          cell.ondblclick = () => newEvent(iso);
          dropDay(cell, iso);
          grid.appendChild(cell);
        }
        body.appendChild(grid);
      }

      function timeGrid(days) {
        const occ = range(days[0], days[days.length - 1]), today = App.today();
        const wrap = document.createElement('div'); wrap.className = 'tg';
        wrap.style.setProperty('--cols', days.length);
        wrap.innerHTML = `<div class="tg-head"><span></span>${days.map((d) => `<button class="tg-day${d === today ? ' today' : ''}${d === selected ? ' selected' : ''}" data-d="${d}">${DOW[toDate(d).getDay()]} <b>${toDate(d).getDate()}</b></button>`).join('')}</div>
          <div class="tg-all"><span>종일</span>${days.map((d) => `<div data-d="${d}"></div>`).join('')}</div>
          <div class="tg-scroll"><div class="tg-inner" style="height:${24 * HOUR}px"><div class="tg-hours">${Array.from({ length: 24 }, (_, h) => `<div style="height:${HOUR}px">${h ? App.pad(h) + ':00' : ''}</div>`).join('')}</div>${days.map((d) => `<div class="tg-col" data-d="${d}"></div>`).join('')}</div></div>`;
        body.appendChild(wrap);
        wrap.querySelectorAll('.tg-day').forEach((b) => (b.onclick = () => { selected = b.dataset.d; render(); }));
        wrap.querySelectorAll('.tg-all>div').forEach((cell) => {
          const d = cell.dataset.d;
          occ.filter((o) => (!o.e.time || o.end > o.start) && o.start <= d && o.end >= d).forEach((o) => cell.appendChild(chip(o)));
          App.tasks.all().filter((t) => t.due === d).forEach((t) => { const c = document.createElement('div'); c.className = 'chip task' + (t.done ? ' done' : ''); c.textContent = t.text; cell.appendChild(c); });
          cell.ondblclick = () => newEvent(d); dropDay(cell, d);
        });
        wrap.querySelectorAll('.tg-col').forEach((colEl) => {
          const d = colEl.dataset.d;
          const list = occ.filter((o) => o.e.time && o.start === d && o.end === d).map((o) => ({ o, s: mins(o.e.time), f: Math.max(mins(o.e.time) + 20, o.e.endTime ? mins(o.e.endTime) : mins(o.e.time) + 60) }));
          // 겹치는 일정은 나란히 배치
          let group = [], gEnd = -1;
          const layout = () => { const ends = []; group.forEach((x) => { let c = ends.findIndex((v) => v <= x.s); if (c < 0) c = ends.length; ends[c] = x.f; x.c = c; }); group.forEach((x) => (x.n = ends.length)); group = []; };
          list.sort((a, b) => a.s - b.s).forEach((x) => { if (group.length && x.s >= gEnd) layout(); group.push(x); gEnd = Math.max(gEnd, x.f); }); layout();
          list.forEach((x) => {
            const b = document.createElement('div'); b.className = 'tg-ev';
            b.style.cssText = `top:${(x.s / 60) * HOUR}px;height:${((x.f - x.s) / 60) * HOUR - 2}px;left:${(x.c / x.n) * 100}%;width:calc(${100 / x.n}% - 3px);background:${x.o.e.color}`;
            b.innerHTML = `<b>${App.esc(x.o.e.title)}</b><small>${x.o.e.time}–${x.o.e.endTime || hm(Math.min(1439, x.f))}${x.o.e.loc ? ' · ' + App.esc(x.o.e.loc) : ''}</small><i></i>`;
            b.onpointerdown = (ev) => { // 끌어서 시간·날짜 이동, 아래 손잡이로 길이 조절
              if (ev.button) return; ev.preventDefault(); ev.stopPropagation();
              const resize = ev.target.tagName === 'I', y0 = ev.clientY, x0 = ev.clientX; let moved = false, start = x.s, end = x.f, day = d;
              const move = (m) => {
                const dm = Math.round(((m.clientY - y0) / HOUR) * 4) * 15;
                if (!moved && Math.abs(m.clientY - y0) < 4 && Math.abs(m.clientX - x0) < 6) return; moved = true;
                if (resize) { end = Math.max(x.s + 15, Math.min(1439, x.f + dm)); b.style.height = ((end - x.s) / 60) * HOUR - 2 + 'px'; }
                else {
                  start = Math.max(0, Math.min(1440 - 15, x.s + dm)); b.style.top = (start / 60) * HOUR + 'px';
                  const col = [...wrap.querySelectorAll('.tg-col')].find((c) => { const r = c.getBoundingClientRect(); return m.clientX >= r.left && m.clientX < r.right; });
                  if (col && col.dataset.d !== day) { day = col.dataset.d; col.appendChild(b); b.style.left = '0'; b.style.width = 'calc(100% - 3px)'; }
                }
              };
              const up = () => {
                removeEventListener('pointermove', move); removeEventListener('pointerup', up);
                if (!moved) return edit(x.o.e, x.o.start);
                if (resize) { x.o.e.endTime = hm(end); persist(); render(); } else moveTo(x.o.e, x.o.start, day, hm(start));
              };
              addEventListener('pointermove', move); addEventListener('pointerup', up);
            };
            b.onclick = (ev) => ev.stopPropagation();
            colEl.appendChild(b);
          });
          if (d === today) { const n = new Date(), line = document.createElement('div'); line.className = 'tg-now'; line.style.top = ((n.getHours() * 60 + n.getMinutes()) / 60) * HOUR + 'px'; colEl.appendChild(line); }
          colEl.ondblclick = (ev) => { if (ev.target !== colEl) return; newEvent(d, hm(Math.max(0, Math.min(1410, Math.floor((ev.offsetY / HOUR) * 2) * 30)))); };
        });
        wrap.querySelector('.tg-scroll').scrollTop = 8 * HOUR - 8;
      }

      function agenda() {
        title.textContent = `${selected.slice(5).replace('-', '월 ')}일부터`;
        const list = document.createElement('div'); list.className = 'agenda';
        const end = addDays(selected, 60), occ = range(selected, end), tasks = App.tasks.all().filter((t) => !t.done && t.due >= selected && t.due <= end);
        const days = [...new Set([...occ.map((o) => (o.start < selected ? selected : o.start)), ...tasks.map((t) => t.due)])].sort();
        if (!days.length) list.innerHTML = '<p class="empty">앞으로 60일 동안 예정된 일정이 없습니다.</p>';
        days.forEach((d) => {
          const sec = document.createElement('section'); sec.innerHTML = `<h4>${toDate(d).getMonth() + 1}월 ${toDate(d).getDate()}일 (${DOW[toDate(d).getDay()]})</h4>`;
          occ.filter((o) => (o.start < selected ? selected : o.start) === d).forEach((o) => {
            const r = document.createElement('button'); r.className = 'ag-row';
            r.innerHTML = `<span class="dot" style="background:${App.esc(o.e.color)}"></span><span class="ag-t">${o.e.time ? o.e.time + (o.e.endTime ? '–' + o.e.endTime : '') : '종일'}</span><span>${App.esc(o.e.title)}${o.end > o.start ? ` <small>(~${o.end.slice(5)})</small>` : ''}${o.e.loc ? ` <small>${App.esc(o.e.loc)}</small>` : ''}</span>`;
            r.onclick = () => edit(o.e, o.start); sec.appendChild(r);
          });
          tasks.filter((t) => t.due === d).forEach((t) => sec.insertAdjacentHTML('beforeend', `<div class="ag-row"><span class="dot"></span><span class="ag-t">할 일</span><span>${App.esc(t.text)}</span></div>`));
          list.appendChild(sec);
        });
        body.appendChild(list);
      }

      function render() {
        keptDay = selected;
        root.querySelectorAll('[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === view));
        const keep = body.querySelector('.tg-scroll'), top = keep ? keep.scrollTop : null;
        body.innerHTML = '';
        if (view === 'month') month();
        else if (view === 'week') {
          const s = addDays(selected, -toDate(selected).getDay()), days = Array.from({ length: 7 }, (_, i) => addDays(s, i));
          title.textContent = `${toDate(s).getFullYear()}년 ${toDate(s).getMonth() + 1}월 ${toDate(s).getDate()}일 – ${toDate(days[6]).getMonth() + 1}월 ${toDate(days[6]).getDate()}일`;
          timeGrid(days);
        } else if (view === 'day') { const d = toDate(selected); title.textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`; timeGrid([selected]); }
        else agenda();
        if (top !== null && body.querySelector('.tg-scroll')) body.querySelector('.tg-scroll').scrollTop = top;
        renderDay();
      }
      function renderDay() {
        const d = toDate(selected);
        sideTitle.textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`;
        const occ = range(selected, selected), tk = App.tasks.all().filter((t) => t.due === selected);
        dayList.innerHTML = occ.length + tk.length ? '' : '<li class="empty">등록된 일정이 없습니다.</li>';
        occ.forEach((o) => {
          const li = document.createElement('li');
          li.innerHTML = `<span class="dot" style="background:${App.esc(o.e.color)}"></span><span class="grow ev-open">${o.e.time ? `<b>${o.e.time}</b> ` : ''}${App.esc(o.e.title)}${o.e.repeat ? ' ↻' : ''}</span><button class="lp-del" title="${o.e.repeat ? '이 날짜의 일정 삭제' : '삭제'}">${App.icon('x', 15)}</button>`;
          li.querySelector('.ev-open').onclick = () => edit(o.e, o.start);
          li.querySelector('button').onclick = () => { if (o.e.repeat) (o.e.ex = o.e.ex || []).push(o.start); else events = events.filter((x) => x !== o.e); persist(); render(); };
          dayList.appendChild(li);
        });
        tk.forEach((t) => {
          const li = document.createElement('li');
          li.innerHTML = `<input type="checkbox" ${t.done ? 'checked' : ''}><span class="grow${t.done ? ' done-text' : ''}">${App.esc(t.text)} <small>(할 일)</small></span>`;
          li.querySelector('input').onchange = () => { App.tasks.toggle(t.id); render(); };
          dayList.appendChild(li);
        });
      }
      root.querySelector('.head').onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.v) { view = b.dataset.v; App.pref.set('cal.view', view); }
        else if (b.dataset.n !== undefined) {
          const n = +b.dataset.n;
          if (!n) selected = App.today();
          else if (view === 'month') selected = App.addPeriod(selected.slice(0, 8) + '01', 'monthly', n);
          else selected = addDays(selected, n * (view === 'day' ? 1 : view === 'week' ? 7 : 30));
        } else if (b.dataset.a === 'exp') { if (!events.length) return App.toast('내보낼 일정이 없습니다.'); App.download('일정.ics', toIcs(events), 'text/calendar'); return; }
        else if (b.dataset.a === 'imp') {
          const f = await App.pickFile('.ics,text/calendar'); if (!f) return;
          const r = fromIcs(f.text); if (!r.events.length) return App.toast('가져올 일정이 없습니다.');
          const sig = (x) => [x.title, x.date, x.time, x.end || '', x.endTime || '', x.loc || '', x.note || '', x.repeat || '', x.rule || ''].join('|'); // 모두 같을 때만 중복
          // 이 앱이 내보낸 파일을 다시 읽으면 모양이 조금 달라지므로, 내보냈다가 읽은 모양도 중복으로 봄
          const have = new Set(events.concat(fromIcs(toIcs(events)).events).map(sig)), add = r.events.filter((x) => !have.has(sig(x)));
          events.push(...add); persist();
          App.toast(`일정 ${add.length}개를 가져왔습니다.` + (r.skipped ? ` 지원하지 않는 반복 규칙 ${r.skipped}개는 첫 일정만 가져왔습니다.` : ''));
        }
        render();
      };
      const form = root.querySelector('.ev-add');
      form.onsubmit = (e) => {
        e.preventDefault(); const f = new FormData(form), time = f.get('time');
        events.push({ id: App.uid(), date: selected, title: f.get('title').trim(), time, endTime: time ? hm(Math.min(mins(time) + 60, 1439)) : '', color: f.get('color') });
        persist(); form.title.value = ''; render();
      };
      form.querySelector('[data-a=detail]').onclick = () => newEvent(selected);
      render();
    },
  };
  App.order.push('calendar');
})();
