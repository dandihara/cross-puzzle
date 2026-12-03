# 캐릭터 자산

자산 버전별 제작 이력이다. 이전 버전의 렌더링·사운드 설명을 현재 동작으로 해석하지 않는다. 전달 최적화 등 후속 범위는 [남은 작업](remaining-work.md)에서 관리한다.

원본: `frontend/public/assets/zodiac-atlas-v1.png`

내장 ImageGen 도구로 신규 생성했다. 별도 모델 API나 CLI 유료 API를 호출하지 않았다.1448×1086 RGBA PNG이며4열×3행, 각 셀362×362다. 투명 영역의 alpha 범위0~255를 확인했다. 원본 크기는1,638,028바이트다. 모바일 최적화 WebP 등 별도 인코딩은 후속으로 남겼고, 원본은 보존한다.

CSS 배경으로 각 동물 셀을 표시한다. 자산을 런타임에서 다시 생성하거나 외부 호스트에서 받지 않는다. 모든 이름과 안내는 이미지 안에 굽지 않고 실제 한글 텍스트로 렌더링한다.

| 행 | 왼쪽부터 |
|---|---|
|1|rat, ox, tiger, rabbit|
|2|dragon, snake, horse, sheep|
|3|monkey, rooster, dog, pig|

## 최종 생성 프롬프트

```text
Use case: stylized-concept. Create ONE production-ready character atlas illustration for an ORIGINAL Korean casual browser minigame arcade with a cute circa-2000 quiz-game mood. Landscape canvas 4:3, precisely FOUR columns by THREE rows, 12 equal square cells in an invisible regular grid, transparent background. No labels, no text, no borders, no tiles, no extra objects. Each cell contains exactly ONE whole-body adorable Chinese/Korean zodiac animal mascot, centered at the same scale, safe padding on all sides so no ears/tails touch adjacent cells. Row 1 left to right: mouse, ox, tiger, rabbit. Row 2: dragon, snake, horse, sheep. Row 3: monkey, rooster, dog, pig. This order is critical for a game sprite atlas. Style: extremely cute 2D chibi, huge rounded head with tiny plump body, short little paws, shiny dot eyes with small top-left highlight, rosy cheeks, innocent friendly smiles; hand-drawn clean thick soft dark-navy outline, only two-tone cel shading with tiny glossy highlights, gently candy-colored Y2K Korean web-game character art, not 3D toys, not pixel art, no clothes/accessories. Original silhouettes with character and personality; absolutely no existing franchise mascots. Mouse warm pale beige with round ears and thin curling tail; ox creamy taupe with short sideways horns; tiger warm tangerine with dark stripes and white muzzle; rabbit cream white with long upright ears pink inside; dragon mint green with small gold antlers, little wings and round snout; snake light spring green coiled with friendly round head, NO LEGS; horse caramel with short cocoa mane, clear long snout and hoof paws; sheep fluffy creamy wool with small lilac curled horns; monkey cinnamon with round ears, cream face and curled tail; rooster sunny yellow with red comb, small orange beak and wing arms; dog pale golden with cocoa floppy ears and waggy tail; pig baby pink with folded triangular ears, round snout and curly tail. Same face rendering and art style across all twelve. Each animal fills about 72% of its cell and fits completely in its own cell with padding; feet near same baseline. Transparent alpha outside animals including gaps, only a tiny soft oval shadow directly under each. Make them charming, cuddly and distinctly recognizable at 64 pixels. No photorealism, no watermark, no trademarked character designs. Exact regular 4x3 contact sheet, consistent framing.
```

## 확인 결과

12종 순서와 완전한 셀 분할, 투명도, CSS 위치를 확인했다. 실제180px 로비·56px 게임 응원·모바일 목록에서 인접 셀의 잘림/누출을 확인하지 못했다. 말은 다른 동물보다 조랑말 형태가 강하고 뱀은 다리 대신 코일 형태다. 첫 버전의 개성으로 유지한다. 사용한 캐릭터가 기존 작품과 무관한 원본이라고 단정하는 법률 판단을 내린 것은 아니다.

효과음은 사용자가 켜면 WebAudio 사각파를 합성한다. 외부 음원/원격 폰트/게임 이미지·로고를 가져오지 않았다.


## v2 사람 아바타와 사운드

12지신은 대국 말의 얼굴이며 개인 프로필은 사람이다. 새 사람 아틀라스는 frontend/public/assets/human-bases-v1.png,3×2/1536×1024RGBA다. 흰 반팔 기본몸에 머리6종을 만들고 상의 색/조끼는 renderer에서 겹친다. 새 클럽하우스 키아트, 아트 방향 프롬프트와 실제UI 스크린샷,8쪽PDF 및 재빌드 스크립트는 design/artbook-v2와 scripts/build_artbook.py에 보관했다.

Sonilo API로 새로 만든 로비30초 WAV와 착수 약1초 WAV를 frontend/public/audio에 보존했다. provenance.json에 생성ID·프롬프트·원본해시·포맷·출처를 기록한다. 무료 체험 사용 뒤 계정 사용량 total_cost$0 확인. 생성키와 결과의 서명URL/계정정보는 Git에 넣지 않는다. 실제 플레이 중 외부 음원 생성API는 호출하지 않는다.

## v2 코디 확장 아틀라스

`frontend/public/assets/` 밑에 추가된 원본 그림(모두 투명 PNG, RGBA):

- `human-hat-bases-v1.png` — 3×2 사람 기본 아틀라스의 "모자 착용용" 변형. 머리 꼭대기가 낮은 포니테일/숏으로 바뀌어 벗었을 때 원래 선택한 머리/염색이 복원된다. `HumanRenderer.tsx`가 `look.hat !== 'none'`일 때만 전환한다.
- `zodiac-hats-v1.png` — 4×3, 12지신 모자 스프라이트.
- `fashion-tops-v1.png`, `fashion-bottoms-v1.png`, `fashion-shoes-v1.png` — 5×3, 15개 성별 공용 패션 프리셋. 같은 프리셋 id를 outfit/bottom/shoes에 묶어 한 번에 적용한다.
- `accessories-v1.png` — 6×4 총 24칸. 행 순서: eyewear(0), neckwear(1), gloves(2), held(3). `HumanRenderer.accessoryIndex`가 슬롯별 row 오프셋을 계산한다.
- `arcade-ui-fx-v1.png` — 로비·게임 공용 UI 장식 스프라이트.

모자 착용선은 `HumanRenderer.tsx:24`에서 `hatY = 132 - hatSize * 0.84`로 계산한다. 2026-12-01 저녁 사용자 재요청으로 138에서 6만큼 올렸고 `.local/hat-fit/`에 12모자 × 6머리 = 72장을 Playwright가 재생성해 검수했다(캡처 타임스탬프 17:37 KST, 기여자가 아닌 격리 QA DB).

`frontend/src/cosmetics.ts`는 서버 Literal 집합을 그대로 미러하며 `backend/cosmetics.py` 가 단일 출처다. 서버 OpenAPI와 프론트 생성 TS 해시는 CI의 `git diff --exit-code`로 검증한다.

### 새 원본 그림 생성 의도

`design/artbook-v2/prompts.md`에는 초기 2개 원본(human-bases-v1, clubhouse-key-art)의 실제 프롬프트 원문이 있다. 위 v2 확장 아틀라스(human-hat-bases/zodiac-hats/fashion-*/accessories/arcade-ui-fx)는 Codex 세션에서 각각 원본 프롬프트가 아니라 "현재 생성 의도"를 기록해 보존했다. 원문 프롬프트와 생성 의도를 혼동해 꾸미지 않는다. 각 아틀라스의 셀 수와 사용 좌표는 `HumanRenderer.tsx`의 상수와 CosmeticSprite 호출에서 역산할 수 있고, Playwright "capture all twelve hats on all six hairstyles" 및 "fifteen fashion looks" 테스트가 실제 사용된 조합을 캡처로 보존한다.
