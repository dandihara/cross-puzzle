# 캐릭터 자산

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
