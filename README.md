# 한판오락실 2000

백투더 2000년대! 귀여운 12간지 친구와 함께하는 웹·모바일 미니게임 오락실을 개발합니다.

첫 게임은 한글 십자말 **낱말한판**입니다. 공통 계정과 아바타를 바탕으로 오목·뒤집기 등 여러 게임, 싱글·멀티플레이, 아바타 꾸미기로 확장할 계획입니다.

**2000년대의 놀이 감성에 현대적인 UI**를 더한 개발 체험판입니다. Preact + TypeScript 화면과 FastAPI + SQLite 공통 서버를 한 주소에서 제공합니다. 모바일 브라우저도 같은 서버를 사용합니다.

현재 사용할 수 있는 기능:

- 게임 로비와 싱글·멀티 예정 게임 필터. 낱말한판은 플레이 가능, 오목·뒤집기는 준비 중으로 표시합니다.
- 이름과 성격이 있는 오리지널 12간지 친구, 기본 액자 4색, 서버에 저장되는 닉네임·아바타 선택.
- 게임 안의 응원 캐릭터와 동물별 12가지 포인트 테마. 캐릭터를 바꿔도 퍼즐 기록은 유지됩니다.
- 9×9 한글 십자말. 칸을 누르면 풀이 팝업이 열리고, 교차 칸은 번호가 붙은 가로·세로 선택지를 먼저 보여 줍니다.
- 한글 조합 입력, 정답·점수·콤보·힌트·시간·별·경험치, 정답을 숨기는 결과 공유.
- 기기 게스트 계정, SQLite 진행 저장, 로컬 임시 입력 캐시와 재연결, 일회용 이어하기 코드.

현재 데이터는 **108개 창작 예제 단어와 7판(판당16~19단어)**입니다. 한국 시간 날짜에 따라 순환하며 최근7일 퍼즐을 제공합니다. 60일치 검수 데이터, 사전 데이터 적재, 실제 광고, 무한 모드, 실시간 멀티플레이, 의상·소품 및 유료 아이템은 구현하지 않았습니다.

[로비 화면](docs/screenshots/lobby-desktop.png) · [모바일 풀이 팝업](docs/screenshots/popup-mobile.png)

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

- [구현 상태와 검증](docs/implementation-status.md)
- [게임 확장과 공통 서버](docs/architecture.md)
- [후속 멀티플레이 규격](docs/future-rooms.md)
- [디자인 결정과 Claude 협업](docs/design-and-review.md)
- [캐릭터 원본과 생성 프롬프트](docs/assets.md)

비밀 정보, 원본 PDF, 로컬 DB·백업·실행 로그·개인 프롬프트는 Git에서 제외합니다. 외부 사전 원문·기존 퀴즈 데이터·게임 이미지나 음원은 사용하지 않았습니다. 정식 공개 서비스 전에는 콘텐츠 검수, 데이터 보관·삭제 절차, 배포 운영과 부하 검증이 필요합니다.
