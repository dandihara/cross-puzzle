# Vercel 1차 공개와 추후 앱·EC2 확장

확정 구성은 **Vercel 정적 프런트 + Vercel Functions의 FastAPI + Firebase Cloud Firestore**입니다. EC2 가상머신을 Vercel에서 제공받는 구성이 아닙니다. 배포별 검증 결과는 [문서 안내](README.md#배포검증-이력), 미완료 범위는 [남은 작업](remaining-work.md)에서 확인합니다.

## 배포 경로

작업 공간 `dandihara-3107`, 프로젝트 `cross-puzzle`, 운영 origin `https://cross-puzzle.vercel.app`을 사용합니다. 루트 `vercel.json`이 frontend 설치·빌드·정적 산출 경로와 `/api/*`의 Python 함수 연결을 정의합니다. `api/index.py`가 Firestore 앱을 생성합니다. SQLite를 Vercel의 영구 DB로 사용하지 않습니다.

Firebase 프로젝트 `moon-play-77fcc`의 Standard `(default)` DB는 `asia-northeast3`(서울)에 생성했습니다. Spark 무료 요금제를 유지하며 백업·TTL·유료 업그레이드를 활성화하지 않았습니다. 초기 규칙은 모든 클라이언트 읽기·쓰기를 거부하고 서버 서비스 계정으로만 접근합니다. 데이터는 `cross_puzzle_v1/arcade` 아래로 격리합니다.

| 서버 환경변수 | 용도 |
|---|---|
| `APP_ORIGIN` | 명시한 정확한 origin 우선. Preview에서 미설정 시에만 검증된 `VERCEL_URL`에 `https://`를 붙임; 운영·로컬은 기존 명시 설정 필수 |
| `NATMAL_STORAGE=firestore` | 영속 Firestore 선택 |
| `FIREBASE_PROJECT_ID` | Firebase 프로젝트 식별 |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Vercel Secret; 프런트 번들·Git에 포함하지 않음 |
| `FIRESTORE_NAMESPACE` | `VERCEL_ENV=preview`에서는 `cross_puzzle_test_…` 형식의 명시적 값 필수. 운영·비-Preview 기본값은 `cross_puzzle_v1` 유지 |

미리보기는 별도 정확한 `APP_ORIGIN`과 데이터 영역을 설정한 뒤 배포한다. 운영 origin을 넓게 허용하거나 운영 이용자 데이터를 미리보기에서 쓰지 않는다. 같은 Firebase 프로젝트의 서버 자격 증명을 쓰더라도 해당 미리보기 데이터만 생성하며, 클라이언트에는 자격 증명을 전달하지 않는다.

Vercel의 [시스템 환경변수](https://vercel.com/docs/environment-variables/system-environment-variables) `VERCEL_ENV=preview`에서는 namespace가 없거나 위 형식에 맞지 않으면 자격 처리·DB 클라이언트 생성 전에 기동을 거부한다. QA 후보마다 새 테스트 namespace를 지정하고 재사용 여부를 배포 담당자가 확인한다. 형식 검사는 후보별 고유성을 자동 증명하거나 서버 자격 증명의 IAM 권한을 축소하지 않는다.

Firestore 앱 origin 우선순위는 함수의 명시 인자 → 비어 있지 않은 `APP_ORIGIN` → Preview에 한정한 시스템 `VERCEL_URL`이다. 마지막 경로는 단일 DNS label(1~63자)의 `*.vercel.app` hostname만 허용하고 정확히 `https://HOST`를 사용한다. 경로·포트·scheme·와일드카드·여러 host·외부 도메인·하위 도메인 중첩은 거부한다. 누락/오류 시 DB 초기화 전에 기동 실패하며 운영 URL로 폴백하지 않는다. 요청 Host, X-Forwarded-Host, Origin과 VERCEL_PROJECT_PRODUCTION_URL은 설정값 생성에 사용하지 않는다. 기존 명시 APP_ORIGIN이 있으면 자동 URL보다 우선하므로 배포 담당자는 Preview에 운영 APP_ORIGIN을 물려주지 않아야 한다.

공식 문서는 VERCEL_URL이 build/runtime에 제공되는 scheme 없는 배포 도메인임을 명시하지만 Standard Deployment Protection과 함께 사용할 수 없다고도 안내한다. 보호 방식에 따라 시스템 값이 제공되지 않으면 이 경로는 실패하며, 보호를 해제/우회하거나 별칭을 자동 추가하지 않는다. 실제 프로젝트의 시스템 환경변수 노출·보호 호환성은 배포 담당자의 별도 확인 대상이다.

Sonilo 키는 배포 환경에 필요하지 않습니다. WAV를 정적으로 제공합니다. CLI의 로컬 OIDC 파일도 Git에서 제외합니다. 자동 preview 도메인을 운영 API의 origin으로 임의 허용하지 않습니다.

## 초기 DB — 기존 날짜판 보존용

`python -m scripts.bootstrap_firestore --project PROJECT --credentials PRIVATE_FILE --start YYYY-MM-DD`는 dry-run입니다. `--apply`를 붙이면 검증한 사전 141개, 퍼즐 7개, 스키마·출처 manifest 2개를 등록합니다. 동일 내용 재실행은 150개 unchanged이며 다른 기존 내용은 덮어쓰지 않습니다. 기기·진행·대국·세션은 건드리지 않습니다.

이 초기 날짜판의 게시일은 2026-12-03~12-09이며 다른 날짜의 기존 daily API는 창작 체험판을 사용합니다. 현재 새 UI는 아래의 60단계 모드를 사용합니다. 60단계는 60일 운영이나 무한 문제를 뜻하지 않습니다. 수집·검수·이용허락은 [데이터 안내](../backend/data/README.md)에 있습니다.

## 비용과 한계

무료 할당량 내 첫 반응 테스트를 위한 구성입니다. 읽기·쓰기·함수 호출은 요청량에 비례하므로 방문자 증가 시 대시보드 사용량을 확인합니다. 자동 유료 전환·광고·분석 SDK는 구현하지 않았습니다. 익명 쿠키와 이어하기 코드를 잃으면 복구할 수 없으며, 보관·삭제 정책과 부하 검증은 후속 과제입니다.

## EC2와 앱

EC2로 이전해도 FastAPI·서버 규칙과 Firestore를 재사용할 수 있습니다. SQLite로 전환하려면 사용자 데이터 이관을 별도로 검증해야 합니다. 초대 코드 온라인 방은 현재 Vercel에서 HTTP 폴링으로 제공합니다. EC2 상시 연결 서버는 향후 자동 매칭이나 WebSocket 도입이 필요할 때 검토할 수 있습니다.

앱도 API·아바타·코디·규칙을 재사용하되 네이티브 인증 저장소·계정 복원·오디오 포커스·백그라운드·안전영역·스토어 배포는 별도 구현합니다. 쿠키 인증을 네이티브 인증까지 완료한 것으로 표시하지 않습니다.

공식 참고: [Vercel Functions](https://vercel.com/docs/functions), [Python](https://vercel.com/docs/functions/runtimes/python), [Firestore](https://firebase.google.com/docs/firestore/quickstart), [무료 할당량](https://firebase.google.com/docs/firestore/quotas).


## 스테이지 모드 — 2026-12-03 60단계 배포 반영

현재 화면은 60단계/단계당5분이다. 서버 콘텐츠는 `backend/data/stage-catalog-v2.json`의 릴리스이며 기존 v1의 1~30단계는 그대로 보존한다. 도전마다 문제 snapshot을 저장한다. 공개 개인 기록은 Firestore의 `stage_runs`, `stage_progression`, `stage_actions`에 자동 생성된다. 기존 150개 초기 사전/날짜판 문서나 과거 기록을 삭제·덮어쓰지 않는다. 이 추가에 별도 유료 서비스나 DB 업그레이드는 필요하지 않았다. 기존 계급·XP·출석은 화면에서 제거했고 새 스테이지는 XP를 생성하지 않는다.
