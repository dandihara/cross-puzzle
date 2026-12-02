"""Build the saved concept book from original artwork and verified application screenshots.

Optional authoring dependencies: reportlab, Pillow. Runtime app does not need them.
Run from the repository with the system Python that has these authoring packages.
"""
from pathlib import Path

from PIL import Image
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'design/artbook-v2'
ASSETS = OUT/'assets'
SCREENS = OUT/'screens'
W, H = 1000, 700
INK, MUTED, BLUE = '#203b61', '#536d89', '#3374ce'


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    pdfmetrics.registerFont(TTFont('Korean', 'C:/Windows/Fonts/malgun.ttf'))
    pdfmetrics.registerFont(TTFont('KoreanBold', 'C:/Windows/Fonts/malgunbd.ttf'))
    c = canvas.Canvas(str(OUT/'hanpan-artbook-v2.pdf'), pagesize=(W, H))
    c.setTitle('한판오락실 아트북 v2 - 사람 아바타와 12지신 말')
    c.setAuthor('한판오락실 / Codex')

    def text(x, y, value, size=16, color=INK, bold=False):
        c.setFillColor(HexColor(color)); c.setFont('KoreanBold' if bold else 'Korean', size)
        c.drawString(x, y, value)

    def lines(x, y, values, size=17, leading=29, color=MUTED):
        for i, value in enumerate(values):
            text(x, y-leading*i, value, size, color)

    def panel(x, y, width, height, color='#f0f6ff'):
        c.setFillColor(HexColor(color)); c.roundRect(x, y, width, height, 18, stroke=0, fill=1)

    def picture(path, x, y, width, height):
        image = Image.open(path)
        iw, ih = image.size
        ratio = min(width/iw, height/ih)
        c.drawImage(ImageReader(image), x+(width-iw*ratio)/2, y+(height-ih*ratio)/2,
                    iw*ratio, ih*ratio, mask='auto')

    def sprite(path, col, row, cols, rows, x, y, width, height):
        c.saveState()
        clip = c.beginPath(); clip.rect(x, y, width, height); c.clipPath(clip, stroke=0)
        c.drawImage(str(path), x-col*width, y-(rows-row-1)*height,
                    cols*width, rows*height, mask='auto')
        c.restoreState()

    def page(number, label, title, subtitle):
        c.setFillColor(HexColor('#fbfdff')); c.rect(0, 0, W, H, stroke=0, fill=1)
        text(46, 655, 'HANPAN ARCADE / ARTBOOK v2', 11, BLUE, True)
        text(46, 603, title, 32, bold=True)
        text(46, 571, subtitle, 15, MUTED)
        c.setStrokeColor(HexColor('#d8e5f2')); c.line(46, 43, 954, 43)
        text(46, 24, label, 10, MUTED)
        text(870, 24, f'2026.12 / {number:02d}', 10, MUTED)

    # Cover uses original generated art, with typography added as real PDF text.
    cover = ASSETS/'clubhouse-key-art.png'
    picture(cover, 0, 0, W, H)
    c.saveState(); c.setFillAlpha(.92)
    c.setFillColor(HexColor('#edf7ff')); c.roundRect(33, 295, 440, 355, 24, stroke=0, fill=1)
    c.restoreState()
    text(60, 601, 'BACK TO OUR PLAYGROUND', 14, BLUE, True)
    text(60, 534, '한판오락실', 48, bold=True)
    text(62, 482, '사람은 나, 12지신은 말.', 25, bold=True)
    lines(62, 432, ['2000년대의 설렘을', '오늘의 선명한 화면과 귀여운 캐릭터로.'], 17)
    text(62, 337, 'VISUAL DIRECTION / VERSION 02', 12, BLUE, True)
    text(60, 48, '오리지널 아트 + 실제 구현 화면 / 2026.12.02', 12, bold=True)
    c.showPage()

    page(2, '01 / Identity', '사람 아바타와 동물 말을 나눕니다.', '내 모습은 계속 함께하고, 대국의 얼굴은 게임 시작 때 고릅니다.')
    panel(46, 100, 440, 420); panel(510, 100, 444, 420, '#fff5df')
    sprite(ROOT/'frontend/public/assets/human-bases-v1.png', 0, 0, 3, 2, 64, 164, 225, 225)
    text(78, 464, '내 프로필 = 사람', 25, bold=True)
    lines(286, 344, ['남자 / 여자', '기본 흰 반팔', '머리 모양', '옷 입히기'], 19, 35)
    text(78, 132, '닉네임과 코디는 모든 게임에서 유지', 16)
    sprite(ROOT/'frontend/public/assets/zodiac-atlas-v1.png', 2, 0, 4, 3, 542, 210, 175, 175)
    sprite(ROOT/'frontend/public/assets/zodiac-atlas-v1.png', 3, 0, 4, 3, 737, 210, 175, 175)
    text(542, 464, '대국의 말 = 12지신 얼굴', 25, bold=True)
    lines(542, 178, ['흑 / 백을 테두리로 구분', '같은 동물이어도 색과 차례를 명확하게'], 17)
    c.showPage()

    page(3, '02 / Human wardrobe', '반팔티에서 시작하는 나만의 코디', '기본 아바타 2종, 머리 6종, 상의 4종. 모두 기본 제공하는 꾸미기입니다.')
    names = ['가벼운 숏컷', '단정한 가르마', '포근한 웨이브', '산뜻한 단발', '차분한 긴 머리', '발랄한 포니테일']
    atlas = ROOT/'frontend/public/assets/human-bases-v1.png'
    for i, name in enumerate(names):
        col, row = i % 3, i // 3
        x, y = 48+col*166, 306-row*205
        panel(x, y, 152, 186)
        sprite(atlas, col, row, 3, 2, x, y+23, 152, 152)
        text(x+12, y+12, name, 12, bold=True)
    picture(SCREENS/'wardrobe-mobile.png', 577, 89, 160, 435)
    lines(760, 450, ['상의 팔레트', '', '기본 흰 반팔', '소다 반팔', '살구 반팔', '네이비 조끼'], 17, 35)
    lines(577, 70, ['실제 옷장 화면 / 성별에 맞는 머리 선택 / 코디 저장'], 12)
    c.showPage()

    page(4, '03 / Zodiac pieces', '열두 동물, 열두 가지 표정', '기존 오리지널 캐릭터 원화를 재사용하고, 게임판에서는 얼굴을 동그랗게 담습니다.')
    animals = ['쥐 · 치즈', '소 · 우직이', '호랑이 · 범이', '토끼 · 달토', '용 · 여의', '뱀 · 꼬미',
               '말 · 다그닥', '양 · 몽실', '원숭이 · 깐돌', '닭 · 꼬꼬', '개 · 멍이', '돼지 · 꿀꿀']
    for i, name in enumerate(animals):
        col, row = i % 4, i // 4
        x, y = 46+col*231, 375-row*150
        panel(x, y, 215, 140, '#f2f7ff' if row % 2 == 0 else '#fff6e5')
        sprite(ROOT/'frontend/public/assets/zodiac-atlas-v1.png', col, row, 4, 3, x+12, y+24, 105, 105)
        text(x+122, y+48, name, 13, bold=True)
    c.showPage()

    page(5, '04 / Board games', '한 수의 표정까지 귀엽게', '컴퓨터 상대와 한 기기 2인 대국. 흑·백 얼굴, 현재 차례와 마지막 착수를 구분합니다.')
    panel(46, 96, 448, 431); panel(514, 96, 440, 431, '#f0faf5')
    picture(SCREENS/'gomoku-mobile.png', 60, 117, 197, 390)
    lines(280, 463, ['오목한판', '', '15 × 15', '5개 이상 연결 승리', '쌍삼·쌍사 착수 허용', '실제 5목 없이 승리 없음'], 15, 31)
    picture(SCREENS/'reversi-mobile.png', 528, 117, 197, 390)
    lines(746, 463, ['오델로한판', '', '8 × 8', '8방향 뒤집기', '자동 패스', '둘 곳이 없으면 개수 판정'], 15, 31)
    text(54, 69, '온라인 방·매칭은 다음 단계입니다. 현재 화면은 실제 구현·테스트된 한 기기 플레이입니다.', 13)
    c.showPage()

    page(6, '05 / Crossword', '문제를 누른 자리에서 바로 풀어요.', '교차 칸에서는 가로·세로를 명시적으로 고르고, 해당 위치의 팝업에 답을 입력합니다.')
    picture(SCREENS/'popup-mobile.png', 50, 84, 260, 440)
    picture(SCREENS/'crossword-desktop.png', 350, 120, 590, 405)
    lines(355, 94, ['한글 조합 입력 지원 / 정답·힌트·점수는 서버 검증 / 내 코디와 진행 기록 유지'], 13)
    c.showPage()

    page(7, '06 / Modern nostalgia', '추억의 분위기, 지금의 읽기 편함', '밝은 소다 블루와 살구 포인트. 장식보다 문제와 게임판이 먼저 읽히는 화면.')
    picture(SCREENS/'lobby-desktop.png', 46, 145, 660, 380)
    palette = [('#6ec6ff', '소다 블루'), ('#fffdf5', '크림'), ('#ff7eb3', '캔디 핑크'), ('#2b2d42', '본문 잉크')]
    for i, (color, label) in enumerate(palette):
        panel(742, 457-i*73, 48, 48, color)
        text(806, 475-i*73, label, 16, bold=True)
        text(806, 455-i*73, color.upper(), 11, MUTED)
    lines(54, 110, ['한글 본문 14px 이상을 기준으로 점검 · 명확한 버튼 대비 · 390px 모바일과 줄어든 동작 지원'], 14)
    text(54, 78, '화면 위 불필요한 슬로건 띠와 과한 영문 장식은 덜어냅니다.', 14, MUTED)
    c.showPage()

    page(8, '07 / Sound direction', '소리는 적게, 필요한 순간은 또렷하게', 'Sonilo API 무료 체험으로 실제 생성한 파일 2개를 사용합니다. 총 과금 $0 확인.')
    panel(46, 281, 440, 236); panel(510, 281, 444, 236, '#fff5df')
    text(76, 466, '로비 BGM / 30초', 25, bold=True)
    lines(76, 417, ['부드러운 전자피아노와 가벼운 신스', '밝고 포근한 온라인 놀이터', '보컬 없이 낮은 음량으로 반복', '게임에 들어가면 배경음 정지'], 18, 34)
    text(540, 466, '착수음 / 약 1초', 25, bold=True)
    lines(540, 417, ['가벼운 나무 톡 + 작은 버블 팝', '서버가 착수를 승인했을 때만', '컴퓨터 응답까지 한 번의 피드백', '재전송·마우스 이동에는 소리 없음'], 18, 34)
    text(54, 225, '재생 원칙', 23, bold=True)
    lines(54, 184, ['배경음 / 효과음 개별 토글 · 기본 꺼짐 · 사용자 동작 후 재생',
                    '다른 화면이나 숨겨진 탭에서는 정지 · 음소거 선택은 저장',
                    '호버·모든 버튼·12지신별 개별 효과음은 추가하지 않습니다.'], 18, 34)
    text(54, 70, '출처·프롬프트·생성 ID·파일 해시는 audio/provenance.json에 보관합니다.', 13, MUTED)
    c.showPage()

    page(9, '08 / Fashion looks', '열다섯 벌의 기본 세트', '성별 공용 패션 프리셋(상의·하의·신발 한 벌). 모두 무료 기본 코디, 결제·광고 없음.')
    picture(SCREENS/'fashion-female-15.png', 46, 94, 575, 430)
    panel(640, 94, 314, 430, '#fff5df')
    text(658, 480, '프리셋 15종', 22, bold=True)
    lines(658, 445, [
        '데일리 소프트 / 체리 파티 / 첫눈 산책', '민트 바캉스 / 라벤더 클럽 / 캠퍼스 프레피',
        '소다 스포츠 / 숲속 피크닉 / 레몬 레인', '달빛 파자마 / 마린 클럽 / 오렌지 스케이터',
        '브라운 레코드 / 핑크 페스티벌 / 작은 탐험가', '', '한 번의 선택으로 상의·하의·신발',
        '공통 세트가 동시에 적용됩니다.',
    ], 13, 24)
    text(54, 70, '실제 옷장에서 캡처한 전체 15장. 이름·배경은 데이터와 동일합니다.', 13, MUTED)
    c.showPage()

    page(10, '09 / Hat x hair fit', '열두 모자 × 여섯 머리, 실측 캡처', '모자 전용 저포니 머리로 벗었을 때 원래 스타일을 유지하며, 착용선은 관자놀이를 감쌉니다.')
    picture(SCREENS/'hat-contact.png', 20, 85, 960, 440)
    text(54, 70, 'hatY = 132 − hatSize × 0.84 (관자놀이 기준). 2026-12-02 격리 QA 캡처.', 13, MUTED)
    c.showPage()

    page(11, '10 / Equipped preview', '모든 슬롯이 켜졌을 때', '모자 · 소품 · 염색이 동시에 적용된 확대 미리보기. 판정과 입력을 가리지 않습니다.')
    panel(46, 94, 450, 430); panel(518, 94, 436, 430, '#f0faf5')
    picture(SCREENS/'equipped-avatar.png', 58, 108, 426, 400)
    text(538, 480, '동시 적용된 슬롯', 22, bold=True)
    lines(538, 445, [
        '머리: 발랄한 포니테일 / 체리 핑크',
        '모자: 토끼',
        '상의 · 하의 · 신발: 첫눈 산책 세트',
        '안경: 핑크 별 안경',
        '목: 복슬복슬 블루', '장갑: 미튼 블루',
        '손 소품: 반짝 별 풍선',
        '', '프리뷰는 동일 Playwright 테스트에서',
        '512 × 602 로 확대 캡처합니다.',
    ], 13, 24)
    text(54, 70, '서버가 슬롯을 독립적으로 저장하므로 다른 코디를 바꿔도 조합이 유지됩니다.', 13, MUTED)
    c.showPage()

    page(12, '11 / Shop at 390px', '모바일에서도 가로 스크롤 없이', '5분류 네비게이션과 가로 폭 내 수평 스크롤 금지는 Playwright가 매번 확인합니다.')
    picture(SCREENS/'shop-mobile.png', 720, 90, 220, 435)
    lines(54, 450, ['상의 / 하의 / 머리 / 소품 / 신발', '', '5개 분류 탭은 390px 안에 모두 들어갑니다.',
                    '옷장 다이얼로그는 가로 스크롤이 없음을 Playwright가 확인합니다.',
                    '선택은 서버 저장 뒤 즉시 재접속에도 유지됩니다.'], 14, 28)
    text(54, 70, 'shop-mobile.png / 390 × 844 / 실제 QA 서버 캡처.', 13, MUTED)
    c.showPage()

    page(13, '12 / Accessory fitting', '소품도 몸에 맞게 입힙니다.', '안경·목·장갑·손 소품 24종을 머리 6종과 조합한 실제 144개 착용 화면을 검토했습니다.')
    picture(SCREENS/'accessory-contact.png', 46, 78, 625, 451)
    lines(704, 460, ['안경은 눈 위치에', '목도리는 목 앞·뒤로', '장갑은 손목 각도에', '손잡이는 손 뒤로', '', '목 구멍·맨손 관통', '공중에 뜬 소품을 수정', '', '코디 저장과 재접속', '세 게임 동일 표시 검증'], 14, 29)
    c.showPage()

    page(14, '13 / Worn outfit originals', '체형은 그대로, 옷은 입은 모습으로', '단품 아이콘 덧붙이기를 교체했습니다. 같은 포즈로 실제 착용한 원본에서 상의·하의·신발을 조합합니다.')
    picture(ROOT/'frontend/public/assets/worn-outfits-v2.png', 46, 100, 610, 420)
    lines(690, 470, ['15개 완성 착용 원본', '남녀 공통 체형과 포즈', '', '머리·염색은 따로 유지', '상의·하의·신발 독립 조합', '원래 반팔·손 가림 처리', '', '90개 머리×코디 화면', '144개 새 소품 착용 화면', '15개 혼합 코디 검토'], 14, 28)
    text(54, 70, '로비 고정 말풍선과 게임 카드의 불필요한 부제는 제거했습니다. 제작 기록: design/cosmetics-v1/worn-outfits-v2.md', 12, MUTED)
    c.showPage()
    page(15, '14 / Five-minute stages', '5분 안에 풀고, 다음 스테이지로', '30개 단계 · 생활 단어 → 복합어 → 추상어·사자성어. 연결형 4~5글자와 가로·세로 분기 배치를 섞습니다.')
    picture(SCREENS/'stage-contact.png', 46, 86, 450, 450)
    picture(SCREENS/'stage-30-mobile.png', 520, 90, 180, 440)
    lines(728, 475, ['스테이지당 300초', '시작부터 서버 시계로', '새로고침해도 유지', '', '오답은 바로 비우기', '시간 종료는 재도전', '성공하면 다음 단계', '', '계급·XP·출석 제거', '결과는 팝업으로'], 13, 29)
    text(54, 66, '공개 UI에 제작·출처 페이지를 두지 않습니다. 데이터 귀속과 라이선스는 저장소 문서와 API 헤더로 보존합니다.', 12, MUTED)
    c.showPage()
    page(16, '15 / Mixed wardrobe seams', '기본 옷과 새 하의도 허리가 이어지게', '기본 반팔·조끼 4종 × 하의15종 = 60개 착용 조합을 추가 검수했습니다.')
    picture(SCREENS/'waist-fit.png', 46, 92, 600, 440)
    lines(690, 470, ['상의와 하의의 기준점 연결', '발목 기준은 유지', '기존 기본 옷도 혼합 가능', '', '허리의 빈틈·흰 반팔 잔여', '손·목·모자 가림을 함께 확인', '', '왼쪽: 60조합 중 20개 예시', '전체: docs/screenshots/', 'waist-fit-{0,5,10}.png'], 13, 28)
    text(54, 66, '시각 검수와 저장 데이터 검사를 구분합니다. 새 의상·체형·포즈를 추가할 때 같은 기준으로 다시 검사합니다.', 12, MUTED)
    c.showPage()
    c.save()
    print(OUT/'hanpan-artbook-v2.pdf')


if __name__ == '__main__':
    main()
