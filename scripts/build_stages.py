"""Curate graded NIKL nouns and build varied, connected five-minute stage boards."""
import json
from pathlib import Path

from backend.catalog import fingerprint, validate_board
from backend.generate import build, cells

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT/'backend/data'
MEDIUM = ['가전제품', '가정생활', '가정용품', '가족회의', '개인택시', '거스름돈', '건강식품', '겨울맞이', '결혼식장', '경비행기', '고무마개', '고무바퀴', '고무보트', '고무장갑', '고무찰흙', '고무풍선', '고무호스', '고슴도치', '고추기름', '고추냉이', '고춧가루', '공공요금', '공공장소', '공공질서', '공동생활', '공중전화', '관광버스', '생년월일', '생활용품', '선글라스', '셔틀버스', '소금쟁이', '소꿉놀이', '소방대원', '손목시계', '손톱깎이', '송이버섯', '쇼핑센터', '수건걸이', '수도꼭지', '수수께끼', '숙박업소', '숨바꼭질', '스케치북', '시곗바늘', '시내버스', '시외버스', '신선식품', '신체검사', '쓰레받기', '학생회관', '해바라기', '해수욕장', '호주머니', '홈페이지', '황금연휴', '가스레인지', '가스보일러', '가이드라인', '개교기념일', '개구리헤엄', '결혼기념일', '고기잡이배', '고무지우개', '고추잠자리', '공중화장실', '생활필수품', '세발자전거', '수건돌리기', '스케이트장', '스테이플러', '식기세척기', '신발주머니', '쓰레기봉투', '헤어스타일', '가능', '가망', '가치', '각오', '간격', '갈등', '감각', '감동', '감별', '감정', '강의', '강조', '개념', '개선', '개성', '개인', '개혁', '거래', '검토', '견해', '결론', '결합', '경계', '경력', '경쟁', '경제', '경향', '계기', '계약', '계층', '고유', '고전', '고정', '공간', '공감', '공동', '공유', '공통', '과정', '과제', '관점', '관찰']
HARD = ['가감승제', '가시광선', '가운뎃점', '가정의례', '각골난망', '각양각색', '감언이설', '갑론을박', '개과천선', '개인위생', '개인주의', '개화사상', '거두절미', '거듭제곱', '격세지감', '견강부회', '견물생심', '견원지간', '결자해지', '결초보은', '경거망동', '경제관념', '경험주의', '계몽주의', '고군분투', '고사성어', '고육지책', '고정불변', '고진감래', '공공복리', '공공시설', '공리주의', '공명정대', '공중도덕', '공통분모', '과대평가', '과소평가', '과유불급', '관료주의', '관포지교', '괄목상대', '새옹지마', '생로병사', '생면부지', '선견지명', '설상가상', '설왕설래', '세대교체', '소리글자', '속수무책', '속전속결', '솔선수범', '송구영신', '수수방관', '순우리말', '승승장구', '시기상조', '시대착오', '시시비비', '시종일관', '시행착오', '신신당부', '신진대사', '실용주의', '심기일전', '심사숙고', '십시일반', '십인십색', '십중팔구', '학수고대', '합리주의', '허례허식', '허송세월', '허심탄회', '혈혈단신', '협동조합', '형형색색', '호사다마', '호시탐탐', '호언장담', '호연지기', '혼비백산', '혼연일체', '확고부동', '횡설수설', '흥망성쇠', '희로애락', '희생정신', '가화만사성', '계몽주의자', '공중목욕탕', '세반고리관', '소프트웨어', '스토리텔링', '스프링클러', '시뮬레이션', '신상명세서', '신성불가침', '행글라이더', '화재경보기', '환경미화원', '회오리바람', '휴머니스트', '가설', '가정', '가책', '각성', '간과', '감명', '감성', '감수', '강령', '개관', '개연', '객관', '거시', '격언', '견문', '결속', '겸양', '경외', '계승', '고찰', '고취', '공리', '과도', '관념', '관행']


def orient(words, stage_id):
    """Transpose alternate boards; preserve Korean reading order and crossings."""
    if stage_id % 2:
        return words
    result = [{**w, 'row': w['col'], 'col': w['row'],
               'direction': 'down' if w['direction'] == 'across' else 'across'} for w in words]
    starts = sorted({(w['row'],w['col']) for w in result})
    for word in result:
        word['number'] = starts.index((word['row'],word['col']))+1
        word['id'] = f"{word['number']}{'a' if word['direction'] == 'across' else 'd'}"
    return sorted(result, key=lambda w: (w['number'],w['direction']))


def main():
    records = json.loads((ROOT/'.local/dictionary/candidates.json').read_text('utf-8'))['records']
    by_answer = {}
    for item in records:
        by_answer.setdefault(item['answer'], []).append(item)
    beginner = (DATA/'reviewed-words.txt').read_text('utf-8').split()
    beginner += ['가족사진', '가을바람', '겨울나무', '겨울바람', '결혼반지', '고등학교', '고속버스', '공항버스', '과일나무', '생일잔치', '세숫대야', '세숫비누', '세탁비누', '슈퍼마켓', '스케이트', '스포츠카', '시험공부', '신혼여행', '쓰레기장', '쓰레기통', '학교생활', '할아버지', '해외여행', '횡단보도', '가위바위보', '아르바이트']
    selected = {}
    for grade, answers in enumerate([beginner, MEDIUM, HARD]):
        for answer in answers:
            # Missing words from these three source partitions are omitted explicitly.
            choices = by_answer.get(answer, [])
            if not choices:
                continue
            level = ['초급', '중급', '고급'][grade]
            source = next((x for x in choices if x['level'] == level), choices[0])
            selected[answer] = {**source, 'game_grade': grade, 'review_status': 'reviewed-stage-selection'}
    seen, stages = set(), []
    for stage in range(1, 31):
        grade, offset = divmod(stage-1, 10)
        count = 6+grade*2+offset//4
        pool = [(w['answer'], w['clue']) for w in selected.values() if w['game_grade'] <= grade]
        choices = []
        weights = {answer: (2 if grade and selected[answer]['game_grade'] == grade else 0)
                   + (.7 if grade and len(answer) == 5 else 0) for answer, _ in pool}
        for seed in range(180):
            words = build(stage*1000+seed, pool, count, weights)
            if len(words) < count:
                continue
            grade_count = sum(selected[w['answer']]['game_grade'] == grade for w in words)
            long_count = sum(len(w['answer']) >= 4 for w in words)
            if long_count < (1 if grade == 0 else 2):
                continue
            if not any(len(w['answer']) == 4 for w in words):
                continue
            if grade and (grade_count < (count+1)//2 or not any(len(w['answer']) == 5 for w in words)):
                continue
            shape = sorted((r,c) for w in words for r,c in cells(w))
            signature = fingerprint(shape)
            if signature in seen:
                continue
            degree = max(sum(bool(set(cells(w)) & set(cells(other))) for other in words if other != w) for w in words)
            rows = {r for r,c in shape}; cols = {c for r,c in shape}
            # Prefer branched crosses over degree-two staircase chains.
            choices.append(((degree >= 3, degree, grade_count, long_count if grade else -long_count, len(rows)*len(cols)), words, signature))
        if not choices:
            raise ValueError(f'No qualifying layout for stage {stage}')
        _, words, signature = max(choices, key=lambda x: x[0])
        validate_board(words, minimum=6)
        seen.add(signature)
        stages.append({'id': stage, 'difficulty': ['쉬움','보통','어려움'][grade],
                       'time_limit': 300, 'words': orient(words, stage)})
        print(f'Stage {stage}: {len(words)} words, grade {grade}, lengths {[len(w["answer"]) for w in words]}', flush=True)
    release = {'version': 'stages-v1', 'license': 'CC-BY-SA-2.0-KR',
               'attribution': '국립국어원 한국어기초사전; 비공식 미러 spellcheck-ko/korean-dict-nikl 경유',
               'source_commit': json.loads((DATA/'lexicon-v1.json').read_text('utf-8'))['source_commit'],
               'changes': '검토한 난도별 명사 선정, 첫 뜻풀이 사용, 30개 연결형 퍼즐 배치',
               'records': list(selected.values()), 'stages': stages}
    (DATA/'stage-catalog-v1.json').write_text(json.dumps(release, ensure_ascii=False, indent=2)+'\n', 'utf-8')
    print(f'Saved {len(selected)} attributed nouns, {len(stages)} unique layouts.')


if __name__ == '__main__':
    main()
