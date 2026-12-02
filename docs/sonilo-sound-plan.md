# Sonilo sound production research — 2026-12-01

Completed pilot: Sonilo API generated a 30-second lobby BGM and ~1-second placement effect on 2026-12-01. Both real WAV downloads are preserved in frontend/public/audio; provenance.json records prompts, task IDs and SHA-256 hashes. Account usage after generation reports 2 requests, 31 requested seconds, total_cost $0. Music and SFX trials each have 1 remaining. No top-up or subscription change. No native Sonilo execution tool is exposed; the user created an API key and configured it in the Git-ignored .local/sonilo.env. Keys are never put in frontend/source. The original screenshot was the API dashboard, separate from web app credits.

Applied only lobby music and one cue per accepted human turn in board games. Human+computer moves render together, so the cue is not doubled. Network replay, hover and general buttons are silent. Controls default off and persist separately; a user gesture is required; navigation and backgrounding stop playback. Playwright verifies actual playback/time advancement, navigation pause, accepted-move sound and mute persistence. Preserve remaining trials until the user has listened; do not generate the rest of the earlier budget automatically.

## Account and export gate

- Web app credits do not apply to the API: https://sonilo.com/help/is-there-a-sonilo-api-and-how-is-it-priced
- Web generation costs at least 200 credits per request. Text music costs 5 credits/second; text SFX costs 4 credits/second, subject to minimums. Confirm the actual cost displayed before Generate: https://sonilo.com/help/how-are-credits-counted
- Free web plan music is preview-only: music downloads need a paid plan. Text SFX has 10 free downloads per calendar month, personal/noncommercial with attribution. WAV, M4A and MP3 exports are documented: https://sonilo.com/help/what-audio-formats-can-i-download
- Free credits alone do not grant commercial game rights. Pro covers eligible indie games. Verify the actual plan and certificate before publishing generated audio: https://sonilo.com/help/licensing/which-plans-include-commercial-use
- Do not purchase credits, upgrade plans, or enter a payment flow without separate authorization.

## Earlier web budget (reference only; not spent)

| Asset | Requested length | Estimated credits |
| --- | ---: | ---: |
| Lobby music | 60 sec | 300 |
| Board/puzzle music | 60 sec | 300 |
| Stone placement | 1 sec | 200 minimum |
| Reversi flip | 1 sec | 200 minimum |
| Crossword correct | 2 sec | 200 minimum |
| Victory | 4 sec | 200 minimum |
| Defeat | 3 sec | 200 minimum |
| Reserved iteration budget | — | 400 |
| Total ceiling | — | 2,000 |

Generate the lobby track and placement sound first. Audition both, inspect artifacts and actual balance deduction, then refine the shared direction before generating the rest. Reuse one placement sound across board games. Do not spend credits per zodiac skin. Never assume a requested seamless loop actually loops correctly.

Music direction: original early-2000s Korean online casual-game clubhouse mood, cute and bright with modern clean production; warm electric piano, soft plucked synth, rounded bass, light electronic percussion, instrumental, no vocal, no recognizable existing melody. Lobby around 108 BPM; gameplay around 92 BPM with sparse lead and restrained dynamics. Avoid imitating a named game's soundtrack.

Placement prompt: A single cute tactile board-game stone placement, dry rounded wooden tick with a tiny soft bubble pop, immediate attack, very short decay, no music, no voice, no ambience, clean silence afterward.

## Download and integration

Use the web app's text-to-music / text-to-sound-effects creation tools, audition the result, then its export/download control. Prefer WAV for source/editing when permitted; retain provider originals. Save provenance (prompt, generation ID, duration, cost, plan/license certificate), trim SFX silence, normalize levels and make browser delivery copies. Loop-check music and use a short crossfade if necessary. App assets belong under frontend/public/audio/ after rights and output verification. Separate music/SFX toggles; start only after user gesture and stop on navigation. Verify playback, mute persistence and repeated moves with Playwright on desktop/mobile.

Alternative API route uses its separate API account/key and trial allowances or USD balance, not these 2,000 app credits. Music: POST https://api.sonilo.com/v1/text-to-music with prompt, duration, mode=async, output_format=wav, variants_num=1. SFX: POST /v1/text-to-sfx with prompt, duration, audio_format=wav. Receive task_id, poll GET /v1/tasks/{task_id}, download the returned result URL and verify actual audio. Never expose a key to the frontend or source repository. The API music variant count is billed separately; do not apply the web's two-version rule to API calls.

API references: https://platform.sonilo.com/docs/text-to-music and https://platform.sonilo.com/docs/api/text-to-sfx
