# 초기 낱말 데이터 — krdict-starter-v1

`lexicon-v1.json`은 국립국어원 **한국어기초사전**의 텍스트 뜻풀이에서 선정한 초급 명사 141개입니다. 국립국어원이 이 게임의 선정·배치를 검수하거나 보증한 것은 아닙니다.

- 원저작자·출처: [국립국어원 한국어기초사전](https://krdict.korean.go.kr/)
- [공식 저작권 정책](https://krdict.korean.go.kr/kor/kboardPolicy/copyRightTermsInfo)
- 데이터 이용허락: [CC BY-SA 2.0 KR](https://creativecommons.org/licenses/by-sa/2.0/kr/)
- 내려받은 경로: [spellcheck-ko/korean-dict-nikl](https://github.com/spellcheck-ko/korean-dict-nikl), **국립국어원이 운영하지 않는 비공식 재배포 저장소**. 고정 커밋 SHA·입력 파일 SHA-256·날짜는 JSON에 기록했습니다.

2026-12-02에 XML 세 파일의 14,365개 항목을 읽어 명사·한글 2–5음절·뜻풀이 길이·정답 노출 조건으로 7,762개 후보를 만들었습니다. 초급 명사 141개를 `reviewed-words.txt`로 선정했습니다. 검수자는 Codex이며 별도의 사람 편집자 검수로 표시하지 않습니다. 원자료 전체를 검수 완료했다고 주장하지 않습니다.

변경: 첫 한국어 뜻 선택, NFC·공백 정규화, 예문·번역·멀티미디어 제외, 게임용 선정과 배치. XML 1.0 비허용 제어문자 2개는 파싱용 사본에서만 제거했고, 원본 해시는 변경 전 바이트로 계산했습니다.

`puzzle-catalog-v1.json`은 위 뜻풀이와 프로젝트 창작 문제를 조합한 9×9 퍼즐 7판입니다. 판당 16–19단어이며 교차 음절·접촉·연결성·정답 노출을 검사했습니다. `dictionary_answers`로 사전 문제를 구분합니다. 이 디렉터리의 선정·가공 데이터와 배치도 **CC BY-SA 2.0 KR**로 제공합니다. 코드·그림·폰트·음원에 이 데이터 라이선스를 일괄 적용하지 않습니다.

서버는 정답을 보관하고 공개 퍼즐 DTO에서 정답을 제외합니다. 공개 저장소 데이터는 이용허락과 재현을 위해 제공되므로 소스 공개를 부정행위 방지 장치로 간주하지 않습니다. 공개 랭킹·유료 보상은 없습니다.

## 재현

원본 XML은 Git에 포함하지 않습니다. JSON의 고정 URL에서 세 파일을 `.local/dictionary/`에 받은 뒤 원본 manifest와 해시를 확인합니다.

```powershell
$env:PYTHONUTF8='1'
python -m scripts.fetch_dictionary
python -m scripts.collect_dictionary .local/dictionary/krdict-001.xml .local/dictionary/krdict-006.xml .local/dictionary/krdict-011.xml --output .local/dictionary/candidates.json
.venv/Scripts/python.exe -m scripts.build_dictionary_seed
```

원자료 재수집 시 해시가 다르면 기존 공개판을 덮어쓰지 말고 출처 버전·검수 목록을 다시 검토합니다. 게시일도 별도로 정합니다. 초기 등록은 `scripts/bootstrap_firestore.py`의 dry-run → apply 순서이며 기존 내용과 해시가 다르면 덮어쓰지 않고 중단합니다.


## 현재 스테이지 릴리스

`stage-catalog-v1.json`은 선정 명사404개와 30개 퍼즐을 포함합니다. 기존 141개 초급 사전과 같은 고정 미러 커밋에서 추출한 7,762개 후보를 검토했습니다. 초급/중급/고급 명사와 복합어·추상어·사자성어를 나누어 선정했고, 첫 뜻풀이와 원문 링크·라이선스를 각 record에 보존했습니다. 예문·번역·미디어는 제외합니다. 데이터와 파생 배치는 CC BY-SA 2.0 KR이며 코드·그림·소리와 구분합니다.

2026-12-03 `stage-catalog-v2.json`은 같은 검토 어휘·뜻풀이·출처를 재사용해 31~60단계를 추가합니다. 1~30단계 배열과 v1 파일은 수정하지 않았습니다. 새 배치는 12~14개 낱말, 4·5음절, 연결·교차·분기·중복 배치 검사를 거칩니다. 재생성은 `python -m scripts.extend_stages`로 수행합니다. 배치의 프로그램 검증은 사람이 제한 시간 안에 풀 수 있는 난도 검수를 보증하지 않습니다.

단계별 제한 시간300초, 단어6~12개, 가로/세로 분기형을 섞었습니다. 보통·어려움 단계에는 해당 어휘군이 과반 이상이고 4음절과5음절을 함께 사용합니다. `scripts/build_stages.py`로 생성하고 전체 판의 교차·연결·인접·답 유출·배치 중복을 검증합니다. UI에는 출처 페이지를 두지 않으며 배포 데이터의 귀속·재배포 조건은 이 문서와 API의 author/license Link 헤더에 남깁니다.

스테이지 콘텐츠는 서버의 불변 JSON을 읽고 도전 시작 때 Firestore에 문제 snapshot을 저장합니다. 기존 사전141+날짜판7+메타2=150문서를 덮어쓰지 않습니다. `stage_runs`/`stage_progression`/`stage_actions`는 첫 플레이부터 별도로 생성됩니다.
