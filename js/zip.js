/* ZIP 읽기/쓰기 (Office 파일 컨테이너). 쓰기는 무압축, 읽기는 DecompressionStream 사용 */
(function () {
  const enc = new TextEncoder(), dec = new TextDecoder();
  const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

  function write(files) { // { 경로: 문자열 | Uint8Array }
    const parts = [], central = []; let off = 0;
    const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    Object.entries(files).forEach(([name, data]) => {
      const n = enc.encode(name), b = typeof data === 'string' ? enc.encode(data) : data, crc = crc32(b);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(10, time, true); h.setUint16(12, date, true);
      h.setUint32(14, crc, true); h.setUint32(18, b.length, true); h.setUint32(22, b.length, true); h.setUint16(26, n.length, true);
      parts.push(new Uint8Array(h.buffer), n, b);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(12, time, true); c.setUint16(14, date, true);
      c.setUint32(16, crc, true); c.setUint32(20, b.length, true); c.setUint32(24, b.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), n);
      off += 30 + n.length + b.length;
    });
    const size = central.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22)), count = Object.keys(files).length;
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, count, true); e.setUint16(10, count, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
    const all = [...parts, ...central, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
    let p = 0; all.forEach((x) => { out.set(x, p); p += x.length; });
    return out;
  }

  async function read(buf) { // → { bytes(name), text(name), xml(name), names }
    const u = new Uint8Array(buf), v = new DataView(u.buffer, u.byteOffset, u.byteLength);
    let e = u.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('zip');
    const count = v.getUint16(e + 10, true), map = new Map(); let p = v.getUint32(e + 16, true), total = 0;
    for (let i = 0; i < count; i++) {
      const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), usize = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
      const name = dec.decode(u.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + xl + cl;
      total += usize; if (total > 200e6) throw new Error('zip too large'); // 압축 폭탄 방지
      const start = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true);
      let data = u.subarray(start, start + csize);
      if (method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      else if (method !== 0) continue;
      map.set(name, data);
    }
    const text = (n) => (map.has(n) ? dec.decode(map.get(n)) : '');
    return { names: [...map.keys()], bytes: (n) => map.get(n), text, xml: (n) => (map.has(n) ? new DOMParser().parseFromString(text(n), 'application/xml') : null) };
  }

  App.zip = { write, read };
  App.xml = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  App.pickBinary = (accept) => new Promise((res) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept;
    i.onchange = () => { const f = i.files[0]; if (f) f.arrayBuffer().then((buf) => res({ name: f.name, buf })); };
    i.click();
  });
  App.saveFile = (name, bytes, type) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type })); a.download = name.replace(/[\\/:*?"<>|]/g, '_');
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  App.dataUrlBytes = (url) => { const m = /^data:(image\/[\w.+-]+);base64,(.*)$/s.exec(url || ''); if (!m) return null; const s = atob(m[2]); return { mime: m[1], bytes: Uint8Array.from(s, (c) => c.charCodeAt(0)) }; };
  App.bytesDataUrl = (bytes, mime) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return `data:${mime};base64,${btoa(s)}`; };
  /* 지정한 HTML만 인쇄 (시트·슬라이드) */
  App.printArea = (html, pageCss = '') => {
    document.querySelectorAll('#print-area,#print-css').forEach((x) => x.remove());
    const area = document.createElement('div'); area.id = 'print-area'; area.innerHTML = html;
    const st = document.createElement('style'); st.id = 'print-css'; st.textContent = pageCss;
    document.head.appendChild(st); document.body.appendChild(area); document.body.classList.add('printing');
    const done = () => { document.body.classList.remove('printing'); area.remove(); st.remove(); removeEventListener('afterprint', done); };
    addEventListener('afterprint', done);
    setTimeout(() => window.print(), 50);
  };
  /* 'rgb(1, 2, 3)' | '#abc' | '#aabbcc' → 'AABBCC' */
  App.hex6 = (c) => {
    if (!c) return null; c = String(c).trim();
    let m = /^#([0-9a-f]{3})$/i.exec(c); if (m) return [...m[1]].map((x) => x + x).join('').toUpperCase();
    m = /^#([0-9a-f]{6})$/i.exec(c); if (m) return m[1].toUpperCase();
    m = /^rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/i.exec(c);
    if (m && m[4] !== '0') return [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('').toUpperCase();
    return null;
  };
})();
