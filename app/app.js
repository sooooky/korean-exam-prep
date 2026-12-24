const { html, render } = htmPreact;
const LISTS = ['classes', 'progress', 'library', 'sources', 'exams', 'perfs', 'notes', 'drafts', 'held'];
const TABS = [['setup', '수업 설정'], ['sources', '참고 자료'], ['concepts', '국어 개념'], ['standards', '성취기준·국어 능력'], ['progress', '진도·시험 범위'], ['search', '기출 검색'], ['library', '내 자료함'], ['mine', '내 문항 다듬기'], ['exam', '지필평가 만들기'], ['perf', '수행평가 만들기'], ['keep', '보관함'], ['notes', '세특 다듬기'], ['settings', '설정·백업']];
const S = { ready: false, lock: '', ask: null, last: 0, err: '', ai: false, lim: {}, save: '', busy: {}, toast: null, undo: {},
  d: Object.fromEntries(LISTS.map(n => [n, new Map()])), prof: { cid: '', baseOn: true },
  ui: { tab: 'setup', mine: { id: '', t: '', w: {} }, kp: { q: '', f: '전체', on: [], to: '' }, grp: '', lib: { kind: '출제 지문', title: '', text: '', pages: '' }, libf: '전체', src: { kind: '교육과정', year: String(new Date().getFullYear()), mode: '함께 쓰기' }, con: { id: '', area: '문법', name: '', text: '' }, std: {}, sq: '', sr: null, pg: {}, ex: { ask: '', n: { '발문 바꾸기': 0, '〈보기〉 추가': 0, 'ㄱ~ㅁ 고르기': 0, '서술형 전환': 0, '지문 엮기': 0, '어휘·문법': 0 }, tier: '수능·모의평가 수준', lv: '섞어서', std: [], pas: null, mode: '', skip: {}, tie: false, ref: '', con: null }, sets: null, view: '교사용', open: '', stem: '', outs: ['시험지', '정답과 해설'], docn: ['학생 안내문', '채점 기준표'], cls: '' } };
let STD = null, db = null, dl = null, uid = '', baseMap = new Map();

// ---------- 그리기
let queued = false;
const draw = () => { if (!queued) { queued = true; queueMicrotask(() => { queued = false; const el = document.getElementById('app'); el.querySelector(':scope > .boot[data-first]')?.remove(); render(html`<${App}/>`, el); }); } };
const ui = p => { Object.assign(S.ui, p); draw(); };
const sub = (k, p) => ui({ [k]: { ...S.ui[k], ...p } });
const go = tab => { ui({ tab }); try { history.replaceState(null, '', '#' + tab); } catch {} scrollTo(0, 0); };

// ---------- 저장: 화면의 값이 기준이고, 바뀐 문서만 하나씩 보낸다
const dirty = new Map(), flying = new Set(); let timer = 0;
const ref = k => k === 'profile' ? db.doc(`data/users/${uid}/profile`) : db.collection(`data/users/${uid}/lists/${k.split('/')[0]}`).doc(k.split('/')[1]);
function mark(k, v) { if (!db) return; dirty.set(k, v); S.save = '저장하는 중'; clearTimeout(timer); timer = setTimeout(flush, 700); }
async function flush() {
  clearTimeout(timer);
  await Promise.all([...dirty].filter(([k]) => !flying.has(k)).map(async ([k, v]) => {
    dirty.delete(k); flying.add(k);
    try { v === null ? await ref(k).delete() : await ref(k).set(JSON.parse(JSON.stringify(v))); S.err = ''; }
    catch (e) { if (!dirty.has(k)) dirty.set(k, v); S.err = e?.code === 'quota_exceeded' ? '저장 공간이 가득 찼습니다. 참고 자료나 자료함에서 쓰지 않는 것을 지워 주세요.' : '저장하지 못한 내용이 있습니다. 이 화면을 닫지 말고 ‘다시 저장’을 눌러 주세요.'; }
    finally { flying.delete(k); }
  }));
  S.save = S.err ? '' : dirty.size || flying.size ? '저장하는 중' : '저장됨';
  if (dirty.size && !S.err) timer = setTimeout(flush, 300);
  draw();
}
const list = n => [...S.d[n].values()].sort((a, b) => (a.at || 0) - (b.at || 0));
function put(n, o) { const v = { at: Date.now(), ...o, id: o.id || AI.uid() }; S.d[n].set(v.id, v); mark(n + '/' + v.id, v); draw(); return v; }
const edit = (n, id, p) => { const o = S.d[n].get(id); if (o) put(n, { ...o, ...(typeof p === 'function' ? p(o) : p) }); };
function del(n, id, name) { const o = S.d[n].get(id); S.d[n].delete(id); mark(n + '/' + id, null); toast(`${name} 지웠습니다.`, () => put(n, o)); draw(); }
const prof = p => { S.prof = { ...S.prof, ...p }; mark('profile', S.prof); draw(); };
let tt = 0;
function toast(t, undo) { clearTimeout(tt); S.toast = { t, undo }; tt = setTimeout(() => { S.toast = null; draw(); }, undo ? 9000 : 4000); draw(); }

Terms.use(() => ({ add: S.prof.termAdd, drop: S.prof.termDrop, form: S.prof.form }));
async function boot() {
  const h = location.hash.slice(1); if (TABS.some(t => t[0] === h)) S.ui.tab = h;
  S.lock = await Host.state(); draw();
  STD = await (await fetch('std.json')).json();
  for (const s of STD.subjects) for (const i of s.items) baseMap.set(i.c, { ...i, sub: s.name });
  draw();
}
async function enter() {
  S.lock = ''; S.ai = true; S.lim = await AI.limits(); S.last = await Host.meta('backup') || 0; dl = Host.downloads; uid = 'me'; db = Host.db;
  const wait = new Set([...LISTS, 'profile']);
  const got = (k, snap, empty) => { if (snap.metadata.fromCache && empty) return; wait.delete(k); if (!wait.size) S.ready = true; draw(); };
  const lost = () => {};
  for (const n of LISTS) db.collection(`data/users/${uid}/lists/${n}`).onSnapshot(snap => {
    const seen = new Set(), m = S.d[n], busy = id => dirty.has(n + '/' + id) || flying.has(n + '/' + id);
    for (const x of snap.docs) { seen.add(x.id); if (!busy(x.id)) m.set(x.id, x.data()); }
    if (!snap.metadata.fromCache) for (const id of [...m.keys()]) if (!seen.has(id) && !busy(id)) m.delete(id);
    got(n, snap, !snap.docs.length);
  }, lost);
  db.doc(`data/users/${uid}/profile`).onSnapshot(snap => { if (snap.exists && !dirty.has('profile') && !flying.has('profile')) S.prof = { ...S.prof, ...snap.data() }; got('profile', snap, !snap.exists); }, lost);
}
addEventListener('pagehide', () => { if (dirty.size) flush(); });
addEventListener('visibilitychange', () => { if (document.hidden && dirty.size) flush(); });
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (TABS.some(t => t[0] === h) && h !== S.ui.tab) ui({ tab: h }); });

// ---------- 오래 걸리는 일
async function work(key, msg, fn) {
  if (S.busy[key] || (Host.copy() && S.ask)) return;
  const ctl = new AbortController(); S.busy[key] = { msg, ctl }; S.busy[key + '!'] = ''; draw();
  try { await fn({ signal: ctl.signal }, m => { if (S.busy[key]) { S.busy[key].msg = m; draw(); } }); }
  catch (e) { if (e?.code !== 'cancelled') S.busy[key + '!'] = AI.why(e); }
  finally { delete S.busy[key]; draw(); }
}
const Busy = ({ k }) => S.busy[k] ? html`<div class="busy" role="status"><span>${S.busy[k].msg}</span><button class="b" onClick=${() => S.busy[k]?.ctl.abort()}>멈추기</button></div>` : S.busy[k + '!'] ? html`<p class="err" role="alert">${S.busy[k + '!']}</p>` : null;

// ---------- 자료에서 값 뽑기
const cur = () => S.d.classes.get(S.prof.cid) || list('classes')[0];
const subj = n => STD.subjects.find(s => s.name === n);
function standards(name) { // 기본 파일 위에, 적용한 교육과정 자료를 학년도 순서로 덮는다
  const s = subj(name), m = new Map(S.prof.baseOn ? s.items.map(i => [i.c, i]) : []);
  for (const r of list('sources').filter(r => r.on && r.std && r.applied).sort((a, b) => a.year - b.year)) for (const [c, t] of Object.entries(r.std)) if (c.startsWith(s.key) && !same(m.get(c)?.t, t)) m.set(c, { ab: [], ...m.get(c), c, t, p: 0, h: m.get(c)?.t === t ? m.get(c).h : '', from: r.name + ' (' + r.year + '학년도)' });
  return [...m.values()].sort((a, b) => a.c < b.c ? -1 : 1);
}
const same = (a, b) => !!a && a.replace(/[\s·.]/g, '') === b.replace(/[\s·.]/g, '');
const parseStd = t => { const o = {}; for (const m of t.replace(/⋅/g, '·').matchAll(/\[(1[02][가-힣]+\d?-?\d\d-\d\d)\]\s*([가-힣‘“「][^\[\]•]{8,260}?다 ?\.)/g)) if (!o[m[1]] && !/^이 성취기준/.test(m[2])) o[m[1]] = m[2].replace(/\s+/g, ' ').replace(/ \.$/, '.'); return o; };
const texts = new Map();
async function srcText(r) { // 참고 자료 본문은 나눠 저장하고 쓸 때만 읽는다
  if (texts.has(r.id)) return texts.get(r.id);
  if (!db) return '';
  let t = ''; for (let i = 0; i < r.parts; i++) t += (await db.collection(`data/users/${uid}/lists/chunks`).doc(r.id + '-' + i).get()).data()?.t || '';
  texts.set(r.id, t); return t;
}
const on = (...k) => list('sources').filter(r => r.on && k.includes(r.kind)).sort((a, b) => b.year - a.year);
async function refs(kinds, keys, max = 6000) {
  const hits = [];
  for (const r of on(...kinds)) {
    const t = await srcText(r), step = 700;
    for (let i = 0; i < t.length; i += step) { const p = t.slice(i, i + step + 100), n = keys.reduce((a, k) => a + (p.includes(k) ? 1 : 0), 0); if (n) hits.push({ n: n + r.year / 1e4, p: `(${r.name}, ${r.year}학년도) ${p}` }); }
  }
  let out = ''; for (const h of hits.sort((a, b) => b.n - a.n)) { if (out.length + h.p.length > max) break; out += h.p + '\n---\n'; }
  return out;
}
async function levels(code) { const out = []; for (const r of on('성취수준')) { const t = await srcText(r), i = t.indexOf(code); if (i >= 0) { const e = t.slice(i + code.length).search(/\[1[02][가-힣]/); out.push({ name: r.name, t: t.slice(i, i + code.length + Math.min(e < 40 ? 900 : e, 1200)).replace(/^[^\]]*\]/, '').trim() }); } } return out; }
const range = c => list('progress').filter(p => p.cid === c.id);
const done = (c, p) => c.rooms.length > 0 && c.rooms.every(r => p.done.includes(r));
const points = c => range(c).filter(p => done(c, p)).map(p => `- ${p.title}${p.unit ? ' / ' + p.unit : ''}${p.pages ? ' / ' + p.pages + '쪽' : ''}${p.note ? ': ' + p.note : ''}`).join('\n');
const abil = () => Object.keys(STD.cues);

// ---------- 작은 부품
const Chip = ({ on, pick, children, dis }) => html`<button type="button" class="chip" aria-pressed=${!!on} disabled=${dis} onClick=${pick}>${children}</button>`;
const Chips = ({ all, val, set }) => html`<div class="row">${all.map(a => html`<${Chip} on=${Array.isArray(val) ? val.includes(a) : val === a} pick=${() => set(Array.isArray(val) ? flip(val, a) : a)}>${a}<//>`)}</div>`;
const flip = (l, v) => l.includes(v) ? l.filter(x => x !== v) : [...l, v];
const F = ({ l, id, children }) => html`<div class="f"><label for=${id}>${l}</label>${children}</div>`;
const G = ({ l, children }) => html`<div class="f"><span>${l}</span>${children}</div>`;
const In = ({ id, v, set, rows, ...r }) => rows ? html`<textarea id=${id} rows=${rows} value=${v ?? ''} onInput=${e => set(e.target.value)} ...${r}></textarea>` : html`<input id=${id} value=${v ?? ''} onInput=${e => set(e.target.value)} ...${r}/>`;
const Head = ({ t, p }) => html`<header><h1>${t}</h1><p class="lead">${p}</p></header>`;
const Step = ({ v, set, min = 0, max = 10, u = '', l }) => html`<span class="step"><button type="button" aria-label=${l + ' 줄이기'} onClick=${() => set(Math.max(min, v - 1))}>−</button><b>${v}${u}</b><button type="button" aria-label=${l + ' 늘리기'} onClick=${() => set(Math.min(max, v + 1))}>+</button></span>`;
const NeedClass = () => html`<div class="box col"><h2>먼저 맡은 수업을 알려 주세요</h2><p>학년과 과목을 정하면 성취기준과 시험 범위를 맞춥니다.</p><div><button class="b p" onClick=${() => go('setup')}>수업 설정하기</button></div></div>`;
const stamp = t => new Date(t).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
async function save(name, make) {
  if (!dl) return toast('파일을 내려받을 수 없습니다. 화면을 새로 고쳐 주세요.');
  try { await dl.save({ filename: name.replace(/[\\/:*?"<>|]/g, ' '), data: await make() }); toast('파일을 저장했습니다.'); }
  catch (e) { if (e?.code !== 'declined') toast(e?.code === 'rate_limited' ? '잠시 뒤 다시 눌러 주세요.' : '파일을 저장하지 못했습니다. 다시 눌러 주세요.'); }
}

// ---------- 1 수업 설정
function newClass() { const c = put('classes', { grade: 2, sub: '문학', rooms: [], sem: 1, exam: '중간고사', book: '', ratio: 60 }); prof({ cid: c.id }); }
function Setup() {
  const c = cur(), all = list('classes'), set = p => edit('classes', c.id, p), u = S.ui;
  if (!c) return html`<${Head} t="맡은 수업을 알려 주세요" p="학년과 과목을 정하면 교육과정 파일에서 성취기준을 불러옵니다."/><div class="box col"><h2>아직 등록한 수업이 없습니다</h2><p>여러 학년이나 과목을 맡았다면 수업마다 하나씩 만들어 두고 바꿔 가며 쓸 수 있습니다.</p><div><button class="b p" onClick=${newClass}>첫 수업 만들기</button></div></div>`;
  const addRoom = () => { const v = u.cls.trim(); if (v && !c.rooms.includes(v)) set({ rooms: [...c.rooms, v] }); ui({ cls: '' }); };
  const nums = Array.from({ length: 12 }, (_, i) => i + 1 + '반');
  return html`<${Head} t="맡은 수업을 알려 주세요" p="여기서 정한 내용에 맞춰 진도, 시험 범위, 문항, 수행평가를 만듭니다."/>
  <div class="two"><section class="col"><h2>담당 수업 ${all.length}개</h2>${all.map(k => html`<button class="card" aria-pressed=${k.id === c.id} onClick=${() => prof({ cid: k.id })}><strong>${k.grade}학년 ${k.sub}</strong><span class="mut">${k.rooms.join(', ') || '반을 아직 고르지 않음'}</span><span class="mut">${k.sem}학기 ${k.exam}</span></button>`)}<button class="b" onClick=${newClass}>다른 수업 추가</button></section>
  <section class="col l"><${G} l="학년"><${Chips} all=${['1학년', '2학년', '3학년']} val=${c.grade + '학년'} set=${v => set({ grade: +v[0] })}/><//>
  <${G} l="과목">${[...new Set(STD.subjects.map(s => s.group))].map(g => html`<div class="col s"><span class="mut">${g}</span><${Chips} all=${STD.subjects.filter(s => s.group === g).map(s => s.name)} val=${c.sub} set=${v => set({ sub: v })}/></div>`)}<//>
  <${G} l="맡은 반"><${Chips} all=${[...nums, ...c.rooms.filter(r => !nums.includes(r))]} val=${c.rooms} set=${v => set({ rooms: v })}/><//>
  <${F} l="번호가 아닌 반 이름" id="room"><div class="row"><div style="flex:1 1 200px"><${In} id="room" v=${u.cls} set=${v => ui({ cls: v })} placeholder="예: 문학 A반"/></div><button class="b" onClick=${addRoom}>반 추가</button></div><//>
  <div class="row" style="gap:20px;align-items:flex-start"><${G} l="학기"><${Chips} all=${['1학기', '2학기']} val=${c.sem + '학기'} set=${v => set({ sem: +v[0] })}/><//><${G} l="준비할 시험"><${Chips} all=${['중간고사', '기말고사']} val=${c.exam} set=${v => set({ exam: v })}/><//></div>
  <${F} l="교과서 (출판사, 대표 저자)" id="book"><${In} id="book" v=${c.book} set=${v => set({ book: v })} placeholder="예: ○○출판사, 대표 저자"/><//>
  <${F} l=${`반영 비율: 지필 ${c.ratio}%, 수행 ${100 - c.ratio}%`} id="ratio"><input id="ratio" type="range" min="0" max="100" step="5" value=${c.ratio} onInput=${e => set({ ratio: +e.target.value })} style="padding:0;accent-color:var(--on)"/><//>
  <div class="box col"><p><strong>${c.sub} 성취기준 ${standards(c.sub).length}개</strong>를 등록된 교육과정 자료에서 불러왔습니다.</p><div class="row"><button class="b p" onClick=${() => go('progress')}>진도표 만들기</button><button class="b" onClick=${() => go('standards')}>성취기준 보기</button><button class="b" onClick=${() => { del('classes', c.id, `${c.grade}학년 ${c.sub} 수업을`); }}>이 수업 지우기</button></div></div></section></div>`;
}

// ---------- 2 참고 자료
let srcFile = null;
const KINDS = ['교육과정', '성취수준', '학생부 기재요령', '평가 지침', '기타'];
function addSource() {
  const f = S.ui.src;
  if (!srcFile) { S.busy['src!'] = '파일을 먼저 골라 주세요.'; return draw(); }
  if (!/^20\d\d$/.test(f.year.trim())) { S.busy['src!'] = '적용 학년도를 2027처럼 네 자리로 적어 주세요.'; return draw(); }
  work('src', '파일을 읽고 있습니다.', async (o, tell) => {
    const file = srcFile, t = (await Files.read(file, { tell })), id = AI.uid(), n = 60000, parts = Math.ceil(t.length / n);
    if (o.signal.aborted) return;
    if (t.length > 3e6) throw new Error('자료가 너무 깁니다. 필요한 부분만 나눠서 올려 주세요.');
    texts.set(id, t);
    if (db) for (let i = 0; i < parts; i++) { tell(`저장하고 있습니다. ${parts}묶음 중 ${i + 1}묶음`); await db.collection(`data/users/${uid}/lists/chunks`).doc(id + '-' + i).set({ t: t.slice(i * n, (i + 1) * n) }); }
    const std = f.kind === '교육과정' ? parseStd(t) : null;
    if (f.mode === '이전 자료 대체') { for (const r of list('sources')) if (r.kind === f.kind && r.on) edit('sources', r.id, { on: false }); }
    put('sources', { id, name: file.name, kind: f.kind, year: +f.year, on: true, parts, len: t.length, ...(std && Object.keys(std).length ? { std, applied: false } : {}) });
    srcFile = null; const el = document.getElementById('sf'); if (el) el.value = ''; toast(file.name + ' 자료를 등록했습니다.');
  });
}
function diff(r) { const add = [], chg = []; for (const [c, t] of Object.entries(r.std)) { const b = baseMap.get(c); if (!b) add.push([c, t]); else if (!same(b.t, t)) chg.push([c, t, b.t]); } return { add, chg }; }
function delSource(r) {
  S.d.sources.delete(r.id); mark('sources/' + r.id, null);
  const timer = setTimeout(async () => { if (!S.d.sources.has(r.id) && db) for (let i = 0; i < r.parts; i++) await db.collection(`data/users/${uid}/lists/chunks`).doc(r.id + '-' + i).delete().catch(() => {}); }, 10000);
  toast(r.name + ' 자료를 지웠습니다.', () => { clearTimeout(timer); put('sources', r); });
}
function Sources() {
  const f = S.ui.src, L = list('sources').filter(r => r.kind !== CK);
  return html`<${Head} t="AI가 참고할 자료" p="AI에게는 ‘사용 중’인 자료에서 관련된 부분만 보냅니다. 자료에 없는 내용은 지어내지 않게 합니다."/>
  <div class="two"><section class="col"><h2>등록한 자료 ${L.length + 1}개</h2><div class="list">
  <article class="col s"><div class="row sb"><h3>2022_국어과_교육과정.pdf</h3><button class="chip" aria-pressed=${S.prof.baseOn} onClick=${() => prof({ baseOn: !S.prof.baseOn })}>${S.prof.baseOn ? '사용 중' : '보관'}</button></div><p class="mut">교육과정 · 2022 개정 · 교육부 고시 제2022-33호 [별책 5]</p><p class="mut">고등학교 11과목 성취기준 ${baseMap.size}개와 성취기준 해설을 넣어 두었습니다.</p></article>
  ${L.map(r => { const d = r.std && diff(r); return html`<article key=${r.id} class="col s"><div class="row sb"><h3>${r.name}</h3><div class="row"><button class="chip" aria-pressed=${r.on} onClick=${() => edit('sources', r.id, { on: !r.on })}>${r.on ? '사용 중' : '보관'}</button><button class="link" onClick=${() => delSource(r)}>지우기</button></div></div><p class="mut">${r.kind} · ${r.year}학년도 · 약 ${r.len.toLocaleString()}자</p>
    ${r.kind === '교육과정' && !r.std ? html`<p class="mut">이 파일에서 [12문학01-01] 꼴의 고등학교 성취기준을 찾지 못했습니다. 본문은 참고 자료로 남습니다.</p>` : null}
    ${d ? html`<div class="box col"><p><strong>성취기준 ${Object.keys(r.std).length}개</strong>를 찾았습니다. 기본 자료와 비교해 문구가 다른 것 ${d.chg.length}개, 새로 생긴 것 ${d.add.length}개입니다.</p>${d.chg.length + d.add.length ? html`<details><summary>달라진 내용 보기</summary><div class="col" style="margin-top:10px">${d.chg.map(x => html`<div><strong>[${x[0]}]</strong><p class="mut">전: ${x[2]}</p><p>후: ${x[1]}</p></div>`)}${d.add.map(x => html`<div><strong>[${x[0]}] 새로 생김</strong><p>${x[1]}</p></div>`)}</div></details>` : null}<div><button class=${'b' + (r.applied ? '' : ' p')} onClick=${() => edit('sources', r.id, { applied: !r.applied })}>${r.applied ? '적용 취소' : '확인했습니다. 이 문구로 적용'}</button></div></div>` : null}</article>`; })}</div>
  <p class="mut">‘보관’으로 바꾼 자료는 지워지지 않고, AI에게 보내지도 않습니다. 문법이나 문학 용어 같은 개념 자료는 <button class="link" onClick=${() => go('concepts')}>국어 개념</button>에 넣어 주세요.</p>
  <h2>함께 올리면 좋은 자료</h2><div class="list">${[['성취수준', '성취기준별 A~E 진술. 성취기준 화면에 나옵니다.'], ['학생부 기재요령', '세특을 다듬을 때 지킬 점을 찾습니다.'], ['평가 지침', '학교 성적관리규정. 문항과 수행평가를 만들 때 봅니다.']].map(a => html`<div class="row sb"><span><strong>${a[0]}</strong> <span class="mut">${a[1]}</span></span><span class="mut">${on(a[0]).length ? '사용 중' : '아직 없음'}</span></div>`)}</div></section>
  <section class="box col"><h2>자료 추가</h2><${F} l="파일" id="sf"><input id="sf" type="file" accept=".pdf,.hwp,.hwpx,.docx,.txt" onChange=${e => { srcFile = e.target.files[0] || null; S.busy['src!'] = ''; draw(); }}/><span class="mut">PDF, 한글(HWP, HWPX), 워드(DOCX), TXT</span><//>
  <${G} l="자료 종류"><${Chips} all=${KINDS} val=${f.kind} set=${v => sub('src', { kind: v })}/><//><${F} l="적용 학년도" id="sy"><${In} id="sy" v=${f.year} set=${v => sub('src', { year: v })} inputmode="numeric"/><//>
  <${G} l="추가 방식"><${Chips} all=${['함께 쓰기', '이전 자료 대체']} val=${f.mode} set=${v => sub('src', { mode: v })}/><span class="mut">${f.mode === '함께 쓰기' ? '기존 자료와 함께 봅니다. 성취기준 문구가 다르면 학년도가 늦은 자료를 따릅니다.' : '전에 올린 같은 종류의 자료를 보관으로 옮깁니다.'}</span><//>
  <button class="b p" disabled=${S.busy.src} onClick=${addSource}>참고 자료로 등록</button><${Busy} k="src"/></section></div>`;
}

// ---------- 3 성취기준
function Standards() {
  const u = S.ui.std, name = u.sub || cur()?.sub || '문학', L = standards(name), names = [...new Set(L.flatMap(s => s.ab.map(a => a[0])))], show = L.filter(s => !u.ab || s.ab.some(a => a[0] === u.ab)), s = show.find(x => x.c === u.code) || show[0], lv = u.lv?.code === s?.c ? u.lv.l : null;
  const pick = code => { sub('std', { code }); };
  if (s && !lv && on('성취수준').length && S.lvAsk !== s.c + on('성취수준').map(r => r.id)) { S.lvAsk = s.c + on('성취수준').map(r => r.id); levels(s.c).then(l => sub('std', { lv: { code: s.c, l } })).catch(() => {}); }
  return html`<${Head} t="성취기준과 국어 능력" p="등록한 교육과정 자료의 문구만 보여 줍니다."/>
  <${G} l="과목"><${Chips} all=${STD.subjects.map(x => x.name)} val=${name} set=${v => sub('std', { sub: v, ab: '', code: '' })}/><//>
  ${!L.length ? html`<p class="box">사용 중인 교육과정 자료가 없습니다. 참고 자료에서 교육과정을 ‘사용 중’으로 바꿔 주세요.</p>` : html`<${G} l="국어 능력으로 찾기"><div class="row"><${Chip} on=${!u.ab} pick=${() => sub('std', { ab: '' })}>전체<//>${names.map(n => html`<${Chip} on=${u.ab === n} pick=${() => sub('std', { ab: n, code: '' })}>${n}<//>`)}</div><//>
  <div class="two"><section class="list">${show.map(x => html`<button key=${x.c} aria-pressed=${x === s} onClick=${() => pick(x.c)}><strong class="mut">[${x.c}]</strong><span>${x.t}</span><span class="mut">${x.ab.map(a => a[0]).join(' · ')}</span></button>`)}</section>
  <section class="box col"><div><strong class="mut">[${s.c}]</strong><h2>${s.t}</h2><p class="mut">${s.from || STD.source + ' ' + s.p + '쪽'}</p></div>
  ${s.h ? html`<details><summary>성취기준 해설 보기</summary><p style="margin-top:8px">${s.h}</p></details>` : null}
  <h3>드러나는 국어 능력과 관찰할 모습</h3>${s.ab.length ? s.ab.map(a => html`<div class="card"><span><strong>${a[0]}</strong> <span class="mut">${STD.comp[a[0]] || '비판적·창의적 사고 역량'}</span></span><span>${a[1] || STD.cues[a[0]]}</span></div>`) : html`<p class="mut">새로 추가된 성취기준이라 연결한 능력이 없습니다.</p>`}
  <h3>성취수준 A~E</h3>${lv?.length ? lv.map(x => html`<div><p class="pre">${x.t}</p><p class="mut">${x.name}</p></div>`) : html`<p class="mut">${on('성취수준').length ? (lv ? '올린 성취수준 자료에서 이 코드를 찾지 못했습니다.' : '찾는 중입니다.') : '성취수준 자료를 참고 자료에 올리면 여기에 나옵니다.'}</p>`}</section></div>
  <p class="mut">역량 이름은 교육과정이 정한 국어과 여섯 역량입니다. 분석력, 논리력 같은 능력 이름과 연결은 이 앱의 제안입니다.</p>`}`;
}

// ---------- 4 진도
function Progress() {
  const c = cur(); if (!c) return html`<${Head} t="진도와 시험 범위" p="모든 반이 배운 내용만 시험 범위로 잡습니다."/><${NeedClass}/>`;
  const L = range(c), ok = L.filter(p => done(c, p)), part = L.filter(p => p.done.length && !done(c, p)), f = S.ui.pg;
  const add = () => { if (!f.title?.trim()) return toast('작품이나 학습 내용을 적어 주세요.'); put('progress', { cid: c.id, title: f.title.trim(), note: f.note || '', unit: f.unit || '', pages: f.pages || '', done: [] }); ui({ pg: { unit: f.unit } }); };
  return html`<${Head} t="어디까지 가르치셨나요?" p="반별로 끝낸 수업을 표시하면 모든 반이 배운 내용만 시험 범위로 잡습니다."/>
  ${!c.rooms.length ? html`<p class="box">맡은 반이 없습니다. <button class="link" onClick=${() => go('setup')}>수업 설정에서 반 고르기</button></p>` : null}
  ${L.length ? html`<div class="scroll"><table class="stack"><thead><tr><th>작품·학습 내용</th><th>강조한 내용</th><th>단원명</th><th>쪽수</th>${c.rooms.map(r => html`<th>${r}</th>`)}<th>범위</th><th></th></tr></thead><tbody>${L.map(p => html`<tr key=${p.id}>${[['title', '작품·학습 내용', 130], ['note', '강조한 내용', 130], ['unit', '단원명', 110], ['pages', '쪽수', 78]].map(([k, l, w]) => html`<td data-l=${l}><${In} v=${p[k]} aria-label=${p.title + ' ' + l} set=${v => edit('progress', p.id, { [k]: v })} style=${`min-width:${w}px`}/></td>`)}${c.rooms.map(r => html`<td class="rm" data-l=${r}><button class="dot" aria-label=${`${p.title} ${r} 수업 끝냄`} aria-pressed=${p.done.includes(r)} onClick=${() => edit('progress', p.id, { done: flip(p.done, r) })}><i></i></button></td>`)}<td data-l="범위" style="white-space:nowrap">${done(c, p) ? '포함' : p.done.length ? `${c.rooms.filter(r => !p.done.includes(r)).length}개 반 남음` : '수업 전'}</td><td><button class="link" onClick=${() => del('progress', p.id, p.title + ' 항목을')}>지우기</button></td></tr>`)}</tbody></table></div>` : html`<p class="mut">아직 적어 둔 수업 내용이 없습니다. 아래에서 첫 항목을 추가해 주세요.</p>`}
  <section class="col"><h2>수업 내용 추가</h2><div class="three"><${F} l="작품이나 학습 내용" id="pt"><${In} id="pt" v=${f.title} set=${v => sub('pg', { title: v })} placeholder="예: 윤동주 「서시」"/><//><${F} l="강조한 내용" id="pn"><${In} id="pn" v=${f.note} set=${v => sub('pg', { note: v })} placeholder="예: 부끄러움과 성찰"/><//><${F} l="단원명" id="pu"><${In} id="pu" v=${f.unit} set=${v => sub('pg', { unit: v })} placeholder="예: 1. 문학과 성찰"/><//><${F} l="쪽수" id="pp"><${In} id="pp" v=${f.pages} set=${v => sub('pg', { pages: v })} placeholder="예: 18~23"/><//></div><div><button class="b p" onClick=${add}>진도표에 추가</button></div></section>
  <section class="box col"><h2>이번 시험 범위: ${ok.length}개</h2>${ok.map(p => html`<p><strong>${p.title}</strong> <span class="mut">${[p.unit, p.pages && p.pages + '쪽'].filter(Boolean).join(' · ')}</span></p>`)}${part.length ? html`<p class="mut">일부 반만 배워서 제외: ${part.map(p => p.title).join(', ')}</p>` : null}<div class="row"><button class="b p" onClick=${() => go('exam')}>지필평가 만들기</button><button class="b" onClick=${() => go('perf')}>수행평가 만들기</button></div></section>`;
}

// ---------- 5 기출 검색
function Search() {
  const q = S.ui.sq, r = S.ui.sr, mine = q.trim() ? list('library').filter(l => q.trim().split(/\s+/).some(w => l.title.includes(w) || l.text.includes(w))) : [], c = cur();
  const run = () => { if (!q.trim()) return toast('작품이나 작가를 적어 주세요.'); work('search', '웹에서 출제된 시험을 찾고 있습니다. 1분쯤 걸릴 수 있습니다.', async o => { const l = await AI.search(q.trim(), o); ui({ sr: { q: q.trim(), l } }); }); };
  return html`<${Head} t="기출 검색" p="작품이나 작가가 나온 수능, 모의평가, 학력평가를 찾습니다."/>
  <section class="col"><${F} l="작품이나 작가" id="sq"><div class="row"><div style="flex:1 1 240px"><${In} id="sq" v=${q} set=${v => ui({ sq: v })} placeholder="예: 이육사 절정" onKeyDown=${e => e.key === 'Enter' && !e.isComposing && run()}/></div><button class="b p" disabled=${S.busy.search || !S.lim.webSearch} onClick=${run}>찾기</button></div><//>
  ${c && range(c).length ? html`<${G} l="진도에서 고르기"><div class="row">${range(c).map(p => html`<${Chip} on=${q === p.title} pick=${() => ui({ sq: p.title })}>${p.title}<//>`)}</div><//>` : null}${S.ai && !S.lim.webSearch ? html`<p class="mut">이 화면에서는 웹 검색을 쓸 수 없습니다. 아래 공식 누리집에서 직접 찾아 주세요.</p>` : null}<${Busy} k="search"/></section>
  ${mine.length ? html`<section class="col"><h2>내 자료함에 있는 자료 ${mine.length}개</h2><div class="list">${mine.map(l => html`<div><strong>${l.title}</strong> <span class="mut">${l.kind}</span></div>`)}</div></section>` : null}
  ${r ? html`<section class="col"><h2>‘${r.q}’ 검색 결과 ${r.l.length}건</h2>${r.l.length ? html`<div class="list">${r.l.map(x => html`<div class="row sb"><div><h3>${x.author} ${x.work}</h3><p class="mut">${x.exam}${x.with ? ' · 함께 나온 작품: ' + x.with : ''}</p>${x.url ? html`<a href=${x.url} target="_blank" rel="noopener">확인한 페이지</a>` : null}</div><button class="b" onClick=${() => { sub('lib', { kind: '기출', title: `${x.author} ${x.work} (${x.exam})`, text: '' }); go('library'); }}>지문 넣기</button></div>`)}</div>` : html`<p>확인되는 시험을 찾지 못했습니다. 작가 이름만 넣어 다시 찾아 보세요.</p>`}<p class="mut">웹 검색 결과라 빠지거나 틀릴 수 있습니다. 원문을 열어 연도와 작품을 확인해 주세요.</p></section>` : null}
  <section class="box col"><h2>원문은 공식 누리집에서 받으세요</h2><p>파일을 받아 ‘지문 넣기’에서 필요한 쪽만 올리면 됩니다.</p><div class="row" style="gap:20px"><a href="https://www.suneung.re.kr" target="_blank" rel="noopener">한국교육과정평가원 수능 누리집</a><a href="https://www.ebsi.co.kr" target="_blank" rel="noopener">EBSi 기출문제</a></div></section>`;
}

// ---------- 6 자료함
const LK = ['출제 지문', '기출', '수능특강', '수업 자료'];
function readLib(files) {
  if (!files.length) return;
  const img = [...files].every(f => f.type.startsWith('image/'));
  work('lib', img ? '사진에서 글자를 읽고 있습니다.' : '파일을 읽고 있습니다.', async (o, tell) => {
    const f = S.ui.lib; let t;
    if (img) { if (!S.lim.images) throw new Error('이 화면에서는 사진을 읽을 수 없습니다. 글을 붙여 넣어 주세요.'); t = (await AI.ocr([...files].slice(0, S.lim.images.maxCount), o)).text; }
    else t = await Files.read(files[0], { pages: f.pages, tell });
    if (o.signal.aborted) return;
    if (openSets(t, S.ui.lib.title || files[0].name.replace(/\.[^.]+$/, ''), f.kind)) return sub('lib', { title: '', pages: '' });
    sub('lib', { text: (S.ui.lib.text ? S.ui.lib.text + '\n\n' : '') + t, title: S.ui.lib.title || files[0].name.replace(/\.[^.]+$/, '') });
  });
}
// 지문 묶음이 보이면 나누어 넣는 창을 연다
function openSets(text, name, kind, from = '') {
  const l = Sets.find(text); if (!l.some(s => s.qs.length) && !(Sets.hand(text) && l.length > 1)) return false;
  ui({ sets: { name, kind, raw: text, from, t0: Date.now(), l: l.map((s, i) => ({ ...s, id: '', title: s.title || (Sets.hand(text) || !s.qs.length ? `${name} 지문 ${i + 1}` : `${name} ${s.a}~${s.b}번`) })) } }); return true;
}
function SetsBox() {
  const z = S.ui.sets, inLib = s => !!s.id && S.d.library.has(s.id), rest = z.l.filter(s => !inLib(s)), done = z.l.length - rest.length, set = l => ui({ sets: { ...S.ui.sets, l } }), put1 = (i, p) => set(S.ui.sets.l.map((s, j) => j === i ? { ...s, ...p } : s)), miss = z.l.filter(s => s.qs.length < s.b - s.a + 1);
  const close = () => ui({ sets: null }), n0 = z.t0;
  // 누른 지문만 바로 자료함에 넣는다. 통째로 넣어 둔 원래 자료는 하나라도 넣으면 보관으로 옮긴다
  const add = l => { if (l.some(i => !z.l[i].title.trim())) return toast('제목이 빈 지문이 있습니다.'); const ids = l.map(i => { const s = z.l[i]; return put('library', { at: n0 + i, title: s.title.trim(), text: s.text, qs: s.qs, kind: z.kind, use: '출제 예정', cut: true }).id; }); if (z.from && S.d.library.has(z.from)) edit('library', z.from, { use: '보관' }); ui({ ex: { ...S.ui.ex, pas: null, skip: {} } }); const all = l.length === rest.length; if (all) close(); else set(z.l.map((s, i) => l.includes(i) ? { ...s, id: ids[l.indexOf(i)] } : s)); toast(all ? `지문 ${z.l.length}개를 모두 자료함에 넣었습니다.` : `‘${z.l[l[0]].title.trim()}’을(를) 자료함에 넣었습니다.`); };
  const whole = () => { if (!z.from) ui({ lib: { ...S.ui.lib, kind: z.kind, title: z.name, text: z.raw, whole: z.raw } }); ui({ sets: null }); };
  return html`<section class="box col" id="sets"><h2>지문 ${z.l.length}개를 찾았습니다</h2><p>필요한 지문의 ‘넣기’를 누르면 그 지문만 딸린 문항과 함께 바로 자료함에 들어갑니다. 누르지 않은 지문은 들어가지 않습니다.</p>${miss.length ? html`<p class="err">${miss.map(s => `${s.a}~${s.b}번`).join(', ')} 묶음은 문항을 일부 찾지 못했습니다. 펼쳐서 확인해 주세요.</p>` : null}<p class="mut">잘못 나뉘었으면 ‘${z.from ? '그만두기' : '나누지 않고 가져오기'}’를 누른 뒤, ${z.from ? '자료의 ‘고치기’에서 ' : ''}새 지문이 시작되는 줄 위에 ===만 적은 줄을 넣어 직접 나눌 수 있습니다.</p>
  <div class="row"><button class="b" disabled=${!rest.length} onClick=${() => add(z.l.map((s, i) => i).filter(i => !inLib(z.l[i])))}>${done ? `남은 지문 ${rest.length}개 모두 넣기` : `지문 ${z.l.length}개 모두 넣기`}</button>${done ? html`<button class="b p" onClick=${close}>고르기 마침</button>` : html`<button class="b" onClick=${whole}>${z.from ? '그만두기' : '나누지 않고 가져오기'}</button>`}<span class="mut">${done ? `${done}개 넣음` : ''}</span></div>
  <div class="list">${z.l.map((s, i) => html`<div class="col s" key=${i}><div class="row"><div style="flex:1 1 220px"><${In} v=${s.title} disabled=${inLib(s)} aria-label=${`${s.a}~${s.b}번 지문 제목`} set=${v => put1(i, { title: v })}/></div>${inLib(s) ? html`<strong>넣었습니다</strong><button class="link" onClick=${() => del('library', s.id, `‘${s.title}’ 지문을`)}>빼기</button>` : html`<button class="b p" aria-label=${`${s.title} 넣기`} onClick=${() => add([i])}>넣기</button>`}</div><p class="mut">${s.text.replace(/\s+/g, ' ').slice(0, 70)}…</p>
  <details><summary>지문 ${s.text.length.toLocaleString()}자 · 문항 ${s.qs.length ? s.qs.map(q => q.n + '번').join(', ') : '없음'}</summary><p class="pre" style="margin-top:8px">${s.text}</p>${s.qs.map(q => html`<p class="pre mut" style="margin-top:12px"><strong>${q.n}.</strong> ${q.t}</p>`)}</details></div>`)}</div>
  ${done ? html`<div><button class="b" onClick=${close}>고르기 마치고 닫기</button></div>` : null}</section>`;
}
function Library() {
  const f = S.ui.lib, L = list('library').filter(l => S.ui.libf === '전체' || l.kind === S.ui.libf).reverse(), long = f.text.length > 40000, many = (f.text.match(/①/g) || []).length > 1, stuck = many && !f.id && f.whole !== f.text && !Sets.find(f.text).length;
  const add = () => { if (!f.title.trim() || !f.text.trim()) return toast('제목과 내용을 모두 넣어 주세요.'); const id = f.id; if ((id ? Sets.hand(f.text) : f.whole !== f.text) && openSets(f.text, f.title.trim(), f.kind, id && S.d.library.has(id) ? id : '')) return ui({ lib: { kind: f.kind, title: '', text: '', pages: '' } }); if (long) return; if (id && S.d.library.has(id)) edit('library', id, { title: f.title.trim(), text: f.text.trim(), kind: f.kind }); else put('library', { title: f.title.trim(), text: f.text.trim(), kind: f.kind, use: f.kind !== '수업 자료' ? '출제 예정' : '보관' }); ui({ lib: { kind: f.kind, title: '', text: '', pages: '' } }); toast('자료함에 넣었습니다.'); };
  const next = { '출제 예정': '출제 완료', '출제 완료': '보관', '보관': '출제 예정' };
  return html`<${Head} t="내 자료함" p="출제할 지문과 수업 자료를 넣어 두고 지필평가와 수행평가에서 함께 씁니다."/>
  ${S.ui.sets ? html`<${SetsBox}/>` : null}
  <div class="two"><section class="box col"><h2>${f.id ? '자료 고치기' : '지문 넣기'}</h2><${G} l="자료 종류"><${Chips} all=${LK} val=${f.kind} set=${v => sub('lib', { kind: v })}/><//>
  <${F} l="제목" id="lt"><${In} id="lt" v=${f.title} set=${v => sub('lib', { title: v })} placeholder="예: 김소월 「산유화」"/><//>
  <div class="row end"><div style="flex:2 1 220px"><${F} l="파일이나 사진에서 가져오기" id="lf"><input id="lf" type="file" multiple disabled=${S.busy.lib} accept=".pdf,.hwp,.hwpx,.docx,.txt,image/jpeg,image/png,image/webp" onChange=${e => { readLib([...e.target.files]); e.target.value = ''; }}/><//></div><div style="flex:1 1 120px"><${F} l="PDF 쪽 범위" id="lp"><${In} id="lp" v=${f.pages} set=${v => sub('lib', { pages: v })} placeholder="예: 12-15"/><//></div></div><p class="mut">쪽 범위는 파일을 고르기 전에 적어 주세요. 비워 두면 전체를 읽습니다.</p><${Busy} k="lib"/>
  <${F} l="내용" id="lx"><${In} id="lx" rows="10" v=${f.text} set=${v => sub('lib', { text: v })} placeholder="지문을 붙여 넣으세요. ‘[1~3] 다음 글을 읽고…’처럼 묶인 문항이 있으면 지문별로 나누어 드립니다."/>${many ? html`<div class="warn"><p><strong>${stuck ? '지문을 자동으로 나누지 못했습니다.' : '지문이 여러 개인가요?'}</strong> 새 지문이 시작되는 줄 위에 ===만 적은 줄을 넣고 ‘${f.id ? '고친 내용 저장' : '자료함에 넣기'}’를 누르면 그 자리에서 나눕니다.${stuck ? ' 정답과 해설 파일이라면 시험지 파일을 올려 주세요.' : ''}</p></div>` : null}<span class="mut">${f.text.length.toLocaleString()}자${long ? '. 4만 자가 넘습니다. 필요한 지문만 남겨 주세요.' : ''}</span><//>
  <div class="row"><button class="b p" disabled=${long && (f.whole === f.text || !Sets.find(f.text).length)} onClick=${add}>${f.id ? '고친 내용 저장' : '자료함에 넣기'}</button>${f.id ? html`<button class="b" onClick=${() => ui({ lib: { kind: '출제 지문', title: '', text: '', pages: '' } })}>그만두기</button>` : null}</div></section>
  <section class="col"><h2>담아 둔 자료 ${S.d.library.size}개</h2><${Chips} all=${['전체', ...LK]} val=${S.ui.libf} set=${v => ui({ libf: v })}/>${L.length ? html`<div class="list">${L.map(l => html`<div key=${l.id} class="row sb"><div style="flex:1 1 200px"><h3>${l.title}</h3><p class="mut">${l.kind} · ${l.text.length.toLocaleString()}자${l.qs?.length ? ` · 문항 ${l.qs.length}개` : ''} · ${stamp(l.at)}</p></div><div class="row">${Sets.has(l) ? html`<button class="b" onClick=${() => { openSets(l.text, l.title, l.kind, l.id); scrollTo(0, 0); }}>지문별로 나누기</button>` : null}<button class="chip" aria-pressed=${l.use === '출제 예정'} onClick=${() => edit('library', l.id, { use: next[l.use] })}>${l.use}</button><button class="link" onClick=${() => { ui({ lib: { id: l.id, kind: l.kind, title: l.title, text: l.text, pages: '' } }); scrollTo(0, 0); }}>고치기</button><button class="link" onClick=${() => del('library', l.id, l.title + ' 자료를')}>지우기</button></div></div>`)}</div><p class="mut">상태를 누르면 출제 예정, 출제 완료, 보관 순서로 바뀝니다. 출제 예정인 자료가 지필평가 화면에 먼저 나옵니다.</p>` : html`<p class="mut">담아 둔 자료가 없습니다.</p>`}</section></div>`;
}

// ---------- 7 지필평가
const NUM = '①②③④⑤⑥⑦⑧';
const exam = () => { const c = cur(); return c && (S.d.exams.get(S.ui.eid) || list('exams').filter(e => e.cid === c.id && !e.held).pop()); };
function change(e, fn, tag, pas) { // 같은 칸을 이어 고치면 되돌리기 한 번으로 묶는다
  const h = S.undo[e.id] ||= [], now = S.d.exams.get(e.id); if (!tag || h.tag !== tag) { h.push({ items: now.items, pas: now.pas }); if (h.length > 40) h.shift(); } h.tag = tag || ''; const items = fn(now.items); put('exams', { ...now, items, pas: pas ? pas(items) : now.pas });
}
const answer = q => q.mc ? NUM[q.opts.findIndex(o => o.id === q.ans)] || '미정' : '서술형';
const problem = q => { const t = q.opts.map(o => o.t.trim()); return !q.stem.trim() || t.some(v => !v) ? '빈칸이 있습니다. 내용을 채워 주세요.' : new Set(t).size < t.length ? '내용이 같은 선지가 있습니다. 하나를 고쳐 주세요.' : q.mc && !q.opts.some(o => o.id === q.ans) ? '정답을 골라 주세요.' : q.warn; };
const HARDT = () => S.ui.ex.tier !== '학교 시험 기본';
const swapMode = l => S.ui.ex.mode || (l.some(p => p.qs?.length) ? '기존 문항 바꾸기' : '새로 만들기');
const keepQ = p => (p.qs || []).filter(q => !(S.ui.ex.skip[p.id] || []).includes(q.n));
// 문항을 지문 순서대로 두고, 여러 지문을 엮은 문항은 맨 뒤에 둔다
const order = (pas, l) => { const at = q => { const i = pas.findIndex(p => p.id === q.pid); return i < 0 ? 999 : i; }; return l.map((q, i) => [q, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map(z => z[0]); };
function groups(e) {
  const g = []; e.items.forEach((q, i) => { const p = e.pas.find(v => v.id === q.pid), k = p ? p.id : '*'; if (g[g.length - 1]?.k !== k) g.push({ k, pas: p ? [p] : e.pas, l: [] }); g[g.length - 1].l.push([q, i]); });
  const link = g.some(z => z.k === '*'), many = link && e.pas.length > 1;
  return { many, l: (g.length ? g : [{ k: '*', pas: e.pas, l: [] }]).map(z => ({ ...z, again: z.k === '*' && g.length > 1, head: z.l.length ? `[${z.l[0][1] + 1}${z.l.length > 1 ? '~' + (z.l[z.l.length - 1][1] + 1) : ''}] ${z.k === '*' && g.length > 1 ? '앞의 글들을 함께 읽고' : '다음 글을 읽고'} 물음에 답하시오.` : '' })) };
}
const scopeOf = (e, q) => { const p = e.pas.find(v => v.id === q.pid); return p ? [p] : e.pas; };
// 지문마다 따로 부탁해서 다른 지문의 내용이 섞이지 않게 한다
function jobs(pas, x) {
  const rf = !pas.some(p => p.id === x.ref) && S.d.library.get(x.ref), box = rf ? `${rf.text}\n- ${rf.title} -` : '';
  const typed = (t, l) => ({ type: t, lv: l, ...(box && t === '〈보기〉 추가' ? { box } : {}) });
  const lv = i => x.lv === '섞어서' ? (HARDT() ? ['중', '상', '중', '상'] : ['중', '하', '중', '상'])[i % 4] : x.lv, out = [];
  if (swapMode(pas) === '기존 문항 바꾸기') { for (const p of pas) { const w = keepQ(p).map(q => ({ type: '발문 바꾸기', src: q, lv: '' })); if (w.length) out.push({ p: [p], pid: p.id, want: w }); } return out; }
  if (x.tie && pas.length > 1) { const w = []; for (const [t, n] of Object.entries(x.n)) for (let i = 0; i < n; i++) w.push(typed(t, lv(w.length))); return w.length ? [{ p: pas, pid: '', tie: true, want: w }] : []; }
  for (const p of pas) { const w = []; for (const [t, n] of Object.entries(x.n)) if (t !== '지문 엮기') for (let i = 0; i < n; i++) w.push(typed(t, lv(w.length))); if (w.length) out.push({ p: [p], pid: p.id, want: w }); }
  if (x.n['지문 엮기']) out.push({ p: pas, pid: '', want: Array.from({ length: x.n['지문 엮기'] }, (_, i) => ({ type: '지문 엮기', lv: lv(i) })) });
  return out;
}
function makeExam(fresh) {
  const c = cur(), x = S.ui.ex, pas = picked(), std = pickedStd(c, x.std), J = jobs(pas, x), total = J.reduce((a, j) => a + j.want.length, 0), link = J.some(j => !j.pid);
  const eNow = fresh ? null : exam(), apart = J.some(j => j.tie) && eNow && (eNow.pas.length !== pas.length || eNow.pas.some(b => !pas.some(p => p.id === b.id)));
  const bad = apart ? '이 시험지에는 다른 지문이 있어 한 묶음으로 더할 수 없습니다. ‘새 시험지로 만들기’를 눌러 주세요.' : !pas.length ? '출제할 지문을 하나 이상 골라 주세요.' : !total ? '만들 문항을 하나 이상 골라 주세요.' : link && pas.length < 2 ? '지문 엮기는 지문이 두 개 이상 필요합니다.' : link && pas.reduce((a, p) => a + p.text.length, 0) > 60000 ? '엮을 지문이 모두 6만 자를 넘습니다. 지문을 줄여 주세요.' : !std.length ? '사용 중인 성취기준이 없습니다. 참고 자료를 확인해 주세요.' : '';
  if (bad) { S.busy['exam!'] = bad; return draw(); }
  const B = Host.copy() ? (HARDT() ? 4 : 6) : 3;
  work('exam', `문항 ${total}개를 만들고 있습니다. 몇 분 걸릴 수 있습니다.`, async (o, tell) => {
    const ref = await refs(['평가 지침'], ['지필', '배점', '서술형', '논술형', '난이도', '선행', '문항']);
    const areas = conPick(c, x); let e = fresh ? null : exam(); const made = [], bare = p => ({ id: p.id, title: p.title, kind: p.kind, text: p.text, cut: !!p.cut }), base = e ? e.pas : [];
    const steps = J.flatMap(j => Array.from({ length: Math.ceil(j.want.length / B) }, (_, i) => ({ ...j, want: j.want.slice(i * B, (i + 1) * B) })));
    for (const [i, j] of steps.entries()) {
      const name = j.pid ? `‘${j.p[0].title}’` : '여러 지문', step = steps.length > 1 ? `${steps.length}번 중 ${i + 1}번째 · ` : '';
      tell(`${step}${name} 문항 ${j.want.length}개를 만들고 있습니다.`);
      // 엮는 문항은 시험지에 이미 있는 지문까지 포함한 (가), (나) 순서를 쓴다
      const seq = [...base, ...pas.filter(p => !base.some(b => b.id === p.id))], use = j.pid ? [seq.find(p => p.id === j.pid)] : seq;
      const got = (await AI.items({ cls: c, pas: use, ask: x.ask, points: points(c), std, abil: abil(), ref, hard: HARDT(), gold: S.prof.gold || '', tie: j.tie, want: j.want, old: j.want[0].src ? [] : j.p.flatMap(p => p.qs || []).slice(0, 8), had: (e ? S.d.exams.get(e.id)?.items || [] : []).filter(q => q.pid === j.pid).map(q => q.stem) }, { ...o, modelTier: 'complex', step: step + name, con: await concepts(areas, use.map(p => p.text).join('\n') + '\n' + j.want.map(w => w.src?.t || '').join('\n'), x.ask || '') })).map(q => ({ ...q, pid: j.pid }));
      if (!got.length) continue;
      const now = e && S.d.exams.get(e.id), all = [...(now?.pas || []), ...seq.filter(p => (j.pid ? p.id === j.pid : true) && !now?.pas.some(b => b.id === p.id)).map(bare)];
      if (!e) { e = put('exams', { cid: c.id, name: examName(c), pas: all, items: order(all, got) }); ui({ eid: e.id }); } else { if (!now) return; S.d.exams.set(e.id, { ...now, pas: all }); change(e, l => order(all, [...l, ...got])); }
      made.push(...got.map(q => q.id)); ui({ grp: j.pid || '*' });
    }
    if (!made.length) throw new Error('쓸 수 있는 문항이 만들어지지 않았습니다. 다시 눌러 주세요.');
    if (Host.copy()) toast('문항을 넣었습니다. 아래 ‘모든 정답 다시 풀어 보기’로 정답을 한 번 더 확인할 수 있습니다.'); else await check(e.id, made, o, tell);
  });
}
async function check(eid, ids, o, tell) {
  const pick = () => S.d.exams.get(eid)?.items.filter(q => ids.includes(q.id)) || [];
  const all = pick(), N = Host.copy() ? 15 : 5;
  for (let i = 0; i < all.length; i += N) {
    tell(`정답을 가리고 다시 풀어 보고 있습니다. ${all.length}개 중 ${i + 1}번째부터`);
    const part = all.slice(i, i + N), r = await AI.solve(part, S.d.exams.get(eid).pas, { ...o, modelTier: 'complex' }), now = S.d.exams.get(eid);
    if (!now) return;
    put('exams', { ...now, items: now.items.map(q => { const k = part.findIndex(p => p.id === q.id); if (k < 0 || JSON.stringify([q.stem, q.box, q.opts, q.ans]) !== JSON.stringify([part[k].stem, part[k].box, part[k].opts, part[k].ans])) return q;
      const a = r.find(v => +v?.no === k + 1); if (!a) return { ...q, warn: q.warn || '다시 풀어 본 결과가 오지 않았습니다. 직접 확인해 주세요.' };
      const quick = q.mc && Array.isArray(a.quick) ? new Set(a.quick.map(Number).filter(v => v >= 1 && v <= 5)).size : 0;
      q = { ...q, soft: quick >= 3 ? `선지 ${quick}개가 한 곳만 보고 판정됩니다. ${typeof a.easy === 'string' ? a.easy.trim() : ''}`.trim() : a.lv === '하' || (typeof a.easy === 'string' && a.easy.trim()) ? (typeof a.easy === 'string' && a.easy.trim()) || '한 곳만 확인하면 풀립니다.' : '' };
      const issue = typeof a.issue === 'string' ? a.issue.trim() : ''; if (!q.mc) return { ...q, warn: issue, ok: issue ? '' : 'yes' };
      const got = (Array.isArray(a.ans) ? a.ans : [a.ans]).map(Number), mine = q.opts.findIndex(v => v.id === q.ans) + 1, same = got.length === 1 && got[0] === mine;
      return same && !issue ? { ...q, warn: '', ok: 'yes' } : { ...q, ok: '', warn: (same ? '' : `다시 풀었을 때 답이 ${got.map(v => NUM[v - 1] || '없음').join(', ')}${got.length > 1 ? ' 여러 개로' : '로'} 나왔습니다(정답표는 ${NUM[mine - 1] || '미정'}). `) + issue }; }) });
  }
}
const ready = () => list('library').filter(l => l.use === '출제 예정' && l.kind !== '수업 자료');
const picked = () => { const p = S.ui.ex.pas; return p ? p.map(id => S.d.library.get(id)).filter(Boolean) : ready().slice(0, 4); };
const pickedStd = (c, l) => { const all = standards(c.sub); return l.length ? all.filter(s => l.includes(s.c)) : all; };

function exportExam(e) {
  const c = S.d.classes.get(e.cid) || cur(), o = S.ui.outs, bad = e.items.filter(problem).length;
  if (!o.length) return toast('내보낼 자료를 하나 이상 골라 주세요.');
  const { p, table } = Docx, title = `${c.grade}학년 ${c.sub} ${e.name}`, secs = [];
  const G = groups(e), lab = s => G.many ? `(${AI.LET[e.pas.indexOf(s)]})\n` : '';
  if (o.includes('시험지')) secs.push({ cols: 2, body: p(title, { b: true, sz: 26, al: 'center', after: 200 }) + G.l.map(g => p(g.head, { b: true, before: 240, keep: true }) + (g.again ? '' : g.pas.map(s => table([[lab(s) + s.text + (s.cut ? '' : '\n\n' + s.title)]], [1], false)).join('')) + g.l.map(([q, i]) => p(`${i + 1}. ${q.stem} [${q.pt}점]`, { b: true, before: 200, keep: true }) + (q.box ? table([['〈보기〉\n' + q.box]], [1], false) : '') + (q.mc ? q.opts.map((v, j) => p(`${NUM[j]} ${v.t}`, { ind: 320, hang: 320 })).join('') : p('\n\n\n'))).join('')).join('') });
  if (o.includes('정답과 해설')) secs.push({ body: p(title + ' 정답과 해설', { b: true, sz: 26, after: 200 }) + e.items.map((q, i) => p(`${i + 1}. 정답 ${answer(q)} (${q.pt}점)`, { b: true, before: 160, keep: true }) + (q.why ? p(q.why) : '') + (q.model ? p('모범답안: ' + q.model) : '') + (q.rubric ? p('채점 요소: ' + q.rubric) : '') + q.opts.map((v, j) => v.why ? p(`${NUM[j]} ${v.why}`, { ind: 320, hang: 320 }) : '').join('')).join('') });
  if (o.includes('이원목적분류표')) secs.push({ body: p(title + ' 이원목적분류표', { b: true, sz: 26, after: 200 }) + table([['번호', '평가 내용', '성취기준', '국어 능력', '난이도', '정답', '배점'], ...e.items.map((q, i) => [i + 1, q.goal, q.std, q.ab.join(', '), q.lv, answer(q), q.pt]), ['합계', '', '', '', '', '', e.items.reduce((a, q) => a + q.pt, 0)]], [600, 2900, 1500, 2000, 800, 900, 700]) });
  save(title + '.docx', () => Docx.build(secs)).then(() => bad && toast(`확인이 필요한 문항 ${bad}개가 그대로 들어 있습니다.`));
}
// 지문마다 한 번씩 부탁해 그 지문의 문항을 모두 더 어렵게 다시 쓴다
function harderAll(e) {
  work('exam', '더 어려운 문항으로 다시 쓰고 있습니다.', async (o, tell) => {
    const std = standards((S.d.classes.get(e.cid) || cur()).sub), N = Host.copy() ? 4 : 2, steps = groups(e).l.flatMap(g => { const l = g.l.map(z => z[0]).filter(q => q.stem); return Array.from({ length: Math.ceil(l.length / N) }, (_, i) => ({ g, l: l.slice(i * N, (i + 1) * N) })); }), done = [];
    for (const [i, z] of steps.entries()) {
      const step = steps.length > 1 ? `${steps.length}번 중 ${i + 1}번째` : ''; tell(`${step ? step + ' · ' : ''}문항 ${z.l.length}개를 다시 쓰고 있습니다.`);
      const l = await AI.harder(z.l, z.g.k === '*' ? e.pas : z.g.pas, std, S.prof.gold || '', { ...o, modelTier: 'complex', step, con: await concepts(conPick(cur(), S.ui.ex), qText(z.l)) }); if (!S.d.exams.get(e.id)) return;
      change(e, all => all.map(q => { const n = l.find(v => v.id === q.id); return n ? { ...q, ...n, ok: '', soft: '', warn: n.warn || '난도를 높여 다시 쓴 문항입니다. 정답이 하나뿐인지 다시 확인해 주세요.' } : q; })); done.push(...l.map(q => q.id));
    }
    if (!done.length) throw new Error('쓸 수 있는 문항이 오지 않았습니다. 다시 눌러 주세요.');
    if (!Host.copy()) await check(e.id, done, o, tell);
  });
}
// 갈래마다 자주 묻는 국어 능력. 눌러서 '이번에 묻고 싶은 것'에 넣는다
const ASKS = { '화법·작문': ['말하기 방식', '질문과 답변의 전략', '자료 활용', '고쳐쓰기'], '문학': ['표현과 효과', '화자·인물의 태도', '서술 방식', '작품 비교'], '독서': ['전개 방식', '개념의 관계', '사례에 적용', '관점 비판'] };
function Want({ x }) {
  const l = (x.ask || '').split(',').map(v => v.trim()).filter(Boolean);
  return html`<${F} l="이번에 묻고 싶은 것 (비워도 됩니다)" id="xa"><${In} id="xa" v=${x.ask || ''} set=${v => sub('ex', { ask: v.slice(0, 500) })} placeholder="예: 면접관의 질문 방식"/><span class="mut">비워 두면 AI가 지문의 갈래에 맞게 정합니다. 직접 쓰거나 아래에서 눌러 넣을 수 있습니다.</span><//>
  ${Object.entries(ASKS).map(([k, a]) => html`<div class="row" role="group" aria-label=${k + '에서 묻고 싶은 것'}><span class="mut">${k}</span>${a.map(t => html`<${Chip} on=${l.includes(t)} pick=${() => sub('ex', { ask: flip(l, t).join(', ') })}>${t}<//>`)}</div>`)}`;
}
// 기준 문항: 난도의 기준이 되는 선생님 문항. 붙여 넣거나 파일에서 가져온다. 파일은 브라우저 안에서만 읽는다
const GMAX = 8000;
const goldPut = t => { const g = (S.prof.gold || '').trim(); prof({ gold: (g ? g + '\n\n' : '') + t }); };
const goldRoom = () => GMAX - (S.prof.gold || '').trim().length - 2;
function readGold(files) {
  if (!files.length) return;
  work('gold', '파일을 읽고 있습니다.', async (o, tell) => {
    const got = []; for (const f of files) got.push({ name: f.name.replace(/\.[^.]+$/, ''), t: await Files.read(f, { tell }) });
    if (o.signal.aborted) return;
    const all = got.map(g => g.t).join('\n\n');
    if (all.length <= goldRoom()) { goldPut(all); ui({ gold: null }); return toast('파일의 글을 기준 문항에 넣었습니다. 정답과 정답률을 확인해 주세요.'); }
    // 한도를 넘으면 자르지 않고 필요한 지문과 문항만 고르게 한다
    const l = got.flatMap(g => Sets.find(g.t).filter(s => s.qs.length).map(s => ({ title: s.title || `${g.name} ${s.a}~${s.b}번`, text: s.text, qs: s.qs.map(q => ({ ...q, on: true, note: '' })), put: '' })));
    if (!l.length) throw new Error(`파일의 글이 ${all.length.toLocaleString()}자라서 남은 ${Math.max(0, goldRoom()).toLocaleString()}자에 다 들어가지 않고, 지문별로 나누지도 못했습니다. 필요한 지문과 문항만 복사해 붙여 넣어 주세요.`);
    ui({ gold: l });
  });
}
function Gold() {
  const g = S.prof.gold || '', l = S.ui.gold, room = goldRoom(), set = (i, p) => ui({ gold: S.ui.gold.map((s, j) => j === i ? { ...s, ...p } : s) }), setQ = (i, k, p) => set(i, { qs: S.ui.gold[i].qs.map((q, j) => j === k ? { ...q, ...p } : q) });
  const block = s => `[지문]\n${s.text}\n\n` + s.qs.filter(q => q.on).map(q => `${q.n}. ${q.t}${q.note.trim() ? `\n(${q.note.trim()})` : ''}`).join('\n\n');
  const add = i => { const t = block(S.ui.gold[i]); if (t.length > goldRoom()) return toast('남은 글자 수를 넘습니다. 문항을 줄이거나 아래 칸에서 필요 없는 글을 지워 주세요.'); goldPut(t); set(i, { put: t }); };
  const drop = i => { const t = S.ui.gold[i].put, now = S.prof.gold || ''; if (now.includes(t)) prof({ gold: now.replace(t, () => '').replace(/\n{3,}/g, '\n\n').trim() }); else toast('넣은 뒤에 고친 글이라 그대로 두었습니다. 아래 칸에서 직접 지워 주세요.'); set(i, { put: '' }); };
  return html`<details><summary>기준 문항 (${g ? '등록함' : '등록하면 이 난도에 맞춥니다'})</summary><div class="col" style="margin-top:8px">
  <${F} l="파일에서 가져오기" id="gf"><input id="gf" type="file" multiple disabled=${S.busy.gold} accept=".pdf,.hwp,.hwpx,.docx,.txt" onChange=${e => { readGold([...e.target.files]); e.target.value = ''; }}/><span class="mut">PDF, 한글(HWP, HWPX), 워드(DOCX), TXT. 파일은 이 브라우저 안에서만 읽습니다. 다만 아래 칸에 들어간 글은 문항을 만들 때 AI에게 보내는 요청문에 들어갑니다.</span><//><${Busy} k="gold"/>
  ${l ? html`<div class="col" id="gsets"><h3>파일이 길어 지문별로 나누었습니다</h3><p class="mut">기준으로 삼을 지문만 넣어 주세요. 정답과 정답률을 적으면 함께 들어갑니다. 남은 글자 수는 ${Math.max(0, room).toLocaleString()}자입니다.</p><div class="list">${l.map((s, i) => { const n = block(s).length, over = n > room, on = s.qs.some(q => q.on); return html`<div class="col s" key=${i}><div class="row sb"><strong>${s.title}</strong>${s.put ? html`<div class="row"><strong>넣었습니다</strong><button class="link" aria-label=${s.title + ' 빼기'} onClick=${() => drop(i)}>빼기</button></div>` : html`<button class="b p" aria-label=${s.title + ' 넣기'} disabled=${over || !on} onClick=${() => add(i)}>넣기</button>`}</div><p class="mut">${s.text.replace(/\s+/g, ' ').slice(0, 70)}…</p>${s.put ? null : html`<p class=${over ? 'err' : 'mut'}>${n.toLocaleString()}자${over ? ' · 남은 글자 수를 넘습니다. 뺄 문항의 번호를 눌러 주세요.' : ''}</p>${s.qs.map((q, k) => html`<div class="row" key=${k}><${Chip} on=${q.on} pick=${() => setQ(i, k, { on: !q.on })}>${q.n}번<//><div style="flex:1 1 180px"><${In} v=${q.note} disabled=${!q.on} aria-label=${`${s.title} ${q.n}번 정답과 정답률`} set=${v => setQ(i, k, { note: v.slice(0, 200) })} placeholder="예: 정답 ③, 정답률 35%"/></div></div>`)}`}</div>`; })}</div><div><button class="b" onClick=${() => ui({ gold: null })}>고르기 마침</button></div></div>` : null}
  <${F} l="직접 내신 문항" id="xg"><${In} id="xg" rows="8" v=${g} set=${v => { if (v.length > GMAX) toast(`${GMAX.toLocaleString()}자를 넘는 뒷부분은 넣지 못했습니다.`); prof({ gold: v.slice(0, GMAX) }); }} placeholder="원하는 난도의 문항을 지문, 〈보기〉, 선지, 정답까지 붙여 넣어 주세요. ‘정답률 35%’처럼 결과도 적으면 더 좋습니다."/><span class="mut">${g.length.toLocaleString()}자 / ${GMAX.toLocaleString()}자. 학교 이름이나 학생 정보가 있으면 지워 주세요. 문항을 만들거나 난도를 높일 때마다 함께 보냅니다. 문항 내용은 옮기지 않고 난도와 묻는 방식만 본받게 합니다.</span><//></div></details>`;
}
// 교재에서 고른 문항으로 국어 용어와 문항 형식을 익히게 한다. 지문은 빼고, 고른 문항만 저장한다
const FMAX = 5000;
function readForm(files) {
  if (!files.length) return;
  work('form', '파일을 읽고 있습니다.', async (o, tell) => {
    const got = []; for (const f of files) for (const t of Terms.pull(await Files.read(f, { tell }))) if (!got.includes(t)) got.push(t);
    if (o.signal.aborted) return;
    if (!got.length) throw new Error('전개 방식, 서술상 특징, 표현상 특징, 말하기 방식을 묻는 5지선다를 찾지 못했습니다. 해설지가 아니라 문제가 실린 파일인지 확인해 주세요.');
    ui({ form: got }); toast(`문항 ${got.length}개를 찾았습니다. 본보기로 쓸 문항을 골라 주세요.`);
  });
}
function Form() {
  const on = S.prof.form || [], L = [...on, ...(S.ui.form || []).filter(t => !on.includes(t))], size = l => l.reduce((n, t) => n + t.length + 2, 0);
  const pick = t => { const l = on.includes(t) ? on.filter(v => v !== t) : [...on, t]; if (l.length > on.length && size(l) > FMAX) return toast(`본보기는 모두 ${FMAX.toLocaleString()}자까지 넣을 수 있습니다. 다른 문항을 먼저 빼 주세요.`); ui({ form: L }); prof({ form: l }); };
  return html`<${F} l="교재에서 용어와 형식 본받기" id="ff"><input id="ff" type="file" multiple disabled=${S.busy.form} accept=".pdf,.hwp,.hwpx,.docx,.txt" onChange=${e => { readForm([...e.target.files]); e.target.value = ''; }}/><span class="mut">수능완성, 수능특강, 모의고사 파일을 넣으면 전개 방식, 서술·표현상 특징, 말하기 방식을 묻는 문항만 지문 없이 찾아 줍니다. 파일은 이 브라우저 안에서만 읽고, 고른 문항만 요청문에 들어갑니다.</span><//><${Busy} k="form"/>
  ${L.length ? html`<div class="col" id="forms"><p><strong>본보기로 고른 문항 ${on.length}개</strong> <span class="mut">${size(on).toLocaleString()}자 / ${FMAX.toLocaleString()}자. 이번에 낼 갈래의 문항을 3~5개 고르면 알맞습니다.</span></p><div class="list">${L.map(t => html`<div class="col s" key=${t}><div class="row sb"><strong style="flex:1 1 220px">${t.split('\n')[0]}</strong><button class=${on.includes(t) ? 'b' : 'b p'} onClick=${() => pick(t)}>${on.includes(t) ? '빼기' : '본보기로 쓰기'}</button></div><details><summary>선지 보기</summary><p class="pre mut" style="margin-top:8px">${t.split('\n').slice(1).join('\n')}</p></details></div>`)}</div></div>` : null}`;
}
const KIND = { '발문 바꾸기': '표현, 전개, 말하기 방식 등을 묻는 5지선다', '〈보기〉 추가': '〈보기〉에 비추어 해석하는 5지선다', 'ㄱ~ㅁ 고르기': '맞는 진술의 묶음을 고르는 5지선다', '서술형 전환': '조건에 맞추어 쓰는 서술형', '지문 엮기': '고른 지문 전체를 견주는 5지선다', '어휘·문법': '낱말의 뜻이나 문법을 묻는 5지선다' };
function Exam() {
  const c = cur(); if (!c) return html`<${Head} t="지필평가 만들기" p="지문과 진도에 맞춰 문항을 만들고 고칩니다."/><${NeedClass}/>`;
  const x = S.ui.ex, e = exam(), lib = list('library').filter(l => l.use !== '출제 완료' || x.pas?.includes(l.id)), pk = picked().map(l => l.id), T = S.ui.view === '교사용', all = list('exams').filter(v => v.cid === c.id && !v.held), P = picked(), J = jobs(P, x), n = J.reduce((a, j) => a + j.want.length, 0), M = swapMode(P), glued = P.filter(Sets.has), setN = (t, v) => sub('ex', { n: { ...x.n, [t]: v } }), gl = e ? groups(e).l : [], gk = S.ui.grp === 'all' || gl.some(g => g.k === S.ui.grp) ? S.ui.grp : gl[0]?.k;
  return html`<${Head} t="지필평가 만들기" p=${`${c.grade}학년 ${c.sub} · ${c.sem}학기 ${c.exam} · 시험 범위 ${range(c).filter(p => done(c, p)).length}개`}/>
  <details class="box" open=${!e || S.ui.more} onToggle=${v => { S.ui.more = v.target.open; }}><summary><strong>${e ? '문항 더 만들기' : '무엇으로 만들까요?'}</strong></summary><div class="col l" style="margin-top:16px">
  <${G} l="지문">${lib.length ? html`<div class="row">${lib.map(l => html`<${Chip} on=${pk.includes(l.id)} pick=${() => sub('ex', { pas: flip(pk, l.id) })}>${l.title}<//>`)}</div>` : html`<p>자료함에 지문이 없습니다. <button class="link" onClick=${() => go('library')}>지문 넣으러 가기</button></p>`}<//>
  ${glued.map(l => html`<div class="warn" key=${l.id}><p><strong>‘${l.title}’에 지문과 문항이 한데 섞여 있습니다.</strong> 나누어 넣어야 다른 지문의 문항과 섞이지 않습니다.</p><div><button class="b" onClick=${() => { openSets(l.text, l.title, l.kind, l.id); go('library'); }}>지문별로 나누기</button></div></div>`)}
  ${P.length > 1 && M === '새로 만들기' ? html`<${G} l="지문을 내는 방법"><div class="row">${[[false, '지문마다 따로'], [true, '한 묶음으로 엮기']].map(([v, t]) => html`<${Chip} on=${x.tie === v} pick=${() => sub('ex', { tie: v })}>${t}<//>`)}</div><p class="mut">한 묶음으로 엮으면 수능처럼 (가), (나)를 함께 보여 주고 견주어 읽는 문항을 냅니다.</p><//>` : null}
  ${HARDT() && P.some(p => p.text.length < 500) && !(x.tie && P.length > 1) && M === '새로 만들기' ? html`<p class="mut">짧은 작품을 단독으로 낼 때는 ‘〈보기〉 추가’를 쓰면 갈래나 문학사 개념을 적용하는 문항이 되어 변별이 잘됩니다. 두 편 이상 고르면 한 묶음으로 엮을 수도 있습니다.</p>` : null}
  <${G} l="만드는 방식"><div class="row">${['기존 문항 바꾸기', '새로 만들기'].map(m => html`<${Chip} on=${M === m} pick=${() => sub('ex', { mode: m })}>${m}<//>`)}</div><//>
  <${G} l="시험 수준"><${Chips} all=${['수능·모의평가 수준', '학교 시험 기본']} val=${x.tier} set=${v => sub('ex', { tier: v })}/><p class="mut">${HARDT() ? '여러 곳을 이어 추론해야 풀리고, 오답도 그럴듯하게 만듭니다. ‘섞어서’는 중과 상을 번갈아 냅니다.' : '수업 내용을 이해했는지 확인하는 수준으로 만듭니다.'}</p><//>
  ${M === '기존 문항 바꾸기' ? html`<${G} l=${`바꿀 문항 (모두 ${n}개)`}><p class="mut">문항마다 딸린 지문 안에서만 새 문항으로 바꿉니다.</p>${P.map(l => l.qs?.length ? html`<div class="col s" key=${l.id}><span>${l.title}</span><div class="row">${l.qs.map(q => html`<${Chip} on=${!(x.skip[l.id] || []).includes(q.n)} pick=${() => sub('ex', { skip: { ...x.skip, [l.id]: flip(x.skip[l.id] || [], q.n) } })}>${q.n}번<//>`)}</div></div>` : html`<p class="mut" key=${l.id}>‘${l.title}’에는 딸린 문항이 없습니다. ‘새로 만들기’에서 만들 수 있습니다.</p>`)}<//>` : html`<${G} l=${`${x.tie && P.length > 1 ? '이 묶음에' : '지문 하나에'} 만들 문항 (모두 ${n}개)`}><p class="mut">필요한 유형만 + 를 눌러 개수를 정해 주세요.</p><div class="types">${Object.keys(x.n).map(t => html`<div class=${'type' + (x.n[t] ? ' on' : '')} role="group" aria-label=${t} key=${t}><div><strong>${t}</strong><span class="mut">${KIND[t]}</span></div><${Step} v=${x.n[t]} l=${t} set=${v => setN(t, v)}/></div>`)}</div>${n ? html`<div><button class="b" onClick=${() => sub('ex', { n: Object.fromEntries(Object.keys(x.n).map(t => [t, 0])) })}>모두 0개로</button></div>` : null}<//>
  <${G} l="난이도"><${Chips} all=${['섞어서', '하', '중', '상']} val=${x.lv} set=${v => sub('ex', { lv: v })}/><//>`}
  ${M === '새로 만들기' ? html`<${Want} x=${x}/>` : null}
  ${M === '새로 만들기' && x.n['〈보기〉 추가'] && lib.some(l => !pk.includes(l.id)) ? html`<${F} l="〈보기〉에 넣을 작품이나 글" id="xr"><select id="xr" value=${pk.includes(x.ref) ? '' : x.ref} onChange=${v => sub('ex', { ref: v.target.value })}><option value="">AI가 〈보기〉를 씀</option>${lib.filter(l => !pk.includes(l.id) && l.text.length < 3000).map(l => html`<option value=${l.id}>${l.title}</option>`)}</select><span class="mut">자료함의 작품을 고르면 원문 그대로 〈보기〉에 넣고, 지문과 견주는 문항을 만듭니다.</span><//>` : null}
  <${ConPick} c=${c} x=${x}/>
  ${HARDT() ? html`<${Gold}/>` : null}
  <details><summary>국어 용어와 문항 형식 (용어 ${Object.values(Terms.SETS).reduce((n, v) => n + v.split(', ').length, 0)}개${S.prof.termAdd?.trim() ? ', 직접 더한 용어 있음' : ''}${S.prof.form?.length ? `, 교재 본보기 ${S.prof.form.length}개` : ''})</summary><div class="col" style="margin-top:8px"><p class="mut">선지를 쓸 때 ‘소리를 통해’가 아니라 ‘청각적 심상’처럼 용어로 쓰게 합니다. 교과서와 다른 용어는 아래에서 맞춰 주세요. ‘내 문항 다듬기’에도 함께 쓰입니다.</p><${F} l="수업에서 쓰는 용어 더하기" id="ta"><${In} id="ta" rows="2" v=${S.prof.termAdd || ''} set=${v => prof({ termAdd: v.slice(0, 2000) })} placeholder="쉼표로 구분. 예: 시각적 이미지, 낯설게 하기"/><//><${F} l="가르치지 않아 뺄 용어" id="td"><${In} id="td" rows="2" v=${S.prof.termDrop || ''} set=${v => prof({ termDrop: v.slice(0, 2000) })} placeholder="쉼표로 구분. 예: 활유, 돈호법"/><//><${Form}/>${Object.entries(Terms.SETS).map(([k, v]) => html`<p key=${k}><strong>${k}</strong> <span class="mut">${v}</span></p>`)}</div></details>
  <details><summary>성취기준 직접 고르기 (${x.std.length ? x.std.length + '개 고름' : '고르지 않으면 지문에 맞게 정합니다'})</summary><div class="list" style="margin-top:8px">${standards(c.sub).map(s => html`<button aria-pressed=${x.std.includes(s.c)} onClick=${() => sub('ex', { std: flip(x.std, s.c) })}><span><strong>[${s.c}]</strong> ${s.t}</span></button>`)}</div></details>
  <div class="row"><button class="b p" disabled=${S.busy.exam} onClick=${() => makeExam(!e)}>${e ? '이 시험지에 더하기' : '문항 만들기'}</button>${e ? html`<button class="b" disabled=${S.busy.exam} onClick=${() => makeExam(true)}>새 시험지로 만들기</button>` : null}</div></div></details>
  <${Busy} k="exam"/>
  ${e ? html`<div class="row sb"><div class="row" style="flex:1 1 320px">${all.length > 1 ? html`<select aria-label="시험지 고르기" style="width:auto;max-width:100%" value=${e.id} onChange=${v => ui({ eid: v.target.value, open: '', grp: '' })}>${all.map(v => html`<option value=${v.id}>${examLabel(v)}</option>`)}</select>` : null}<div style="flex:1 1 180px"><${In} v=${e.name} aria-label="시험지 이름" set=${v => edit('exams', e.id, { name: v })}/></div></div><div class="row"><strong>${e.items.length}문항 · ${e.items.reduce((a, q) => a + q.pt, 0)}점</strong><button class="b" disabled=${!S.undo[e.id]?.length} onClick=${() => { const h = S.undo[e.id], v = h.pop(); h.tag = ''; edit('exams', e.id, v); }}>되돌리기</button></div></div>
  <div class="row sb"><${Chips} all=${['교사용', '학생용']} val=${S.ui.view} set=${v => ui({ view: v, open: '' })}/><span class="mut">${e.items.filter(problem).length ? `확인이 필요한 문항 ${e.items.filter(problem).length}개` : ''}</span></div>
  ${gl.length > 1 ? html`<div class="row" role="group" aria-label="볼 지문">${gl.map(g => html`<${Chip} on=${gk === g.k} pick=${() => ui({ grp: g.k, open: '' })}>${g.l[0][1] + 1}${g.l.length > 1 ? '~' + (g.l[g.l.length - 1][1] + 1) : ''}번 ${g.k === '*' ? '엮은 문항' : g.pas[0].title}<//>`)}<${Chip} on=${gk === 'all'} pick=${() => ui({ grp: 'all' })}>모두 펼치기<//></div>` : null}
  ${gl.filter(g => gl.length < 2 || gk === 'all' || gk === g.k).map(g => html`<section class="col" key=${g.k}><div class="row sb">${g.head ? html`<h2>${g.head}</h2>` : null}${T && g.l.length ? html`<button class="b" disabled=${S.busy.exam} onClick=${() => keepItems(e, g.l.map(z => z[0].id))}>이 지문의 문항 모두 보관함으로</button>` : null}</div><div class="exam"><div class="pas" tabindex="0" aria-label="지문">${g.pas.map(s => html`<div style="margin-bottom:22px">${groups(e).many ? `(${AI.LET[e.pas.indexOf(s)]})\n` : ''}${s.text}${s.cut && !T ? null : html`<div style="text-align:right">${s.title}</div>`}</div>`)}</div><div>${g.l.map(([q, i]) => html`<${Q} key=${q.id} e=${e} q=${q} i=${i} T=${T}/>`)}${T ? html`<div class="q"><div><button class="b" onClick=${() => change(e, l => order(e.pas, [...l, { id: AI.uid(), pid: g.k === '*' ? '' : g.k, type: '직접 추가', goal: '', std: '', ab: [], lv: '중', pt: 4, stem: '', box: '', mc: true, opts: Array.from({ length: 5 }, () => ({ id: AI.uid(), t: '', why: '' })), ans: '', why: '', model: '', rubric: '', warn: '', ok: '' }]))}>빈 문항 추가</button></div></div>` : null}</div></div></section>`)}
  ${T ? html`<div><button class="b" disabled=${S.busy.exam || !e.items.length} onClick=${() => work('exam', '다시 풀어 보고 있습니다.', (o, tell) => check(e.id, e.items.map(q => q.id), o, tell))}>모든 정답 다시 풀어 보기</button> <button class="b" disabled=${S.busy.exam || !e.items.some(q => q.stem)} onClick=${() => checkTerms(e, c)}>국어 용어 검토</button> <button class="b" disabled=${S.busy.exam || !e.items.some(q => q.stem)} onClick=${() => harderAll(e)}>모든 문항 난도 높이기</button></div>` : null}
  ${T && e.items.length ? html`<details><summary><strong>이원목적분류표</strong></summary><div class="scroll"><table style="min-width:720px"><thead><tr>${['번호', '평가 내용', '성취기준', '국어 능력', '난이도', '정답', '배점'].map(h => html`<th>${h}</th>`)}</tr></thead><tbody>${e.items.map((q, i) => html`<tr key=${q.id}><td>${i + 1}</td><td><${In} v=${q.goal} aria-label=${i + 1 + '번 평가 내용'} set=${v => change(e, l => l.map(z => z.id === q.id ? { ...z, goal: v } : z), 'g' + q.id)}/></td><td><select aria-label=${i + 1 + '번 성취기준'} value=${q.std} onChange=${v => { const s = v.target.value; change(e, l => l.map(z => z.id === q.id ? { ...z, std: s } : z)); }}><option value="">고르기</option>${standards(c.sub).map(s => html`<option value=${s.c}>${s.c}</option>`)}</select></td><td>${q.ab.join(', ')}</td><td>${q.lv}</td><td>${answer(q)}</td><td>${q.pt}</td></tr>`)}</tbody></table></div></details>
  <section class="box col"><h2>내보내기</h2><${Chips} all=${['시험지', '정답과 해설', '이원목적분류표']} val=${S.ui.outs} set=${v => ui({ outs: v })}/><div class="row"><button class="b p" onClick=${() => exportExam(e)}>워드 파일로 내려받기</button><button class="b" disabled=${S.busy.exam} onClick=${() => holdDoc('exams', e.id, true)}>시험지째 보관함으로</button><button class="b" onClick=${() => { del('exams', e.id, e.name + ' 시험지를'); ui({ eid: '' }); }}>이 시험지 지우기</button></div><p class="mut">워드 파일(DOCX)은 한글에서 열어 HWP로 저장할 수 있습니다.</p></section>` : null}` : null}`;
}
function Q({ e, q, i, T }) {
  const set = (p, tag, soft) => change(e, l => l.map(z => z.id === q.id ? { ...z, ...(typeof p === 'function' ? p(z) : p), ...(soft ? {} : { ok: '', soft: '', tmok: false }) } : z), tag), bad = problem(q), AGAIN = '직접 고친 문항입니다. 정답이 하나뿐인지 다시 확인해 주세요.', es = S.ui.stem === q.id;
  if (!T) return html`<article class="q"><h3>${i + 1}. ${q.stem} [${q.pt}점]</h3>${q.box ? html`<div class="card pre"><span style="text-align:center">〈보기〉</span>${q.box}</div>` : null}${q.opts.map((o, j) => html`<div class="o"><span>${NUM[j]}</span><span>${o.t}</span></div>`)}</article>`;
  const swap = (j, d) => set(z => { const o = [...z.opts], n = j + d; if (n < 0 || n >= o.length) return {}; [o[j], o[n]] = [o[n], o[j]]; return { opts: o }; }, '', true);
  return html`<article class="q"><p class="mut">${q.type}${q.std ? ` · [${q.std}]` : ''}${q.ab.length ? ' · ' + q.ab.join(', ') : ''} · 난이도 ${q.lv}</p>
  ${es ? html`<${F} l="발문" id=${'st' + q.id}><${In} id=${'st' + q.id} rows="2" v=${q.stem} set=${v => set({ stem: v, warn: AGAIN }, 's' + q.id)}/><//><div><button class="b p" disabled=${S.busy['st' + q.id] || !q.stem.trim()} onClick=${() => work('st' + q.id, '자연스러운 발문을 찾고 있습니다.', async z => { const l = await AI.stem(q, scopeOf(e, q), z); if (!l.length) throw new Error('제안이 오지 않았습니다. 다시 눌러 주세요.'); ui({ sug: { id: q.id, l } }); })}>발문 제안 받기</button></div><${Busy} k=${'st' + q.id}/>${S.ui.sug?.id === q.id ? html`<div class="col s">${S.ui.sug.l.map(v => html`<button class="card" onClick=${() => { set({ stem: v.t, warn: AGAIN }); ui({ sug: null }); }}><strong>${v.t}</strong><span class="mut">${v.why}</span></button>`)}</div>` : null}<${F} l="〈보기〉 (비우면 없앰)" id=${'bx' + q.id}><${In} id=${'bx' + q.id} rows="4" v=${q.box} set=${v => set({ box: v, warn: AGAIN }, 'b' + q.id)}/><//>${q.mc ? html`<${F} l="정답 해설" id=${'wy' + q.id}><${In} id=${'wy' + q.id} rows="2" v=${q.why} set=${v => set({ why: v }, 'w' + q.id, true)}/><//>` : html`<${F} l="모범답안" id=${'md' + q.id}><${In} id=${'md' + q.id} rows="3" v=${q.model} set=${v => set({ model: v }, 'm' + q.id)}/><//><${F} l="채점 요소" id=${'rb' + q.id}><${In} id=${'rb' + q.id} rows="3" v=${q.rubric} set=${v => set({ rubric: v }, 'r' + q.id)}/><//>`}` : html`<h3>${i + 1}. ${q.stem || '(발문을 적어 주세요)'} [${q.pt}점]</h3>${q.box ? html`<div class="card pre"><span style="text-align:center">〈보기〉</span>${q.box}</div>` : null}`}
  ${q.opts.map((o, j) => { const open = S.ui.open === o.id, right = o.id === q.ans, k = 'op' + o.id, sg = S.ui.sug?.id === o.id ? S.ui.sug.l : null; const setO = (p, tag) => set(z => ({ warn: AGAIN, opts: z.opts.map(v => v.id === o.id ? { ...v, ...p } : v) }), tag);
    return html`<div key=${o.id} class=${'o' + (open ? ' open' : '') + (right ? ' ans' : '')}><span>${NUM[j]}</span><span>${o.t || '(빈 선지)'}</span><button class="link" onClick=${() => ui({ open: open ? '' : o.id })}>${open ? '닫기' : right ? '정답 · 고치기' : '고치기'}</button>${open ? html`<div class="col" style="grid-column:1/-1;font-weight:400;padding-bottom:12px"><${In} rows="2" aria-label=${`${i + 1}번 선지 ${NUM[j]}`} v=${o.t} set=${v => setO({ t: v, why: '', lure: '' }, 'o' + o.id)}/>${o.why ? html`<p class="mut">${right ? '정답인 까닭' : '오답인 까닭'}: ${o.why}</p>` : null}${o.lure ? html`<p class="mut">헷갈릴 만한 점: ${o.lure}</p>` : null}
      <div class="row"><button class="b" onClick=${() => swap(j, -1)}>위로</button><button class="b" onClick=${() => swap(j, 1)}>아래로</button><button class="b" disabled=${right} onClick=${() => set({ ans: o.id, why: '', warn: '정답을 바꿨습니다. 발문과 다른 선지가 새 정답에 맞는지 확인하고 해설을 써 주세요.' })}>정답으로 지정</button><button class="b p" disabled=${S.busy[k]} onClick=${() => work(k, '바꿀 표현을 찾고 있습니다.', async z => { const l = await AI.option(q, o, scopeOf(e, q), { ...z, con: await concepts(conPick(cur(), S.ui.ex), qText([q])) }); ui({ sug: { id: o.id, l } }); })}>AI 제안 받기</button></div><${Busy} k=${k}/>
      ${sg ? sg.map(v => html`<button class="card" onClick=${() => { setO({ t: v.t, why: v.why }); ui({ sug: null }); }}><span class="mut">${v.k}</span><strong>${v.t}</strong><span class="mut">${v.why}</span></button>`) : null}</div>` : null}</div>`; })}
  <${TermFix} q=${q} set=${set}/>
  ${bad ? html`<div class="warn"><p><strong>확인 필요</strong> ${bad}</p>${bad === q.warn ? html`<div><button class="b" onClick=${() => set({ warn: '' }, '', true)}>확인했습니다</button></div>` : null}</div>` : null}
  <p class="mut pre">${q.mc ? `정답 ${answer(q)}${q.why ? ' · ' + q.why : ''}` : `모범답안: ${q.model}\n채점 요소: ${q.rubric}`}${q.ok ? '\n정답을 가리고 다시 풀어도 같은 결과가 나왔습니다.' : ''}</p>${q.path ? html`<details><summary>풀이 근거</summary><p class="pre mut">${q.path}</p></details>` : null}${Terms.plain(q.opts.map(o => o.t)) ? html`<p class="mut"><strong>용어로 바꿀 수 있는 표현</strong> ${Terms.plain(q.opts.map(o => o.t))}</p>` : null}${q.soft || (HARDT() && AI.cite(q)) ? html`<p class="mut"><strong>쉬울 수 있음</strong> ${q.soft || AI.cite(q)} 아래 ‘난도 높이기’로 다시 쓸 수 있습니다.</p>` : null}
  <div class="row"><button class="b" onClick=${() => ui({ stem: es ? '' : q.id })}>${es ? '고치기 마침' : '발문·해설 고치기'}</button>${q.mc ? html`<button class="b" onClick=${() => set(z => { const o = [...z.opts]; for (let a = o.length - 1; a > 0; a--) { const b = Math.floor(Math.random() * (a + 1)); [o[a], o[b]] = [o[b], o[a]]; } return { opts: o }; }, '', true)}>선지 순서 섞기</button>` : null}<${Step} v=${q.pt} min=${1} max=${30} u="점" l="배점" set=${v => set({ pt: v }, 'p' + q.id, true)}/><button class="b" onClick=${() => change(e, l => l.filter(z => z.id !== q.id))}>문항 빼기</button><button class="b" disabled=${S.busy.exam || S.busy['hd' + q.id]} onClick=${() => keepItems(e, [q.id])}>보관함으로</button>${q.stem ? html`<button class="b" disabled=${S.busy['hd' + q.id]} onClick=${() => work('hd' + q.id, '더 어려운 문항으로 다시 쓰고 있습니다.', async (o, tell) => { const [n] = await AI.harder([q], scopeOf(e, q), standards((S.d.classes.get(e.cid) || cur()).sub), S.prof.gold || '', { ...o, modelTier: 'complex', con: await concepts(conPick(cur(), S.ui.ex), qText([q])) }); if (!n) throw new Error('쓸 수 있는 문항이 오지 않았습니다. 다시 눌러 주세요.'); if (!S.d.exams.get(e.id)?.items.some(z => z.id === q.id)) return; set({ ...n, warn: n.warn || AGAIN.replace('직접 고친', '난도를 높여 다시 쓴') }); if (!Host.copy()) await check(e.id, [q.id], o, tell); })}>난도 높이기</button>` : null}</div><${Busy} k=${'hd' + q.id}/></article>`;
}

// ---------- 8 수행평가
const ACT = ['비평문', '창작', '토론', '매체 제작', '발표', '탐구 보고서'], FOC = ['비판적 사고', '창의성', '의사소통', '자기 성찰', '협업'], DOCN = ['평가 계획서', '학생 안내문', '활동지', '채점 기준표', '수준별 예시 답안', '자기·동료 평가지', '피드백 문구'];
const FORM = { act: [], focus: [], want: '', std: [], pas: [], n: 3, mode: '개인', gen: '사용 안 함' };
const perfArgs = async (c, f) => [c, f, pickedStd(c, f.std), f.pas.map(id => S.d.library.get(id)).filter(Boolean), points(c), await refs(['평가 지침'], ['수행평가', '수행', '채점', '기준', '과제', '생성형', '결시'])];
function Perf() {
  const c = cur(); if (!c) return html`<${Head} t="수행평가 만들기" p="원하는 성격, 교육과정, 수업 자료에 맞춰 과제를 설계합니다."/><${NeedClass}/>`;
  const all = list('perfs').filter(p => p.cid === c.id && !p.held), w = S.ui.pid === 'new' ? null : S.d.perfs.get(S.ui.pid) || all[all.length - 1], f = { ...FORM, ...(S.ui.pf || w?.form) }, setF = p => ui({ pf: { ...f, ...p } }), plan = w?.plans.find(p => p.id === w.sel), D = plan?.detail;
  const suggest = () => work('perf', '조건에 맞는 과제안을 찾고 있습니다.', async o => { const plans = await AI.plans(await perfArgs(c, f), o); if (!plans.length) throw new Error('과제안이 만들어지지 않았습니다. 다시 눌러 주세요.'); const v = put('perfs', { cid: c.id, form: f, plans, sel: '' }); ui({ pid: v.id, pf: null }); });
  const upd = p => edit('perfs', w.id, z => ({ plans: z.plans.map(q => q.id === z.sel ? { ...q, ...(typeof p === 'function' ? p(q) : p) } : q) })), updD = p => upd(q => ({ detail: { ...q.detail, ...p } }));
  const design = p => { edit('perfs', w.id, { sel: p.id }); if (!p.detail) work('perf', `‘${p.name}’ 과제를 자세히 설계하고 있습니다.`, async o => { const detail = await AI.detail(await perfArgs(c, w.form), p, abil(), { ...o, modelTier: 'complex' }); if (!detail.rubric.length) throw new Error('설계가 끝까지 만들어지지 않았습니다. 다시 눌러 주세요.'); edit('perfs', w.id, z => ({ plans: z.plans.map(q => q.id === p.id ? { ...q, detail } : q) })); }); };
  const sum = D?.rubric.reduce((a, r) => a + r.pt, 0);
  return html`<${Head} t="어떤 기준으로 수행평가를 만들까요?" p="하나만 골라도 되고, 여러 기준을 함께 써도 됩니다."/>
  ${all.length ? html`<div class="row"><select aria-label="저장한 수행평가" style="width:auto;max-width:100%" value=${w?.id || 'new'} onChange=${e => ui({ pid: e.target.value, pf: null })}><option value="new">새로 만들기</option>${all.map(p => html`<option value=${p.id}>${(p.plans.find(z => z.id === p.sel) || p.plans[0]).name} (${stamp(p.at)})</option>`)}</select></div>` : null}
  <div class="three" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))"><section class="card col"><h2>원하는 성격</h2><${G} l="활동 유형"><${Chips} all=${ACT} val=${f.act} set=${v => setF({ act: v })}/><//><${G} l="평가 초점"><${Chips} all=${FOC} val=${f.focus} set=${v => setF({ focus: v })}/><//><${F} l="바라는 점" id="pw"><${In} id="pw" rows="2" v=${f.want} set=${v => setF({ want: v })} placeholder="예: 소극적인 학생도 참여할 수 있게"/><//></section>
  <section class="card col"><h2>2022 개정 교육과정</h2><p class="mut">고르지 않으면 과제에 맞는 성취기준을 정합니다.</p><div class="list" style="max-height:380px;overflow:auto">${standards(c.sub).map(s => html`<button aria-pressed=${f.std.includes(s.c)} onClick=${() => setF({ std: flip(f.std, s.c) })}><strong class="mut">[${s.c}]</strong><span>${s.t}</span></button>`)}</div></section>
  <section class="card col"><h2>교과서와 수업 자료</h2>${S.d.library.size ? html`<div class="row">${list('library').map(l => html`<${Chip} on=${f.pas.includes(l.id)} pick=${() => setF({ pas: flip(f.pas, l.id) })}>${l.title}<//>`)}</div>` : html`<p class="mut">자료함에 넣은 자료를 여기서 고를 수 있습니다.</p>`}</section></div>
  <section class="box row" style="gap:24px;align-items:flex-start"><${G} l="차시"><${Chips} all=${['1차시', '2차시', '3차시', '4차시', '5차시']} val=${f.n + '차시'} set=${v => setF({ n: +v[0] })}/><//><${G} l="운영 방식"><${Chips} all=${['개인', '모둠']} val=${f.mode} set=${v => setF({ mode: v })}/><//><${G} l="생성형 AI"><${Chips} all=${['사용 안 함', '자료 조사만', '허용하고 기록']} val=${f.gen} set=${v => setF({ gen: v })}/><//></section>
  <div><button class="b p" disabled=${S.busy.perf} onClick=${suggest}>${w ? '이 조건으로 새 과제안 받기' : '과제안 받기'}</button></div><${Busy} k="perf"/>
  ${w ? html`<section class="col"><h2>과제안 ${w.plans.length}개</h2><div class="three">${w.plans.map(p => html`<button class="card" aria-pressed=${p.id === w.sel} disabled=${S.busy.perf} onClick=${() => design(p)}><span class="mut">${p.kind}</span><strong>${p.name}</strong><span>${p.desc}</span><span class="mut">${[p.fit, ...p.stds].join(' · ')}</span></button>`)}</div>${!plan ? html`<p class="mut">하나를 누르면 차시별 활동과 채점 기준을 만듭니다.</p>` : null}</section>` : null}
  ${D ? html`<section class="col l"><h2>${plan.name}</h2><${G} l="연결된 성취기준">${plan.stds.map(s => html`<p><strong>[${s}]</strong> ${standards(c.sub).find(z => z.c === s)?.t || ''}</p>`)}<//>
  <${G} l="차시별 운영">${D.sessions.map((s, k) => html`<div class="col s"><${In} v=${s.t} aria-label=${k + 1 + '차시 제목'} set=${v => updD({ sessions: D.sessions.map((z, a) => a === k ? { ...z, t: v } : z) })}/><${In} rows="2" v=${s.d} aria-label=${k + 1 + '차시 활동'} set=${v => updD({ sessions: D.sessions.map((z, a) => a === k ? { ...z, d: v } : z) })}/></div>`)}<//>
  <${G} l=${`채점 기준표 (합계 ${sum}점${sum === 100 ? '' : ', 100점이 아닙니다'})`}><div class="scroll"><table class="stack"><thead><tr>${['평가 요소', '배점', '상', '중', '하', ''].map(h => html`<th>${h}</th>`)}</tr></thead><tbody>${D.rubric.map((r, k) => { const up = p => updD({ rubric: D.rubric.map((z, a) => a === k ? { ...z, ...p } : z) }); return html`<tr>${[['e', '평가 요소'], ['pt', '배점'], ['hi', '상'], ['mid', '중'], ['lo', '하']].map(([q, l]) => html`<td data-l=${l}>${q === 'pt' ? html`<${In} v=${r.pt} inputmode="numeric" aria-label=${r.e + ' 배점'} style="min-width:64px" set=${v => up({ pt: parseInt(v, 10) || 0 })}/>` : html`<${In} rows="3" v=${r[q]} aria-label=${r.e + ' ' + l} style="min-width:150px" set=${v => up({ [q]: v })}/>`}</td>`)}<td><button class="link" onClick=${() => updD({ rubric: D.rubric.filter((_, a) => a !== k) })}>빼기</button></td></tr>`; })}</tbody></table></div><div><button class="b" onClick=${() => updD({ rubric: [...D.rubric, { e: '', pt: 0, hi: '', mid: '', lo: '' }] })}>평가 요소 추가</button></div><//>
  <${G} l=${`세특에 참고할 국어 능력 ${D.cues.length}가지`}><p class="mut">○○에는 학생마다 다르게 관찰한 내용을 넣습니다. 세특 문장은 선생님이 직접 씁니다.</p><div class="three">${D.cues.map(q => html`<div class="card"><span><strong>${q.a}</strong> <span class="mut">${q.n ? q.n + '차시' : ''}</span></span><span>${q.s}</span><span class="mut">확인할 것: ${q.c}</span></div>`)}</div><div><button class="b" onClick=${() => { newNote(w.id + '|' + plan.id); go('notes'); }}>이 과제로 세특 쓰기</button></div><//>
  <div class="box col"><h2>함께 만들 자료</h2><${Chips} all=${DOCN} val=${S.ui.docn} set=${v => ui({ docn: v })}/><div class="row"><button class="b p" disabled=${S.busy.docs || !S.ui.docn.length} onClick=${() => work('docs', '자료를 쓰고 있습니다. 1~2분 걸릴 수 있습니다.', async o => { const l = await AI.docs(await perfArgs(c, w.form), plan, D, S.ui.docn, o); const id = plan.id; edit('perfs', w.id, z => ({ plans: z.plans.map(q => q.id === id ? { ...q, docs: [...(q.docs || []).filter(d => !l.some(v => v.name === d.name)), ...l] } : q) })); })}>고른 자료 만들기</button>${plan.docs?.length ? html`<button class="b" onClick=${() => save(plan.name + '.docx', () => Docx.build(plan.docs.map(d => ({ body: Docx.plain(d.name, d.text) }))))}>워드 파일로 내려받기</button>` : null}</div><${Busy} k="docs"/>
  ${(plan.docs || []).map((d, k) => html`<details key=${d.name}><summary><strong>${d.name}</strong></summary><div style="margin-top:8px"><${In} rows="14" v=${d.text} aria-label=${d.name} set=${v => upd(q => ({ docs: q.docs.map((z, a) => a === k ? { ...z, text: v } : z) }))}/></div></details>`)}</div>
  <div class="row"><button class="b" disabled=${S.busy.docs || S.busy.perf} onClick=${() => holdDoc('perfs', w.id, true)}>보관함으로</button><button class="b" onClick=${() => { del('perfs', w.id, plan.name + ' 수행평가를'); ui({ pid: '', pf: null }); }}>이 수행평가 지우기</button></div></section>` : null}`;
}

// ---------- 9 세특
const newNote = link => { const c = cur(), v = put('notes', { cid: c?.id || '', who: '', link: link || '', draft: '', limit: 500, opt: ['맞춤법과 띄어쓰기', '명사형으로 끝맺기'], marks: [], out: null }); ui({ nid: v.id }); };
const bytes = t => [...t].reduce((a, ch) => a + (ch === '\n' ? 2 : ch.charCodeAt(0) < 128 ? 1 : 3), 0);
function Notes() {
  const c = cur(), L = list('notes').filter(n => !c || n.cid === c.id), n = S.d.notes.get(S.ui.nid) || L[L.length - 1], set = p => edit('notes', n.id, p);
  const top = html`<${Head} t="세특 다듬기" p="초안은 선생님이 쓰고, AI는 문장만 다듬습니다."/>`;
  if (!n) return html`${top}<div class="box col"><p>학생을 관찰한 내용을 먼저 적으면 맞춤법과 문장 끝, 흐름을 다듬어 드립니다. 초안에 없는 내용은 덧붙이지 않도록 합니다.</p><div><button class="b p" onClick=${() => newNote('')}>첫 초안 쓰기</button></div></div>`;
  const perfs = list('perfs').flatMap(p => p.plans.filter(q => q.detail).map(q => ({ id: p.id + '|' + q.id, q }))), cues = perfs.find(p => p.id === n.link)?.q.detail.cues || [], over = n.limit && n.draft.length > n.limit;
  const run = () => { if (!n.draft.trim()) return toast('초안을 먼저 써 주세요.'); const id = n.id, draft = n.draft; work('note', '문장을 다듬고 있습니다.', async o => { const r = await AI.polish(draft, [...n.opt, ...(n.limit ? [`공백 포함 ${n.limit}자를 넘지 않기`] : [])], await refs(['학생부 기재요령'], ['세부능력', '특기사항', '입력하지', '기재할 수 없', '유의', '명사형', '금지'], 4000), o); if (!r.text) throw new Error('다듬은 글이 오지 않았습니다. 다시 눌러 주세요.'); edit('notes', id, { out: { ...r, from: draft, extra: AI.added(draft, r.text) } }); }); };
  const O = n.out;
  return html`${top}<div class="exam rev"><section class="col"><div class="row sb"><h2>초안 ${L.length}개</h2><button class="b" onClick=${() => newNote(n.link)}>새 초안</button></div><div class="list" style="max-height:480px;overflow:auto">${[...L].reverse().map(v => html`<button key=${v.id} aria-pressed=${v.id === n.id} onClick=${() => ui({ nid: v.id })}><strong>${v.who || '표시 없음'}</strong><span class="mut">${v.draft.slice(0, 36) || '아직 쓰지 않음'}</span></button>`)}</div></section>
  <section class="col l"><div class="three"><${F} l="학생 표시" id="nw"><${In} id="nw" v=${n.who} set=${v => set({ who: v })} placeholder="예: 3반 12번"/><span class="mut">이름은 적지 않는 것이 안전합니다.</span><//><${F} l="바탕이 된 수행평가" id="nl"><select id="nl" value=${n.link} onChange=${e => set({ link: e.target.value, marks: [] })}><option value="">고르지 않음</option>${perfs.map(p => html`<option value=${p.id}>${p.q.name}</option>`)}</select><//></div>
  ${cues.length ? html`<${G} l="관찰한 능력을 표시해 두세요"><div class="three">${cues.map((q, k) => html`<button class="card" aria-pressed=${n.marks.includes(k)} onClick=${() => set({ marks: flip(n.marks, k) })}><strong>${q.a}</strong><span class="mut">${q.s}</span></button>`)}</div><//>` : null}
  <${F} l="초안" id="nd"><${In} id="nd" rows="8" v=${n.draft} set=${v => set({ draft: v })} placeholder="학생을 관찰한 내용을 적어 주세요."/><span class="mut">${n.draft.length}자 · ${bytes(n.draft)}바이트(한글 3바이트 기준)${over ? ` · ${n.limit}자를 넘었습니다.` : ''}${n.marks.length ? ' · 담기로 한 능력: ' + n.marks.map(k => cues[k]?.a).filter(Boolean).join(', ') : ''}</span><//>
  <div class="row" style="gap:20px;align-items:flex-start"><${G} l="다듬을 것"><${Chips} all=${['맞춤법과 띄어쓰기', '명사형으로 끝맺기', '문장 흐름 자연스럽게', '겹치는 말 줄이기']} val=${n.opt} set=${v => set({ opt: v })}/><//><${F} l="글자 수 제한" id="nm"><${In} id="nm" v=${n.limit || ''} inputmode="numeric" style="width:110px" set=${v => set({ limit: parseInt(v, 10) || 0 })}/><//></div>
  <div class="row"><button class="b p" disabled=${S.busy.note || !n.opt.length} onClick=${run}>AI로 다듬기</button><button class="b" onClick=${() => navigator.clipboard.writeText(n.draft).then(() => toast('초안을 복사했습니다.'), () => toast('복사하지 못했습니다. 글을 직접 선택해 주세요.'))}>초안 복사</button><button class="link" onClick=${() => { del('notes', n.id, '초안을'); ui({ nid: '' }); }}>이 초안 지우기</button></div><${Busy} k="note"/>
  ${O ? html`<div class="box col"><h2>다듬은 글</h2>${O.from !== n.draft ? html`<p class="mut">다듬은 뒤에 초안이 바뀌었습니다. 바꾸면 그 뒤에 고친 내용은 사라집니다.</p>` : null}<p class="pre">${O.text}</p><p class="mut">${O.text.length}자 · ${bytes(O.text)}바이트</p>${O.extra.length ? html`<div class="warn"><p><strong>초안에 없던 표현</strong> ${O.extra.join(', ')}</p><p class="mut">사실과 맞는지 확인해 주세요.</p></div>` : null}${O.changes.length ? html`<div><h3>고친 곳</h3><ul>${O.changes.map(v => html`<li>${v}</li>`)}</ul></div>` : null}${O.ask.length ? html`<div><h3>확인할 점</h3><ul>${O.ask.map(v => html`<li>${v}</li>`)}</ul></div>` : null}
  <div class="row"><button class="b p" onClick=${() => { const old = n.draft; set({ draft: O.text, out: null }); toast('다듬은 글로 바꿨습니다.', () => edit('notes', n.id, { draft: old, out: O })); }}>다듬은 글로 바꾸기</button><button class="b" onClick=${() => set({ out: null })}>내 초안 유지</button></div></div>` : null}</section></div>`;
}

// ---------- 10 설정·백업
const act = async (k, fn, okText) => { S.busy[k + '!'] = ''; S.busy[k] = { msg: '처리하고 있습니다.' }; draw(); try { await fn(); if (okText) toast(okText); } catch (e) { S.busy[k + '!'] = AI.why(e); } finally { delete S.busy[k]; draw(); } };
const Note = ({ k }) => S.busy[k] ? html`<p role="status">${S.busy[k].msg}</p>` : S.busy[k + '!'] ? html`<p class="err" role="alert">${S.busy[k + '!']}</p>` : null;
const val = id => document.getElementById(id)?.value || '';
const zero = (...ids) => ids.forEach(i => { const e = document.getElementById(i); if (e) e.value = ''; });
const settle = async () => { for (let i = 0; i < 60 && (dirty.size || flying.size); i++) { if (!flying.size) await flush(); else await new Promise(r => setTimeout(r, 50)); if (S.err) throw new Error(S.err); } };
async function lockNow() { try { await settle(); } catch { return draw(); } location.reload(); }
function Settings() {
  const g = Host.cfg(), key = g.mode === 'key', mins = S.prof.idle ?? 30;
  const link = () => act('key', async () => { const k = val('ak').trim(); if (!k) throw new Error('API 키를 넣어 주세요.'); const l = await Host.models(k); if (!l.length) throw new Error('이 키로 쓸 수 있는 모델이 없습니다.'); await Host.setCfg({ mode: 'key', key: k, models: l, model: (l.find(m => /opus/i.test(m.id)) || l[0]).id }); zero('ak'); }, 'AI를 연결했습니다.');
  const pw = () => act('pw', async () => { const a = val('p0'), b = val('p1'); if (b.length < 8) throw new Error('새 비밀번호는 8자 이상으로 정해 주세요.'); if (b !== val('p2')) throw new Error('새 비밀번호 확인이 일치하지 않습니다.'); await Host.change(a, b); zero('p0', 'p1', 'p2'); }, '비밀번호를 바꿨습니다.');
  const back = () => act('bk', async () => { await settle(); const d = new Date(), z = n => String(n).padStart(2, '0'); await dl.save({ filename: `국어평가준비 백업 ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.json`, data: await Host.backup() }); S.last = Date.now(); await Host.setMeta('backup', S.last); }, '백업 파일을 내려받았습니다.');
  const rest = () => act('rs', async () => { const f = document.getElementById('rf').files[0]; if (!f) throw new Error('백업 파일을 골라 주세요.'); if (!val('rp')) throw new Error('백업을 만들 때 쓴 비밀번호를 넣어 주세요.'); if (!confirm('지금 이 브라우저에 있는 자료를 지우고 백업 파일의 자료로 바꿉니다. 계속할까요?')) return; clearTimeout(timer); await settle(); await Host.restore(f, val('rp')); location.reload(); });
  return html`<${Head} t="설정과 백업" p="자료는 이 브라우저 안에만 암호화되어 저장됩니다."/>
  <section class="col"><h2>AI를 쓰는 방식</h2><div class="row"><${Chip} on=${!key} pick=${() => Host.setCfg({ mode: 'copy' }).then(draw)}>복사해서 붙여넣기<//><${Chip} on=${key} pick=${() => g.key ? Host.setCfg({ mode: 'key' }).then(draw) : document.getElementById('ak')?.focus()}>API 키로 바로 연결<//></div>
  <p class="mut">${key ? '단추를 누르면 답이 바로 앱에 들어옵니다. 사용한 만큼 키 주인에게 요금이 청구됩니다.' : '앱이 만든 요청문을 Claude, ChatGPT, Gemini 같은 AI 채팅에 붙여 넣고, 받은 답을 앱에 붙여 넣습니다. 추가 비용이 없습니다.'}</p>
  <div class="box col"><h3>API 키 연결 (선택)</h3>${g.key ? html`<p>연결된 키: ····${g.key.slice(-4)}</p><${F} l="사용할 모델" id="am"><select id="am" value=${g.model} onChange=${e => Host.setCfg({ model: e.target.value }).then(draw)}>${g.models.map(m => html`<option value=${m.id}>${m.name}</option>`)}</select><//><div><button class="b" onClick=${() => Host.setCfg({ mode: 'copy', key: '', model: '', models: [] }).then(() => { toast('키를 지웠습니다.'); draw(); })}>키 지우기</button></div>` : html`<${F} l="Anthropic API 키" id="ak"><input id="ak" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-…"/><span class="mut">claude.ai 구독과는 별도로 <a href="https://platform.claude.com/" target="_blank" rel="noreferrer">Anthropic 콘솔</a>에서 결제를 등록하고 만듭니다. 키는 암호화해 저장하고 백업 파일에는 넣지 않습니다.</span><//><div><button class="b" disabled=${S.busy.key} onClick=${link}>확인하고 연결</button></div>`}<${Note} k="key"/></div></section>
  <section class="col"><h2>백업</h2><p>브라우저 기록을 지우면 자료도 사라집니다. 노트북을 옮길 때도 이 파일을 씁니다.</p><p class="mut">마지막 백업: ${S.last ? stamp(S.last) : '없음'}</p><div><button class="b p" disabled=${S.busy.bk} onClick=${back}>백업 파일 내려받기</button></div><${Note} k="bk"/>
  <div class="box col"><h3>백업 파일에서 불러오기</h3><p class="mut">지금 이 브라우저에 있는 자료를 백업 파일의 자료로 바꿉니다.</p><${F} l="백업 파일" id="rf"><input id="rf" type="file" accept=".json"/><//><${F} l="백업을 만들 때 쓴 비밀번호" id="rp"><input id="rp" type="password" autocomplete="off"/><//><div><button class="b" disabled=${S.busy.rs} onClick=${rest}>불러오기</button></div><${Note} k="rs"/></div></section>
  <section class="col"><h2>잠금</h2><${G} l="쓰지 않을 때 자동으로 잠그기"><div class="row">${[[10, '10분'], [30, '30분'], [60, '1시간'], [0, '잠그지 않음']].map(([n, t]) => html`<${Chip} on=${mins === n} pick=${() => prof({ idle: n })}>${t}<//>`)}</div><//>
  <div class="box col"><h3>비밀번호 바꾸기</h3><${F} l="지금 비밀번호" id="p0"><input id="p0" type="password" autocomplete="current-password"/><//><${F} l="새 비밀번호" id="p1"><input id="p1" type="password" autocomplete="new-password"/><//><${F} l="새 비밀번호 확인" id="p2"><input id="p2" type="password" autocomplete="new-password"/><//><div><button class="b" disabled=${S.busy.pw} onClick=${pw}>바꾸기</button></div><${Note} k="pw"/></div></section>`;
}
let seen = Date.now(); for (const e of ['pointerdown', 'keydown', 'wheel', 'focus']) addEventListener(e, () => { if (Date.now() - seen < limit()) seen = Date.now(); }, { passive: true, capture: true });
const limit = () => ((S.prof.idle ?? 30) || 1e9) * 60000;
const idle = () => { if (!S.ready) return; if (S.ask || Object.values(S.busy).some(v => v?.ctl)) { seen = Date.now(); return; } if (Date.now() - seen >= limit()) lockNow(); };
setInterval(idle, 15000); document.addEventListener('visibilitychange', () => { if (!document.hidden) idle(); });

function Lock() {
  const first = S.lock === 'setup';
  const run = e => { e.preventDefault(); act('lk', async () => { const p = val('pw'); if (first && p.length < 8) throw new Error('비밀번호는 8자 이상으로 정해 주세요.'); if (first && p !== val('pw2')) throw new Error('비밀번호 확인이 일치하지 않습니다.'); await (first ? Host.setup(p) : Host.unlock(p)); seen = Date.now(); await enter(); }); };
  return html`<form class="gate col" onSubmit=${run}><h1>국어 평가 준비</h1><p>${first ? '처음 여셨습니다. 자료를 잠글 비밀번호를 정해 주세요.' : '비밀번호를 넣으면 저장된 자료가 열립니다.'}</p>
  <${F} l="비밀번호" id="pw"><input id="pw" type="password" autofocus autocomplete=${first ? 'new-password' : 'current-password'}/><//>${first ? html`<${F} l="비밀번호 확인" id="pw2"><input id="pw2" type="password" autocomplete="new-password"/><//>` : null}
  <button class="b p" disabled=${S.busy.lk}>${first ? '시작하기' : '열기'}</button><${Note} k="lk"/>
  <p class="mut">${first ? '자료는 이 브라우저 안에만 암호화되어 저장됩니다. 비밀번호를 잊으면 되찾을 수 없으니 따로 적어 두세요. 다른 노트북의 백업은 들어간 뒤 ‘설정·백업’에서 불러옵니다.' : '자료는 이 브라우저 안에만 있습니다.'}</p>
  ${first ? null : html`<div><button type="button" class="link" onClick=${() => { if (confirm('저장된 자료를 모두 지우고 처음부터 시작합니다. 되돌릴 수 없습니다. 계속할까요?')) Host.wipe(); }}>비밀번호를 잊었습니다</button></div>`}</form>`;
}

// ---------- AI 채팅에 붙여 넣고 답을 받아 오는 창
let askN = 0;
Host.onAsk(a => { S.ask = a && { ...a, n: ++askN, err: '', copied: false }; draw(); });
function Ask() {
  const a = S.ask, give = t => { const e = a.give(t); if (e) { a.err = e; draw(); } };
  const copy = () => navigator.clipboard.writeText(a.prompt).then(() => { a.copied = true; draw(); }, () => { a.err = '자동으로 복사하지 못했습니다. ‘요청문 보기’를 열어 직접 복사해 주세요.'; draw(); });
  return html`<dialog class="ask" aria-labelledby="askh" ref=${e => { if (e && !e.open) e.showModal(); }} onCancel=${e => { e.preventDefault(); a.stop(); }}><div class="col l"><div class="row sb"><h2 id="askh">${a.kind}${a.step ? html`<span class="mut" style="display:block;font-weight:400">${a.step}</span>` : null}</h2><button class="b" onClick=${a.stop}>그만두기</button></div>
  <section class="col"><h3>1. 요청문을 복사해 AI 채팅에 붙여 넣으세요</h3>${a.kind === '정답 다시 풀기' ? html`<p><strong>반드시 새 대화를 열어 주세요.</strong> 문항을 만든 대화에 이어서 넣으면 AI가 이미 정답을 알고 있습니다.</p>` : null}${a.secret ? html`<p><strong>시험 전 문항이니 Claude의 시크릿 채팅(Incognito)을 권합니다.</strong> 새 대화 화면에서 켤 수 있고, 모델 학습에 쓰이지 않습니다. 보낸 글이 AI 회사 서버를 거치는 것은 같습니다.</p>` : null}${a.images ? html`<p><strong>고르신 사진 ${a.images}장도 채팅에 함께 올려 주세요.</strong></p>` : null}${a.web ? html`<p>채팅에서 웹 검색을 켜야 정확합니다.</p>` : null}
  <div class="row"><button class="b p" onClick=${copy}>${a.copied ? '다시 복사' : '요청문 복사'}</button>${[['Claude', 'https://claude.ai/new'], ['ChatGPT', 'https://chatgpt.com/'], ['Gemini', 'https://gemini.google.com/app']].map(([n, u]) => html`<a class="b" href=${u} target="_blank" rel="noreferrer">${n} 열기</a>`)}</div>${a.copied ? html`<p role="status" class="mut">복사했습니다(${a.prompt.length.toLocaleString()}자). 채팅에 붙여 넣고 보내세요.</p>` : null}
  <details><summary>요청문 보기</summary><textarea readonly rows="8" aria-label="요청문" onFocus=${e => e.target.select()}>${a.prompt}</textarea></details></section>
  <section class="col"><h3><label for="ans">2. 받은 답을 복사해 여기에 붙여 넣으세요</label></h3><textarea id="ans" rows="7" onPaste=${e => setTimeout(() => give(e.target.value))}></textarea>${a.err ? html`<p class="err" role="alert">${a.err}</p>` : null}<div><button class="b p" onClick=${() => give(val('ans'))}>답 넣기</button></div></section></div></dialog>`;
}

const VIEW = { setup: Setup, sources: Sources, concepts: Concepts, standards: Standards, progress: Progress, search: Search, library: Library, mine: Mine, exam: Exam, perf: Perf, keep: Keep, notes: Notes, settings: Settings };
function App() {
  if (S.lock) return html`<${Lock}/>`;
  if (!S.ready || !STD) return html`<p class="boot" role="status">${S.err || '저장된 자료를 불러오는 중입니다.'}</p>`;
  const c = cur(), V = VIEW[S.ui.tab], all = list('classes');
  return html`<div id="root"><aside><strong>국어 평가 준비</strong>${all.length ? html`<select aria-label="지금 볼 수업" value=${c.id} onChange=${e => { prof({ cid: e.target.value }); ui({ eid: '', pid: '', pf: null, nid: '', std: {}, ex: { ...S.ui.ex, std: [] } }); }}>${all.map(k => html`<option value=${k.id}>${k.grade}학년 ${k.sub} ${k.sem}-${k.exam.slice(0, 2)}</option>`)}</select>` : null}
  <nav aria-label="메뉴">${TABS.map(t => html`<button key=${t[0]} aria-current=${S.ui.tab === t[0] ? 'page' : null} onClick=${() => go(t[0])}>${t[1]}</button>`)}</nav><span class="save" role="status">${S.save}</span>${list('library').length && Date.now() - S.last > 14 * 864e5 ? html`<button class="link nag" onClick=${() => go('settings')}>${S.last ? '백업한 지 2주가 지났습니다' : '아직 백업하지 않았습니다'}</button>` : null}<button class="b lock" onClick=${lockNow}>잠그기</button></aside>
  <main>${S.err ? html`<div class="err row sb" role="alert"><span>${S.err}</span><button class="b" onClick=${() => { S.err = ''; flush(); }}>다시 저장</button></div>` : null}<${V} key=${S.ui.tab}/></main></div>
  ${S.ask ? html`<${Ask} key=${S.ask.n}/>` : null}
  ${S.toast ? html`<div class="toast" role="status"><span>${S.toast.t}</span>${S.toast.undo ? html`<button class="link" onClick=${() => { const f = S.toast.undo; S.toast = null; f(); draw(); }}>되돌리기</button>` : null}</div>` : null}`;
}
boot().catch(() => { S.err = '앱을 여는 데 실패했습니다. 화면을 새로 고쳐 주세요. 시크릿 창에서는 열리지 않을 수 있습니다.'; S.lock = ''; draw(); });
