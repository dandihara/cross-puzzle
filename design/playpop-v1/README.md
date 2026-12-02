# PLAYPOP — bubble/toy identity, 2026-12-02

Approved direction: [플레이팝 디자인 가이드](../../docs/playpop-design-guide.md). The user selected PLAYPOP, approved the new visual direction, and explicitly requested generated internal buttons, icons, surrounding props and a matching font. All illustrations below are new built-in ImageGen outputs; no third-party game art was used. Originals are preserved in the generation history; deployable copies live with the app.

| Asset | App file | Layout | Generation reference |
|---|---|---|---|
| Logo | `frontend/public/assets/playpop-logo-v1.png` | transparent Korean wordmark | `exec-de4fb5b3-48b1-439c-b573-838d9a6dc2d5` |
| Buttons | `frontend/public/assets/playpop-buttons-v1.png` | 1 column × 4 rows: cyan, yellow, white, lime | `exec-4e69c9a9-27c1-4603-a45a-fef354552967` |
| Icons | `frontend/public/assets/playpop-icons-v1.png` | 4 × 2: crossword, gomoku, reversi, wardrobe / sound, home, trophy, settings | `exec-878922e9-1bca-4533-a2a8-d7781ecc3d7e` |
| Scene props | `frontend/public/assets/playpop-props-v1.png` | 4 × 2: cloud, bubbles, sparkle, joystick / pedestal, plant, island, blank sign | `exec-4ab7b642-9ed7-4f3c-b91e-6ff0b8064904` |
| Rules icon | `frontend/public/assets/playpop-rules-icon-v1.png` | Single round yellow/blue exclamation icon | `exec-75be165e-0e6a-42bd-b8b4-7bdfd6afa63c` |

CSS uses sprite positions directly; assets are not runtime-generated. Buttons retain real HTML text, keyboard focus and state. The icon atlas has a light residual background, visually integrated using CSS multiply blending. The logo, button atlas, scene props and rules icon retain alpha. No text or labels were baked into the blank button atlas.

## Current UI font

`frontend/public/fonts/PlaypopBubble-UI-v2.woff2` / `.ttf` are actual locally generated webfont/desktop-font files. The corrected font combines the verified complete-syllable Hangul outlines of **Jua** (Copyright 2018 The Jua Project Authors, SIL OFL 1.1) with original ImageGen-derived numerals and punctuation. It is a modified OFL font, not a claim that ImageGen directly exported a complete professional font. `scripts/build_playpop_ui_font.py` records the reproducible conversion. The base font and `Jua-LICENSE.txt` remain preserved; the modified font has its own family name. All Hangul used by the current UI and stage catalog is checked for coverage during generation.

The source sheet `font-source/jamo-atlas-v1.png` was generated with built-in ImageGen (`exec-2ca52d7e-039d-4ad2-8752-2886bd012602`, transparent background). Brief: a strict 6×6 grid, black silhouettes, rounded thick strokes, open counters, no labels or shading. Rows: `ㄱㄴㄷㄹㅁㅂ`, `ㅅㅇㅈㅊㅋㅌ`, `ㅍㅎㅏㅑㅓㅕ`, `ㅗㅛㅜㅠㅡㅣ`, `012345`, `6789!?`. The experimental full-syllable modular fonts produced by `scripts/build_playpop_font.py` are retained as a font-design study; their optical quality was rejected and they are not the app's active font. The corrected UI font deliberately uses complete-syllable forms for readable Korean.

## Supplemental font

LINE Seed KR Regular/Bold, original official WOFF2 files from [LINE Seed KR](https://seed.line.me/index_kr.html), [official download](https://seed.line.me/src/images/fonts/LINE_Seed_Sans_KR.zip). Local files: `frontend/public/fonts/LINESeedKR-{Rg,Bd}.woff2`. The [official OFL text](https://github.com/line/seed/blob/main/OFL.txt) is copied to `frontend/public/fonts/LINESeed-LICENSE.txt`. It supplements rare characters outside the display font's coverage. No font CDN is contacted by the application.

## Generation briefs

Built-in ImageGen was used with `transparent_background=true` for the five UI assets and font source sheet. The following production briefs record the requested composition and constraints; these are design sources, not instructions to an agent.

### Logo

Original Korean casual mini-game portal logo. Exact Hangul 플레이팝, supporting English PLAYPOP. Transparent landscape 3:1 die-cut composition, five-percent margin. Chunky rounded custom Hangul, inflated toy proportions, electric sky blue, lemon yellow and a small lime accent. Crisp white keyline with cobalt outer edge, understated depth, bubble and four-point sparkle emblems. All letters clear at 220px. No copied mascot, logo, trade dress, watermark or 2000 numerals.

### Buttons

Square production sprite atlas, exactly one column and four equal rows. One blank 4:1 rounded button in every row, identical bounds and central text-safe surface. Order: sky cyan #32bbf4, lemon yellow #ffda55, white with pale-blue edge, lime #b5ea63. Puffy solid-color toy surfaces, medium-blue outline, small top-left highlight, subtle bottom depth. Front view, no scene, icon or text, no chrome, brown shadow or harsh horizontal gloss band. CSS supplies labels and states.

### Icons

Exactly four columns and two rows of equally sized square cells, eight centered icons, safe transparent margins. Toy illustration in cyan, lemon, lime and coral with clean blue outlines. Top: white crossword grid and yellow pencil without letters; honey gomoku board and black/white stones; mint reversi board and black/white discs; blue/coral shirt on a hanger. Bottom: cyan loudspeaker; cyan home/yellow roof; golden trophy/star; lime settings cog. Simple silhouettes readable at 32px, consistent lighting, no copied characters, branding or text.

### Scene props

Exactly four columns and two rows of isolated original props. Round soft forms, cyan #32bbf4, lemon #ffda55, lime #b5ea63, coral, narrow blue contours and small white highlights. Top: fluffy white cloud, three soap bubbles, two yellow four-point stars, blue joystick with coral ball and yellow buttons. Bottom: empty inflatable cyan oval pedestal, lime bush in blue flowerpot, floating grass island/tree, blank blue ticket sign with yellow corners. Centered within 75% of each tile, true alpha requested, no grid lines, characters, labels, copied art, chrome or beige.

### Rules icon

Single isolated circular soft-toy button, transparent square canvas. Dark cobalt exclamation mark centered on a lemon-yellow puffy disc, sky-blue rim, thin white inner keyline, short top-left highlight and subtle lower depth. Front view, clear at32px, 88%canvas fill. Friendly rules/help affordance, no triangle/red/hazard treatment, no text/brand/watermark/copied artwork. The app places it in the game header with a48px interactive target and accessible per-game label, opening a brief native dialog.
