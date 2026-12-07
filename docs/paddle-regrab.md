# 통통브릭 패들 재잡기 — FE 개발 검증

기준: `a6a81b5335a2152e88c1f9687ca2574f2b64a53f`, `codex/arcade-final-tuning` / PR #1. Honey v4 규칙·HUD와 기존 저장/입력 코드는 변경하지 않았다.

## 재현과 최소 수정

실제 로비 → 통통브릭 → 모바일 터치 → 게임 시작으로 진입했다. 390×844에서 오른쪽 끝 패들의 화면 좌표는 (333,555), 기존 slider는 x23~279였고 발사 버튼은 x291~355였다. `elementFromPoint`가 패들 대신 발사 버튼을 반환했다. 오른쪽으로 이동 후 손을 떼고 같은 위치에서 재잡아 650으로 이동해도 값은 915에 머물렀다. 568×320에서는 기존에도 재잡기가 통과했다.

CSS에서 slider의 오른쪽 제외 88px을 없애고, 발사 버튼을 slider 위 12px 간격으로 배치했다. 패들 표시 좌표·보드 크기는 그대로이며 두 뷰포트에서 slider가 실제 오른쪽 패들을 덮고 발사 버튼과 겹치지 않는다. 스크린샷을 직접 확인했다. 게임 규칙·속도·pointer handler·블록팡 버튼 동작은 변경하지 않았다.

## 개발 검증

- 수정 전 올바른 mobile context: Chromium 세로 재현 실패 1, 가로 통과 1. 그 이전 실행의 가로 실패는 `hasTouch` 설정 누락으로, 제품 결함으로 집계하지 않았다.
- 수정 후 Chromium: 패들 세로/가로 재잡기·취소·capture 해제·재잡기·발사 전후 조작 2, 블록팡 좌우 버튼 떼기/취소/다시 누르기 및 저장된 입력 확인 2, 기존 44px/발사 분리 검사 1 — 5/5 통과.
- WebKit: 블록팡 2와 기존 조작부 검사 1 통과. 패들 2는 첫 이동에서 CSS 좌표 반올림 차이(915 기대, 912/909 관측)로 실패했다. 실제 canvas 비율의 1 CSS px 허용치로 정정 후 2/2 통과했다. 기존 재잡기 결함의 265 단위 차이를 허용하는 값은 아니다.
- Chromium은 CDP의 실제 touchStart/Move/End/Cancel을 사용한다. WebKit은 공개 API의 제약상 native mouse drag, 실제 touch tap, pointercancel 주입 및 capture 해제의 조합이다. 물리 기기의 WebKit touchcancel을 검증했다고 주장하지 않는다.
- 제품 빌드 및 `npm test`(테스트 타입 검사 포함) 23/23 통과. 새 회귀 4건을 기존 `new-arcade.spec.ts`에 합쳐 기존 Chrome/WebKit CI 대상에 포함했다. 전체 CI를 중복 실행하지 않았다.

증거: `/private/tmp/playpop-feedback-y902tywg`의 `regrab-before-mobile.json`, `regrab-after-chrome.json`, `regrab-after-webkit.json`, `regrab-webkit-final.json` 및 같은 이름의 trace/스크린샷 폴더. 합친 테스트도 Chromium 4/4 통과(17.9초); 최종 결과는 `regrab-merged-chrome.json`에 남겼다.

로컬 격리 SQLite와 임시 계정만 사용했다. 실기기, 보호 Preview, Firestore, 전체 앱 회귀 및 독립 QA는 이번에 수행하지 않았다. BE 동일 SHA 검토와 독립 QA 후 출시 판단이 필요하다. main·운영·배포는 변경하지 않았다.
