// 시험지나 문제집 글에서 ‘[1~3] 다음 글을 읽고 물음에 답하시오’ 묶음을 찾아 지문과 딸린 문항으로 나눈다
const Sets = (() => {
  const MARK = /[\[［]\s*(\d{1,2})\s*[~～∼〜˜\-–—]\s*(\d{1,2})\s*[\]］]/g;
  const JUNK = /^\s*(?:\d{1,3}\s*(?:\/\s*\d{1,3})?|-\s*\d{1,3}\s*-|(?:제\s*\d\s*교시\s*)?국어\s*영역.*|홀수형|짝수형|이 문제지에 관한 저작권은.*|\*?\s*확인\s*사항.*)\s*$/;
  // PDF에서 줄 끝마다 끊긴 산문을 이어 붙인다. 시처럼 줄이 짧은 글은 그대로 둔다
  function unwrap(t) {
    const L = t.split('\n'), len = L.map(l => l.trim().length).filter(Boolean).sort((a, b) => a - b), mid = len[len.length >> 1] || 0;
    const long = L.filter(l => l.trim().length >= mid * .75);
    if (mid < 24 || mid > 70 || long.length < 3) return L.map(l => l.trimEnd()).join('\n').trim();
    const gap = long.filter(l => /\s$/.test(l)).length > long.length * .15; let out = '';
    L.forEach((l, i) => {
      const s = l.trim(), n = L[i + 1]?.trim() || '';
      out += s; if (i === L.length - 1) return;
      const cut = !s || !n || /^(?:[①-⑤◦•○◯□■▪*※]|<|〈|\(\s*[가-하]\s*\)|\d{1,2}\s*[.．]\s)/.test(n) || /^[<〈].{0,8}[>〉]$/.test(s) || s.length < mid * .75 || (/[.?!”"’]$/.test(s) && !/\s$/.test(l) && (gap || s.length < mid * .92));
      out += cut ? '\n' : !gap || /\s$/.test(l) ? ' ' : '';
    });
    return out.replace(/\n{3,}/g, '\n\n').trim();
  }
  const at = (t, n, from) => { for (const re of [`^[ \\t]*0?${n}[ \\t]*[.．][ \\t]*(?=\\S)`, `^[ \\t]*0?${n}[ \\t]+(?=[가-힣<〈(‘'“"「ⓐ-ⓩ㉠-㉯\\[])`]) { const r = new RegExp(re, 'gm'); r.lastIndex = from; const m = r.exec(t); if (m) return { i: m.index, e: r.lastIndex }; } return null; };
  function find(text) {
    const t = text.replace(/\r/g, ''), marks = [...t.matchAll(MARK)].filter(m => +m[2] > +m[1] && m[2] - m[1] < 10 && /다음|물음|읽고/.test(t.slice(m.index, m.index + 90)));
    return marks.map((m, k) => {
      const a = +m[1], b = +m[2]; let body = t.slice(m.index + m[0].length, marks[k + 1]?.index ?? t.length);
      const lead = /^[\s\S]{0,140}?(?:답하시오|답하라|답하세요)\s*[.．]?/.exec(body); body = lead ? body.slice(lead[0].length) : body.slice(Math.max(0, body.indexOf('\n')));
      body = body.split('\n').filter(l => !JUNK.test(l)).join('\n');
      const pos = []; let from = 0; for (let n = a; n <= b; n++) { const p = at(body, n, from); if (p) { pos.push({ n, ...p }); from = p.e; } }
      const last = pos.length ? at(body, b + 1, pos[pos.length - 1].e) : null;
      const pas = unwrap(pos.length ? body.slice(0, pos[0].i) : body), qs = pos.map((p, i) => ({ n: p.n, t: unwrap(body.slice(p.e, pos[i + 1]?.i ?? last?.i ?? body.length)) })).filter(q => q.t);
      const works = [...new Set([...pas.matchAll(/^[ \t]*[-－–—]\s*(.{2,50}?)\s*[-－–—]?[ \t]*$/gm)].map(x => x[1]).filter(x => /[「『｢].+[」』｣]/.test(x)))];
      return { a, b, text: pas, qs, title: works.join(', ').slice(0, 60) };
    }).filter(s => s.text.length > 20);
  }
  const seen = new WeakMap();
  const has = l => { if (l.qs || l.text.length < 60) return false; if (!seen.has(l)) seen.set(l, find(l.text).some(s => s.qs.length)); return seen.get(l); };
  return { find, has, unwrap };
})();
