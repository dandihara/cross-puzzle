import type { components } from './api.generated';

export type Word = components['schemas']['Word'];
export type Progress = components['schemas']['Progress'] & Partial<Pick<components['schemas']['StageProgress'], 'timed_out' | 'remaining_seconds'>>;
export type Puzzle = components['schemas']['Puzzle'];
export type Profile = components['schemas']['Profile'];
export type Action = components['schemas']['Action'];

export function cells(word: Word): number[] {
  return Array.from({ length: word.length }, (_, i) =>
    (word.row + (word.direction === 'down' ? i : 0)) * 9 + word.col +
    (word.direction === 'across' ? i : 0));
}

export function timeText(seconds: number): string {
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

export function shareText(date: string, p: Progress): string {
  const label = date.startsWith('stage-') ? `스테이지 ${date.slice(6)}` : date.replaceAll('-', '.');
  return `플레이팝 · 낱말 퍼즐 ${label}\n${'★'.repeat(p.stars)}${'☆'.repeat(3 - p.stars)} ${timeText(p.elapsed_seconds)} / 힌트 ${p.hints_used}회\n${p.score.toLocaleString('ko-KR')}점`;
}

export function stableGuess(text: string, length: number): string | null {
  const normalized = text.normalize('NFC');
  return /^[가-힣]*$/.test(normalized) && normalized.length <= length ? normalized : null;
}

/** Keep Korean jamo while typing, and normalize completed syllables before saving. */
export function koreanInput(text: string): string {
  return text.normalize('NFC').replace(/[^\u1100-\u11ff\u3130-\u318f\ua960-\ua97f\uac00-\ud7a3\ud7b0-\ud7ff]/g, '');
}

export function wordsAtCell(words: Word[], cell: number): Word[] {
  return words.filter(w => cells(w).includes(cell));
}

/** Display only; XP and the awarded rank remain authoritative on the server. */
export function rankGrowth(xp: number): { value: number; max: number; remaining: number; next: string | null } {
  if (xp >= 2000) return { value: 1, max: 1, remaining: 0, next: null };
  if (xp >= 500) return { value: xp - 500, max: 1500, remaining: 2000 - xp, next: '낱말 달인' };
  return { value: xp, max: 500, remaining: 500 - xp, next: '낱말 탐험가' };
}
