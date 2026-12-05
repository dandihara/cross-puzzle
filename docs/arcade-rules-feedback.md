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
