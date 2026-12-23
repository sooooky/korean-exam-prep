// 시험지나 문제집 글에서 ‘[1~3] 다음 글을 읽고 물음에 답하시오’ 묶음을 찾아 지문과 딸린 문항으로 나눈다
const Sets = (() => {
  const MARK = /[\[［]\s*(\d{1,2})\s*[~～∼〜˜\-–—]\s*(\d{1,2})\s*[\]］]/g;
  const JUNK = /^\s*(?:\d{1,3}\s*(?:\/\s*\d{1,3})?|-\s*\d{1,3}\s*-|(?:제\s*\d\s*교시\s*)?국어\s*영역.*|\d{0,2}\s*(?:\([가-힣\s]{2,10}\)\s*)?(?:홀수형|짝수형)\s*\d{0,2}|제\s*\d\s*교시.*|\d{4}학년도.{0,30}문제지\s*\d{0,2}|(?:홀수형|짝수형)?\s*\d{0,2}\s*\((?:화법과 작문|언어와 매체)\)\s*\d{0,2}|선택한 과목인지.*|<그림>|[◦○*※]\s*(?:답안지의 해당란|이어서,|시험이 시작).*|하시오\.|이 문제지에 관한 저작권은.*|\*?\s*확인\s*사항.*)\s*$/;
  // PDF에서 줄 끝마다 끊긴 산문을 이어 붙인다. 시처럼 줄이 짧은 글은 그대로 둔다
  function unwrap(t) {
    const L = t.split('\n'), len = L.map(l => l.trim().length).filter(Boolean).sort((a, b) => a - b), mid = len[len.length >> 1] || 0;
    const long = L.filter(l => l.trim().length >= mid * .75);
    if (mid < 24 || mid > 70 || long.length < 3) return L.map(l => l.trimEnd()).join('\n').trim();
    const gap = long.filter(l => /\s$/.test(l)).length > long.length * .15; let out = '';
    L.forEach((l, i) => {
      const s = l.trim(), n = L[i + 1]?.trim() || '';
      out += s; if (i === L.length - 1) return;
      const cut = !s || !n || /^(?:[①-⑤◦•○◯□■▪*※]|<|〈|\(\s*[가-하]\s*\)\s*$|\d{1,2}\s*[.．]\s)/.test(n) || /^[<〈].{0,8}[>〉]$/.test(s) || s.length < mid * .75 || (/[.?!”"’]$/.test(s) && !/\s$/.test(l) && (gap || s.length < mid * .92));
      out += cut ? '\n' : !gap || /\s$/.test(l) ? ' ' : '';
    });
    return out.replace(/\n{3,}/g, '\n\n').trim();
  }
  // 선지는 짧아도 줄이 끊긴 것이므로 번호가 나올 때까지 이어 붙인다
  function tidy(t) {
    const i = t.search(/^[ \t]*①/m); if (i < 0) return unwrap(t);
    const gap = /[^\s] \n/.test(t), o = []; let end = '';
    for (const l of t.slice(i).split('\n')) { const s = l.trim(); if (!s) continue; if (!o.length || /^(?:[①-⑤ⓐ-ⓩ㉠-㉯]\s*[:：]?|\[[A-Z]\]$)/.test(s)) { if (!/^\[[A-Z]\]$/.test(s)) o.push(s); } else o[o.length - 1] += (!gap || /\s$/.test(end) ? ' ' : '') + s; end = l; }
    // 발문은 물음표가 나올 때까지 한 문장으로 잇는다
    const h = t.slice(0, i), k = h.indexOf('?'), stem = k < 0 ? '' : h.slice(0, k + 1).split('\n').map(l => l.trim()).filter(Boolean);
    return ((stem && stem.length < 5 && !/보\s*기\s*[>〉]\s*$/m.test(stem.slice(0, -1).join('\n')) ? stem.join(' ') + unwrap(h.slice(k + 1)).replace(/^(?!\[)(?=\S)/, '\n').replace(/^\[/, ' [') : unwrap(h)) + '\n' + o.join('\n')).trim();
  }
  const at = (t, n, from) => { for (const re of [`^[ \\t]*0?${n}[ \\t]*[.．][ \\t]*(?=\\S)`, `^[ \\t]*0?${n}[ \\t]+(?=[가-힣<〈(‘'“"「ⓐ-ⓩ㉠-㉯\\[])`]) { const r = new RegExp(re, 'gm'); r.lastIndex = from; const m = r.exec(t); if (m) return { i: m.index, e: r.lastIndex }; } return null; };
  function find(text) {
    const t = text.replace(/\r/g, ''), marks = [...t.matchAll(MARK)].filter(m => +m[2] > +m[1] && m[2] - m[1] < 10 && /다음|물음|읽고/.test(t.slice(m.index, m.index + 260).split(/\n\s*\n/)[0]));
    return marks.map((m, k) => {
      const a = +m[1], b = +m[2]; let body = t.slice(m.index + m[0].length, marks[k + 1]?.index ?? t.length);
      const lead = /^[\s\S]{0,300}?(?:답하시오|답하라|답하세요)\s*[.．]?/.exec(body); body = lead ? body.slice(lead[0].length) : body.slice(Math.max(0, body.indexOf('\n')));
      body = body.split('\n').filter(l => !JUNK.test(l)).join('\n');
      const pos = []; let from = 0; for (let n = a; n <= b; n++) { const p = at(body, n, from); if (p) { pos.push({ n, ...p }); from = p.e; } }
      const last = pos.length ? at(body, b + 1, pos[pos.length - 1].e) : null;
      const pas = unwrap(pos.length ? body.slice(0, pos[0].i) : body), qs = pos.map((p, i) => ({ n: p.n, t: tidy(body.slice(p.e, pos[i + 1]?.i ?? last?.i ?? body.length)) })).filter(q => q.t);
      const works = [...new Set([...pas.matchAll(/^[ \t]*[-－–—]\s*(.{2,50}?)\s*[-－–—]?[ \t]*$/gm)].map(x => x[1]).filter(x => /[「『｢].+[」』｣]/.test(x)))];
      return { a, b, text: pas, qs, title: works.join(', ').slice(0, 60) };
    }).filter(s => s.text.length > 20);
  }
  const seen = new WeakMap();
  const has = l => { if (l.qs || l.text.length < 60) return false; if (!seen.has(l)) seen.set(l, find(l.text).some(s => s.qs.length)); return seen.get(l); };
  return { find, has, unwrap };
})();
