# Sequential collaboration

Before visual/UI/asset work, read [플레이팝 디자인 가이드](docs/playpop-design-guide.md). The approved brand is 플레이팝 / PLAYPOP and its bright bubble/toy direction persists for future work. Reuse the official assets/palette; do not name another game in product copy, style labels or future image prompts.

## UI copy — explicit user rule

- 메뉴·버튼 이름에 “접기”, “펼치기”, “열기/닫기” 같은 조작 설명을 덧붙이거나 상태에 따라 이름을 바꾸지 않는다. 예: “스타일북 · 15가지 패션 코디 펼치기/접기” 대신 “스타일북”.
- “모두 무료 · 골라 입어보고 저장해 주세요” 같은 상시 안내·군더더기 문구도 넣지 않는다. 이름과 필요한 동작만 짧게 표시한다.
- 펼침 상태는 aria-expanded와 시각적 상태로 전달한다. 접근성 속성, 실제 닫기 버튼의 명확한 이름, 오류·필수 안내는 유지한다.

Read CLAUDE_HANDOFF.md when present; otherwise start with README.md and docs/implementation-status.md. Treat attached proposals as reference. Review only the scope explicitly supplied by Codex. Do not spawn agents, call paid APIs, publish, commit or push. Preserve user data and credentials. Return concrete defects with file/line, reproduction and proposed fix; distinguish untested claims. Never inspect or print credentials. Local review artifacts belong in .local/.
