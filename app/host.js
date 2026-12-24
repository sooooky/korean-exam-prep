// 이 PC 안의 암호화 저장, 비밀번호 잠금, 백업, AI 연결(복사해서 붙여넣기 또는 API 키)
const Host = (() => {
  const DB = 'korean-exam-prep', ITER = 600000, enc = new TextEncoder(), dec = new TextDecoder();
  const NOBACK = 'data/users/me/ai';
  let idb = null, key = null;
  const rows = new Map(), subs = new Set();
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel(DB) : null;

  // ---------- 저장소
  const open = () => new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => { r.result.createObjectStore('docs'); r.result.createObjectStore('meta'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = (store, mode, fn) => new Promise((ok, no) => { const t = idb.transaction(store, mode); let r; try { r = fn(t); } catch (e) { t.abort(); return no(e); } t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error || new Error('저장하지 못했습니다.')); });
  const meta = k => tx('meta', 'readonly', t => t.objectStore('meta').get(k));
  const setMeta = (k, v) => tx('meta', 'readwrite', t => t.objectStore('meta').put(v, k));

  // ---------- 암호: 비밀번호로 만든 열쇠가 자료 열쇠를 감싼다
  const rnd = n => crypto.getRandomValues(new Uint8Array(n));
  const kek = async (pw, salt, iter) => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const wrap = async (raw, pw) => { const salt = rnd(16), iv = rnd(12); return { iter: ITER, salt, iv, ct: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await kek(pw, salt, ITER), raw)) }; };
  const unwrap = async (l, pw) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: l.iv }, await kek(pw, l.salt, l.iter), l.ct));
  const use = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const seal = async (k, path, v) => { const iv = rnd(12); return { iv, ct: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(path) }, k, enc.encode(JSON.stringify(v)))) }; };
  const unseal = async (k, path, r) => JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: r.iv, additionalData: enc.encode(path) }, k, r.ct)));
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  // ---------- 앱이 쓰는 문서 저장 방식
  const META = { fromCache: false }, chunk = p => p.includes('/lists/chunks/');
  const read = async p => rows.has(p) ? rows.get(p) : await tx('docs', 'readonly', t => t.objectStore('docs').get(p)).then(r => r && unseal(key, p, r));
  const snap = (p, v) => ({ id: p.split('/').pop(), exists: v !== undefined, data: () => v, metadata: META });
  const fire = p => subs.forEach(s => s.hit(p) && s.f());
  const doc = p => ({
    get: async () => snap(p, await read(p)),
    set: async v => { const r = await seal(key, p, v); await tx('docs', 'readwrite', t => t.objectStore('docs').put(r, p)); if (!chunk(p)) rows.set(p, v); bc?.postMessage({ p }); fire(p); },
    delete: async () => { await tx('docs', 'readwrite', t => t.objectStore('docs').delete(p)); rows.delete(p); bc?.postMessage({ p }); fire(p); },
    onSnapshot: f => { const s = { hit: q => q === p, f: () => f(snap(p, rows.get(p))) }; subs.add(s); queueMicrotask(s.f); } });
  const collection = c => ({ doc: id => doc(c + '/' + id), onSnapshot: f => { const s = { hit: q => q.startsWith(c + '/'), f: () => f({ docs: [...rows].filter(([p]) => p.startsWith(c + '/')).map(([p, v]) => snap(p, v)), metadata: META }) }; subs.add(s); queueMicrotask(s.f); } });
  if (bc) bc.onmessage = async ({ data }) => {
    if (data.reload) return location.reload();
    if (!key || chunk(data.p)) return;
    rows.delete(data.p); const v = await read(data.p).catch(() => undefined); if (v !== undefined) rows.set(data.p, v); fire(data.p);
  };

  // ---------- 잠금
  const state = async () => { idb ||= await open(); return (await meta('lock')) ? 'locked' : 'setup'; };
  async function load(raw) {
    key = await use(raw);
    const [ks, vs] = await Promise.all(['getAllKeys', 'getAll'].map(m => tx('docs', 'readonly', t => t.objectStore('docs')[m]())));
    await Promise.all(ks.map(async (p, i) => { if (!chunk(p)) rows.set(p, await unseal(key, p, vs[i])); }));
    navigator.storage?.persist?.().catch(() => {});
  }
  const setup = async pw => { const raw = rnd(32); await setMeta('lock', await wrap(raw, pw)); await load(raw); };
  const BAD = '비밀번호가 맞지 않습니다.';
  const unlock = async pw => { let raw; try { raw = await unwrap(await meta('lock'), pw); } catch { throw new Error(BAD); } await load(raw); };
  const change = async (old, pw) => { let raw; try { raw = await unwrap(await meta('lock'), old); } catch { throw new Error('지금 비밀번호가 맞지 않습니다.'); } await setMeta('lock', await wrap(raw, pw)); };
  const wipe = async () => { await tx(['docs', 'meta'], 'readwrite', t => { t.objectStore('docs').clear(); t.objectStore('meta').clear(); }); bc?.postMessage({ reload: 1 }); location.reload(); };

  // ---------- 백업: 저장된 암호문 그대로 담는다. API 키는 넣지 않는다
  async function backup() {
    const l = await meta('lock'), [ks, vs] = await Promise.all(['getAllKeys', 'getAll'].map(m => tx('docs', 'readonly', t => t.objectStore('docs')[m]())));
    const docs = {}; ks.forEach((p, i) => { if (p !== NOBACK) docs[p] = [b64(vs[i].iv), b64(vs[i].ct)]; });
    return new Blob([JSON.stringify({ format: DB, v: 1, at: Date.now(), lock: { iter: l.iter, salt: b64(l.salt), iv: b64(l.iv), ct: b64(l.ct) }, docs })], { type: 'application/json' });
  }
  async function restore(file, pw) {
    let j; try { j = JSON.parse(await file.text()); } catch {} if (j?.format !== DB || !j.lock || !j.docs) throw new Error('이 앱의 백업 파일이 아닙니다.');
    let k; try { k = await use(await unwrap({ iter: j.lock.iter, salt: un64(j.lock.salt), iv: un64(j.lock.iv), ct: un64(j.lock.ct) }, pw)); } catch { throw new Error('백업을 만들 때 쓴 비밀번호가 맞지 않습니다.'); }
    let out; try { out = await Promise.all(Object.entries(j.docs).map(async ([p, [iv, ct]]) => [p, await seal(key, p, await unseal(k, p, { iv: un64(iv), ct: un64(ct) }))])); } catch { throw new Error('백업 파일이 손상되어 읽을 수 없습니다. 지금 자료는 그대로 두었습니다.'); }
    const mine = await tx('docs', 'readonly', t => t.objectStore('docs').get(NOBACK));
    await tx('docs', 'readwrite', t => { const s = t.objectStore('docs'); s.clear(); for (const [p, r] of out) s.put(r, p); if (mine) s.put(mine, NOBACK); });
    bc?.postMessage({ reload: 1 });
  }

  // ---------- 붙여 넣은 답에서 JSON 찾기
  function parse(t, ok = () => true) {
    let first;
    const src = t.replace(/^\uFEFF/, ''), tries = [...src.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map(m => m[1]); tries.push(src);
    for (const s of tries) for (let a = 0, n = 0; a < s.length && n < 300; a++) {
      if (s[a] !== '[' && s[a] !== '{') continue; n++;
      let depth = 0, str = false, end = -1, fix = '';
      for (let i = a; i < s.length; i++) { const c = s[i];
        if (str) { if (c === '\\') { fix += c + (s[++i] ?? ''); continue; } if (c === '"') str = false; fix += c === '\n' ? '\\n' : c === '\r' ? '' : c === '\t' ? '\\t' : c; continue; }
        if (c === '"') str = true; else if (c === '[' || c === '{') depth++; else if (c === ']' || c === '}') { depth--; fix = fix.replace(/,\s*$/, ''); }
        fix += c; if (!depth) { end = i; break; } }
      if (end < 0) continue;
      try { const v = JSON.parse(fix); if (ok(v)) return v; first ??= v; a = end; } catch {}
    }
    return first;
  }
  const fits = (v, has) => !has || (has.arr ? Array.isArray(v) && (v.length ? v.some(z => z && typeof z === 'object' && has.k in z) : !!has.empty) : !!v && !Array.isArray(v) && typeof v === 'object' && has.k in v);
  const CODE = '\n\n답 전체를 json 코드 블록 하나에 넣어 주세요. 코드 블록 밖에는 아무것도 쓰지 않습니다.', WORK = '\n\n위 ‘작업 순서’의 생각과 초안은 코드 블록 밖에 쓰고, 마지막에 완성한 답 전체를 json 코드 블록 하나에 넣어 주세요. 코드 블록은 하나만 씁니다.';

  // ---------- AI: 설정에 따라 두 방식 중 하나로 보낸다
  const cfg = () => rows.get(NOBACK) || { mode: 'copy' };
  const setCfg = p => doc(NOBACK).set({ ...cfg(), ...p });
  let asker = null;
  const ask = (prompt, o, wantJson) => new Promise((ok, no) => {
    if (o.signal?.aborted) return no({ code: 'cancelled' });
    const done = f => v => { o.signal?.removeEventListener('abort', stop); asker(null); f(v); }, stop = () => done(no)({ code: 'cancelled' });
    o.signal?.addEventListener('abort', stop);
    asker({ prompt: prompt + (wantJson ? o.draft ? WORK : CODE : ''), kind: o.kind || '', step: o.step || '', images: o.images?.length || 0, web: !!o.webSearch, secret: !!o.secret, stop, give: t => {
      if (!t.trim()) return '받은 답을 붙여 넣어 주세요.';
      if (!wantJson) { done(ok)(t.trim()); return ''; }
      const v = parse(t, v => fits(v, o.has)); if (v === undefined) return '답을 읽지 못했습니다. AI가 답을 끝까지 썼는지 보고, 코드 블록의 복사 단추로 복사해 붙여 넣어 주세요.';
      if (!fits(v, o.has)) return '이 요청의 답이 아닌 것 같습니다. 방금 복사한 요청문의 답인지 확인해 주세요.';
      done(ok)(v); return ''; } });
  });
  let sdk = null;
  const client = async k => { await Files.lib('anthropic.min.js'); sdk = window.AnthropicSDK; return new sdk({ apiKey: k, dangerouslyAllowBrowser: true }); };
  const why = e => { if (e?.code || !sdk) return e;
    if (e instanceof sdk.APIUserAbortError) return { code: 'cancelled' };
    if (e instanceof sdk.AuthenticationError) return new Error('API 키가 맞지 않거나 지워졌습니다. 설정에서 다시 넣어 주세요.');
    if (e instanceof sdk.PermissionDeniedError) return new Error('이 API 키로는 쓸 수 없는 기능이나 모델입니다. 콘솔에서 권한을 확인해 주세요.');
    if (e instanceof sdk.NotFoundError) return new Error('고른 모델을 쓸 수 없습니다. 설정에서 다른 모델을 골라 주세요.');
    if (e instanceof sdk.RateLimitError) return { code: 'rate_limited' };
    if (e instanceof sdk.BadRequestError) return new Error(/credit|billing/i.test(e.message) ? 'API 잔액이 부족합니다. 콘솔에서 충전해 주세요.' : /too long|too large/i.test(e.message) ? '자료가 너무 깁니다. 지문 수를 줄여 주세요.' : 'AI가 요청을 받지 않았습니다. 설정에서 다른 모델을 골라 다시 해 주세요.');
    if (e instanceof sdk.APIConnectionError) return new Error('AI에 연결하지 못했습니다. 인터넷이나 학교 보안 설정을 확인해 주세요.');
    if (e instanceof sdk.APIError) return new Error('AI 쪽에 잠시 문제가 있습니다. 조금 뒤 다시 눌러 주세요.');
    return e; };
  const models = async k => { try { const l = []; for await (const m of (await client(k)).models.list()) l.push({ id: m.id, name: m.display_name }); return l; } catch (e) { throw why(e); } };
  const photo = async f => { const b = await createImageBitmap(f), r = Math.min(1, 2000 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = b.width * r; c.height = b.height * r; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: c.toDataURL('image/jpeg', .88).split(',')[1] } }; };
  async function call(prompt, o) {
    const { key: k, model } = cfg(); if (!k || !model) throw new Error('설정에서 API 키를 먼저 연결해 주세요.');
    try {
      const c = await client(k), messages = [{ role: 'user', content: [...await Promise.all([...(o.images || [])].map(photo)), { type: 'text', text: prompt }] }];
      let plain = false, text = '';
      for (let turn = 0; turn < 6; turn++) {
        const body = { model, max_tokens: 32000, messages, ...(o.webSearch ? { tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 8 }] } : {}) };
        const run = x => c.beta.messages.stream({ ...body, ...x }, { signal: o.signal }).finalMessage();
        let r;
        // 안전 장치로 거절되면 다른 모델이 이어받게 한다. 이 기능이 없는 모델이면 빼고 다시 보낸다
        try { r = await run(plain ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }); }
        catch (e) { if (plain || !(e instanceof sdk.BadRequestError) || !/fallback/i.test(e.message)) throw e; plain = true; r = await run({}); }
        if (r.stop_reason === 'refusal') throw { code: 'refused' };
        if (r.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: r.content }); continue; }
        text = r.content.filter(b => b.type === 'text').map(b => b.text).join('');
        if (r.stop_reason === 'max_tokens') throw { code: 'invalid_json' };
        break;
      }
      if (!text.trim()) throw { code: 'empty_completion' };
      return text;
    } catch (e) { throw why(e); }
  }
  const sample = async (p, o = {}) => cfg().mode === 'key' ? { text: await call(p, o) } : { text: await ask(p, o, false) };
  sample.json = async (p, o = {}) => { if (cfg().mode !== 'key') return ask(p, o, true); const v = parse(await call(p + (o.draft ? WORK : ''), o), v => fits(v, o.has)); if (v === undefined || !fits(v, o.has)) throw { code: 'invalid_json' }; return v; };
  sample.limits = async () => ({ webSearch: true, images: { maxCount: 5 } });

  const downloads = { save: async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); } };
  return { state, setup, unlock, change, wipe, backup, restore, meta, setMeta, cfg, setCfg, models, parse, sample, downloads, db: { doc, collection }, onAsk: f => { asker = f; }, copy: () => cfg().mode !== 'key' };
})();
