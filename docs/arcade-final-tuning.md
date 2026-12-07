# Preview 최종 3항목 규칙 조정 — 개발 검증 기록

## 범위와 기준

사용자가 지정한 세 항목(꿀따러가세 게이지, 방향전환과 동시 한 칸, 통통브릭 공 속도)만 변경한다. 기준·부모 커밋은 `2f3b8cf034c2972de1c30204b4ce0e86ddd67287`, 원격은 `https://github.com/dandihara/cross-puzzle.git`, 격리 브랜치는 `codex/arcade-final-tuning`이다. 재개 시 기존 미커밋 변경을 보존한 상태에서 `git pull --ff-only` 성공 및 부모 불변을 확인했다. main·다른 후보·실계정·운영 DB·배포 설정은 변경하지 않았다.

## 규칙 및 호환 계약

| 항목 | 기존 | 신규 |
| --- | --- | --- |
| 꿀 기본 감소량/50Hz tick | honey-v2: 60 | honey-v3: 90 (1.5배) |
| 무입력 기본 생존 시간 | 10초 | 약 6.67초 |
| 방향전환 rising edge(64) | 전환만 | 전환 후 정상 판정으로 정확히 1칸 |
| 통통 공 이동 | arcade-v1: 충돌 소단계 1회/tick | bricks-v2: 같은 크기의 충돌 소단계 2회/tick |
| 발사 후 자유 이동/tick | (4, -10) | (8, -20), 유효 속도 2배 |

꿀의 +1/200계단 증가 및 추가 상한 +5, 연료 30000, 24계단마다 전량 회복, 15계단 무적 자동 이동 중 소모 0은 유지한다. 신규 총 감소량은 90~95다. 이미 높아진 v2보다 체감되면서도 기존 코스와 아이템을 유지하도록 기본값만 1.5배로 정했다. turn+climb 동시 비트(96)도 한 칸만 이동하고, 누른 채 유지한 입력은 재이동하지 않는다. 다음 계단과 맞지 않는 전환은 정상 추락한다. 키보드/터치 모두 같은 서버 입력 비트를 사용한다.

통통은 큰 좌표 점프 대신 기존 충돌 검사를 두 번 하므로 각 검사 사이 최대 성분 이동은 기존과 같다. 패들 반사 및 멀티볼도 같은 속도 배율이다. 패들 이동/아이템 낙하/효과 시간/라이프·스테이지 판정 주기는 tick당 한 번을 유지한다. 새 버전에서만 벽돌 측면 보정이 공을 벽 밖으로 밀었을 때 각 소단계 후 경계로 복귀·반사한다. CPU 비용 실측이나 사람 난도 승인은 하지 않았다.

Python/TS를 함께 변경하고 API 허용 버전과 OpenAPI/생성 타입만 확장했다. `arcade-v1`, `honey-v2`는 기존 코스·감소량·입력·물리를 유지한다. 새 시작은 `honey-v3`/`bricks-v2`, 버전 미협상 API는 여전히 v1이다. 서버는 저장된 run.version으로 재생하고 새 상태에만 marker를 저장한다. 주간 seed/순위는 버전별 분리하며, 구 기록 삭제·재계산·스키마 이전 없이 개인 최고/앨범과 기존 receipt 재시도를 유지한다. 도움말의 새 전환 설명과 E2E 입력 driver 외 표시·입력 구조는 변경하지 않았다. v3 driver는 인덱스당 한 번, v2는 기존 전환+오르기를 유지한다.

## 개발 검증

- `npm test --prefix frontend`: 제품 외 테스트 타입 검사 및 단위/TS-Python parity 23개 통과. v1/v2/v3 코스, 5개 seed의 장시간 입력, 멀티볼/반사/경계 fixture를 포함한다.
- `FIRESTORE_EMULATOR_HOST=127.0.0.1:8088 FIREBASE_PROJECT_ID=demo-cross-puzzle ...python -m pytest backend/tests/test_final_tuning.py backend/tests/test_honey_versions.py backend/tests/test_arcade.py -q`: SQLite 및 실제 localhost Firestore emulator 합계 27개 통과, skip 없음. AnonymousCredentials·고유 test namespace만 사용했다.
- 정확한 부모 규칙에서 추출한 honey-v2/통통 v1 골든 리플레이 6개 및 기존 v1 골든을 보존했다. 같은 idle 100tick의 감소량 6000/9000, turn64/96 한 칸, 누름 유지·잘못된 방향, 발사·패들 반사·멀티볼의 1/2 소단계 이동, 벽·천장·벽돌·왼쪽 벽돌·라이프 판정을 검증했다.
- Chrome 로비 실제 진입: 꿀 v3 기본90 및 75입력+15자동=90계단/900점, 키·터치 한 번 전환 한 칸/잘못된 전환 추락, 꿀 v1/v2 및 통통 v1 pending 복구·기존 모드/버전 순위·신규 시작, 통통 v2 발사 로그의 서버/클라이언트 재생 및 신규 순위 저장을 통과했다. 관련 기존 꿀 PC/터치(320/390)/통통 패들 회귀도 통과했다.
- 통통 새 브라우저 테스트의 최초 실패는 100tick 저장 시점에도 공이 남아있다고 가정한 것이다. 빨라진 공이 고정 패들을 놓쳐 생명 1개를 잃는 정상 결과가 서버/클라이언트와 일치했다. 발사 직후 10tick 궤적 비교와 전체 서버 재생 비교로 수정해 통과했다. 제품 코드를 바꿔 실패를 숨기지 않았다.
- `npm run build --prefix frontend` 제품 TypeScript/Vite 통과. `.vercelignore`로 필터링한 별도 `/private/tmp/playpop-final-package-napoj4vx`에서도 fixture가 없는 상태로 빌드 통과, 원본과 산출물 49파일 SHA-256 모두 동일. tsconfig/test:types/ignore/의존성·lock 변경 없음.
- `git diff --check` 통과. GitHub 비대화형 실제 인증 `dandihara`, `dandihara/cross-puzzle` push 권한 확인(자격 값 출력 없음).

## 남은 검토

WebKit 추가 진입 점검 결과와 최종 SHA/게시 여부는 아래 후속 체크포인트에 기록한다. 실제 보호 Preview 왕복, 실기기 iPhone/Android 터치·체감 난도/장시간 공 궤적, 독립 QA는 이 로컬 개발 검증으로 대체하지 않는다. 기존 Claude CLI는 PATH에 없어 해당 CLI 리뷰를 실행하지 않았다. 정확한 게시 SHA를 FE 개발 검토에 인계하고 양쪽 합의 후 독립 QA에 전달한다. main 병합·배포는 별도 Deployer가 승인된 절차로 수행한다.

### WebKit 진입 차단 (개발 합의 전 해소/분류 필요)

추가 WebKit 실행에서 규칙 테스트에 도달하기 전에 `.cabinet-honey button`의 정상 클릭이 `html intercepts pointer events`로 60초 만료됐다. 1440×1100 데스크톱에서는 첫 테스트 실패 후 반복 실행을 중단했고(1실패/1중단/8미실행), 기존 mobile config를 확장한 390×844·isMobile·hasTouch의 단일 전환 테스트도 같은 로비 클릭에서 실패했다. 강제 클릭, DOM 클릭, 직접 게임 우회 진입은 하지 않았다. `test-results/honey-version-honey-v3-sin-441ed-mbs-exactly-once-with-touch/`의 screenshot/trace는 Git에 넣지 않는다. 화면에는 로비 버튼이 정상 표시되지만 hit-test가 차단된다. 이 후보에서 새로 생긴 회귀인지 기존 로비/WebKit 문제인지는 미확정이며 FE가 동일 SHA에서 분류해야 한다. WebKit 통과나 출시 준비 완료로 보고하지 않는다.

재현 명령:

```sh
# 임시 SQLite 서버에서 해당 후보의 frontend/dist 제공, 운영 설정 사용 금지
CI=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:57735 frontend/node_modules/.bin/playwright test --config frontend/playwright.config.ts --browser webkit frontend/e2e/honey-version.spec.ts --grep 'single turn climbs exactly once with touch' --max-failures=1
```

서버 주소는 로컬 임시 서버 재개 시 새 포트로 바꾼다. 390 mobile 재현에 쓴 `/private/tmp/playpop-final-tuning-browser/webkit.config.ts`는 기존 `playwright.webkit.config.ts`를 확장하며 testDir/testMatch/grep과 로컬 baseURL만 변경한다. 앱 승인 대기는 관측하지 않았다.

### 로컬 계정 생성 한도와 재검증 경계

같은 임시 SQLite 서버에서 여러 차례 테스트 계정을 만들자 최종 Chrome 묶음은 3통과 뒤 7개가 공통 fixture의 `/api/devices` 429로 진입하지 못했다. 규칙/인가/속도 제한 코드는 변경하지 않았다. 해당 임시 서버를 종료하고 새 빈 SQLite/새 포트의 동일 후보 서버로 묶음만 재검증한다. 이 테스트 환경 교체는 운영 데이터/설정과 관계없으며 최종 결과는 아래 게시 체크포인트에 남긴다.

### 최종 개발 체크포인트

새 빈 SQLite 서버 `http://127.0.0.1:58079`에서 위 Chrome 묶음 10개 모두 통과(23.7초)했다. 제품 규칙의 마지막 변경 후 Python/TS는 27/23 통과했고 이후 제품 코드는 소단계 설명 주석만 추가했다. 최종 `git diff --check`도 통과했다. 기능 브랜치 게시 대상은 이 문서와 세 항목의 규칙/API 버전·생성 타입·도움말 및 관련 회귀/골든뿐이다. 새 SHA는 커밋 후 로컬 `docs/Codex-return.md`와 FE 인계 메시지에 기록한다. WebKit 진입 차단은 미해결이며 독립 QA·main·배포 승인으로 간주하지 않는다.
