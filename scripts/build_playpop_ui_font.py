"""Create the corrected PLAYPOP UI font with proven complete-syllable forms.

Jua's OFL Hangul outlines preserve optical balance; original ImageGen-derived
numerals and punctuation replace their equivalents. The experimental fully
modular font is retained as a design study, never presented as the final UI.
"""
from pathlib import Path

import cv2
import numpy as np
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
FONT_DIR = ROOT/'frontend/public/fonts'


def build():
    font = TTFont(FONT_DIR/'Jua-Regular.ttf')
    base_map = font.getBestCmap()
    atlas = np.array(Image.open(ROOT/'design/playpop-v1/font-source/jamo-atlas-v1.png').convert('RGBA'))
    height, width = atlas.shape[:2]
    for char in '0123456789!?':
        index = list('ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣ0123456789!?').index(char)
        row, col = divmod(index, 6)
        alpha = atlas[round(row*height/6):round((row+1)*height/6),
                      round(col*width/6):round((col+1)*width/6), 3]
        mask = cv2.erode(np.uint8(alpha > 150)*255, np.ones((7, 7), np.uint8))
        ys, xs = np.nonzero(mask)
        x0, y0, x1, y1 = xs.min(), ys.min(), xs.max()+1, ys.max()+1
        contours, _ = cv2.findContours(mask, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)
        pen = TTGlyphPen(None)
        for contour in contours:
            if cv2.contourArea(contour) < 10:
                continue
            points = cv2.approxPolyDP(contour, .5, True)[:, 0, :]
            converted = [(round(70+(x-x0)/(x1-x0)*(460 if char.isdigit() else 350)),
                          round((y1-y)/(y1-y0)*720)) for x, y in points]
            pen.moveTo(converted[0])
            for point in converted[1:]:
                pen.lineTo(point)
            pen.closePath()
        name = base_map[ord(char)]
        font['glyf'][name] = pen.glyph()
        font['hmtx'][name] = (600 if char.isdigit() else 490, 70)
    values = {1: 'Playpop Bubble UI', 2: 'Regular', 3: 'PlaypopBubbleUI-2.0',
              4: 'Playpop Bubble UI', 5: 'Version 2.000', 6: 'PlaypopBubbleUI',
              16: 'Playpop Bubble UI', 17: 'Regular',
              0: 'Copyright 2018 The Jua Project Authors. PLAYPOP UI modifications and generated numerals 2026. Licensed under SIL OFL 1.1.'}
    font['name'].names = [entry for entry in font['name'].names if entry.nameID not in values]
    for key, value in values.items():
        font['name'].setName(value, key, 3, 1, 0x409)
    active = ''.join(path.read_text(encoding='utf-8') for path in [
        ROOT/'backend/data/stage-catalog-v1.json', *list((ROOT/'frontend/src').glob('*.tsx'))])
    missing = {char for char in active if '가' <= char <= '힣' and ord(char) not in base_map}
    if missing:
        raise ValueError(f'Unsupported UI syllables: {missing}')
    font.save(FONT_DIR/'PlaypopBubble-UI-v2.ttf')
    font.flavor = 'woff2'
    font.save(FONT_DIR/'PlaypopBubble-UI-v2.woff2')
    print(f'PLAYPOP UI v2: {len(base_map)} characters; all current UI and stage text covered; OFL source retained')


if __name__ == '__main__':
    build()
