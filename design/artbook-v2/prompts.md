# 한판오락실 아트북 v2

Built-in ImageGen was used for the two original raster illustrations below. No external paid image API was used. The user-provided Qplay screenshot is a mood reference, not an asset source. Text, page layout and application UI are composed separately so Korean text remains legible.

## Human base atlas

Saved asset: `frontend/public/assets/human-bases-v1.png`, transparent PNG, 1536×1024, 3×2 frames.

Art direction used: original cute Korean casual-game chibi human avatar base sheet, warm clean outlined illustration with modern soft shading; consistent front-facing standing pose, proportions and lighting across all six frames. Each person wears a plain white short-sleeve T-shirt, navy shorts and white sneakers. Top row: boy with short chestnut hair, boy with neat dark side-part hair, boy with wavy brown hair. Bottom row: girl with chestnut bob, girl with long dark-brown hair, girl with ponytail. Equal 3×2 square cells, fully visible body, clear spacing, transparent background, no text, no existing characters or logos. Hair/clothing are separate personal customization choices; zodiac animals are game pieces, not the human identity.

## Clubhouse key illustration

Saved asset: `design/artbook-v2/assets/clubhouse-key-art.png`.

Art direction used: sunny original early-2000s Korean online casual-game clubhouse reimagined with clean modern illustration; cute chibi boy and girl in basic white short-sleeve tees at Gomoku and Othello tables. Stones use round tiger, rabbit, dragon and mouse face designs, distinct black/white rims. Include a small clothing rack with sky-blue and coral tees and a navy vest, plus a hairstyle pinboard. Soft soda-blue, warm cream, pastel coral palette. Spacious landscape composition with quiet blue negative space at the left for separately composed typography. Inviting daylight, expressive original characters, polished readable shapes, no copied game assets, logos or generated lettering.

## Production sources

The book is rebuilt by `python scripts/build_artbook.py` using ReportLab, Korean TrueType fonts, original illustrations and Playwright screenshots saved under `screens/`. UI screenshots are captured from the actual application, not generated mockups. Audio prompts and original download hashes are in `frontend/public/audio/provenance.json`. The generated source WAV files are preserved unchanged.
