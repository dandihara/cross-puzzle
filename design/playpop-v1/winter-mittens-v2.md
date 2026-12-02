# Winter mittens v2

2026-12-02. Built-in ImageGen edit/generation using the current rendered female winter avatar as the style/pose reference. Original output copied unchanged into `frontend/public/assets/winter-mittens-v2.png` (1536×1024 RGBA). No paid API or external model used.

## Prompt

Production-ready TRANSPARENT PNG cutout, exactly TWO separate pastel blue snowflake mittens side by side, NO OTHER OBJECTS. The mittens are relaxed hanging hands for a front-view chibi character: screen-left mitten's thumb points RIGHT inward; screen-right mitten's thumb points LEFT inward. The wrists at top, fingers downward. Thick ivory knitted cuffs extend upward covering wrist completely, joined continuously to blue mittens. Vertical straight wrists, symmetrical pair, same scale. Each mitten including cuff about twice as tall as wide. Place one mitten centered in LEFT HALF of canvas and the other centered in RIGHT HALF of canvas with identical vertical center and margins. Matching existing cute illustrated avatar: soft blue-gray outline, fluffy cream cuff, blue padded fabric, simple white snowflake. ABSOLUTELY NO background haze, gray matte, cell dividers, checkerboard, ground shadow, labels, text, arms or skin. Only isolated mittens with crisp transparent edges. No blurred semitransparent ambient shadows. Reference first image is character style and pose. These are worn on backs of relaxed hands, not palms displayed forward.

## Application

The generator still supplied low-alpha ambient pixels, so the native SVG renderer remaps alpha through a component-transfer table `0 0 0 0 1 1`; it does not paint a background onto the PNG. The two source cells are rectangular; `CosmeticSprite.stretch` maps them to calibrated wrist rectangles without square-cell letterboxing. Existing other atlas sprites retain their default aspect behavior.

The first 6-row generation was rejected for alignment/matte quality and is not a product asset. Existing accessory artwork remains preserved. The winter blue pair uses the new source; other gloves use opposite atlas halves so relaxed thumbs face inward. Eyewear height is calibrated by face and clothing atlas columns by body center. Visual tests record all six faces, the reported legacy-shirt/new-bottom combination, all fifteen lower garments and a persisted mobile look. These checks do not assert acceptance of every possible cosmetic combination.
