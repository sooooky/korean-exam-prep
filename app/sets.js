// 시험지나 문제집 글에서 ‘[1~3] 다음 글을 읽고 물음에 답하시오’ 묶음을 찾아 지문과 딸린 문항으로 나눈다
const Sets = (() => {
  const N2 = '(\\d\\s?\\d?)', TO = '\\s*[~～∼〜˜∽⁓〰\\-–—]\\s*';
  const MARK = new RegExp(`[\\[［【〔<〈(]\\s*${N2}${TO}${N2}\\s*(?:번)?\\s*[\\]］】〕>〉)]|^[ \\t]*${N2}${TO}${N2}[ \\t]*(?:번|[.．])`, 'gm');
  // 번호 묶음이 없는 머리글
  const HEAD = /^[ \t]*(?:[※◎○●■▣▶*]\s*)?(?:다음|아래|\(\s*가\s*\)[는은와과])[^\n]{0,120}(?:\n[^\n]{1,60}){0,3}?물음에\s*답하/gm;
  const KEY = /^[^\n]{0,60}(?:정답\s*(?:과|및|·)\s*해설|정답\s*및\s*풀이|<\s*정답\s*>|정답표)[^\n]{0,30}$/m;
  // 발문은 ‘것은?’, ‘고르시오’처럼 끝난다
  const ASK = /(?:것은|것만을|것끼리|무엇인가|고른다면|고르면|고르시오|않은\s*것|적절한\s*것)[^\n?①]{0,40}[?？.]|(?:쓰시오|서술하시오|설명하시오|논술하시오|완성하시오)\s*[.．]?/g;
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
  // 번호가 묶음과 다르거나 빠진 시험지에서는 발문과 선지의 모양으로 문항의 자리를 찾는다
  function shape(body) {
    const out = [], lineAt = k => body.lastIndexOf('\n', k - 1) + 1; let from = 0;
    for (const m of body.matchAll(/①/g)) {
      if (m.index < from || !/②/.test(body.slice(m.index, m.index + 900))) continue;
      const area = body.slice(from, m.index), asks = [...area.matchAll(ASK)]; if (!asks.length) continue;
      // 〈보기〉가 사이에 있어도 가장 가까운 발문을 쓴다. 서술형 발문은 선지가 없으므로 따로 센다
      const near = asks.filter(a => !/시오\s*[.．]?$/.test(a[0]) || /고르시오/.test(a[0])).pop() || asks[asks.length - 1];
      for (const a of asks) if (a !== near && /(?:쓰|서술하|설명하|논술하|완성하)시오/.test(a[0])) { const i = start(body, from + a.index, from); if (/^\s*(?:\d{1,2}\s*[.．]|[\[<〈(]?\s*(?:서술|서답|논술|단답)형)/.test(body.slice(i, i + 30))) out.push(put(body, i)); }
      const i = start(body, from + near.index, from); if (!out.some(o => o.i === i)) out.push(put(body, i));
      const e = body.slice(m.index).search(/⑤/), five = e < 0 ? m.index : m.index + e, nl = body.indexOf('\n', five); from = nl < 0 ? body.length : nl;
    }
    return out;
    function start(t, k, min) { let i = lineAt(k); if (/^\s*\d{1,2}\s*[.．]/.test(t.slice(i, i + 8))) return i; for (let n = 0, j = i; n < 3 && j > min; n++) { j = lineAt(j - 1); const l = t.slice(j, t.indexOf('\n', j)); if (/^\s*\d{1,2}\s*[.．]\s*\S/.test(l)) return j; if (!l.trim() || /[.?!⑤]\s*$/.test(l) || /^[①-⑤]/.test(l.trim())) break; } return Math.max(i, min); }
    function put(t, i) { const m = /^\s*(?:\d{1,2}\s*[.．]\s*)?/.exec(t.slice(i)); return { i, e: i + m[0].length }; }
  }
  // 마지막 선지 뒤에 빈 줄이 있으면 거기서 문항이 끝난다
  const tail = (t, k) => { const f = t.indexOf('⑤', k), z = f < 0 ? -1 : t.slice(f).search(/\n[ \t]*\n/); return z < 0 ? t.length : f + z; };
  const works = pas => [...new Set([...pas.matchAll(/^[ \t]*[-－–—]\s*(.{2,50}?)\s*[-－–—]?[ \t]*$/gm)].map(x => x[1]).filter(x => /[「『｢].+[」』｣]/.test(x)))].join(', ').slice(0, 60);
  function one(body, a, b) {
    const picks = t => (t.match(/①/g) || []).length; let pos = [], from = 0;
    if (b) for (let n = a; n <= b; n++) { const p = at(body, n, from); if (p) { pos.push({ n, ...p }); from = p.e; } }
    const last = pos.length ? at(body, b + 1, pos[pos.length - 1].e) : null, cutBy = (l, end) => l.map((p, i) => ({ n: p.n, t: tidy(body.slice(p.e, l[i + 1]?.i ?? end)) })).filter(q => q.t);
    let qs = cutBy(pos, last?.i ?? body.length), first = pos[0]?.i;
    const got = qs.filter(q => picks(q.t)).length;
    if (!b || got < b - a + 1) { const s = shape(body), l = s.map((p, i) => ({ ...p, n: a + i })), q2 = l.length ? cutBy(l, tail(body, l[l.length - 1].e)) : []; if (q2.filter(q => picks(q.t)).length > got) { qs = q2; first = l[0].i; } }
    const pas = unwrap(first === undefined ? body : body.slice(0, first));
    return { a, b: b || a + Math.max(qs.length, 1) - 1, text: pas, qs, title: works(pas) };
  }
  const clean = t => t.split('\n').filter(l => !JUNK.test(l)).join('\n');
  // 지문 머리글이 하나도 없으면 문항과 문항 사이의 긴 글을 새 지문으로 본다
  function loose(t) {
    const body = clean(t), l = shape(body), cuts = [0]; if (!l.length) return [];
    l.forEach((p, i) => { const nx = l[i + 1]; if (!nx) return; const f = body.indexOf('⑤', p.e); if (f < 0 || f > nx.i) return; let k = body.indexOf('\n', f) + 1; const z = body.slice(f, nx.i).search(/\n[ \t]*\n/); if (z >= 0) k = f + z; if (nx.i - k > 250) cuts.push(k); });
    let n = 1; return cuts.map((c, i) => { const s = one(body.slice(c, cuts[i + 1] ?? body.length), n, 0); n = s.b + 1; return s; });
  }
  const HAND = /^[ \t]*={3,}[ \t]*$/m;
  function find(text) {
    let t = text.replace(/\r/g, '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[➀-➄]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x2780 + 0x2460));
    // 선생님이 === 줄을 넣어 직접 나눈 글
    if (HAND.test(t)) { let n = 1; return t.split(/^[ \t]*={3,}[ \t]*$/m).filter(v => v.trim().length > 20).flatMap(v => { const f = find(v); if (f.length) { n = f[f.length - 1].b + 1; return f; } const s = one(clean(v), n, 0); n = s.b + 1; return [s]; }); }
    // 시험지 뒤에 붙은 정답과 해설은 문항이 아니다
    const key = KEY.exec(t); if (key) { if (/①[\s\S]*⑤/.test(t.slice(0, key.index))) t = t.slice(0, key.index); else if ((t.match(/해설|풀이/g) || []).length > 8) return []; }
    const num = v => +v.replace(/\s/g, ''), marks = [...t.matchAll(MARK)].map(m => ({ index: m.index, len: m[0].length, a: num(m[1] || m[3]), b: num(m[2] || m[4]) })).filter(m => m.b > m.a && m.b - m.a < 15 && /다음|물음|읽고/.test(t.slice(m.index + m.len, m.index + m.len + 260).trimStart().split(/\n\s*\n/)[0]));
    for (const m of t.matchAll(HEAD)) if (!marks.some(k => k.index <= m.index && m.index - k.index < 40)) marks.push({ index: m.index, len: 0, a: 0, b: 0 });
    if (!marks.length) return loose(t).filter(s => s.text.length > 100);
    marks.sort((x, y) => x.index - y.index); let n = 1;
    return marks.map((m, k) => {
      let body = t.slice(m.index + m.len, marks[k + 1]?.index ?? t.length);
      const lead = /^[\s\S]{0,300}?(?:답하시오|답하라|답하세요)\s*[.．]?/.exec(body); body = clean(lead ? body.slice(lead[0].length) : body.slice(Math.max(0, body.indexOf('\n'))));
      const s = one(body, m.a || n, m.b); n = s.b + 1; return s;
    }).filter(s => s.text.length > 20);
  }
  const seen = new WeakMap();
  const has = l => { if (l.qs || l.text.length < 60) return false; if (!seen.has(l)) seen.set(l, find(l.text).some(s => s.qs.length)); return seen.get(l); };
  return { find, has, unwrap, hand: t => HAND.test(t) };
})();
