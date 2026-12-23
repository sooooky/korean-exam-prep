// 보관함: 보류한 문항 묶음(held)과 시험지, 수행평가를 모아 보고 다시 꺼낸다. 시험지와 수행평가는 지우지 않고 held 표시만 한다
const titles = l => l.length ? l[0].title + (l.length > 1 ? ` 외 ${l.length - 1}편` : '') : '지문 없음';
const examLabel = e => `${e.name} · ${titles(e.pas)} · ${e.items.length}문항`;
const examName = c => { const base = `${c.sem}학기 ${c.exam}`, used = new Set(list('exams').map(e => e.name)); let n = 1, v = base; while (used.has(v)) v = `${base} (${++n})`; return v; };
const linked = l => l.some(q => !q.pid);
// 문항이 남지 않은 지문은 시험지에서 함께 뺀다. 여러 지문을 엮은 문항이 있으면 지문을 그대로 둔다
const trim = (pas, items) => linked(items) ? pas : pas.filter(p => items.some(q => q.pid === p.id));
function keepItems(e, ids) {
  const now = S.d.exams.get(e.id), mv = now.items.filter(q => ids.includes(q.id)); if (!mv.length) return;
  const pas = trim(now.pas, mv), h = put('held', { cid: now.cid, title: titles(pas), memo: '', pas, items: mv });
  change(now, l => l.filter(q => !ids.includes(q.id)), '', l => trim(now.pas, l));
  toast(`문항 ${mv.length}개를 보관함으로 옮겼습니다.`, () => { S.d.held.delete(h.id); mark('held/' + h.id, null); const v = S.d.exams.get(e.id); if (v) put('exams', { ...v, pas: now.pas, items: now.items }); });
}
function holdDoc(n, id, on) { edit(n, id, { held: on }); ui(n === 'exams' ? { eid: '', grp: '' } : { pid: 'new', pf: null }); if (on) toast('보관함으로 옮겼습니다.', () => { edit(n, id, { held: false }); ui(n === 'exams' ? { eid: id } : { pid: id }); }); }
// 고른 묶음을 시험지에 넣는다. to가 비면 새 시험지를 만든다
function takeOut(ids, to) {
  const c = cur(), H = ids.map(i => S.d.held.get(i)).filter(Boolean), t = S.d.exams.get(to); if (!c || !H.length) return;
  const parts = [...(t?.items.length ? [t] : []), ...H], key = p => p.pas.map(v => v.id).sort().join();
  if (parts.some(p => linked(p.items)) && new Set(parts.map(key)).size > 1) return toast('여러 지문을 엮은 문항은 지문이 다른 문항과 한 시험지에 넣을 수 없습니다. 따로 꺼내 주세요.');
  const pas = t?.items.length ? [...t.pas] : [], items = t ? [...t.items] : []; for (const h of H) { for (const p of h.pas) if (!pas.some(v => v.id === p.id)) pas.push(p); for (const q of h.items) if (!items.some(v => v.id === q.id)) items.push(q); }
  const sorted = order(pas, items), old = t && { pas: t.pas, items: t.items }, v = t ? put('exams', { ...t, pas, items: sorted, held: false }) : put('exams', { cid: c.id, name: examName(c), pas, items: sorted });
  if (t) S.undo[t.id] = [];
  for (const h of H) { S.d.held.delete(h.id); mark('held/' + h.id, null); }
  ui({ eid: v.id, grp: H[0].items[0]?.pid || '*', kp: { ...S.ui.kp, on: [] } }); go('exam');
  toast('보관함에서 꺼내 시험지에 넣었습니다.', () => { H.forEach(h => put('held', h)); if (old) edit('exams', v.id, old); else { S.d.exams.delete(v.id); mark('exams/' + v.id, null); ui({ eid: '' }); } });
}
function openDoc(n, v) {
  const c = S.d.classes.get(v.cid) || cur(); if (!c) return toast('먼저 수업 설정에서 수업을 만들어 주세요.');
  if (c.id !== S.prof.cid) prof({ cid: c.id }); edit(n, v.id, { held: false, cid: c.id }); ui(n === 'exams' ? { eid: v.id, grp: '' } : { pid: v.id, pf: null }); go(n === 'exams' ? 'exam' : 'perf');
}
function Keep() {
  const k = S.ui.kp, set = p => sub('kp', p), hit = (...t) => !k.q.trim() || t.join(' ').toLowerCase().includes(k.q.trim().toLowerCase()), cn = v => { const c = S.d.classes.get(v.cid); return c ? `${c.grade}학년 ${c.sub}` : ''; };
  const pn = p => (p.plans.find(z => z.id === p.sel) || p.plans[0])?.name || '수행평가', show = t => k.f === '전체' || k.f === t, rev = n => list(n).reverse();
  const H = rev('held').filter(h => hit(h.title, h.memo, ...h.items.map(q => q.stem))), E = rev('exams').filter(e => hit(e.name, ...e.pas.map(p => p.title))), P = rev('perfs').filter(p => hit(pn(p))), on = k.on.filter(i => S.d.held.has(i)), c = cur(), T = list('exams').filter(e => c && e.cid === c.id && !e.held);
  const rows = (n, L, name, info) => L.length ? html`<div class="list">${L.map(v => html`<div key=${v.id} class="col s"><div class="row sb"><div><strong>${name(v)}</strong><p class="mut">${[v.held ? '보류함' : '작업 중', cn(v), info(v), stamp(v.at)].filter(Boolean).join(' · ')}</p></div><div class="row"><button class="b" onClick=${() => openDoc(n, v)}>${v.held ? '꺼내서 열기' : '열기'}</button>${v.held ? null : html`<button class="b" onClick=${() => { edit(n, v.id, { held: true }); toast('보류했습니다.', () => edit(n, v.id, { held: false })); }}>보류하기</button>`}<button class="link" onClick=${() => del(n, v.id, name(v) + (n === 'exams' ? ' 시험지를' : ' 수행평가를'))}>지우기</button></div></div></div>`)}</div>` : html`<p class="mut">${k.q.trim() ? '찾는 것이 없습니다.' : '아직 없습니다.'}</p>`;
  return html`<${Head} t="보관함" p="만들어 두고 아직 쓰지 않을 문항, 시험지, 수행평가를 모아 둡니다."/>
  <div class="row end"><div style="flex:1 1 220px"><${F} l="찾기" id="kq"><${In} id="kq" v=${k.q} set=${v => set({ q: v })} placeholder="지문 제목, 발문, 메모"/><//></div><${Chips} all=${['전체', '문항', '시험지', '수행평가']} val=${k.f} set=${v => set({ f: v })}/></div>
  ${show('문항') ? html`<section class="col"><h2>보류한 문항 ${H.length}묶음</h2>${H.length ? html`<div class="list">${H.map(h => html`<div key=${h.id} class="col s"><div class="row sb"><div><strong>${h.title}</strong><p class="mut">${[cn(h), `${h.items.length}문항`, stamp(h.at)].filter(Boolean).join(' · ')}</p></div><div class="row"><${Chip} on=${on.includes(h.id)} pick=${() => set({ on: flip(on, h.id) })}>${on.includes(h.id) ? '고름' : '고르기'}<//><button class="b" onClick=${() => exportExam({ ...h, name: h.title })}>워드로 받기</button><button class="link" onClick=${() => del('held', h.id, h.title + ' 문항을')}>지우기</button></div></div>
    <${In} v=${h.memo} aria-label=${h.title + ' 메모'} placeholder="메모 (예: 2차 시험 후보, 3번 선지 고칠 것)" set=${v => put('held', { ...h, memo: v, at: h.at })}/>
    <details><summary>문항 보기</summary>${h.items.map((q, i) => html`<div class="col s" style="margin-top:12px" key=${q.id}><strong>${i + 1}. ${q.stem}</strong>${q.box ? html`<div class="card pre">${q.box}</div>` : null}${q.opts.map((o, j) => html`<span>${NUM[j]} ${o.t}${o.id === q.ans ? ' (정답)' : ''}</span>`)}</div>`)}</details></div>`)}</div>
    <div class="box row end"><div style="flex:1 1 240px"><${F} l=${`고른 묶음 ${on.length}개를 넣을 시험지`} id="kt"><select id="kt" value=${T.some(e => e.id === k.to) ? k.to : ''} onChange=${e => set({ to: e.target.value })}><option value="">새 시험지 만들기</option>${T.map(e => html`<option value=${e.id}>${examLabel(e)}</option>`)}</select><//></div><button class="b p" disabled=${!on.length || !c || S.busy.exam} onClick=${() => takeOut(on, T.some(e => e.id === k.to) ? k.to : '')}>꺼내서 넣기</button></div>` : html`<p class="mut">${k.q.trim() ? '찾는 것이 없습니다.' : '‘지필평가 만들기’에서 지문이나 문항마다 있는 ‘보관함으로’를 누르면 여기에 모입니다.'}</p>`}</section>` : null}
  ${show('시험지') ? html`<section class="col"><h2>시험지 ${E.length}개</h2>${rows('exams', E, e => e.name, e => `${titles(e.pas)} · ${e.items.length}문항`)}</section>` : null}
  ${show('수행평가') ? html`<section class="col"><h2>수행평가 ${P.length}개</h2>${rows('perfs', P, pn, p => `과제안 ${p.plans.length}개`)}</section>` : null}`;
}
