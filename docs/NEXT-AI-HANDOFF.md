# 다음 AI 인계: 새 게임 3종 1차 출시

작성: 2026-12-03 KST. 작업 폴더 `D:\cross-puzzle`. 이 문서가 이전 인계의 새 게임 부분보다 최신이다. 사용자 요청으로 진행 소스와 이 문서를 함께 GitHub에 게시한다. **배포 완료 여부는 맨 아래 상태 기록과 실제 Vercel/CI 결과를 확인한다.**

## 사용자 최신 결정

- 최종 목표: 세 게임 구현·검증·1차 배포. 기존 이용자 기록과 코디 보존.
- 토큰 여유가 적어 다음 AI가 이어받을 수 있는 문서를 요청했다. 이어서 현재 소스와 문서도 함께 게시하도록 지시했다. 미검증 상태를 완료로 보고하지 않는다.
- UI는 우선 **기본적인 디자인**으로 간다. 추가 장식·새 아트 생성보다 게임판·HUD·조작·기록 기능을 우선한다. PLAYPOP 밝은 버블·토이 방향은 유지.
- 세 게임 모두 PC 키보드/모바일 터치 분리. 개인 주간 점수 랭킹은 새 게임에만 적용. 기존 낱말·오목·오델로에 XP/계급/랭킹을 소급 추가하지 않는다.
- 꿀따러가세: 확정 이름. **공용 브라운 곰만**, 사람 아바타 사용 금지. 숲/벌집 배경, 나뭇결 나무 계단. 꿀통=게이지100% 회복, 별도 아이템=무적15계단 자동 상승. 게이지 감소는 완만하게 증가하고 상한. 시작 전 아이템 설명.
- 곰 모바일 버튼은 숲 화면 **내부 하단**: 왼쪽 원형 회전 화살표, 오른쪽 위 화살표. 접근성 이름은 방향 전환/오르기.
- 낙하형 블록 퍼즐은 현재 가칭 ‘블록팡’. 줄 제거 타격감이 중요.
- 탑 쌓기는 **폐기**, 패들로 공을 튕기는 스테이지형 벽돌깨기로 대체. 가칭 ‘통통브릭’. 멀티볼·패들 확대·축소가 필요.
- 사용자 지적으로 3장르 공식 UI 조사 후 수정했다. 근거·날짜·관찰/추정 구분은 `docs/new-games-ui-research.md`. 타사 이미지·이름·화면 디자인을 제품/생성 프롬프트로 가져오지 않는다.
- 에이전트/서브에이전트, 유료 모델 API, 모델 다운로드, 유료 호스팅 전환, 광고 신청·활성화 금지. 최종 commit/push 역할은 AGENTS.md의 Codex 규칙을 확인한다. 실제 사용자 직접 지시가 우선.

## 구현 파일

### 서버

- `backend/arcade_rules.py`: 버전 arcade-v1, 50Hz 정수 시뮬레이션 3종. 브라우저 최종 점수를 신뢰하지 않음.
- `backend/arcade_api.py`: 인증·순서/중복 검사·최대250tick 청크 재현, 주간/입력별 상위20명, 개인 최고·6개 앨범 목표·스테이지 해금.
- `backend/main.py`, `backend/firestore_app.py`: 기존 인증/트랜잭션 어댑터에 새 라우트 연결. 기존 테이블 데이터 마이그레이션/초기화 없음.
- Firestore는 nested array를 직접 저장할 수 없어 `arcade_runs.state`를 **JSON 문자열로 저장**, API에서는 객체로 변환. 이를 임의로 dict 상태 직접 저장으로 되돌리지 말 것.
- 컬렉션: arcade_runs / arcade_creates / arcade_profiles / arcade_leaders / arcade_bests. 계정 ID는 공개 순위 응답에서 제외.

### 프런트

- `frontend/src/arcadeEngine.ts`: 서버 규칙의 TS 미러. `arcadeEngine.test.ts`에서 Python과 동일 입력 결과 비교. 규칙 변경 시 반드시 양쪽 수정·비교.
- `ArcadeGame.tsx`: 공통 시작/게임/결과, 입력 어댑터, 예측 시뮬레이션+순차 청크 업로드, 미확정 요청 재전송/복구.
- `arcadeCanvas.ts`: 실제 게임 그림. `arcadeSprites.ts`: 알파 경계로 산출한 정수 sourceRect. 곰 원본은1774×887이므로 무작정 균등 CSS 프레임만 쓰면 발 위치가 어긋남.
- HoneyGame / BlocksGame / BricksGame: lazy entry. registry/main/Brand는 6게임 로비에 연결.
- `new-arcade.css`: 기본 레이아웃. 현 UI는 헤더 아이콘·플레이 집중, 곰 버튼은 숲 안쪽, 블록 다음 조각, 벽돌깨기 외부 가짜 패들 슬라이더 삭제/화면 내부 드래그/대기 중만 발사.
- `AudioControls.tsx`: 기존 효과음 설정을 존중하는 짧은 원본 WebAudio 효과 추가. 기본 무음, 외부 음원 호출 없음.
- `frontend/public/assets/arcade/`: 내장 ImageGen 원본5장. `design/arcade-next-v1/`에 원본·실제 프롬프트·해시·기획 보존. 탑 시안과 사람 시안은 현재 팩에서 제외.
- OpenAPI/생성 TS 갱신됨. 프런트 parity 테스트의 Node import 타입 때문에 devDependency `@types/node@24` 추가. lockfile 포함.

## 현재 규칙 수치 (플레이테스트 가설)

- 곰: 게이지30000, tick마다20 감소, 200계단마다1씩 추가해25로 상한. 24계단마다 꿀통. 75+100n 계단에서 boost15, 4tick마다 자동1계단, 이때 게이지 정지. 틀린 방향/게이지0 종료.
- 블록: 10×18, 7종 bag, 예상 낙하·다음 조각, 회전/이동/soft/hard drop, 착지18tick 유예. 제거 점수100/280/500/800. 마지막 수정에서 색을 모양별로 고정해 한 bag 전체가 같은 색이던 문제 수정.
- 벽돌: 12스테이지·3기회. 모든 공을 잃을 때1기회 차감. 멀티볼 최대5. 확대1.4배12초, 축소0.8배6초(4스테이지 이후). 마지막 수정에서 옆면 충돌은 수평 속도를 반사하도록 개선.
- 서버 run 최대60000tick=20분, 청크250tick=5초. 실제 전송은 보통100tick마다. 주간 seed·규칙버전 고정. 키보드/터치 별도 순위표.
- 주간은 서버 시간보다3초 넘게 앞서는 기록 거절, 8초 넘는 장기 중단도410으로 설명. 연습은 일시정지 가능. 주간 탭 숨김은 현재 기록 종료 시도.
- 서버 재현은 규칙 검증이지 인간/봇 인증이 아니다. 실제 하드웨어 종류도 브라우저 값만으로 증명하지 못함. 광고 부활·유료 점수 이점 없음.

## 검증: 실제 실행한 것

1. 실제 Firestore 에뮬레이터 포함 전체 백엔드 **178 PASS**. 이후 추가한 API 회귀를 포함한 `backend/tests/test_arcade.py` **17 PASS**. 마지막 색/옆면 반사 수정 뒤 전체 백엔드는 아직 다시 실행하지 않았다.
2. 최신 프런트 전체 단위 **20 PASS**. Python/TS seed 경계·터치/키보드 입력·아이템·15계단·다음 조각·마지막 스테이지·장기 재현·옆면 반사 비교 포함. 빌드·타입 체크 PASS.
3. 새 게임 실제 Chrome **5 PASS(SQLite)** + **5 PASS(실제 Firestore API)**. 키보드75계단→자동15=90, 모바일320/390, 블록 낙하·서버 저장, 패들/공/벽돌 파괴, 응답 유실 후 같은 기록 재확인. 이 묶음은 마지막 색/옆면 반사 수정 **직전** 결과다.
4. 기존 낱말/로비/코디 등 `e2e/arcade.spec.ts` **18 PASS**. 로비 게임 수3→6 기대값 갱신.
5. `.local/screens/{honey-keyboard-v1,honey-touch-v1,blocks-keyboard-v1,blocks-touch-v1,bricks-touch-v1}.png` 실제 렌더를 직접 확인. 사람 대신 곰, 숲 안 아이콘, 모바일 조작부, next 표시, 별도 패들 슬라이더 제거 확인. 마지막 tap-highlight 억제·색/반사 뒤 재캡처 권장.

초기 곰 키보드 테스트 실패(8계단 종료)는 빠른 입력을 OR 비트마스크로 합쳐 누름이 빠지는 실제 결함이었다. 프런트 **순차 액션 큐**로 고쳐 동일75+15 테스트 통과. 이 큐를 단순 OR로 되돌리지 않는다. 최초 로컬 Java17로 에뮬레이터 시작은 실패했으며 기존 로컬 Java21로 실제 실행해 검증했다. 빌드 중 브라우저를 돌리는 것은 피할 것.

## 아직 해야 할 것 / 확인할 점

- 최신 소스에서 새 게임 Chrome5개를 SQLite/Firestore 양쪽 재확인. 최신 단위20은 통과했으나 마지막 규칙 변경 뒤 브라우저 반복은 미완료.
- WebKit·작은 가로 화면·실제 모바일 키보드/백그라운드·오래 플레이한 세션은 별도 검증. 데이터/헤드리스 테스트를 물리 기기 QA로 표시하지 않음.
- `refresh()`는 조작 모드 전환 시 이전 요청이 늦게 오면 다른 모드의 순위표를 잠시 덮을 가능성이 있다. 응답 세대/모드 가드를 검토.
- 도움말을 연 동안 연습 시뮬레이션도 계속 돌아가는 현재 동작을 검토(게임 메뉴는 연습 일시정지, 주간은 계속). 주간 정책을 바꾸면 검증 규칙도 맞출 것.
- 복구 화면 ‘새 도전’ 문구는 응답이 유실됐지만 이미 서버 저장됐을 가능성을 고려해 ‘이미 저장된 기록은 유지’처럼 명확히 하는 것이 좋다. 클라이언트 pending 삭제가 서버 점수 삭제를 뜻하지 않음.
- 실제 줄 제거 타격감·스테이지 난도·긴 세션 재미는 사람 플레이테스트 필요. UI는 기본형에서 불필요하게 확장하지 않는다.
- 두 언어 수동 미러이므로 변경 때 parity 검사 필수. 30초 Python 함수에서 긴 전체판을 한 번에 검증하는 설계로 바꾸지 않는다. 현재 청크 제한의 실제 지연/DB 비용은 운영 실측 전.
- 시작 전/결과 앨범·순위표의 실사용 가독성, 새로고침/계정 전환 복구도 추가 확인. 처음 고른 모드가 랭킹 풀 기준이며 기기 감지는 강제 증명이 아님.
- 새 이름 ‘블록팡/통통브릭’은 아직 사용자 명명 확정이 아니므로 필요하면 확인. 타사 이름을 제품명으로 쓰지 말 것.

## 바로 이어 실행할 검증

루트에서:

```powershell
.venv/Scripts/python.exe -m scripts.export_openapi
npm run types --prefix frontend
npm test --prefix frontend
npm run build --prefix frontend
```

개발 SQLite API:

```powershell
$env:APP_ORIGIN='http://127.0.0.1:8977'
$env:NATMAL_DB='D:\cross-puzzle\.local\arcade-v1-final-20261203.sqlite3'
.venv/Scripts/python.exe -m uvicorn backend.asgi:app --host 127.0.0.1 --port 8977
```

다른 셸에서 frontend 폴더:

```powershell
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:8977'
npx playwright test e2e/new-arcade.spec.ts --output=../.local/new-arcade-final
```

Firestore는 이미 설치된 다음 Java21을 사용한다. 모델/새 JDK 다운로드 불필요:

```powershell
& 'D:\cross-puzzle\.local\tools\jre21\jdk-21.0.13.1+2-jre\bin\java.exe' -jar C:/Users/maihub1/.cache/firebase/emulators/cloud-firestore-emulator-v1.22.0.jar --host 127.0.0.1 --port 8088 --project_id demo-cross-puzzle --single_project_mode true
```

Firestore API와 테스트는 다른 셸에서:

```powershell
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8088'
$env:FIREBASE_PROJECT_ID='demo-cross-puzzle'
$env:QA_PORT='8978'
.venv/Scripts/python.exe -m backend.tests.serve_catalog
# 별도 셸에서 같은 emulator/project 환경값을 설정 후:
.venv/Scripts/python.exe -m pytest -q
```

Playwright는 frontend 폴더, PLAYWRIGHT_BASE_URL을8978로 바꿔 같은 새 게임 테스트를 실행한다. 테스트 계정 생성은 계정/IP당 시간 제한이 있으므로 여러 묶음을 같은 DB/namespace에 무작정 합치지 않는다. 기존 fixture 제한을 완화하지 말고 새 격리 namespace를 사용한다.

## GitHub / Vercel / 배포 순서

- 변경 시작 HEAD: `e33bc29a4c57ec7f6835f886aff1ef8ee57e5705`. 새 게임은 처음엔 모두 미커밋이었다. 최종 게시 커밋/CI는 아래 상태 기록 확인.
- 실제 Git credential 기준 사용자 **dandihara**, repo **dandihara/cross-puzzle**, push 권한 true를 이번 작업에서 비대화형 확인했다. GitHub 연결 도구의 다른 사용자와 혼동하지 않는다. 비밀값 출력/문서화 금지.
- Vercel CLI whoami **dandihara-3107** 확인. 기존 캐시 CLI: `C:/Users/maihub1/AppData/Local/npm-cache/_npx/69f9afb961c37556/node_modules/.bin/vercel.cmd`.
- 운영 주소 https://cross-puzzle.vercel.app . 새 게임 배포 전 기존 앱 소스는 d99e72d, 문서 HEAD e33bc29였다. 기존 기록을 리셋하지 않는다.
- 소스·테스트·공식 원본/프롬프트·이 문서를 명시적으로 stage. `.local/`, DB, 로그, 백업, 사용자 요청 PDF `output/`는 Git에 넣지 않는다. force push 금지.
- `.github/workflows/ci.yml`에 새 게임 전용8887 API·Chrome5개·Firestore API 테스트17개 추가. `mobile-webkit.yml`/config에 새 게임5개 추가. 계정 제한 때문에 전용 namespace를 사용한다. 최신 CI를 **실제로 실행한 로그**로 확인.
- CI 전체+WebKit 통과 → 보호된 Preview에서 분리 데이터 검증 → 운영 배포 → READY 확인 → 공개 주소 실제 게임 점검. Preview의 DB namespace 분리와 임시 보호 우회 권한 폐기를 잊지 않는다. 운영 환경변수/요금제 변경 없음.
- 공개 운영에서 주간 테스트 점수를 마구 남기지 않는다. Preview에서 주간 쓰기를 충분히 검증하고 운영 smoke는 연습 모드 중심으로 실행해 실제 사용자 순위표 오염을 피한다.
- 운영 재배포 전 이미 활성화된 세션 규칙 버전이 달라지면 VERSION과 순위표 키를 같이 관리할 것. 최초 출시 전이라 현재 arcade-v1 내부 수정이 있었음.

## 별도 사용자 산출물 보존

`output/pdf/PLAYPOP-online-connection-guide.pdf`와 같은 이름 HTML은 사용자가 요청한 **기존 온라인 오목/오델로 연결 구조** 문서다. 새 게임 인계와 별개이며 삭제하지 않는다. 개인정보 없는 로컬 산출물, 아직 Git 미포함. PDF14쪽·실제 코드24링크를 작성/검수했다.

## 현재 상태 기록

- 이 문서 작성 시점: 새 게임 운영/Preview 배포 **미실행**. 개발 소스·테스트는 존재하며 추가 검증/CI/배포가 남아 있다.
- 이번 실행의 GitHub 게시 커밋·CI 결과·테스트 서버 정리 결과는 후속 기록에 덧붙인다. 이전 배포 성공을 새 게임 배포 성공으로 오인하지 말 것.
