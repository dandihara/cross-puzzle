# 플레이팝 | PLAYPOP

새 게임 3종 1차 출시 작업의 현재 구현·검증·배포 인계는 [다음 AI 인계 문서](docs/NEXT-AI-HANDOFF.md)에 정리했습니다. 아래 기존 기능 안내와 새 게임의 배포 상태를 구분해 주세요.

내 캐릭터를 꾸미고 낱말 퍼즐·오목·오델로를 즐기는 웹·모바일 미니게임 공간입니다. 밝은 버블·토이 스타일을 로비부터 게임과 결과창까지 함께 적용합니다.

한글 십자말 **낱말 퍼즐**, **오목**, **오델로**을 공통 계정으로 플레이합니다. 오목·오델로는 컴퓨터 상대, 같은 기기 2인, 초대 코드로 연결하는 온라인 대국을 지원합니다. [온라인 대국 정책과 API](docs/board-online.md)를 참고하세요.

**2000년대의 놀이 감성에 현대적인 가독성**을 더한 개발 체험판입니다. Preact + TypeScript 화면과 FastAPI 공통 서버를 한 주소에서 제공합니다. 로컬은 SQLite, Vercel 공개판은 Firestore를 사용하며 모바일 브라우저도 같은 서버에 접속합니다.

[디자인 가이드](docs/playpop-design-guide.md) · [새 로고·버튼·아이콘·소품과 출처](design/playpop-v1/README.md)

현재 사용할 수 있는 기능:

- 플레이 가능한 게임 3종, 혼자/함께 필터, 같은 서버를 사용하는 모바일 브라우저 화면.
- 첫 접속에서 기본 복장의 남자/여자 캐릭터와 닉네임 선택. 기존 계정의 코디·기록은 유지하며 닉네임은 나중에도 변경할 수 있습니다.
- 남자/여자 사람 아바타, 머리 6종·15벌 패션 세트·12지신 모자·24소품·9염색, 서버에 저장되는 닉네임과 코디.
- 대국 시작 때 흑·백의 12지신 얼굴을 별도로 선택. 개인 코디와 말 선택은 게임 기록을 바꾸지 않습니다.
- 15×15 오목: 5개 이상 연결 승리, 쌍삼·쌍사 착수 허용. 8×8 오델로: 8방향 뒤집기·자동 패스·개수 판정.
- Sonilo 무료 체험으로 생성한 로비 BGM과 착수음. 기본 꺼짐, 개별 토글, 화면 이동/탭 숨김 시 정지.
- 9×9 한글 십자말. 칸을 누르면 풀이 팝업이 열리고, 교차 칸은 번호가 붙은 가로·세로 선택지를 먼저 보여 줍니다.
- 한글 조합 입력, 정답·점수·콤보·힌트·5분 제한·별, 정답을 숨기는 결과 공유.
- 기기 게스트 계정, 서버 진행 저장, 로컬 임시 입력 캐시와 재연결, 일회용 이어하기 코드.

낱말 퍼즐은 **60개 스테이지**를 순서대로 해금합니다. 각 도전은 시작부터 5분이며 새로고침해도 시간이 초기화되지 않습니다. 초반 생활 단어에서 중반 복합어, 후반 추상어·사자성어로 올라가고, 선정 명사404개로 구성한 판에는 4~5글자와 가로/세로 분기 패턴이 섞입니다. 오답은 입력과 임시 칸에서 지우고, 시간 종료 시 재도전합니다. 힌트는 계정의 스테이지 공통 잔량으로 다음 단계·재도전 때 자동 충전되지 않습니다. 기존 1~30단계와 기록은 보존합니다. 계급·XP·출석·제작 안내 페이지는 게임 UI에서 제거했습니다. [데이터 출처와 라이선스](backend/data/README.md)는 저장소에서 확인할 수 있습니다. 자동 매칭·네이티브 앱·광고·유료 아이템은 후속 범위입니다.

[로비 화면](docs/screenshots/lobby-desktop.png) · [모바일 풀이 팝업](docs/screenshots/popup-mobile.png)

[이전 콘셉트 아트북 PDF](design/artbook-v2/hanpan-artbook-v2.pdf) · [아트 방향/프롬프트](design/artbook-v2/prompts.md) · [사운드 출처](frontend/public/audio/provenance.json)

## 실행

Python3.11 이상, Node.js22.12 이상 또는24.x, npm이 필요합니다. Python3.14의 `uuid.uuid7()`을 사용할 수 있으면 사용하고, 하위 버전은 UUIDv4를 사용합니다. 로컬 검증 환경은 Python3.11/Node24입니다.

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.lock.txt
cd frontend
npm ci
npm run build
cd ..
$env:APP_ORIGIN = 'http://127.0.0.1:8000'
.venv/Scripts/python.exe -m uvicorn backend.asgi:app --host 127.0.0.1 --port 8000
```

[http://127.0.0.1:8000](http://127.0.0.1:8000)에서 로비를 엽니다. API 스키마는 같은 주소의 `/openapi.json`입니다. 외부 CDN을 요구하는 기본 문서 UI는 사용하지 않습니다. **접속 주소와 APP_ORIGIN은 정확히 일치**해야 합니다. DB 기본 경로는 `.local/arcade.sqlite3`이고 `NATMAL_DB`로 바꿀 수 있습니다. 배포 시에는 영구 볼륨에 DB를 보관하고 HTTPS 공개 주소를 APP_ORIGIN으로 지정합니다.

프론트 개발 서버를 쓰려면 API를8000포트에 실행하되 APP_ORIGIN은 `http://127.0.0.1:5173`으로 지정하고, frontend에서 `npm run dev`를 실행합니다. Vite가 `/api`를 같은 API 서버로 전달합니다.

## 검증

```powershell
.venv/Scripts/python.exe -m pytest -q
.venv/Scripts/python.exe -m scripts.export_openapi
cd frontend
npm run types
npm test
npm run build
```

응답 타입은 FastAPI의 OpenAPI에서 생성하며 수동으로 복제하지 않습니다. 브라우저 E2E는 별도 터미널에서 `APP_ORIGIN=http://127.0.0.1:8891`, 별도 `NATMAL_DB`로 서버8891을 실행한 뒤 frontend에서 `npx playwright test`를 실행합니다. 로컬은 설치된 Chrome을 사용합니다. CI는 Playwright Chromium을 설치합니다. 실제 플레이 DB에 E2E를 실행하지 마세요.

## 구조와 다음 단계

- [문서 안내](docs/README.md)
- [남은 작업·미검증·보류 항목](docs/remaining-work.md)
- [구현 상태와 검증](docs/implementation-status.md)
- [게임 확장과 공통 서버](docs/architecture.md)
- [온라인 대국 정책과 API](docs/board-online.md)
- [디자인 결정과 Claude 협업](docs/design-and-review.md)
- [캐릭터 원본과 생성 프롬프트](docs/assets.md)
- [Vercel 1차 공개와 추후 앱 확장](docs/vercel-and-apps.md)
- [AdSense 심사·광고 적용 단계](docs/ads-plan.md)

비밀 정보, 원본 제안서 PDF, 로컬 DB·백업·실행 로그는 Git에서 제외합니다. 기존 게임의 이미지·음원은 복제하지 않았습니다. 새 그림은 내장 ImageGen, 새 음원은 Sonilo API로 생성했고 원본·프롬프트·출처를 보관합니다. Sonilo 키는 로컬 비공개 설정에만 둡니다. 정식 공개 서비스 전에는 콘텐츠 검수, 데이터 보관·삭제 절차, 배포 운영과 부하 검증이 필요합니다.


공개 체험: https://cross-puzzle.vercel.app

[작업 결과](docs/final-report.md)에서 검증과 후속 범위를 확인할 수 있습니다.
