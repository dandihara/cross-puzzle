import { describe, expect, it } from 'vitest';
import { cells, wordsAtCell, stableGuess, koreanInput, timeText, shareText, rankGrowth } from './game';
import type { Word, Progress } from './game';

const across: Word = { id: '1a', row: 0, col: 0, direction: 'across', length: 2, number: 1, clue: '창작' };
const down: Word = { ...across, id: '1d', direction: 'down' };
describe('Korean input and board selection', () => {
  it('keeps incomplete IME input out of autosave and normalizes complete syllables', () => {
    expect(stableGuess('ㄱ', 2)).toBeNull();
    expect(stableGuess('사과'.normalize('NFD'), 2)).toBe('사과');
    expect(stableGuess('사과나무', 2)).toBeNull();
    expect(stableGuess('', 2)).toBe('');
  });
  it('maps horizontal and vertical cells', () => {
    expect(cells(across)).toEqual([0, 1]); expect(cells(down)).toEqual([0, 9]);
  });
  it('filters Latin, digits and pasted symbols without removing Korean jamo', () => {
    expect(koreanInput('abc공항123버스!')).toBe('공항버스');
    expect(koreanInput('ㄱㅏ가')).toBe('ㄱㅏ가');
    expect(koreanInput('공항버스'.normalize('NFD'))).toBe('공항버스');
  });
  it('offers both words at an intersection and only the matching word elsewhere', () => {
    expect(wordsAtCell([across, down], 0).map(w => w.id)).toEqual(['1a', '1d']);
    expect(wordsAtCell([across, down], 9).map(w => w.id)).toEqual(['1d']);
    expect(wordsAtCell([across, down], 80)).toEqual([]);
  });
  it('formats durations without wrapping long sessions', () => {
    expect(timeText(192)).toBe('03:12'); expect(timeText(3600)).toBe('60:00');
  });
  it('shows the actual next rank threshold rather than resetting every 500XP', () => {
    expect(rankGrowth(250)).toEqual({ value: 250, max: 500, remaining: 250, next: '낱말 탐험가' });
    expect(rankGrowth(1250)).toEqual({ value: 750, max: 1500, remaining: 750, next: '낱말 달인' });
    expect(rankGrowth(2000).next).toBeNull();
    expect(rankGrowth(2500).remaining).toBe(0);
  });
  it('shares the result without guesses, clues or answers', () => {
    const p = { stars: 2, elapsed_seconds: 192, hints_used: 1, score: 12345,
      drafts: { '1a': 'secret' }, revealed: { 0: '비' } } as unknown as Progress;
    const result = shareText('2026-11-30', p);
    expect(result).toContain('★★☆ 03:12 / 힌트 1회');
    expect(result).not.toContain('secret'); expect(result).not.toContain('비');
  });
});
