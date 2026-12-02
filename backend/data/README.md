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
