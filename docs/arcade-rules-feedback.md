# 꿀 코스·기본 게이지 변경 — 편집 전 호환 계획

기준 부모: 7b9edd08c58f7672ec5d05d129cb155604c7db26. 별도 codex/arcade-rules-feedback에서 remote/upstream·clean 및 pull --ff-only 확인 후 진행한다. 낱말/도전장/코디 변경을 포함하지 않는다. FE는 ArcadeGame/Canvas/CSS/E2E, BE는 Python/TS 엔진·API·규칙 테스트·생성 API 계약 파일을 담당한다.

## 기록 및 구 클라이언트 호환

- 기존 arcade-v1 상태(내부 버전 표시 없는 상태 포함)는 원래 course와 drain20~25로 계속 재현한다. 저장된 run/점수/주간 기록을 삭제·재계산하지 않는다. 종료 응답 유실 후 같은 청크의 멱등 재시도도 유지한다.
- 새 honey-v2는 start body의 rules_version 명시로만 선택한다. 누락은 arcade-v1을 유지해 이전 JS가 새 규칙을 잘못 예측하지 않도록 한다. 생성 요청 지문에서 null 및 명시적 arcade-v1 필드를 제외해 구 생성 receipt와 호환한다.
- leaders도 rules_version 누락은 기존 v1, 명시한 버전만 조회한다. 신규 꿀 주간 seed/순위는 honey-v2로 분리하고 기존 v1 조회를 유지한다. 개인 최고/앨범은 기존 누적 자료를 보존하며 다른 게임 규칙·순위는 arcade-v1 그대로다.
- 새 꿀 state에만 rules_version=honey-v2를 담는다. 없는 상태는 v1이다. FE는 currentVersion(kind)를 시작/새 규칙 순위 조회에 사용하고 Canvas는 state.rules_version(누락 시 arcade-v1)으로 course를 선택해야 한다. 기존 run 완료 후 순위는 해당 run.version으로 조회해야 하며 새 주간과 섞지 않는다. BE 단독 커밋은 FE 채택 전 새 규칙을 자동 활성화하지 않는다.
- 지원하지 않는 버전은 새 저장을 거절하되 저장된 자료는 보존한다. 기존 1시간 run 수명·주간 8초 중단/3초 선행 제한·250tick 청크·50Hz는 변경하지 않는다.

## 수치 및 결정적 코스

기본 drain만20→60(3배). 200계단마다 +1, 추가량 최대+5는 유지하므로 총 drain은60~65(75가 아님). 용량30000, 꿀통24계단마다 전량 회복, 무적15계단 자동 상승 중 소모0·4tick마다1계단은 유지한다. 무입력 초반 생존은30초→10초이며 실제 사람 난도는 별도 QA가 필요하다.

기존 이번 주(2026-11-30 시작) v1 seed2950641116의 첫1000계단은 동일 방향 연속 길이10/15/20/35/40에 집중된다. 새 코스는 첫3계단 안내 후, seed/8계단 구간 번호를 32bit 정수로 혼합해 14개 균형 패턴과 방향을 선택한다. 각 구간4좌/4우, 구간 끝/처음 연속은 최대2로 제한해 전체 연속 길이는 최대4이다. stateless O(1) 조회라 렌더·서버 재현이 프레임 속도/호출 순서에 의존하지 않는다. 방향 전환+오르기 입력을 결정적으로 구성해 불가능한 규칙 입력이 없는지 검증한다. 사람 반응 속도 보증으로 확대하지 않는다.

통통브릭 테두리/공 문제는 FE가 렌더 프레임/좌표계 불일치로 재현했고, 블록팡 짧은 좌우 입력은 FE가 프레임 사이 keydown/up 손실로 재현했다. 현재 물리/blocks_tick 변경 근거가 없어 BE는 해당 규칙을 바꾸지 않는다. FE 결과로 엔진 결함이 확인될 때만 별도 버전 계획을 추가한다.

## 2026-12-06 재개 체크포인트

- 기존 codex/arcade-rules-feedback의 미커밋 Python/API 변경을 보존하고 pull --ff-only 성공. HEAD/upstream은7b9edd08c58f7672ec5d05d129cb155604c7db26.
- Python 및 TS에 legacy arcade-v1/honey-v2 분기, 새14패턴·base60 구현 중. 기존 API 회귀9 passed / Firestore8 skipped (0.44초). 신규 규칙 parity·신규 버전 API/receipt·실제 게임 진입 검증 및 OpenAPI/타입 재생성은 아직 남았다. TS의 기존 drain25 기대 테스트도 새65와 legacy25를 나누어 갱신해야 한다.
- 수정 파일: backend/arcade_rules.py, backend/arcade_api.py, frontend/src/arcadeEngine.ts, 이 문서. FE 소유 파일은 변경하지 않았다. 미검증 상태로 커밋·push하지 않았다.
- v1 편집 전 재현 골든7개: /private/tmp/playpop-honey-feedback/legacy-goldens.json. 다음 단계는 이를 고정 회귀에 추가하고 양 언어·버전별 parity와 API 멱등/순위 분리 확인, FE 계약 통합 후 실제 진입 테스트다.
- 낱말 의미 교정은 별도 브랜치에 이미8c6490b3535441e665250771ad58847e1cf47412로 정상 푸시됨(부모60b94e5). 최종 관련 SQLite/Firestore31 passed, QA 재검증 전 승인 아님. 두 후보를 결합하지 않는다.

## 2026-12-06 한도 조절 안전 체크포인트

- BE 커밋 b5422c4833190a8efefb4e8f88fad777d51f3efb (부모7b9edd0): v1 골든7개, honey-v2 코스/기본 drain60, 버전 협상·구 receipt·버전별 순위. 기존 API+신규 회귀는 실제 localhost demo Firestore까지21 passed / 0 skipped (4.86초). BE 단위/parity21 통과 및 API 생성물·빌드 통과.
- FE b69325a36d8378efafe204979f3a163605fe5ed2를 충돌 없이 cherry-pick한 통합 HEAD a610d42caa104fe0dd60b2ee5a52aca371a0eaac. FE 원본 브랜치 변경 없음. 통합 프런트 단위23 통과, 타입/Vite 빌드 통과.
- FE가 동의한 미커밋 보완: ArcadeGame.tsx refresh(reportError,version), 종료/복구는 next.version 순위, intro 복귀는 현재 규칙 순위 재조회·이전 목록 비움, 기존 요청 세대 가드 유지. frontend/e2e/honey-version.spec.ts 추가.
- 실제 로비→v1 종료 pending 복구→v1 순위 best10→다시 하기→v2 순위 best null→v2 시작/저장 E2E 한 건만 실행: 1 passed (2.8초). 명령: PLAYWRIGHT_BASE_URL=http://127.0.0.1:60134 ./node_modules/.bin/playwright test e2e/honey-version.spec.ts --grep 'v1 lost finish' --output=/private/tmp/playpop-honey-integration-znemap6t/version-result --reporter=list. SQLite/결과는 해당 임시 폴더. 서버 종료. emulator도 종료.
- honey-version.spec.ts 첫 테스트(v2 실제75+15계단·drain60·주간 저장)는 아직 미실행. 기존 FE 전체 E2E 일부는 새 버전 query 및 새 코스에 맞춘 기대값 조율이 필요하다. 이 구간에서는 범위를 넓혀 실행하지 않았다. 독립 QA·실기기·운영 검증/승인 아님.
- 한도 실제 조회: 5시간88%사용(12%잔량), 주간14%사용(86%잔량). 사용자 지시의 잔량20% 아래이므로 새 구간 시작하지 않고 안전 정리. 리셋 크레딧 소비 안 함.
- 작업은 codex/arcade-rules-feedback에 보존. 아직 원격 게시하지 않았고 upstream은 기존 preview-namespace-guard이므로 재개 시 무심코 기본 push하지 말 것. 남은 변경은 git diff와 untracked spec으로 보존됐으며 신규 작업 폴더 생성 불필요.
- 재개 순서: 실제 잔량 확인 → 같은 worktree 상태 확인 → /private/tmp/playpop-honey-feedback/serve.py로 새 임시 SQLite 서버 시작 → honey-version.spec.ts 첫 v2 실제 진입 테스트만 실행 → FE와 통합 SHA/기존 E2E 기대값 합의 → 검증 범위에 맞춘 커밋·명시적 HEAD:refs/heads/codex/arcade-rules-feedback 정상 push → QA 인계. main/운영 DB/배포 금지 유지. 의존성 링크는 재현용으로 현재 남아 있으나 절대 stage하지 않는다.

## 2026-12-06 갱신 후 최종 통합 개발 검증

기존 HEAD a610d42와 미커밋 보완을 보존하고 `/private/tmp/playpop-honey-feedback/resume-preserved.patch` 및 spec 백업 후 같은 worktree에서 pull --ff-only 성공을 확인했다. 새 작업 폴더/브랜치를 중복 생성하지 않았다. 아래 결과가 앞선 중단 기록을 대체하는 최신 개발 상태다.

- 통합 계보: 기준7b9edd0 → BE b5422c4833190a8efefb4e8f88fad777d51f3efb → FE b69325a의 동일 패치를 cherry-pick한 a610d42caa104fe0dd60b2ee5a52aca371a0eaac → FE가 동의한 복구 버전/입력 모드 순위 보완. 원본 FE 브랜치 및 낱말 브랜치를 수정하지 않았다.
- FE 협의에 따라 결과/복구는 next.version과 next.input_mode로 순위를 조회하고 서버 응답 input_mode로 제목을 표시한다. intro에서는 선호 입력 모드를 유지한 채 현재 규칙 순위를 다시 읽고 이전 목록을 비운다. 기존 요청 세대 가드를 유지한다. 기존 E2E의 직접 honey 순위 조회3곳만 currentVersion을 명시했다. 코스/터치 turn은 FE 커밋에 이미 있어서 재작성하지 않았다.
- 최종 통합 프런트 단위/parity **23 passed**, TypeScript/Vite build 통과. 기존 API/신규 버전 실제 SQLite+Firestore **21 passed / 0 skipped** 증거는 BE b5422c4의 동일 서버 코드에 연결되며 이후 서버 변경은 없다.
- 최종 Chromium 관련 **6/6 (21.5초)**: 새 v2 실제 로비 진입·base60·75계단+자동15·900점/버전 분리, v1 pending 복구, 기존 꿀 키보드/터치320·390, 응답 유실 재전송, 이전 입력 모드의 늦은 순위 응답 차단.
- 최종 Mobile WebKit 핵심 **2/2 (10.5초)**: 동일한 v2 실제 플레이 및 v1 복구/순위 전환. v1 복구는 저장된 touch 기록과 현재 keyboard 선호가 다른 경우로 강화했다. 원래 v1 best10·종료 기록을 유지하고 touch 제목/순위를 확인한 뒤 intro에서 keyboard/v2 best null로 전환·새 v2 시작/저장을 확인한다. 클라이언트 final score 주입 없이 실제 입력과 서버 재현 결과를 검증했다.
- 임시 SQLite/서버: http://127.0.0.1:63361, `/private/tmp/playpop-honey-integration-xhbsz5rg/test.sqlite3`. 결과: 같은 폴더 final-chrome, final-webkit. WebKit 임시 설정: `/private/tmp/playpop-honey-feedback/webkit.config.ts`. 새 클라우드 연결/자격/운영 데이터 없이 기존 로컬 의존성을 재사용했다. 전체 앱/원격 CI/실물 휴대전화/보호 Preview를 이번 좁은 검증으로 승인하지 않는다.
- 이번 갱신 뒤 실제 한도를 구간 전에 확인했고 5시간 잔량99%→94%→78%로 20% 이상이었다. 리셋 소비 없음. 한 번에 한 검증 묶음만 실행했다.

### QA 인계와 남은 한계

신규 규칙은 honey-v2 선택을 명시한 새 FE에만 배정된다. 기존 버전/미표시 상태·생성 receipt·pending 청크·v1 주간 기록은 그대로 유지하며 삭제/재계산하지 않는다. 타 게임 물리와 규칙 버전은 바꾸지 않았다. 개인 최고/앨범은 기존 누적 자료를 유지한다. 기본 drain만3배이고 추가 증가/상한+5/꿀통/무적 정책은 앞 절과 동일하다.

새 코스의 논리적 입력 가능성과 결정적 양 언어 재현, 실제 두 브라우저의75+15계단은 확인했지만 사람 반응 속도·난도/장시간 체감은 별도 QA/사용자 검수가 필요하다. 표시/입력 변경의 최종 시각 승인·실기기·전체 앱 회귀 범위도 독립 QA가 정한다. FE가 정확한 게시 SHA를 최종 검토해 양쪽 개발자가 동의한 뒤 독립 QA를 시작한다. 기능 브랜치 게시만 수행하며 main/운영 DB/배포는 변경하지 않는다.
