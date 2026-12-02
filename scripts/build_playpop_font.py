"""Build original Hangul webfonts from the approved ImageGen jamo silhouettes.

Offline design tool only: python scripts/build_playpop_font.py
Dependencies are listed in design/playpop-v1/font-source/requirements.txt.
No model/API requests and no raster asset is modified by this script.
"""
from pathlib import Path

import cv2
import numpy as np
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'design/playpop-v1/font-source/jamo-atlas-v1.png'
OUT = ROOT / 'design/playpop-v1/font-source/experimental'
OUT.mkdir(parents=True, exist_ok=True)
CHARS = list('ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣ0123456789!?')
LEADING = ['ㄱ', 'ㄱㄱ', 'ㄴ', 'ㄷ', 'ㄷㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅂㅂ',
           'ㅅ', 'ㅅㅅ', 'ㅇ', 'ㅈ', 'ㅈㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ']
MEDIAL = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ',
          'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ']
TRAILING = ['', 'ㄱ', 'ㄱㄱ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ',
            'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ',
            'ㅅ', 'ㅅㅅ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ']
VERTICAL_PAIRS = {'ㅐ': 'ㅏ', 'ㅒ': 'ㅑ', 'ㅔ': 'ㅓ', 'ㅖ': 'ㅕ'}
MIXED = {'ㅘ': ('ㅗ', 'ㅏ'), 'ㅙ': ('ㅗ', 'ㅐ'), 'ㅚ': ('ㅗ', 'ㅣ'),
         'ㅝ': ('ㅜ', 'ㅓ'), 'ㅞ': ('ㅜ', 'ㅔ'), 'ㅟ': ('ㅜ', 'ㅣ'), 'ㅢ': ('ㅡ', 'ㅣ')}


def build(regular=False):
    rgba = np.array(Image.open(SOURCE).convert('RGBA'))
    height, width = rgba.shape[:2]
    glyphs, cmap, metrics = {}, {}, {}
    blank = TTGlyphPen(None).glyph()
    glyphs['.notdef'], glyphs['space'] = blank, TTGlyphPen(None).glyph()
    metrics['.notdef'], metrics['space'] = (1000, 0), (340, 0)
    cmap[32] = 'space'
    names = {char: f'source{index}' for index, char in enumerate(CHARS)}
    skeletons, parts_by_name = {}, {}
    stroke = 78 if regular else 96
    for index, char in enumerate(CHARS):
        row, col = divmod(index, 6)
        alpha = rgba[round(row*height/6):round((row+1)*height/6),
                     round(col*width/6):round((col+1)*width/6), 3]
        mask = np.uint8(alpha > 150)*255
        mask = np.pad(mask, 4)
        thin = cv2.ximgproc.thinning(mask)
        ys, xs = np.nonzero(thin)
        if len(xs) < 10:
            raise ValueError(f'Missing source glyph: {char}')
        skeletons[names[char]] = np.column_stack(((xs-xs.min())/max(1, xs.max()-xs.min()),
                                                 (ys-ys.min())/max(1, ys.max()-ys.min())))

    def shape(source, width, height):
        width, height = round(width), round(height)
        key = f'{source}at{width}x{height}'
        if key in glyphs:
            return key
        # Remap centreline positions, then rebuild every stroke at the SAME
        # optical width. Never non-uniformly scale the filled source glyph.
        pad = 4
        actual_width, actual_height = max(width, stroke+2), max(height, stroke+2)
        canvas = np.zeros((actual_height+pad*2, actual_width+pad*2), np.uint8)
        radius = stroke//2
        for px, py in skeletons[source]:
            x = round(pad+radius+px*(actual_width-stroke))
            y = round(pad+radius+py*(actual_height-stroke))
            cv2.circle(canvas, (x, y), radius, 255, -1)
        contours, _ = cv2.findContours(canvas, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)
        pen = TTGlyphPen(None)
        for contour in contours:
            if cv2.contourArea(contour) < 8:
                continue
            points = cv2.approxPolyDP(contour, .65, True)[:, 0, :]
            converted = [(int(x)-pad, actual_height-int(y)+pad) for x,y in points]
            pen.moveTo(converted[0])
            for point in converted[1:]:
                pen.lineTo(point)
            pen.closePath()
        glyphs[key] = pen.glyph()
        metrics[key] = (max(1000, actual_width), 0)
        return key

    def compound(name, parts, advance=1000):
        parts_by_name[name] = parts
        pen = TTGlyphPen(glyphs)
        def place(source, box):
            x,y,w,h = box
            if source in skeletons:
                pen.addComponent(shape(source,w,h), (1,0,0,1,round(x),round(y)))
            elif source in parts_by_name:
                for child,(cx,cy,cw,ch) in parts_by_name[source]:
                    place(child,(x+cx*w/1000,y+cy*h/1000,cw*w/1000,ch*h/1000))
            else:
                pen.addComponent(source,(w/1000,0,0,h/1000,x,y))
        for source,box in parts:
            place(source,box)
        glyphs[name] = pen.glyph()
        metrics[name] = (advance,0)
        return name

    for char in CHARS:
        compound(names[char]+'standalone',[(names[char],(50,50,880,850))])
        cmap[ord(char)] = names[char]+'standalone'

    def consonant(text):
        if len(text) == 1:
            return names[text]
        name = 'cluster' + ''.join(f'{ord(c):X}' for c in text)
        if name not in glyphs:
            compound(name, [(names[text[0]], (0, 0, 465, 1000)),
                            (names[text[1]], (535, 0, 465, 1000))])
        return name

    def vertical(char):
        if char not in VERTICAL_PAIRS:
            return names[char]
        name = f'vowel{ord(char):X}'
        if name not in glyphs:
            compound(name, [(names[VERTICAL_PAIRS[char]], (0, 0, 650, 1000)),
                            (names['ㅣ'], (820, 0, 180, 1000))])
        return name

    for lead, initial in enumerate(LEADING):
        for middle, vowel in enumerate(MEDIAL):
            for final, ending in enumerate(TRAILING):
                code = 0xAC00+(lead*21+middle)*28+final
                name = f'uni{code:X}'
                if vowel in MIXED:
                    horizontal, right = MIXED[vowel]
                    boxes = [(70, 570, 470, 320), (70, 310, 820, 180), (650, 450, 250, 440)] if final else [
                        (70, 450, 470, 440), (70, 180, 820, 210), (650, 350, 250, 550)]
                    parts = [(consonant(initial), boxes[0]), (names[horizontal], boxes[1]),
                             (vertical(right), boxes[2])]
                elif vowel in 'ㅗㅛㅜㅠㅡ':
                    boxes = [(230, 610, 540, 290), (85, 340, 830, 195)] if final else [
                        (230, 490, 540, 410), (85, 140, 830, 260)]
                    parts = [(consonant(initial), boxes[0]), (names[vowel], boxes[1])]
                else:
                    boxes = [(65, 430, 490, 470), (625, 410, 275, 490)] if final else [
                        (65, 135, 490, 765), (625, 120, 275, 780)]
                    parts = [(consonant(initial), boxes[0]), (vertical(vowel), boxes[1])]
                if final:
                    parts.append((consonant(ending), (170, 35, 660, 265)))
                compound(name, parts)
                cmap[code] = name

    for char in '0123456789!?':
        name = f'uni{ord(char):04X}'
        compound(name, [(names[char], (90, 55, 700 if char not in '!?' else 500, 830))],
                 advance=880 if char not in '!?' else 680)
        cmap[ord(char)] = name
    # Stable punctuation from the generated exclamation dot and vertical stroke.
    dotpen = TTGlyphPen(None)
    for x, y in [(0, 40), (40, 0), (100, 0), (140, 40), (140, 100), (100, 140), (40, 140), (0, 100)]:
        if (x, y) == (0, 40):
            dotpen.moveTo((x, y))
        else:
            dotpen.lineTo((x, y))
    dotpen.closePath()
    glyphs['dot'] = dotpen.glyph()
    metrics['dot'] = (300, 0)
    for char, parts, advance in [('.', [('dot', (80, 50, 1000, 1000))], 300),
                               (':', [('dot', (90, 200, 1000, 1000)), ('dot', (90, 610, 1000, 1000))], 320),
                               ('-', [(names['ㅡ'], (70, 400, 480, 110))], 620),
                               ('+', [(names['ㅡ'], (70, 400, 480, 110)), (names['ㅣ'], (255, 210, 110, 490))], 620)]:
        name = f'uni{ord(char):04X}'
        compound(name, parts, advance)
        cmap[ord(char)] = name

    builder = FontBuilder(1000, isTTF=True)
    builder.setupGlyphOrder(list(glyphs))
    builder.setupCharacterMap(cmap)
    builder.setupGlyf(glyphs)
    builder.setupHorizontalMetrics(metrics)
    builder.setupHorizontalHeader(ascent=960, descent=-100, lineGap=40)
    style = 'Regular' if regular else 'Bold'
    builder.setupNameTable({'familyName': 'Playpop Bubble', 'styleName': style,
                           'uniqueFontIdentifier': f'PlaypopBubble-{style}-1.0',
                           'fullName': f'Playpop Bubble {style}', 'psName': f'PlaypopBubble-{style}',
                           'version': 'Version 1.000',
                           'copyright': 'Original PLAYPOP typeface, 2026. ImageGen source jamo; modular Hangul assembly.'})
    builder.setupOS2(sTypoAscender=960, sTypoDescender=-100, sTypoLineGap=40,
                    usWinAscent=1000, usWinDescent=100, usWeightClass=400 if regular else 700,
                    fsSelection=0x40 if regular else 0x20)
    builder.setupPost()
    builder.setupMaxp()
    builder.font['head'].macStyle = 0 if regular else 1
    path = OUT/f'PlaypopBubble-{style}.ttf'
    builder.save(path)
    builder.font.flavor = 'woff2'
    builder.save(path.with_suffix('.woff2'))
    assert all(code in cmap for code in range(0xAC00, 0xD7A4))
    print(f'{style}: {len(cmap)} characters, all 11172 modern Hangul syllables, {path.with_suffix(".woff2").stat().st_size} bytes')


if __name__ == '__main__':
    build(regular=True)
    build()
