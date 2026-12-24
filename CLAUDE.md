# CLAUDE.md

국어 평가 준비 — 교사용, 서버 없는 정적 웹사이트. 빌드 단계가 없고 `app/`을 그대로 배포한다. UI 문구는 한국어로 유지.

## 명령어
- 실행: `npx serve app` 처럼 아무 정적 서버로 연다. (`file://`로는 안 됨)
- 시험: `LC_ALL=C.UTF-8 node tests/e2e.cjs`, `node tests/mine.cjs`, `node tests/keep.cjs` 를 동시에 돌린다. (playwright 필요, AI 답은 가짜)
- `lib/anthropic.min.js` 다시 만들기: `import A from '@anthropic-ai/sdk'; window.AnthropicSDK=A;` 를 esbuild `--bundle --minify --format=iife --platform=browser` 로 묶는다.

## 구조
- `host.js`: IndexedDB 암호화 저장(문서 단위, 경로를 AAD로 사용), 비밀번호가 자료 열쇠를 감쌈, 백업·복원, 붙여 넣은 답 해석(`parse`), AI 호출(`sample`: 복사 방식 또는 API 키).
- `ai.js`: 요청문과 답 검사. `has`는 답이 그 요청의 것인지 가리는 열쇠 이름.
- `app.js`: 상태 `S` 하나와 화면 전부(Preact+htm). 저장은 `put/edit/del/mark/flush`.
- 출제 난도는 `ai.js`의 `HARD`(수능·모의평가 수준), `TRAPS`(오답 쓰는 법), `EASY`가 정한다. 기출 원문은 저장소에 싣지 않는다.
- 난도는 문항 전체(지문의 부담, 요구하는 이해, 선지들의 경쟁)에서 나온다. 선생님이 준 문항은 전체 수준을 가늠하는 예시이다. 문항 하나에서 낱말이나 서술어 기법을 뽑아 `HARD`에 규칙으로 넣지 않는다. 문항은 지문의 내용 확인이 아니라 국어 능력(말하기 방식, 표현, 전개, 평가 등)을 물어야 한다. 이 기준(`WHAT`, `WHOLE`, `LIT`, `TRAPS`, 용어집)은 만들기와 다듬기(`coach`, `option`)가 함께 쓴다. 한쪽에만 넣지 않는다.
- 실제로 문항을 쓰는 것은 이 대화를 모르는 새 채팅이다. 요청문만으로 수준이 나와야 하므로 `MODEL`(지어낸 완성 문항 예시)과 `DRAFT`(초안, 풀어 보기, 고치기)를 함께 보낸다. 난도 요청문을 고치면 대화 맥락이 없는 새 채팅에서 확인한다.
- 기준 문항(`prof.gold`)은 선생님이 화면에 등록해 본인 브라우저에만 저장된다. 선생님 문항이나 작품 원문을 저장소에 넣지 않는다.
- `sets.js`: `[1~3] 다음 글을 읽고` 묶음을 지문과 딸린 문항으로 나눈다. 번호가 어긋나거나 없으면 발문과 선지의 모양으로 찾고, `===` 줄이 있으면 거기서 나눈다. 문항은 `pid`로 지문에 묶이고, 출제 요청은 지문마다 따로 보낸다.
- `terms.js`: 국어 용어집. `Terms.text()`는 출제·선지 요청에 들어가고, `Terms.plain()`은 용어를 풀어 쓴 선지를 AI 없이 찾는다. 뜻이 갈릴 수 있는 표현은 `PLAIN`에 넣지 않는다.
- `mine.js`: 내 문항 다듬기. `Draft.read`(나누기)와 `Draft.check`(형식 점검)는 AI 없이 브라우저에서만 돈다. `AI.coach`는 교사가 고른 범위(지문까지, 문항만, 고른 선지만)만 요청문에 넣고, 문항은 교사가 누를 때만 바뀐다.
- `keep.js`: 보관함. 보류한 문항은 `held` 목록으로 옮기고, 시험지와 수행평가는 `held` 표시만 한다. 시험지 화면은 지문을 하나씩 보여 준다(`ui.grp`).
- `files.js`: PDF·HWP·HWPX·DOCX·TXT 읽기. `docx.js`: 워드 만들기. `std.json`: 성취기준.

## 원칙
- 자료를 보낼 수 있는 곳은 CSP `connect-src`의 `api.anthropic.com`뿐이다. 다른 곳을 더하지 않는다.
- API 키는 암호화해 저장하고 백업에 넣지 않는다.
- 세특은 교사가 쓴 초안을 다듬기만 한다. 성취기준은 교사가 올린 파일의 문구만 쓴다.
- 색은 부드러운 무채색만 쓴다.
