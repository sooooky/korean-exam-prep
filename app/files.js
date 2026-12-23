// 파일에서 글자를 꺼낸다: PDF, HWPX, HWP, DOCX, TXT
const Files = (() => {
  const loaded = {};
  const lib = src => loaded[src] ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'lib/' + src; s.onload = ok; s.onerror = () => { delete loaded[src]; no(new Error('파일 읽는 도구를 불러오지 못했습니다. 다시 시도해 주세요.')); }; document.head.append(s); });

  function range(text, max) {
    if (!text || !text.trim()) return Array.from({ length: max }, (_, i) => i + 1);
    const out = new Set();
    for (const part of text.split(',')) {
      const m = part.trim().match(/^(\d+)(?:\s*[-~]\s*(\d+))?$/);
      if (!m) throw new Error('쪽 범위는 12-15처럼 적어 주세요.');
      for (let i = +m[1]; i <= Math.min(max, +(m[2] || m[1])); i++) if (i > 0) out.add(i);
    }
    if (!out.size) throw new Error('그 쪽은 파일에 없습니다. 이 파일은 ' + max + '쪽까지 있습니다.');
    return [...out].sort((a, b) => a - b);
  }

  async function pdf(buf, pages, tell) {
    await lib('pdf.min.js'); await lib('pdf.worker.min.js');
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
    const list = range(pages, doc.numPages), out = [];
    for (const [k, n] of list.entries()) {
      const page = await doc.getPage(n), c = await page.getTextContent();
      let line = '', y = null, x = 0; const lines = [];
      for (const it of c.items) {
        const ty = it.transform[5], tx = it.transform[4], h = it.height || 10;
        if (y !== null && Math.abs(ty - y) > h * .6) { lines.push(line); line = ''; }
        else if (line && tx - x > h * .2 && !line.endsWith(' ') && !it.str.startsWith(' ')) line += ' ';
        line += it.str; if (it.str) { y = ty; x = tx + it.width; }
      }
      lines.push(line); out.push(lines.map(l => l.trim()).filter(Boolean).join('\n')); page.cleanup();
      if (k % 5 === 0) { tell?.(`${list.length}쪽 중 ${k + 1}쪽을 읽고 있습니다.`); await new Promise(r => setTimeout(r)); }
    }
    doc.destroy();
    return out.join('\n\n');
  }

  const xmlText = (xml, para, run, brk) => {
    const d = new DOMParser().parseFromString(xml, 'application/xml'), out = [];
    for (const p of d.getElementsByTagName('*')) {
      if (p.localName !== para) continue;
      let s = '';
      const walk = n => { for (const c of n.childNodes) { if (c.nodeType !== 1) continue; if (c.localName === para) continue; if (c.localName === run) s += c.textContent; else if (brk.includes(c.localName)) s += '\n'; else walk(c); } };
      walk(p); out.push(s);
    }
    return out.join('\n');
  };
  async function zipped(buf) {
    await lib('jszip.min.js');
    const z = await JSZip.loadAsync(buf), names = Object.keys(z.files);
    const secs = names.filter(n => /^Contents\/section\d+\.xml$/i.test(n)).sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0]);
    if (secs.length) return (await Promise.all(secs.map(async n => xmlText(await z.file(n).async('string'), 'p', 't', ['lineBreak'])))).join('\n');
    if (z.file('word/document.xml')) return xmlText(await z.file('word/document.xml').async('string'), 'p', 't', ['br', 'tab']);
    throw new Error('이 파일 안에서 본문을 찾지 못했습니다.');
  }

  // HWP 5: 본문 구역은 압축된 레코드 묶음이고, 67번 레코드가 문단 글자다
  async function hwp(buf) {
    await lib('cfb.min.js');
    const f = CFB.read(new Uint8Array(buf), { type: 'array' }), get = p => { const e = CFB.find(f, p); return e && new Uint8Array(e.content); };
    const head = get('/FileHeader');
    if (!head) throw new Error('오래된 한글 파일이라 읽을 수 없습니다. 한글에서 PDF나 HWPX로 저장해 주세요.');
    if (head[36] & 2) throw new Error('암호가 걸린 파일입니다. 암호를 풀고 다시 올려 주세요.');
    if (head[36] & 4) throw new Error('배포용으로 잠긴 한글 파일입니다. PDF로 저장해 올려 주세요.');
    const out = [];
    for (let i = 0; ; i++) {
      let s = get('/BodyText/Section' + i); if (!s) break;
      if (head[36] & 1) s = new Uint8Array(CFB.utils._inflateRaw(s));
      const v = new DataView(s.buffer, s.byteOffset, s.byteLength);
      for (let p = 0; p + 4 <= s.length;) {
        const h = v.getUint32(p, true); let n = h >>> 20; p += 4;
        if (n === 4095) { n = v.getUint32(p, true); p += 4; }
        if ((h & 1023) === 67) {
          let t = '';
          for (let q = p; q + 1 < p + n; q += 2) {
            const c = v.getUint16(q, true);
            if (c > 31) t += String.fromCharCode(c);
            else if (c === 10 || c === 13) t += '\n';
            else if (c === 9) { t += ' '; q += 14; }
            else if (![0, 24, 25, 26, 27, 28, 29, 30, 31].includes(c)) q += 14; // 표, 그림 같은 제어 문자는 8글자 폭
            else if (c >= 30) t += ' ';
          }
          out.push(t.replace(/\n$/, ''));
        }
        p += n;
      }
    }
    if (!out.length) throw new Error('한글 파일에서 본문을 찾지 못했습니다. PDF로 저장해 올려 주세요.');
    return out.join('\n');
  }

  async function read(file, { pages, tell } = {}) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['pdf', 'hwpx', 'docx', 'hwp', 'txt'].includes(ext)) throw new Error('PDF, 한글(HWP, HWPX), 워드(DOCX), TXT 파일을 올려 주세요.');
    tell?.('파일을 읽고 있습니다.');
    const buf = await file.arrayBuffer(); let t;
    try { t = ext === 'txt' ? new TextDecoder().decode(buf) : ext === 'pdf' ? await pdf(buf, pages, tell) : ext === 'hwp' ? await hwp(buf) : await zipped(buf); }
    catch (e) { throw /[가-힣]/.test(e.message) ? e : new Error(e.name === 'PasswordException' ? '암호가 걸린 파일입니다. 암호를 풀고 다시 올려 주세요.' : '파일을 읽지 못했습니다. 파일이 열리는지 확인하고 다시 올려 주세요.'); }
    t = t.replace(/\r/g, '').replace(/[\u0000-\u0008\u000b-\u001f\ufffe\uffff]/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    if (t.replace(/\s/g, '').length < 20) throw new Error('글자를 찾지 못했습니다. 스캔한 그림으로 된 파일이면 사진으로 올려 글자를 읽어 주세요.');
    return t;
  }
  return { read, lib };
})();
