/** Test-only answer lookup from local attributed catalogs; no answer endpoint is added. */
import fs from 'node:fs';
import type { Page } from '@playwright/test';

type Word = { id: string; number: number; row: number; col: number;
  direction: string; clue: string; answer: string; length?: number };
const legacy = JSON.parse(fs.readFileSync('../backend/data/stage-catalog-v2.json', 'utf8'));
const variants = ['v1', 'v2'].map(version =>
  JSON.parse(fs.readFileSync(`../backend/data/stage-variants-${version}.json`, 'utf8')));
const boards: Word[][] = [
  ...legacy.stages.map((stage: { words: Word[] }) => stage.words),
  ...variants.flatMap(release => Object.values(release.pools)
    .flatMap(pool => (pool as { words: Word[] }[]).map(v => v.words))),
];
function shape(words: Word[]) {
  return JSON.stringify(words.map(w => [w.id, w.number, w.row, w.col, w.direction,
    w.clue, w.length ?? w.answer.length]));
}
export async function currentStageWords(page: Page): Promise<Word[]> {
  const id = await page.locator('.arcade').getAttribute('data-attempt');
  const response = await page.request.get(`/api/games/crossword/attempts/${id}`);
  if (!response.ok()) throw new Error(`Cannot read test attempt: ${response.status()}`);
  const puzzle = (await response.json()).puzzle;
  const words = boards.find(board => shape(board) === shape(puzzle.words));
  if (!words) throw new Error('Assigned puzzle is absent from the validated local catalogs');
  return words;
}
