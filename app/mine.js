// 선생님이 직접 낸 문항을 읽고, 점검하고, 고른 범위만 AI에 물어 조언을 받는다. 읽기와 점검은 이 브라우저 안에서만 한다
const Draft = (() => {
  const C = '①②③④⑤', flat = t => t.split('\n').map(l => l.trim()).filter(Boolean).join(' ').replace(/ {2,}/g, ' ');
  const blank = () => ({ id: AI.uid(), stem: '', box: '', opts: Array.from({ length: 5 }, () => ({ id: AI.uid(), t: '' })), ans: '', adv: null, note: '' });
  // 문항 하나의 글을 발문, 〈보기〉, 선지, 정답으로 나눈다
  function one(t) {
    const q = blank(); let ans = 0;
    t = t.replace(/^[ \t]*[<\[【(]?\s*(?:정답|답)\s*[>\]】)]?\s*[:：]?\s*([①-⑤]|[1-5](?!\d))[^\n]*$/m, (_, a) => { ans = C.indexOf(a) + 1 || +a; return ''; });
    const i = t.indexOf('①'), head = i < 0 ? t : t.slice(0, i), b = /^[ \t]*[<〈＜\[]\s*보\s*기\s*[>〉＞\]][ \t]*$/m.exec(head);
    q.stem = flat(b ? head.slice(0, b.index) : head); const bt = b ? head.slice(b.index + b[0].length).trim() : ''; q.box = (bt.split('\n').filter(l => l.trim()).length > 4 ? Sets.unwrap(bt) : bt).replace(/\n\s*\n/g, '\n');
    if (!b) { const l = head.trim().split('\n'), k = l.findIndex(v => /\?\s*(?:[\[(].{1,12}[\])])?\s*$/.test(v)); if (k >= 0 && l.slice(k + 1).join('').trim()) { q.stem = flat(l.slice(0, k + 1).join('\n')); q.box = l.slice(k + 1).join('\n').trim(); } }
    if (i >= 0) { let at = i; for (let n = 0; n < 5; n++) { const e = n < 4 ? t.indexOf(C[n + 1], at + 1) : -1; if (at >= 0) q.opts[n].t = flat(t.slice(at + 1, e < 0 ? undefined : e)); if (e < 0) break; at = e; } }
    if (ans) q.ans = q.opts[ans - 1].id;
    return q;
  }
  // 앞에 지문이 있으면 떼어 내고 번호마다 문항을 나눈다
  function read(text) {
    const t = text.replace(/\r/g, ''), set = Sets.find(t).filter(s => s.qs.length);
    if (set.length) return set.map(s => ({ name: s.title || `${s.a}~${s.b}번`, text: s.text, qs: s.qs.map(q => one(q.t)) }));
    const pos = [...t.matchAll(/^[ \t]*\d{1,2}[ \t]*[.．)][ \t]*(?=\S)/gm)].filter(m => /\?|시오|[하쓰]라|않은 것|것은/.test(t.slice(m.index, m.index + 220).split('①')[0]));
    if (pos.length) return [{ name: '', text: Sets.unwrap(t.slice(0, pos[0].index)), qs: pos.map((m, i) => one(t.slice(m.index + m[0].length, pos[i + 1]?.index))) }];
    if (!t.includes('①')) return [{ name: '', text: Sets.unwrap(t), qs: [blank()] }];
    const head = t.slice(0, t.indexOf('①')).split('\n'), k = head.findIndex(l => l.includes('?'));
    return [{ name: '', text: k > 0 ? Sets.unwrap(head.slice(0, k).join('\n')) : '', qs: [one(k > 0 ? t.slice(head.slice(0, k).join('\n').length) : t)] }];
  }
  const nums = l => l.map(i => C[i]).join(', '), bare = s => s.replace(/[\s.,!?·…~‘’“”'"]/g, '');
  // AI 없이 형식만 점검한다. 내용의 옳고 그름은 판단하지 않는다
  function check(q, pas) {
    const o = q.opts.map(v => v.t.trim()), full = o.map((v, i) => v ? i : -1).filter(i => i >= 0), r = [], a = q.opts.findIndex(v => v.id === q.ans);
    if (!q.stem.trim()) r.push('발문이 비어 있습니다.');
    if (full.length < 5) r.push(`비어 있는 선지: ${nums(o.map((v, i) => v ? -1 : i).filter(i => i >= 0))}`);
    if (a < 0) r.push('정답을 아직 고르지 않았습니다.');
    const same = full.filter(i => full.some(j => j !== i && bare(o[j]) === bare(o[i]))); if (same.length) r.push(`내용이 같은 선지: ${nums(same)}`);
    if (full.length > 3) for (const i of full) { const m = full.filter(j => j !== i).reduce((s, j) => s + o[j].length, 0) / (full.length - 1), d = o[i].length; if (d > m * 1.5 || d < m * .6) r.push(`${C[i]}만 ${d > m ? '깁니다' : '짧습니다'} (${d}자, 나머지 평균 ${Math.round(m)}자).${i === a ? ' 정답이라 눈에 띌 수 있습니다.' : ''}`); }
    const strong = full.filter(i => /항상|언제나|오직|전혀|반드시|절대로|유일|완전히/.test(o[i].replace(/[‘“'"][^’”'"]*[’”'"]/g, ''))); if (strong.length) r.push(`단정하는 말이 있어 바로 지워질 수 있는 선지: ${nums(strong)}`);
    const end = full.map(i => bare(o[i]).slice(-1)), odd = full.filter((_, i) => end.filter(e => e === end[i]).length === 1); if (full.length > 3 && odd.length === 1 && !full.every(i => /^[ㄱ-ㅎ,\s]+$/.test(o[i]))) r.push(`${C[odd[0]]}만 끝맺는 말이 다릅니다.`);
    const pl = Terms.plain(o); if (pl) r.push(`용어로 바꿀 수 있는 표현: ${pl}`);
    if (/보\s*기/.test(q.stem) && !q.box.trim()) r.push('발문에 〈보기〉가 나오지만 〈보기〉가 비어 있습니다.');
    if (q.box.trim() && !/보\s*기/.test(q.stem + o.join(''))) r.push('〈보기〉가 있지만 발문과 선지에서 쓰지 않습니다.');
    if (pas.trim()) { const src = bare(pas + q.box), miss = []; full.forEach(i => { for (const m of o[i].matchAll(/[‘'“"]([^’'”"]{2,60})[’'”"]/g)) if (m[1].split(/…|\.{3}|⋯/).some(p => bare(p) && !src.includes(bare(p)))) miss.push(`${C[i]} ‘${m[1]}’`); }); if (miss.length) r.push(`지문과 〈보기〉에 그대로 나오지 않는 인용: ${miss.join(', ')}`); }
    return r;
  }
  const copyText = q => [q.stem, q.box && '<보 기>\n' + q.box, q.opts.map((o, i) => `${C[i]} ${o.t}`).join('\n')].filter(Boolean).join('\n');
  return { read, check, blank, copyText, C };
})();

const GOALS = ['문항 진단', '더 어렵게', '더 쉽게', '막힌 선지 채우기'], REACH = ['지문까지', '지문 빼고 문항만', '고른 선지만'];
function Mine() {
  const f = S.ui.mine, set = p => sub('mine', p), all = list('drafts'), d = S.d.drafts.get(f.id) || (f.id === 'new' ? null : all[all.length - 1]);
  const pasted = () => { if (!f.t.trim()) return toast('문항을 먼저 붙여 넣어 주세요.'); const l = Draft.read(f.t); let v; for (const s of l) v = put('drafts', { name: s.name || `문항 ${stamp(Date.now())}`, text: s.text, qs: s.qs }); set({ id: v.id, t: '' }); toast(`문항 ${l.reduce((n, s) => n + s.qs.length, 0)}개를 읽었습니다. 정답과 〈보기〉가 맞게 들어갔는지 확인해 주세요.`); };
  const readFile = files => work('minef', '파일을 읽고 있습니다.', async (o, tell) => { const t = await Files.read(files[0], { tell }); if (!t.trim()) throw new Error('파일에서 글을 찾지 못했습니다. 문항을 복사해 붙여 넣어 주세요.'); set({ t }); });
  return html`<${Head} t="내 문항 다듬기" p="직접 내신 문항을 점검하고, 막힌 부분만 조언을 받습니다. 문항은 선생님이 누를 때만 바뀝니다."/>
  <div class="row">${all.length ? html`<select aria-label="문항 묶음 고르기" style="width:auto;max-width:100%" value=${d?.id || 'new'} onChange=${e => set({ id: e.target.value })}><option value="new">새 문항 넣기</option>${all.map(v => html`<option value=${v.id}>${v.name}</option>`)}</select>` : null}${d ? html`<button class="b" onClick=${() => set({ id: 'new' })}>새 문항 넣기</button>` : null}</div>
  ${!d ? html`<section class="box col"><${F} l="지문과 문항" id="mt"><${In} id="mt" rows="12" v=${f.t} set=${v => set({ t: v })} placeholder=${'지문, 문항 번호, 발문, 〈보기〉, ①~⑤ 선지를 그대로 붙여 넣으세요. 지문은 없어도 됩니다.\n‘정답 ③’처럼 적으면 정답도 함께 읽습니다.'}/><//><${F} l="파일에서 가져오기" id="mf"><input id="mf" type="file" accept=".pdf,.hwp,.hwpx,.docx,.txt" disabled=${S.busy.minef} onChange=${e => { if (e.target.files.length) readFile([...e.target.files]); e.target.value = ''; }}/><//><${Busy} k="minef"/><div class="row"><button class="b p" onClick=${pasted}>문항 읽기</button><button class="b" onClick=${() => { const v = put('drafts', { name: `문항 ${stamp(Date.now())}`, text: '', qs: [Draft.blank()] }); set({ id: v.id }); }}>빈 문항에서 시작</button></div><p class="mut">여기까지는 이 브라우저 안에서만 처리하며 밖으로 보내지 않습니다.</p></section>`
  : html`<section class="col" key=${d.id}><${F} l="묶음 이름" id="mn"><${In} id="mn" v=${d.name} set=${v => edit('drafts', d.id, { name: v })}/><//><details><summary>지문 ${d.text.trim() ? `(${d.text.length.toLocaleString()}자)` : '(없음)'}</summary><div style="margin-top:8px"><${In} rows="12" aria-label="지문" v=${d.text} set=${v => edit('drafts', d.id, { text: v })}/></div></details></section>
  ${d.qs.map((q, i) => html`<${MineQ} key=${q.id} d=${d} q=${q} i=${i}/>`)}
  <div class="row"><button class="b" onClick=${() => edit('drafts', d.id, z => ({ qs: [...z.qs, Draft.blank()] }))}>빈 문항 추가</button><button class="b" onClick=${() => { del('drafts', d.id, '이 문항 묶음을'); set({ id: '' }); }}>이 묶음 지우기</button></div>`}`;
}
function MineQ({ d, q, i }) {
  const up = p => edit('drafts', d.id, z => ({ qs: z.qs.map(v => v.id === q.id ? { ...v, ...(typeof p === 'function' ? p(v) : p) } : v) })), setO = (id, t) => up(v => ({ opts: v.opts.map(o => o.id === id ? { ...o, t } : o) }));
  const f = S.ui.mine, w = { goal: GOALS[0], reach: REACH[0], pick: [], ...f.w[q.id] }, setW = p => sub('mine', { w: { ...S.ui.mine.w, [q.id]: { ...w, ...p } } }), k = 'mq' + q.id, bad = Draft.check(q, d.text), A = q.adv, C = Draft.C;
  const only = w.reach === REACH[2], gold = w.reach === REACH[0] && w.gold ? S.prof.gold || '' : '', has = d.text.trim() && w.reach === REACH[0];
  const sends = only ? ['발문', `고른 선지 ${w.pick.length}개`] : [has && '지문', '발문', q.box.trim() && '〈보기〉', '선지', q.ans && '정답', gold && '기준 문항'].filter(Boolean); if (q.note.trim()) sends.push('막힌 점');
  const ask = () => { if ((only || w.goal === GOALS[3]) && !w.pick.length && (only || q.opts.every(o => o.t.trim()))) return toast('조언받을 선지 번호를 골라 주세요.'); if (!q.stem.trim()) return toast('발문을 먼저 적어 주세요.');
    work(k, '문항을 살펴보고 있습니다.', async o => { const r = await AI.coach(q, { ...w, only, text: has ? d.text : '', gold }, { ...o, modelTier: 'complex', con: await concepts(conAreas(), [has ? d.text : '', only ? '' : qText([q]), ...(only ? w.pick.map(i => q.opts[i]?.t || '') : [])].join('\n'), q.stem) }); if (!r.sum && !r.opts.length) throw new Error('조언이 오지 않았습니다. 다시 눌러 주세요.'); up({ adv: r }); }); };
  const swap = (id, t) => { const old = q.opts.find(o => o.id === id).t; setO(id, t); toast('선지를 바꿨습니다.', () => setO(id, old)); };
  return html`<article class="q col"><div class="row sb"><h2>${i + 1}번</h2><div class="row"><button class="b" onClick=${() => navigator.clipboard.writeText(Draft.copyText(q)).then(() => toast('문항을 복사했습니다.'), () => toast('복사하지 못했습니다.'))}>문항 복사</button><button class="b" onClick=${() => { const old = d.qs; edit('drafts', d.id, { qs: d.qs.filter(v => v.id !== q.id) }); toast('문항을 뺐습니다.', () => edit('drafts', d.id, { qs: old })); }}>문항 빼기</button></div></div>
  <${F} l="발문" id=${'ms' + q.id}><${In} id=${'ms' + q.id} rows="2" v=${q.stem} set=${v => up({ stem: v })}/><//><${F} l="〈보기〉 (없으면 비워 두세요)" id=${'mb' + q.id}><${In} id=${'mb' + q.id} rows=${q.box ? 4 : 1} v=${q.box} set=${v => up({ box: v })}/><//>
  <${G} l="선지">${q.opts.map((o, j) => { const v = A?.opts.find(z => z.id === o.id); return html`<div class="col s" key=${o.id}><div class="mo"><button class="chip" aria-pressed=${q.ans === o.id} aria-label=${`${C[j]} 정답으로 지정`} onClick=${() => up({ ans: q.ans === o.id ? '' : o.id })}>${C[j]}${q.ans === o.id ? ' 정답' : ''}</button><${In} rows="2" aria-label=${`${i + 1}번 선지 ${C[j]}`} v=${o.t} set=${t => setO(o.id, t)}/></div>
    ${v ? html`<div class="col s adv">${v.note ? html`<p class="mut">${v.judge ? html`<strong>${v.judge}</strong> ` : null}${v.note}</p>` : null}${v.alts.map(a => html`<button class="card" onClick=${() => swap(o.id, a.t)}><strong>${a.t}</strong>${a.why ? html`<span class="mut">${a.why}</span>` : null}<span class="mut">누르면 이 선지로 바꿉니다</span></button>`)}</div>` : null}</div>`; })}<p class="mut">번호를 누르면 정답으로 지정합니다.</p><//>
  <div class="warn"><p><strong>형식 점검</strong> <span class="mut">AI 없이 이 브라우저에서 확인합니다.</span></p>${bad.length ? bad.map(b => html`<p>${b}</p>`) : html`<p>형식에서 걸리는 곳이 없습니다.</p>`}</div>
  <section class="box col"><h3>조언 받기</h3><${G} l="무엇을 도와드릴까요?"><${Chips} all=${GOALS} val=${w.goal} set=${v => setW({ goal: v })}/><//>
  <${F} l="막힌 점 (선택)" id=${'mk' + q.id}><${In} id=${'mk' + q.id} rows="2" v=${q.note} set=${v => up({ note: v })} placeholder="예: ④가 너무 쉽게 지워져요."/><//>
  <${G} l=${only ? '보낼 선지' : '특히 볼 선지 (선택)'}><div class="row">${q.opts.map((o, j) => html`<${Chip} on=${w.pick.includes(j)} pick=${() => setW({ pick: flip(w.pick, j).sort() })}>${C[j]}<//>`)}</div><//>
  <${G} l="AI에 보낼 범위"><${Chips} all=${REACH} val=${w.reach} set=${v => setW({ reach: v })}/><p class="mut">${only ? '유출 위험이 가장 작지만, 정답이 맞는지는 살필 수 없고 표현과 난도만 조언합니다.' : has ? '조언이 가장 정확합니다.' : '지문이 없으면 정답이 맞는지 확인하기 어렵습니다.'}</p><//>
  ${S.prof.gold && w.reach === REACH[0] ? html`<div class="row"><${Chip} on=${!!w.gold} pick=${() => setW({ gold: !w.gold })}>기준 문항도 함께 보내기<//></div>` : null}
  <p><strong>보내는 내용</strong> ${sends.join(', ')}. 학교, 반, 시험 이름은 보내지 않습니다.</p><div><button class="b p" disabled=${S.busy[k]} onClick=${ask}>조언 받기</button></div><${Busy} k=${k}/></section>
  ${A ? html`<section class="col"><h3>받은 조언${A.lv ? ` · 난도 ${A.lv} (추정)` : ''}</h3>${A.sum ? html`<p class="pre">${A.sum}</p>` : null}${A.ans ? html`<p><strong>정답 확인</strong> ${A.ans}</p>` : null}${A.stem ? html`<button class="card" onClick=${() => { const old = q.stem; up({ stem: A.stem }); toast('발문을 바꿨습니다.', () => up({ stem: old })); }}><span class="mut">발문 제안 (누르면 바꿉니다)</span><strong>${A.stem}</strong></button>` : null}${A.tips.length ? html`<ul>${A.tips.map(t => html`<li>${t}</li>`)}</ul>` : null}<p class="mut">선지별 조언은 각 선지 아래에 있습니다.</p><div><button class="b" onClick=${() => { up({ adv: null }); toast('조언을 지웠습니다.', () => up({ adv: A })); }}>조언 지우기</button></div></section>` : null}</article>`;
}
