# Preview 제품 빌드와 테스트 타입 검사 분리

기준: `f28a4847b8f4d24dff53e3679fd44eb9efc62d4a`. 별도 `codex/arcade-build-types`에서 상태 보존·pull --ff-only 확인 후 수정했다.

## 문제와 최소 변경

`.vercelignore`가 `backend/tests/`를 제외하는데 제품 빌드의 tsc가 `src/arcadeEngine.test.ts`까지 검사해, 제외된 legacy JSON fixture import에서 TS2307이 발생했다.

- 제품 `tsconfig.json`에서 `src/**/*.test.ts(x)`를 제외한다.
- `tsconfig.test.json`은 기존 설정을 상속하고 exclude를 비워 원래 전체 검사 범위를 유지한다.
- `npm test`는 `npm run test:types` 성공 후에만 Vitest를 실행한다. 기존 CI의 npm test 단계도 이 검사를 수행한다. 테스트 타입 오류가 단위 실행 성공에 가려지지 않는다.
- build 명령, `.vercelignore`, 의존성·lockfile, API·규칙·제품 게임 소스는 변경하지 않는다. 테스트 디렉터리를 운영 패키지에 다시 넣지 않는다.

## 개발 검증

1. 전체 checkout: 테스트 타입 검사 + 단위 **23/23**, 제품 타입 검사/Vite 빌드 통과.
2. `tsc --listFilesOnly` 비교: 기존 src 테스트 **4파일**과 legacy fixture가 테스트 검사에 포함되고 제품 검사에는 제외된다. 제품 검사 파일 집합은 테스트 검사 파일 집합에 모두 포함된다.
3. 현재 Git 파일 목록에 `.vercelignore`를 Git ignore 규칙으로 적용한 일회용 복사본 생성. backend/tests, frontend/e2e, scripts 부재를 확인했다. 새 tsconfig.test.json을 포함한 실제 수정 설정을 복사하고 기존 로컬 의존성만 재사용했다.
4. 같은 패키지에서 기준 SHA의 원래 tsconfig로 build: **exit 2, TS2307 재현**. 수정 tsconfig로 build: **exit 0**. 제외된 legacy fixture는 끝까지 존재하지 않는다.
5. 패키지/로그: `/private/tmp/playpop-vercel-build-o8frsku1/{before.log,after.log}`. 로그·임시 패키지·의존성 링크는 Git에 포함하지 않는다.

Vercel 원격 빌드 자체는 실행하지 않았다. 이 수정은 로컬 패키징 재현 통과이며 실제 보호 Preview의 재빌드·독립 QA 승인은 별도로 필요하다. 게임 코드가 바뀌지 않아 브라우저 전체 재실행은 하지 않았다. main·운영 데이터·배포 변경 없음.
