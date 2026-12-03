# 플레이팝 작업 결과 — 2026-12-02

이 문서는 2026-12-02 개편 이력이다. 현재 구현은 [구현 상태](implementation-status.md), 미완료 항목은 [남은 작업](remaining-work.md)을 기준으로 한다.

2026-12-03 낱말 60단계·힌트 공통 잔량·한글 입력·코디샵 진입 정리의 최신 결과는 [낱말 후속 배포 보고서](crossword-60-release.md)를 참고한다.

2026-12-03 온라인 초대 대국과 후속 개선의 배포·검증 상태는 [온라인 대국 배포 보고서](board-online-release.md)에 기록한다. 아래는 12월 2일 개편 당시 기록이다.

## 플레이팝 개편

브랜드를 플레이팝 / PLAYPOP으로 변경하고 로비·스테이지·게임·코디샵·결과창의 디자인을 통일했다. ImageGen 새 로고·버튼·아이콘·주변 소품과 수정 웹폰트(완성형 한글 OFL 골격 + 생성 숫자)를 적용했다. [디자인 규칙](playpop-design-guide.md)과 [제작·라이선스 자료](../design/playpop-v1/README.md)를 후속 작업 기준으로 저장했다.

최초 접속에서 기본 복장 남자/여자와 닉네임을 고르고, 닉네임은 나중에도 변경할 수 있다. 기존 계정의 코디·기록은 보존한다. 초기 기본 남자 깜빡임·분리 로딩을 고쳤고, 결과 버튼 간격은 12px, 코디샵 문구는 ‘스타일북’과 ‘저장’으로 정리했으며 액자 선택은 제거했다.

게임 규칙은 새 ImageGen 느낌표 아이콘으로 게임 화면 우측 상단에서 열며, 3~4개 항목의 모달로 표시한다. 48px 터치 영역, 모바일 세로/가로 화면과 포커스 복귀를 확인했다.

이번 개편은 공개 주소에 반영되었고, 기존 데이터나 사용자 쿠키를 초기화하지 않았다. 로컬 검증은 Python82·프런트6·Firestore Chrome27 통과다.

## 플레이팝 배포 검증

- [공개 서비스](https://cross-puzzle.vercel.app): 플레이팝 개편 및 규칙 아이콘 팝업 반영.
- 기능 커밋 `70777f5df3c0b43982db389026eb3895e37b56b9` (기반 개편 `c3d27a4986ab249aaf820be0900353bf00ea7a1d`). GitHub 인증 로그인 dandihara와 소유자·push 권한을 비대화식으로 확인하고 noreply 작성자로 푸시했다.
- [GitHub Actions 46817249667](https://github.com/dandihara/cross-puzzle/actions/runs/46817249667): Python3.11·3.14, interface, Firestore 네 작업 모두 성공.
- Vercel production `dpl_BPGjAQMyXmt7gaFGcShrTJmDJCA6`: **READY**. [배포 기록](https://vercel.com/dandihara-3107/cross-puzzle/BPGjAQMyXmt7gaFGcShrTJmDJCA6).
- 별도의 새 Chrome 환경에서 실제 공개 주소로 여성 기본 캐릭터 선택·닉네임 설정/재변경·캐시 초기화 후 성별 유지/기본 남자 비노출·생성 이미지5종/서체200·세 게임 규칙 팝업·오답 비우기·스테이지1 UI 완주·결과12px 간격·두 CPU 게임 착수/결과 팝업·모바일 넘침0·런타임 오류0을 확인했다.
- 실제 공개 화면: [첫 캐릭터 설정](screenshots/playpop-live-onboarding-mobile.png), [로비](screenshots/playpop-live-lobby-desktop.png), [모바일 로비](screenshots/playpop-live-lobby-mobile.png), [규칙 팝업](screenshots/playpop-live-gomoku-rules-mobile.png), [스테이지 결과](screenshots/playpop-live-stage-result-mobile.png), [오델로 결과](screenshots/playpop-live-reversi-result-mobile.png).
- 앱용 글꼴은 ImageGen 숫자 원형과 OFL Jua 완성형 한글 골격을 결합한 실제 수정 웹폰트다. 자모 단순 압축으로 제작한 초기 실험본은 앱에 적용하지 않았다. [제작·라이선스 기록](../design/playpop-v1/README.md)을 함께 보존했다.

## 반영한 기능

- 낱말한판은 **30개 스테이지**, 시작부터 단계당5분입니다. 생활 단어 → 복합어 → 추상어·사자성어로 난도를 올리고, 6~12개 낱말과4~5음절·가로/세로 분기형을 섞었습니다. 새로고침해도 제한 시간이 초기화되지 않으며 만료 뒤 재도전하고 성공하면 다음 단계가 열립니다.
- 오답을 제출하면 입력창·임시 칸·서버 초안에서 지웁니다. 맞힌 교차 글자와 힌트로 공개한 글자는 보존합니다. 교차 칸의 방향 선택·칸 옆 답 입력·한글 IME를 유지합니다.
- 오목·오델로는 CPU 또는 같은 화면의 최대2인입니다. 흑백의12지신 얼굴을 고릅니다. 오목은 실제5개 이상 연결만 승리, 쌍삼·쌍사 착수 허용입니다. 오델로는8방향 뒤집기·자동 패스·개수 판정입니다.
- 매 착수 때 판 앞에 나타나던 복구 안내를 실패 때만 표시해 화면 흔들림을 없앴습니다. 결과는 팝업이고, ‘먼저/나중에 두는 돌’을 제거했습니다. 시작 버튼은 ‘게임 시작’입니다.
- 개인 아바타는 남녀 사람이며, 상의·하의·머리·소품·신발5분류, 패션15세트, 별도12모자, 머리6종·염색9종·소품24종입니다. 같은 체형의 완성 착용 원본에서 옷을 조합하고 기본 상의와 새 하의의 허리 연결을 보정했습니다.
- 카드 부제·상시 말풍선·반복 안내 패널·경험치·계급·출석 표시·제작/출처 안내 페이지를 제거했습니다. 출처/라이선스/생성 기록은 저장소 문서와 데이터 응답 헤더에 보존합니다.
- Sonilo 로비BGM·착수음은 기본 꺼짐이고 별도 토글입니다. 생성 비용은 기존 무료 체험 $0이며 이번 수정에서 추가 생성하지 않았습니다. 광고는 화면 공간이나 요청 없이 코드 위치만 남겼습니다.

## 데이터와 저장

한국어기초사전의14,365개 입력에서7,762개 후보를 정규화했습니다. 초기 초급141개에 이어 스테이지용404개 명사를 선정했고, 각 원문 링크·어휘 수준·첫 뜻풀이·고정 미러 커밋·CC BY-SA 2.0 KR을 기록했습니다. 예문·번역·미디어는 제외합니다. [데이터 기록](../backend/data/README.md)

Vercel 정적 프런트 + Python FastAPI 함수 + 서울 Firestore Standard/Spark 구성입니다. 개인 도전·해금·요청 영수증은 Firestore에 저장하고 문제는 도전마다 snapshot으로 고정합니다. 서버 콘텐츠 릴리스는 불변 JSON입니다. 로컬 SQLite는 별도 단계 테이블을 추가했습니다. 과거 날짜형 기록과150개 초기 사전/날짜판 문서를 삭제·덮어쓰지 않았습니다. 새 단계는 XP를 부여하지 않습니다.

서비스 계정은 비밀 환경에만 두며 클라이언트의 Firestore 직접 접근은 거부합니다. [배포 구조](vercel-and-apps.md)

## 검증

| 검사 | 결과 |
|---|---|
| Python 규칙·API·보존·동시성·실제 Firestore 에뮬레이터 |82 passed|
| TypeScript 단위 검사 |6 passed|
| 타입 검사·프로덕션 빌드·Ruff |통과|
| 실제 Chrome 전체 게임·Firestore E2E |27 passed|
| 스테이지1~30 실제 API 클리어·해금 |30개 모두 성공|
| 착수 중 스크롤/판 위치 |오목·오델로 모두 지연 응답 전/중/후 오차1px 미만|
| 착용 캡처 검수 |머리×코디90 / 소품144 / 모자72 / 기본 상의×새 하의60 / 혼합 코디15|
| 저장한 아트북 |16쪽 렌더링·시각 검토|

초기화되지 않는300초, 만료 직전/직후 착수, 만료 뒤 재도전, 중복 시작·착수, 두 탭 경쟁, 소유권, 다음 단계 해금, 오답 후 재접속·힌트 보존, 없는 도전 포인터 복구를 SQL/Firestore 양쪽에서 검사했습니다. 브라우저에서는 새로고침 후 코디/진행, 모바일320/390/768/1280, 한글 조합, 팝업 위치, 타임아웃 팝업, 실제 오델로 완주와 소리를 확인했습니다.

클로드와 코드 근거를 주고받으며 누락 포인터 복구·조회 락·기기별 제한을 보완했고, NAT 제한과 점수 로그에 관한 잘못된 해석은 반론 후 정정했습니다. [리뷰 기록](design-and-review.md)

## 이전 배포 검증 (플레이팝 개편 이전)

공개 주소: https://cross-puzzle.vercel.app

- 기능 커밋: `adfca0563f8ba66b1f1ec643913eef5c4942eb06` (인증된 GitHub 로그인 dandihara, 소유자·push 권한 확인 후 main 푸시).
- [GitHub Actions 46799144730](https://github.com/dandihara/cross-puzzle/actions/runs/46799144730): interface, Firestore, Python3.11, Python3.14 전부 성공.
- Vercel production `dpl_GwFmXkfEPLHY8WMGAaGwYKR9Hisv`: READY. [배포 기록](https://vercel.com/dandihara-3107/cross-puzzle/GwFmXkfEPLHY8WMGAaGwYKR9Hisv)
- 비로그인 새 Chrome 환경에서 공개 주소로 접속해 스테이지 시작·정답 비노출·오답 비우기·정답 점수·조끼+새 바지 저장/재접속·두 CPU 대국/결과 팝업·모바일 폭·실행 오류0건을 확인했습니다. 공개 이미지200, 제거한 `/credits.html`은404입니다.
- 검증 스크린샷: [공개 아바타](screenshots/live-vest-party-avatar.png), [스테이지](screenshots/live-stage-mobile.png), [오목 결과](screenshots/live-gomoku-result-mobile.png), [오델로 결과](screenshots/live-reversi-result-mobile.png).

## 이전 콘셉트 산출물

[16쪽 아트북](../design/artbook-v2/hanpan-artbook-v2.pdf)과 원본 자산·생성 기록·실제 캡처를 함께 저장했습니다.

당시 후속 범위 중 초대 코드 온라인 방은 2026-12-03 배포됐습니다. 현재 남은 확장 범위는 자동 매칭, 네이티브 앱, 광고·유료 아이템입니다. 익명 쿠키와 이어하기 코드를 모두 잃으면 복구할 수 없습니다. 무료 할당량의 운영 관찰과 보관·삭제 정책은 별도 운영 과제입니다.
