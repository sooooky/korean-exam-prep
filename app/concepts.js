// 국어 개념: 해마다 바뀌지 않는 개념 자료. 문항을 만들고 다듬고 용어를 검토할 때 기준으로 쓴다. 자료는 참고 자료(sources)와 같은 자리에 저장한다
const AREAS = ['문법', '문학', '독서', '화법과 작문'], CK = '국어 개념';
const AREA_SETS = { '문법': ['문법'], '문학': ['시가 표현', '시가 구성과 화자', '태도와 정서', '서사', '갈래와 문학사'], '독서': ['독서 전개 방식', '독서'], '화법과 작문': ['화법과 작문'] };
const conList = () => list('sources').filter(r => r.kind === CK);
const conAreas = () => AREAS.filter(a => conList().some(r => r.on && r.area === a));
const setWords = a => AREA_SETS[a].flatMap(k => Terms.SETS[k].split(', ')).map(t => t.replace(/\(.*/, '').trim()).filter(t => t.length > 1);
// 과목과 유형으로 영역을 짐작한다. 선생님이 화면에서 바꿀 수 있다
function conGuess(sub, n = {}) {
  const l = conAreas(), kinds = Object.entries(n).filter(([, v]) => v).map(([k]) => k); if (kinds.length === 1 && kinds[0] === '어휘·문법' && l.includes('문법')) return ['문법'];
  const w = [...(/문학/.test(sub) ? ['문학'] : []), ...(/독서/.test(sub) ? ['독서'] : []), ...(/화법|작문|글쓰기|의사소통/.test(sub) ? ['화법과 작문'] : []), ...(/언어/.test(sub) || n['어휘·문법'] ? ['문법'] : [])], hit = l.filter(a => w.includes(a));
  return hit.length ? hit : l;
}
// 자료가 길면 이번 지문과 물음에 관련된 부분만 뽑는다. use: 지문이나 문항의 글, ask: 선생님이 묻고 싶은 것
async function concepts(areas, use, ask = '', max = 7000) {
  const L = conList().filter(r => r.on && areas.includes(r.area)); if (!L.length) return '';
  const all = []; for (const r of L) all.push([r, await srcText(r)]);
  if (all.reduce((n, [r, t]) => n + t.length + r.name.length + 10, 0) <= max) return all.map(([r, t]) => `(${r.area}, ${r.name})\n${t}`).join('\n---\n');
  const words = areas.flatMap(setWords), said = [...new Set([...words.filter(w => ask.includes(w)), ...ask.split(/[\s,·]+/).map(w => w.replace(/(?:으로|에서|에게|의|을|를|은|는|이|가|과|와)$/, '')).filter(w => w.length > 1)])], seen = [...new Set(words.filter(w => use.includes(w)))];
  // 시처럼 줄이 짧은 글이면 시가 용어를, 아니면 서사 용어를 조금 더 본다
  const lines = use.split('\n').map(l => l.trim()).filter(Boolean), short = lines.filter(l => l.length < 40).length > lines.length * .7, kin = areas.includes('문학') ? AREA_SETS['문학'].filter(k => short ? /시가/.test(k) : k === '서사').flatMap(k => Terms.SETS[k].split(', ')).map(t => t.replace(/\(.*/, '').trim()) : words;
  const bits = [];
  all.forEach(([r, t], a) => { let now = ''; const push = () => { if (now.trim()) { const p = now.trim(), c = l => l.filter(w => p.includes(w)).length; bits.push({ a, i: bits.length, r, p, n: c(said) * 5 + Math.min(c(seen), 5) * 2 + Math.min(c(kin), 6) * .5 }); } now = ''; }; for (const l of t.split('\n').flatMap(l => l.length > 600 ? l.match(/[\s\S]{1,600}/g) : [l])) { if (now.length + l.length > 600) push(); now += l + '\n'; } push(); });
  let len = 0; const got = []; for (const b of bits.filter(b => b.n > 0).sort((x, y) => y.n - x.n || x.i - y.i)) { if (len + b.p.length + 40 > max) continue; len += b.p.length + 40; got.push(b); }
  return got.sort((x, y) => x.i - y.i).map(b => `(${b.r.area}, ${b.r.name})\n${b.p}`).join('\n---\n');
}
const qText = l => l.map(q => [q.stem, q.box, ...q.opts.map(o => o.t), q.why].join('\n')).join('\n');

function readConcept(files) {
  if (!files.length) return;
  work('con', '파일을 읽고 있습니다.', async (o, tell) => {
    const t = await Files.read(files[0], { tell }); if (o.signal.aborted) return; const f = S.ui.con;
    sub('con', { text: (f.text ? f.text + '\n\n' : '') + t, name: f.name || files[0].name.replace(/\.[^.]+$/, '') });
  });
}
function saveConcept() {
  const f = S.ui.con, text = f.text.trim(), name = f.name.trim(), old = f.id && S.d.sources.get(f.id);
  if (!name || !text) { S.busy['con!'] = '이름과 내용을 모두 넣어 주세요.'; return draw(); }
  if (text.length > 400000) { S.busy['con!'] = '40만 자를 넘습니다. 영역이나 단원별로 나누어 넣어 주세요.'; return draw(); }
  work('con', '저장하고 있습니다.', async () => {
    const id = old ? old.id : AI.uid(), n = 60000, parts = Math.ceil(text.length / n), at = i => db.collection(`data/users/${uid}/lists/chunks`).doc(id + '-' + i);
    for (let i = 0; i < parts; i++) await at(i).set({ t: text.slice(i * n, (i + 1) * n) });
    for (let i = parts; i < (old?.parts || 0); i++) await at(i).delete();
    texts.set(id, text); put('sources', { ...(old || { on: true, year: 0 }), id, name, kind: CK, area: f.area, parts, len: text.length });
    ui({ con: { id: '', area: f.area, name: '', text: '' } }); toast(`‘${name}’을(를) ${old ? '고쳤습니다.' : '개념 자료로 등록했습니다.'}`);
  });
}
function Concepts() {
  const f = S.ui.con, L = conList();
  const open = r => work('con', '내용을 불러오고 있습니다.', async () => { const text = await srcText(r); ui({ con: { id: r.id, area: r.area, name: r.name, text } }); document.getElementById('conform')?.scrollIntoView({ block: 'start' }); });
  return html`<${Head} t="국어 개념" p="문법, 문학 용어처럼 해마다 바뀌지 않는 개념을 넣어 두면, 문항을 만들고 다듬을 때와 용어를 검토할 때 기준으로 삼습니다."/>
  <div class="two"><section class="col l">${AREAS.map(a => { const l = L.filter(r => r.area === a); return html`<div class="col s" key=${a}><h2>${a}</h2><div class="list">${l.map(r => html`<article class="row sb" key=${r.id}><div style="flex:1 1 160px"><h3>${r.name}</h3><p class="mut">${r.len.toLocaleString()}자</p></div><div class="row"><button class="chip" aria-pressed=${r.on} aria-label=${`${r.name} ${r.on ? '사용 중' : '보관'}`} onClick=${() => edit('sources', r.id, { on: !r.on })}>${r.on ? '사용 중' : '보관'}</button><button class="link" onClick=${() => open(r)}>고치기</button><button class="link" onClick=${() => { if (f.id === r.id) ui({ con: { id: '', area: r.area, name: '', text: '' } }); delSource(r); }}>지우기</button></div></article>`)}${l.length ? null : html`<p class="mut">아직 등록한 자료가 없습니다. 앱에 들어 있는 용어 이름만 씁니다.</p>`}</div>
  <details><summary>앱에 들어 있는 용어 ${setWords(a).length}개</summary><div class="col s" style="margin-top:8px">${AREA_SETS[a].map(k => html`<p key=${k}><strong>${k}</strong> <span class="mut">${Terms.SETS[k]}</span></p>`)}</div></details></div>`; })}</section>
  <section class="box col" id="conform"><h2>${f.id ? '개념 자료 고치기' : '개념 자료 추가'}</h2><${G} l="영역"><${Chips} all=${AREAS} val=${f.area} set=${v => sub('con', { area: v })}/><//>
  <${F} l="이름" id="cn"><${In} id="cn" v=${f.name} set=${v => sub('con', { name: v })} placeholder="예: 음운 변동 정리"/><//>
  <${F} l="파일에서 가져오기" id="cf"><input id="cf" type="file" disabled=${S.busy.con} accept=".pdf,.hwp,.hwpx,.docx,.txt" onChange=${e => { readConcept([...e.target.files]); e.target.value = ''; }}/><span class="mut">PDF, 한글(HWP, HWPX), 워드(DOCX), TXT. 읽은 글이 아래 칸에 들어가므로, 확인하고 고친 뒤 등록할 수 있습니다.</span><//>
  <${F} l="내용" id="ct"><${In} id="ct" rows="12" v=${f.text} set=${v => sub('con', { text: v })} placeholder=${'용어와 뜻, 예시를 한 줄에 하나씩 적으면 가장 잘 찾습니다.\n예: 비음화: 받침 ㄱ, ㄷ, ㅂ이 ㄴ, ㅁ 앞에서 ㅇ, ㄴ, ㅁ으로 바뀌는 교체 현상. 국물[궁물]'}/><span class="mut">${f.text.length.toLocaleString()}자. 자료가 길면 이번 지문과 물음에 관련된 부분만 골라 AI에게 보냅니다.</span><//>
  <div class="row"><button class="b p" disabled=${S.busy.con} onClick=${saveConcept}>${f.id ? '고친 내용 저장' : '개념 자료로 등록'}</button>${f.id ? html`<button class="b" onClick=${() => ui({ con: { id: '', area: f.area, name: '', text: '' } })}>그만두기</button>` : null}</div><${Busy} k="con"/></section></div>`;
}
// 지필평가 화면에서 이번 문항에 쓸 영역 고르기
const conPick = (c, x) => x.con ? x.con.filter(a => conAreas().includes(a)) : conGuess(c.sub, swapMode(picked()) === '새로 만들기' ? x.n : {});
function ConPick({ c, x }) {
  const l = conAreas(), on = conPick(c, x);
  return html`<${G} l="기준으로 삼을 국어 개념">${l.length ? html`<div class="row">${l.map(a => html`<${Chip} on=${on.includes(a)} pick=${() => sub('ex', { con: flip(on, a) })}>${a}<//>`)}</div><p class="mut">고른 영역의 개념 자료로 용어의 이름과 뜻을 맞춥니다. ‘국어 용어 검토’에도 쓰입니다.</p>` : html`<p class="mut">등록한 개념 자료가 없어 앱에 들어 있는 용어 이름만 씁니다. <button class="link" onClick=${() => go('concepts')}>개념 자료 넣기</button></p>`}<//>`;
}
// 용어 검토: 제안만 하고, 선생님이 누를 때만 바꾼다
const spot = (q, m) => m.at === '선지' ? q.opts.find(o => o.id === m.oid)?.t || '' : m.at === '〈보기〉' ? q.box : m.at === '해설' ? q.why : q.stem;
const termsOf = q => (q.tm || []).filter(m => spot(q, m).includes(m.now));
function checkTerms(e, c) {
  work('exam', '국어 용어를 검토하고 있습니다.', async (o, tell) => {
    const all = e.items.filter(q => q.stem.trim()), N = 10, areas = conPick(c, S.ui.ex); let n = 0;
    for (let i = 0; i < all.length; i += N) {
      const part = all.slice(i, i + N), step = all.length > N ? `${Math.ceil(all.length / N)}번 중 ${i / N + 1}번째` : ''; tell(`${step ? step + ' · ' : ''}국어 용어를 검토하고 있습니다.`);
      const pas = e.pas.filter(p => part.some(q => q.pid === p.id || !e.pas.some(v => v.id === q.pid))), got = await AI.terms(part, pas, { ...o, modelTier: 'complex', step, con: await concepts(areas, qText(part)) }); if (!S.d.exams.get(e.id)) return;
      // 그사이 고친 문항이어도 짚은 표현이 그대로 있을 때만 보여 준다
      const now = S.d.exams.get(e.id); put('exams', { ...now, items: now.items.map(q => { if (!part.some(p => p.id === q.id)) return q; const z = { ...q, tm: got.filter(m => m.id === q.id) }; z.tm = termsOf(z); n += z.tm.length; return { ...z, tmok: !z.tm.length }; }) });
    }
    toast(n ? `고칠 만한 용어 ${n}곳을 찾았습니다. 문항마다 보고 바꿀지 정해 주세요.` : '고칠 용어를 찾지 못했습니다.');
  });
}
function TermFix({ q, set }) {
  const l = termsOf(q); if (!l.length) return q.tmok ? html`<p class="mut">국어 용어를 검토했고, 고칠 곳을 찾지 못했습니다.</p>` : null;
  const drop = m => z => ({ tm: (z.tm || []).filter(v => v.k !== m.k) }), where = m => m.at === '선지' ? '선지 ' + NUM[q.opts.findIndex(o => o.id === m.oid)] : m.at;
  const fix = m => set(z => { const r = t => t.replace(m.now, () => m.to); return { ...drop(m)(z), ...(m.at === '선지' ? { opts: z.opts.map(o => o.id === m.oid ? { ...o, t: r(o.t) } : o) } : m.at === '〈보기〉' ? { box: r(z.box) } : m.at === '해설' ? { why: r(z.why) } : { stem: r(z.stem) }), ...(m.at === '해설' ? {} : { warn: '용어를 바꾼 문항입니다. 정답이 그대로인지 확인해 주세요.' }) }; }, '', m.at === '해설');
  return html`<div class="warn"><p><strong>국어 용어 검토 ${l.length}곳</strong></p>${l.map(m => html`<div class="col s" key=${m.k}><p><span class="mut">${where(m)}</span> ‘${m.now}’ → <strong>‘${m.to}’</strong></p><p class="mut">${m.why}${m.src ? ` (${m.src})` : ''}</p><div class="row"><button class="b p" onClick=${() => fix(m)}>이 용어로 바꾸기</button><button class="b" onClick=${() => set(drop(m), '', true)}>그대로 두기</button></div></div>`)}</div>`;
}
