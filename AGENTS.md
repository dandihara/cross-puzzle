# Project workflow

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
