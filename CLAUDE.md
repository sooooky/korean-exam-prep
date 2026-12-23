# CLAUDE.md

국어 평가 준비 — 교사용, 서버 없는 정적 웹사이트. 빌드 단계가 없고 `app/`을 그대로 배포한다. UI 문구는 한국어로 유지.

## 명령어
- 실행: `npx serve app` 처럼 아무 정적 서버로 연다. (`file://`로는 안 됨)
- 시험: `LC_ALL=C.UTF-8 node tests/e2e.cjs` (playwright 필요, AI 답은 가짜)
- `lib/anthropic.min.js` 다시 만들기: `import A from '@anthropic-ai/sdk'; window.AnthropicSDK=A;` 를 esbuild `--bundle --minify --format=iife --platform=browser` 로 묶는다.

## 구조
- `host.js`: IndexedDB 암호화 저장(문서 단위, 경로를 AAD로 사용), 비밀번호가 자료 열쇠를 감쌈, 백업·복원, 붙여 넣은 답 해석(`parse`), AI 호출(`sample`: 복사 방식 또는 API 키).
- `ai.js`: 요청문과 답 검사. `has`는 답이 그 요청의 것인지 가리는 열쇠 이름.
- `app.js`: 상태 `S` 하나와 화면 전부(Preact+htm). 저장은 `put/edit/del/mark/flush`.
- 출제 난도는 `ai.js`의 `HARD`(수능·모의평가 수준), `TRAPS`(오답 만드는 방법), `EASY`가 정한다. 기출 원문은 저장소에 싣지 않는다.
- 기준 문항(`prof.gold`)은 선생님이 화면에 등록해 본인 브라우저에만 저장된다. 선생님 문항이나 작품 원문을 저장소에 넣지 않는다.
- `sets.js`: `[1~3] 다음 글을 읽고` 묶음을 지문과 딸린 문항으로 나눈다. 문항은 `pid`로 지문에 묶이고, 출제 요청은 지문마다 따로 보낸다.
- `files.js`: PDF·HWP·HWPX·DOCX·TXT 읽기. `docx.js`: 워드 만들기. `std.json`: 성취기준.

## 원칙
- 자료를 보낼 수 있는 곳은 CSP `connect-src`의 `api.anthropic.com`뿐이다. 다른 곳을 더하지 않는다.
- API 키는 암호화해 저장하고 백업에 넣지 않는다.
- 세특은 교사가 쓴 초안을 다듬기만 한다. 성취기준은 교사가 올린 파일의 문구만 쓴다.
- 색은 부드러운 무채색만 쓴다.
