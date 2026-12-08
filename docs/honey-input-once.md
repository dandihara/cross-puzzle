# 꿀따러가세 포인터 후속 클릭 중복 방어

기준 `e50849b292d8da141f07c867eeb6c2b95f9237a0` (`origin/main`). 격리 worktree `honey-input-once/cross-puzzle`, 기능 브랜치 `codex/honey-input-once`. 원본 main의 미커밋 파일은 변경하지 않았다. upstream 확인 및 `git pull --ff-only` 성공 후 작업했다.

## 재현 구분

실제 로비 → 꿀따러가세 → 모바일 터치 → 게임 시작 경로를 사용했다. Chrome·Mobile WebKit의 일반 빠른 12회 입력(코스에 따라 동일/교대 버튼 선택), 길게 누름, 단독 보조기술 형태의 detail=0 클릭과 포커스된 Enter 활성화는 수정 전에도 횟수가 맞았다. 따라서 실제 폰 신고의 원인을 확정했다고 주장하지 않는다.

다만 pointerdown에서 이미 pulse를 넣은 후 후속 클릭의 detail=0이면 같은 제스처가 또 pulse를 넣는 경로는 존재한다. 정상 native tap의 후속 click을 capture 단계에서 detail=0으로 바꾸는 명시적 진단 주입으로 두 엔진 모두 한 번 입력→2계단(기대1)을 재현했다. 실제 브라우저가 원래 그 detail을 생성했다고 주장하지 않는다. 강제 클릭/직접 게임 진입/엔진 상태 조작은 사용하지 않았다.

## 최소 수정

Honey에만 버튼별 pointer 처리 표식을 두고 후속 click을 중복 입력으로 넣지 않는다. click의 pointerType도 확인해 겹친 포인터의 후속 클릭을 구분한다. Enter/Space 활성화와 pointercancel은 표식을 해제해 독립적인 비포인터 클릭을 보존한다. 시간 디바운스나 입력 간격 제한은 추가하지 않았다. 다른 게임의 동작 분기는 그대로다.

규칙 엔진·API·저장 형식·버전·게이지·코스는 변경하지 않았다. 방향전환+한 칸, 성공 수동 한 칸+600/30000, 75계단 이후 자동15계단 및 주간/이전 기록 정책을 유지한다.

## 개발 검증

- 수정 전: Chrome/WebKit 6건 중 일반/키보드4 통과, detail=0 후속 클릭 진단2 실패(1회→2계단).
- 수정 후 최종: 9 통과, WebKit 멀티터치1 미검증(skip). 일반 연타/길게 누름, 단독 클릭/Enter, 취소 후 재입력, 후속 클릭 중복 방어, Chrome CDP 겹친 실제 터치 접촉을 확인했다.
- Chrome 취소는 실제 CDP touchCancel, WebKit 취소는 native mouse down에 pointercancel 주입이다. WebKit 물리 터치 취소/멀티터치 검증으로 간주하지 않는다.
- 기존 Chrome 회귀8/8: 게이지 회복 키보드/터치, 자동15계단·주간900점, v1 pending 복구, 통통브릭 패들 재잡기 세로/가로, 블록팡 떼기/취소/재입력 세로/가로.
- 새 검사는 기존 new-arcade.spec.ts에 포함했다. 두 엔진 모두25건 수집 확인, 합친 핵심 진단 Chrome/WebKit2/2 통과.
- 제품 타입/빌드 및 테스트 타입·단위/parity23/23 통과. 처음 단위 실행은 Python PATH 부재로21통과2실행실패, 기존 venv를 PATH에 추가해23통과했다. 처음 E2E는 새 worktree의 제품 빌드 부재로 로비 진입 전 중단했고, 빌드 후 재현 결과와 분리했다.

증거: 수정 전 `/private/tmp/playpop-feedback-r6i016f3/before`, 최종 `/private/tmp/playpop-feedback-d1nodnxm/{after,compat,merged}`의 trace·이벤트 첨부. 임시 SQLite/테스트 계정만 사용했다. 초기 환경 실패는 `/private/tmp/playpop-feedback-1jf9lzqn/before`에 별도 보존했다.

실제 휴대폰, 보호 Preview, 전체 앱 회귀와 독립 QA는 미검증이다. 실제 폰에서 정상 detail=1 제스처만으로 과다 이동이 계속되면 해당 기기의 이벤트 순서/보조기술 상태와 자동15계단 여부를 추가 분류해야 한다. 기존 QA 통과를 이번 후보 승인으로 대체하지 않는다. main·운영·배포는 변경하지 않았다.
