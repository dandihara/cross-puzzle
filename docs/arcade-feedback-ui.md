# 아케이드 사용자 피드백 FE 수정

기준: `7b9edd08c58f7672ec5d05d129cb155604c7db26`. 독립 `codex/arcade-feedback-ui` 작업이며 재진입·코디샵·웹 리뉴얼·낱말 변경을 포함하지 않는다. 운영 데이터·main·배포 변경 없음.

## 원인과 변경

- 통통브릭: 물리는 1000×1400인데 기존 그림은 원점부터 0.6배, 프레임은 (10,12)~(590,826)이었다. 정상 공 x=14에서도 그림 왼쪽이 0이 되어 프레임 x=10을 침범했다. 전체 물리 영역을 프레임 내부로 변환하고 공/아이템/효과를 같은 영역으로 clip한다. 물리 좌표·충돌 규칙은 수정하지 않았다.
- 패들 터치는 slider DOM 폭 대신 실제 canvas의 object-fit 여백과 그려진 프레임을 기준으로 좌표를 변환한다. 작은 가로 화면과 리사이즈에서 같은 시각 위치가 같은 world target을 뜻한다. 68px 영역과 발사 버튼 분리는 유지한다.
- 꿀 아이템: 각 계단 직후 아이템을 그리면 뒤에 그리는 계단이 가릴 수 있었다. 모든 계단을 먼저 그린 다음 아이템을 그리며, 중앙 하단을 해당 계단 tread에 둔다. 아이템 종류/지급 위치/점수 규칙은 그대로다.
- 조작 감지: primary coarse pointer 또는 터치 지원 모바일/iPadOS 힌트로 초기값을 제안한다. Windows의 touch 지원만으로 모바일로 간주하지 않는다. 하드웨어 증명은 아니며 수동 전환을 유지한다. 명시적 선택은 로컬 입력 선호로 저장해 새로고침 뒤에도 유지한다. 계정/기록은 바꾸지 않는다.
- 블록팡: 20ms 프레임 전에 keydown/up 또는 pointerdown/up이 끝나면 held 값만으로는 입력이 유실된다. 짧은 방향 입력도 순차 큐에 보존하고 같은 방향의 별도 누름 사이에 release tick을 둔다. 원래 엔진의 held 반복(5 ticks=100ms)은 바꾸지 않는다.

## 백엔드 버전 계약

- FE는 `arcadeEngine.ts`/`arcade_rules.py`를 수정하지 않는다. BE 담당의 꿀 패턴·게이지 변경과 별도 커밋이다.
- 엔진에 `currentVersion(kind)` export가 있으면 start body와 leaderboard query에 해당 `rules_version`을 보낸다. 기존 엔진에는 이 export가 없으므로 기존 payload/query를 유지한다. 정적 누락 export 경고 없이 빌드된다.
- 꿀 Canvas는 `course(seed,index,state.rules_version ?? 'arcade-v1')`를 사용한다. 기존 state의 버전 누락을 새 꿀 코스로 그리지 않는다.
- BE가 제안한 `honey-v2`의 실제 결합 SHA, 기존 v1 pending 재전송, 새 v2 시작/순위 분리·게이지는 통합 후보에서 추가 검증해야 한다. 이 독립 FE 증거를 새 규칙 승인으로 확대하지 않는다.

## 개발 검증과 증거

- 타입 검사/Vite 빌드, 프런트 단위 **22/22** 통과. canvas 변환/clip과 꿀 아이템 draw 순서·하단 앵커 검사 포함.
- Chrome: 사용자 피드백 신규 4건 포함 아케이드 **14/14**, 실제 키·터치 계측 추가 **1/1**. 최종 선호 저장·버전 호환 코드 반영 후 관련 **5/5** 통과. 전체 앱 CI 중복 실행은 하지 않았다.
- WebKit 최초 **15/15**, 최종 선호 저장·버전 호환 코드에서도 **15/15** 통과(22.8초, 실패/skip 0).
- 이후 짧은 왼쪽 누름 다음에 오른쪽을 계속 누르는 반대 방향 우선순위를 보정했다. 큐의 이전 왼쪽을 나중 held 오른쪽이 덮지 않게 하며, 추가 회귀는 Chrome **1/1**, WebKit **1/1** 통과. 마지막 변경 뒤 빌드도 통과했다. 묶음별 증거를 합쳐 동일 SHA 전체 재실행으로 표시하지 않는다.
- 실제 로비→게임 선택→시작→입력→저장→서버 run 조회를 사용한다. 브라우저의 실제 키·터치 탭과 프레임 사이 3회 눌림을 별도로 검사했다. WebKit 계측에서 키 이벤트 6개가 4ms 안에 들어와도 3칸 이동이 저장됐다. 실물 휴대전화 입력 지연 측정은 아니다.
- 브라우저/실행 묶음별 새 임시 SQLite, 클라우드 자격 환경 제거, 127.0.0.1 빈 포트를 사용했다. 계정 발급 제한을 완화하지 않았다.
- 증거 디렉터리: `/private/tmp/playpop-feedback-uh_xybt0`(Chrome), `/private/tmp/playpop-feedback-etnvi3mz`(WebKit·최종 Chrome), `/private/tmp/playpop-feedback-9ock3cmh`(최종 WebKit). JSON reporter에 입력 시각·화면 기하가 포함된다.
- `.local/screens/honey-item-anchor-{chromium,webkit}.png`, `bricks-touch-v1.png`, `bricks-target-{568,390,1440}-{chromium,webkit}.png`를 육안 확인한다. 캡처/DB/로그는 Git에 포함하지 않는다.

남은 QA: 실제 iPhone/Android의 회전·주소창·손가락 이동/취소, 장시간 공 궤적과 화면 경계, 보조기술, BE 새 규칙과 결합한 v1/v2 호환, 보호 Preview 왕복. 독립 개발 검증은 출시 QA 승인이나 배포 완료가 아니다.
