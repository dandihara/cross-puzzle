# 공통 서버와 게임 확장

## 현재 경계

웹과 모바일 브라우저는 같은 공개 주소의 화면·API에 접속한다. 정적 Preact 빌드와 FastAPI가 같은 origin에서 동작한다. native 모바일 앱은 후속 단계이며, 동일한 서버 기능을 사용할 인증 어댑터가 필요하다. 현재 네이티브 앱을 출시한 것으로 주장하지 않는다.

| 영역 | 현재 구현 | 후속 확장 |
|---|---|---|
| 공통 프로필 | `/api/devices`, `/api/me`, `/api/link-codes` | 복구/로그인, 장착·소유권, 제재/관리 |
| 게임 발견 | `frontend/src/registry.ts`의 상태·모드·인원·전송·진입점 | 서버 레지스트리/점검 상태 |
| 십자말 | 60단계·서버 기준 300초, `backend/stages.py`와 순수 규칙. 기존 daily 기록 보존 | 문제 운영/검수·난도 평가 |
| 오목·오델로 | 순수 규칙·컴퓨터 상대·한 기기 2인·초대 코드 온라인 대국 | 자동 매칭 |
| 저장 | 기존 progress/actions, stage_runs/stage_progression/stage_actions, 로컬 대국과 온라인 방별 기록 | 보관·삭제 정책 |
| 멀티플레이 | `backend/board_rooms.py`의 HTTP 방 API·서버 권위 판정·제한 폴링 | 측정 후 WebSocket·구독 도입 판단 |

로비의 세 게임은 별도 lazy 모듈로 실제 실행된다. 각 게임은 공통 프로필 변경과 로비 복귀 콜백을 받는다. 오목·오델로는 컴퓨터, 한 기기 2인, 초대 코드 온라인 대국을 지원한다. 현재 온라인 계약은 [온라인 대국 규격](board-online.md)에 기록하며, [남은 작업](remaining-work.md)에서 미검증·후속 범위를 관리한다.

공통 API 클라이언트는 게임 경로를 자동으로 추측하지 않는다. 십자말 모듈이 명시적으로 자신의 네임스페이스를 호출하며 임시 입력/재시도 캐시도 게임·계정·도전을 구분한다. 다른 게임의 기록을 우연히 읽거나 덮어쓰지 않도록 한다.

## 계정과 보안

쿠키에는32바이트 무작위 세션 비밀만 넣고 HttpOnly/SameSite=strict를 적용한다. HTTPS origin에서는 Secure도 설정한다. DB에는 토큰의SHA-256해시만 저장한다. 브라우저 localStorage에는 인증 토큰이 없다.

수정 API는 정확한 Origin과JSON을 요구하고8KiB로 요청을 제한한다. 공개 프록시의 임의 X-Forwarded-For는 신뢰하지 않는다. 현재 제한은 서버가 관측한 접속 IP와 계정에 적용하므로 단일 reverse proxy 뒤에서 운영하려면 신뢰 프록시/관측 IP 설정을 별도로 검토해야 한다.

12자리 이어하기 코드는 무작위 생성·해시 저장·24시간 만료·한 번 소비다. 새 코드가 이전 코드를 대체한다. 교환 트랜잭션에서 대상 계정을 확인하고 코드를 소비하며 두 계정의 기존 세션을 해제한 후 대상 계정의 새 세션을 발급한다. 현재 기기의 기록은 삭제하지 않지만 대상 계정에 합산하지 않는다.

## 기록과 동시성

SQLite WAL, busy_timeout, BEGIN IMMEDIATE와 revision 조건 UPDATE를 사용한다. 요청ID+전체 입력 fingerprint를 저장해 동일 재전송을 중복 계산하지 않는다. 같은 요청ID에 다른 입력은 거절한다. 서버는 solved/score/items/timer를 직접 계산하며 클라이언트가 보낸 점수·시간 같은 필드는 스키마에서 거절한다.

Firestore 백엔드(`backend.firestore_app`, `NATMAL_STORAGE=firestore`)는 같은 계약을 서버 전용 트랜잭션으로 구현한다. `UnitOfWork`가 모든 read가 끝난 뒤에만 write를 flush해 Firestore의 "read-after-write 금지" 제약을 지킨다. hot counter 재시도는 fresh 트랜잭션 + bounded jitter로 lock-step 재시도를 피하고, 6회를 초과하면 사용자에게 재전송을 요청한다. 네임스페이스는 `cross_puzzle_v1`(운영)과 `cross_puzzle_test_<uuid>`(에뮬레이터 테스트)로 분리된다. SDK가 아닌 ADC 또는 서비스 계정만 사용하며 비밀은 클라이언트로 내려가지 않는다.

localStorage는 서버 원본의 대체물이 아니다. 최근 진행 화면 캐시와 아직 저장되지 않은 입력을 보관하고, 응답이 불확실한 요청은 원래 ID/내용 그대로 확인한다.409에서는 최신 서버 상태를 채택하고 충돌을 알린다. 임시 입력은 저장 당시와 서버 revision이 맞을 때만 복원한다.

현재 화면은 순차 스테이지를 사용하며 XP·계급·연속 출석을 표시하지 않는다. 새 스테이지는 XP를 생성하지 않고 기존 daily 기록은 보존한다. 공통 보상 원장은 현재 구현 범위가 아니다. 서로 다른 게임 점수의 max/합산으로 계정 기록을 만들지 않는다.

## 아바타 확장

개인 아바타는 사람이다. gender/hair/outfit/bottom/shoes/hat/hair_color/eyewear/neckwear/gloves/held 과 4색 액자를 서버 검증 후 저장하며 성별에 맞는 머리 조합만 허용한다. v3에서 기존 avatar/frame 열을 역사적 선택으로 보존하고 11개 사람 코디 열을 추가했다. 현재 SQLite 마이그레이션은 v4까지 적용한다. 기존 닉네임·낱말 기록을 유지한다. 12지신은 개인 프로필과 별개인 흑/백 대국 말 스킨이며 매치 시작 시 선택한다. 모두 기본 무료이며 가짜 상점·결제는 없다.

유료·해금 의상이나 소품을 추가할 때 catalog / account_inventory / equipped_slots / reward_ledger로 분리한다. 모든 게임이 같은 HumanAvatar renderer를 사용한다. 코디와 말 선택은 점수·승리 규칙을 바꾸지 않는다.

## 대국과 사운드

board_matches/board_actions는 기기·게임별 소유권, revision과 요청 fingerprint를 검증한다. 컴퓨터 응답은 사람 착수와 한 트랜잭션이며 별도 모델 호출이 없다. 새 대국은 이전 진행을 abandoned로 보존한다. 종료한 대국은 변경할 수 없다. 대국에는 아직 XP 보상을 지급하지 않는다.

사운드는 생성 시 내려받아 저장한 정적 파일이며 플레이 중 Sonilo 호출은 없다. 로비 BGM과 서버 승인 착수 피드백만 연결한다. 사람+컴퓨터의 한 응답에는 효과음도 한 번만 재생하며 불확실한 요청 재전송은 무음이다. 기본 꺼짐, 사용자 동작 뒤 재생, 개별 설정 저장, 화면 이동·백그라운드 정지를 적용했다. API 키는 프런트·DB·저장소에 넣지 않는다.
