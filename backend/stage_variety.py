"""Finite, offline-reviewed vocabulary policy and deterministic stage allocation.

Topic/synonym annotations are editorial rules for this finite source vocabulary,
not a general Korean semantic classifier. Existing attempt snapshots bypass this policy.
"""
import json
import math
import re
import unicodedata
from collections import Counter
from pathlib import Path

from backend.catalog import fingerprint, validate_board

VARIANT_VERSION = 'stage-variants-v2'

TOPICS = {
    'commerce': '가게 가격 가격표 가구점 서점 시장 슈퍼마켓 쇼핑센터 거스름돈 거래 경제 공공요금 경제관념 계약',
    'furniture': '가구 거실 서랍 소파 식탁 신발장 싱크대',
    'tools': '가위 거울 손거울 수건 손수건 수저 숟가락 쓰레기통 휴지통 세숫대야 고무마개 고무장갑 고무호스 손톱깎이 수건걸이 수도꼭지 쓰레받기 스테이플러 쓰레기봉투 생활용품 생활필수품 가정용품 과도',
    'electronics': '게임기 선풍기 세탁기 가전제품 공중전화 홈페이지 가스레인지 가스보일러 식기세척기 소프트웨어 스프링클러 화재경보기',
    'food': '간식 갈비 감자 계란 고구마 과일 과자 샐러드 생선 소고기 수박 순두부 식빵 홍차 송이버섯 건강식품 신선식품',
    'seasoning': '간장 고추장 설탕 소금 식초 쌀가루 고추기름 고추냉이 고춧가루',
    'nature': '가을바람 겨울바람 겨울나무 과일나무 햇빛 호수 경치 해바라기 회오리바람',
    'animals': '강아지 고양이 호랑이 고슴도치 소금쟁이 고추잠자리',
    'clothing': '가방 겨울옷 수영복 스웨터 스카프 신발 한복 결혼반지 선글라스 호주머니 신발주머니',
    'colors': '갈색 검은색 색깔 회색 각양각색 형형색색',
    'calendar': '가을 겨울 계절 공휴일 새해 생일 수요일 십이월 십일월 하루 학기 화요일 겨울맞이 생년월일 황금연휴 개교기념일 결혼기념일',
    'family': '가족사진 가정생활 가족회의 공동생활 할아버지 가정의례 가화만사성 가정',
    'celebration': '선물 세배 세뱃돈 생일잔치 결혼식장',
    'transport': '항공권 고속버스 공항버스 스포츠카 개인택시 경비행기 고무바퀴 고무보트 관광버스 셔틀버스 시내버스 시외버스 고기잡이배 세발자전거 행글라이더',
    'places': '건물 경찰서 공원 공장 공항 세탁소 수영장 스키장 한옥 화장실 휴게실 숙박업소 학생회관 해수욕장 공중화장실 스케이트장 공공시설 공중목욕탕',
    'travel': '고향 관광객 세계 소풍 해외여행 휴가 신혼여행',
    'postal': '소포',
    'education': '결석 공부 공책 선생님 수첩 숙제 학교 학년 학생증 고등학교 시험공부 학교생활 강의 스케치북',
    'arts': '가수 가요 소리 소설 신문 화가 스토리텔링',
    'games': '게임 스케이트 가위바위보 고무찰흙 고무풍선 소꿉놀이 수수께끼 숨바꼭질 개구리헤엄 수건돌리기',
    'hygiene': '샤워 샴푸 설거지 세수 화장품 세숫비누 세탁비누 헤어스타일 개인위생',
    'health': '감기 감기약 건강 신체검사 신진대사 세반고리관 각성',
    'body': '걸음 손가락 손바닥 허리 감각',
    'jobs': '간호사 공무원 소방대원 환경미화원 아르바이트 경력',
    'space': '계단 서쪽 신호등 횡단보도 간격 경계 공간',
    'public': '공공장소 공공질서 공공복리 공중도덕 계층 세대교체 신상명세서 관행 개관 공유 공리 관료주의',
    'language': '한글 가운뎃점 고사성어 소리글자 순우리말 격언 결론',
    'math': '계산 숫자 가감승제 거듭제곱 공통분모 십중팔구',
    'science': '가시광선 시뮬레이션',
    'emotion': '걱정 감동 감정 공감 격세지감 학수고대 희로애락 혼비백산 경외 감명 감성',
    'conflict': '거짓말 갈등 경쟁 갑론을박 견강부회 견원지간 설왕설래 횡설수설',
    'thinking': '가능 가망 가치 감별 개념 검토 견해 관점 관찰 경험주의 선견지명 심사숙고 간과 개연 객관 견문 고찰 관념 거시',
    'identity': '개성 개인 고유 개인주의 휴머니스트 혈혈단신 생면부지 십인십색',
    'change': '개선 개혁 경향 계기 개과천선 개화사상 계몽주의 괄목상대 송구영신 심기일전 계몽주의자 계승',
    'cooperation': '결합 공동 공통 결속 관포지교 십시일반 혼연일체 협동조합',
    'planning': '각오 강조 과정 가이드라인 거두절미 결자해지 고육지책 속전속결 시기상조 시대착오 시행착오 신신당부 호시탐탐 강령 고취 과제',
    'effort': '고군분투 고진감래 솔선수범 승승장구 허송세월 호연지기 감수',
    'ethics': '각골난망 감언이설 견물생심 결초보은 경거망동 공명정대 과유불급 수수방관 허례허식 허심탄회 호언장담 희생정신 겸양 가책',
    'philosophy': '공리주의 실용주의 합리주의',
    'evaluation': '과대평가 과소평가 시시비비',
    'constancy': '고정 고정불변 시종일관 확고부동 신성불가침',
    'fortune': '새옹지마 생로병사 설상가상 속수무책 호사다마 흥망성쇠',
    'construction': '가설',
    'tradition': '고전',
    'timekeeping': '손목시계 시곗바늘',
    'identity_documents': '신분증',
    'waste': '쓰레기장',
    'stationery': '고무지우개',
}
TOPIC_BY_ANSWER = {answer: topic for topic, words in TOPICS.items() for answer in words.split()}
SYNONYMS = [set(words.split()) for words in (
    '가능 가망', '감동 감명', '견해 관점', '개선 개혁', '거울 손거울',
    '쓰레기통 휴지통', '수저 숟가락', '가구 가정용품 생활용품 생활필수품',
    '각양각색 형형색색', '고정 고정불변 확고부동',
    '갑론을박 설왕설래', '각오 심기일전',
    '각골난망 결초보은', '개념 관념', '새해 송구영신',
)]


def normalize(value):
    return ''.join(unicodedata.normalize('NFC', value).split())


def answer_signature(words):
    return fingerprint(sorted(normalize(word['answer']) for word in words))


def related(left, right):
    a, b = normalize(left), normalize(right)
    return (a == b or any(a[i:i+2] in b for i in range(len(a)-1))
            or any(a in group and b in group for group in SYNONYMS))


def clue_tokens(clue):
    return set(re.findall('[가-힣]{2,}', clue)) - {'사람', '하는', '것을', '또는', '있는', '어떤'}


def validate_semantics(words):
    answers = [normalize(word['answer']) for word in words]
    if len(set(answers)) != len(answers):
        raise ValueError('Normalized duplicate answer')
    topics = Counter()
    for i, word in enumerate(words):
        if word['answer'] not in TOPIC_BY_ANSWER:
            raise ValueError('Missing editorial topic')
        clue = word['clue']
        if not 5 <= len(clue.strip()) <= 200 or normalize(word['answer']) in normalize(clue):
            raise ValueError('Invalid or revealing clue')
        topics[TOPIC_BY_ANSWER[word['answer']]] += 1
        for other in words[:i]:
            if related(word['answer'], other['answer']):
                raise ValueError('Related root or synonym answers')
            a, b = clue_tokens(clue), clue_tokens(other['clue'])
            if a and b and len(a & b)/len(a | b) >= .6:
                raise ValueError('Similar clue wording')
    if max(topics.values(), default=0) > max(2, len(words)//4):
        raise ValueError('Concentrated clue topics')


def profile_key(stage):
    return f"{min(2, (stage['id']-1)//10)}:{len(stage['words'])}"


def validate_variant(variant, records, grade, count):
    words = variant['words']
    validate_semantics(words)
    validate_board(words, minimum=6)
    if len(words) != count or not any(len(w['answer']) == 4 for w in words):
        raise ValueError('Wrong word count or missing four-syllable word')
    if grade and (not any(len(w['answer']) == 5 for w in words)
                  or sum(records[w['answer']]['game_grade'] == grade for w in words) < math.ceil(count/2)):
        raise ValueError('Wrong vocabulary grade')
    starts = sorted({(w['row'], w['col']) for w in words})
    for w in words:
        source = records.get(w['answer'])
        if not source or source['game_grade'] > grade or source['clue'] != w['clue']:
            raise ValueError('Unreviewed answer/clue or vocabulary above grade')
        number = starts.index((w['row'], w['col']))+1
        if w['number'] != number or w['id'] != f"{number}{'a' if w['direction'] == 'across' else 'd'}":
            raise ValueError('Invalid word numbering')
    if variant['signature'] != answer_signature(words) or variant['id'] != fingerprint(words):
        raise ValueError('Invalid variant identity')


def load_variants(catalog):
    release = json.loads((Path(__file__).with_name('data')/f'{VARIANT_VERSION}.json').read_text('utf-8'))
    records = {row['answer']: row for row in catalog['records']}
    seen = set()
    for key in {profile_key(stage) for stage in catalog['stages']}:
        grade, count = map(int, key.split(':'))
        variants = release['pools'][key]
        if len(variants) < 32:
            raise ValueError('Insufficient distinct stage variants')
        for variant in variants:
            validate_variant(variant, records, grade, count)
            if variant['signature'] in seen:
                raise ValueError('Duplicate answer set in variant release')
            seen.add(variant['signature'])
    return release


def choose_variant(release, stage, device, history):
    previous = [history[key] for key in sorted(history, key=int) if key != str(stage['id'])]
    used_sets = {entry['signature'] for entry in previous}
    counts = Counter(answer for entry in previous for answer in entry['answers'])
    recent = {answer for entry in previous[-3:] for answer in entry['answers']}
    available = [v for v in release['pools'][profile_key(stage)] if v['signature'] not in used_sets]
    if not available:
        raise ValueError('No unused answer set for this stage')

    def metrics(variant):
        answers = {normalize(w['answer']) for w in variant['words']}
        adjacent = set(previous[-1]['answers']) if previous else set()
        return (max(0, len(answers & adjacent)-2),
                max((counts[a] for a in answers), default=0),
                len(answers & recent), sum(counts[a]**2 for a in answers))

    # Avoid consecutive near-copies first. Keep a small quality tolerance rather
    # than forcing all users onto the single greedy optimum in a finite pool.
    ranked = [(metrics(v), v) for v in available]
    for column, tolerance in ((0, 0), (1, 1), (2, 1), (3, 2*len(stage['words']))):
        best = min(score[column] for score, _ in ranked)
        ranked = [(score, v) for score, v in ranked if score[column] <= best+tolerance]
    return min((v for _, v in ranked), key=lambda v: fingerprint(
        [device, stage['id'], release['version'], v['id']]))
