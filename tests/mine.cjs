// 실행: node tests/mine.cjs  내 문항 다듬기 화면. AI 답은 가짜이고, 지문과 문항은 시험용으로 지어낸 글이다.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const A = path.join(__dirname, '../app'), OUT = process.env.OUT || os.tmpdir(), T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], f = path.join(A, u === '/' ? 'index.html' : u); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
const RAW = `가)\n강가에 등불 하나 놓고\n나는 오래 물소리를 듣습니다\n\n(나)\n산길에 눈이 쌓이니\n돌아올 이 누구인가\n\n1. (가)와 (나)에 대한 설명으로 적절하지 않은 것은? [3.8점]\n① (가)는 경어체를 쓰고 있다.\n② (나)는 의문형으로 끝맺고 있다.\n③ (가)는 ‘강가’에서 ‘등불 둘’을 보고 있다.\n④ (나)는 언제나 봄을 노래하고 있음.\n⑤ (가)와 (나)는 모두 자연을\n배경으로 하고 있다.\n정답 ③\n\n\n2. <보기>와 (나)를 비교한 것으로 가장 적절한 것은? [4.1점]\n\n<보 기>\n\n들에 바람 부니\n나도 길을 나선다\n① 가나다라\n② 마바사아\n③ 자차카타\n④ 파하거너\n⑤ `;
const reply = { lv: '중', sum: '④가 바로 지워집니다.', ans: '정답은 ③이 맞습니다.', opts: [{ n: 1, judge: '좋음', note: '문체를 봐야 합니다.', alts: [] }, { n: 4, judge: '고치면 좋음', note: '단정하는 말이 있습니다.', alts: [{ t: '④ (나)는 겨울을 배경으로 하고 있다.', why: '계절을 확인해야 함' }] }, { n: 9, alts: [] }], stem: '', tips: [] };
(async () => {
  await new Promise(r => srv.listen(0, r)); const U = `http://localhost:${srv.address().port}/`, b = await chromium.launch(); let bad = 0; const errs = [], outside = [];
  const ok = (n, v) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n); };
  const c = await b.newContext({ viewport: { width: 1200, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }); await c.route(u => !u.href.startsWith(U) && /^http/.test(u.href), r => { outside.push(r.request().url()); return r.abort(); });
  const p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); await p.goto(U);
  const B = n => p.getByRole('button', { name: n, exact: true }).first(), txt = () => p.innerText('main');
  const ask = async () => { await B('조언 받기').click(); await p.locator('dialog.ask').waitFor(); return p.locator('dialog.ask textarea[readonly]').inputValue(); };
  const give = async () => { await p.fill('#ans', JSON.stringify(reply)); await B('답 넣기').click(); await p.locator('dialog.ask').waitFor({ state: 'detached' }); };
  try {
    await p.fill('#pw', 'password-1'); await p.fill('#pw2', 'password-1'); await B('시작하기').click(); await p.locator('nav button', { hasText: '내 문항 다듬기' }).click();
    await p.fill('#mt', RAW); await B('문항 읽기').click(); await p.locator('article.q').nth(1).waitFor();
    const v = s => p.locator(`[aria-label="${s}"]`).inputValue(), box = await p.locator('textarea[id^=mb]').nth(1).inputValue();
    ok('문항 2개', await p.locator('article.q').count() === 2); ok('지문 나눔', (await p.locator('[aria-label="지문"]').inputValue()).endsWith('돌아올 이 누구인가')); ok('줄 끊긴 선지 이음, 정답 줄 뺌', await v('1번 선지 ⑤') === '(가)와 (나)는 모두 자연을 배경으로 하고 있다.'); ok('정답 읽음', await p.locator('article.q').first().getByText('③ 정답').count() === 1); ok('보기 나눔', box === '들에 바람 부니\n나도 길을 나선다'); ok('둘째 문항 발문', (await p.locator('textarea[id^=ms]').nth(1).inputValue()).endsWith('[4.1점]'));
    let t = await txt(); ok('없는 인용 찾음', t.includes('③ ‘등불 둘’') && !t.includes('‘강가’,')); ok('단정·끝맺음·빈 선지', t.includes('바로 지워질 수 있는 선지: ④') && t.includes('④만 끝맺는 말이') && t.includes('비어 있는 선지: ⑤'));
    let q = await ask(); ok('지문까지', q.includes('물소리') && q.includes('(정답)') && q.includes('등불 둘')); ok('다른 문항은 안 보냄', !q.includes('마바사아') && !q.includes('바람 부니')); ok('시크릿 안내', (await p.innerText('dialog.ask')).includes('시크릿')); await p.screenshot({ path: OUT + '/m_ask.png' }); await give();
    t = await txt(); ok('조언 보임', t.includes('④가 바로 지워집니다') && t.includes('정답은 ③이 맞습니다')); ok('문항은 그대로', (await v('1번 선지 ④')).includes('봄을')); await p.screenshot({ path: OUT + '/m_adv.png', fullPage: true });
    await p.locator('button.card', { hasText: '겨울을 배경으로' }).click(); await p.waitForTimeout(80); ok('눌러야 바뀜, 번호 뺌', await v('1번 선지 ④') === '(나)는 겨울을 배경으로 하고 있다.'); await B('되돌리기').click(); await p.waitForTimeout(80); ok('되돌림', (await v('1번 선지 ④')).includes('봄을'));
    await B('지문 빼고 문항만').click(); q = await ask(); ok('만들기와 같은 기준으로 다듬음', ['국어 용어 쓰는 법', '줄거리가 아니라 국어 능력', '문항 전체에서 나옵니다', '상위 개념으로 포괄', '오답 쓰는 법', '수준 예시'].every(v => q.includes(v))); ok('지문 뺌', !q.includes('물소리') && q.includes('경어체를 쓰고')); await p.keyboard.press('Escape'); await p.locator('dialog.ask').waitFor({ state: 'detached' });
    await B('고른 선지만').click(); await B('조언 받기').click(); ok('선지를 안 고르면 막음', !await p.locator('dialog.ask').count()); await B('②').click(); q = await ask(); ok('고른 선지만 보냄', q.includes('의문형으로 끝맺고') && !q.includes('경어체를 쓰고') && !q.includes('등불') && !q.includes('(정답)') && !q.includes('물소리')); await p.keyboard.press('Escape');
    await p.setViewportSize({ width: 390, height: 850 }); await p.waitForTimeout(80); ok('휴대전화 넘침 없음', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.screenshot({ path: OUT + '/m_m.png' });
    await p.waitForTimeout(1000); await p.reload(); await p.fill('#pw', 'password-1'); await B('열기').click(); await p.locator('article.q').first().waitFor(); ok('다시 열어도 남음', (await v('1번 선지 ①')).includes('경어체'));
    await B('이 묶음 지우기').click(); await p.locator('#mt').waitFor(); ok('지우기', true);
    if (process.env.MINE) { const r = await p.evaluate(t => Draft.read(t).map(s => ({ pas: s.text.length, qs: s.qs.map(q => ({ stem: q.stem, box: q.box, o: q.opts.map(o => o.t), chk: Draft.check(q, s.text) })) })), fs.readFileSync(process.env.MINE, 'utf8')); console.log(JSON.stringify(r, null, 1)); }
  } catch (e) { bad++; console.log('FAIL', String(e).slice(0, 500)); await p.screenshot({ path: OUT + '/m_err.png' }); }
  ok('밖으로 보낸 요청 없음', !outside.length); console.log('오류', errs.slice(0, 5), '실패', bad); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
