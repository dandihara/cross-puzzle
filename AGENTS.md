# Project workflow

- Brand is 플레이팝 / PLAYPOP. Before any visual/UI/asset work, read docs/playpop-design-guide.md and follow its bright bubble/toy style and existing generated assets. Apply it across all screens. Do not use another game's name as product copy, style name or future image prompt; create original artwork.

- User UI-copy rule: keep menu/button names stable and brief (e.g. “스타일북”). Do not append “접기/펼치기” or “열기/닫기” operation prose to labels, item counts or promotional explanations. No persistent “모두 무료 · 골라 입어보고 저장해 주세요” guidance. Use aria-expanded and visual state for disclosure; preserve accessible close controls and necessary errors/help. This applies to all future screens as well.

- Read CLAUDE_HANDOFF.md when present. Latest user steering takes precedence over proposals.
- Personal avatars are customizable male/female humans. Twelve zodiac animals are match piece skins selected at game setup.
- Keep a modern, readable UI with early-2000s casual-game charm. Create original game assets.
- Use Playwright for actual browser gameplay tests and whole-app regressions alongside pure game-rule/API tests.
- Codex and the existing Claude CLI exchange sequential concrete review results. No subagents, paid model APIs or model downloads.
- Preserve records, migrate schemas safely, and exclude secrets, local DBs/backups and private logs from Git.
- Before publication verify actual GitHub authentication and push rights for dandihara/cross-puzzle noninteractively. Codex owns final commit/push. No force push.
- Checkpoint major stages to local docs/Codex-return.md. Respect the user's conditional usage-limit wait policy.
- Every new cosmetic must pass docs/cosmetic-acceptance.md. Verify anatomical anchors and front/back occlusion; hats must wrap the head, not merely cover it. Check all six hair bases, lateral hair leakage, under-brim fringe, low ponytail attachment, mobile clipping, and persisted rendering across all games. Do not mark visual approval from data-only tests.
- Keep product copy brief. Omit decorative subtitles and repeated explanations from game cards and action buttons. No permanent lobby speech bubble. Put necessary rules and controls in contextual help.

- Crossword UX is sequential stages with a server-enforced 300-second deadline from start, varied connected 4–5-syllable layouts and graded vocabulary. Preserve old daily records but do not route new UI through the daily game.
- No XP, rank, attendance, permanent companion panels or public credits/instructions pages in the game UI. Retain attribution and provenance in repository data documentation and machine-readable data headers.
- Board moves must preserve viewport/board position during in-flight requests; uncertain-request recovery is shown only after failure. Results use accessible modal dialogs.
