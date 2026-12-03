import { describe, expect, it } from 'vitest';
import { clock, turnTimer } from './onlineClock';
import type { TimedRoom } from './onlineClock';

const seat = (color: 1 | 2) => ({ nickname: 'a', look: {} as never, skin: 'tiger' as const, ready: false, online: true, color, left: false, rematch: false });
function room(turn: 1 | 2, deadline: number, grace = false): TimedRoom {
  return { id: 'r', game: 'gomoku', code: 'ABCDEF', status: 'playing', closed_reason: null, you: 0,
    seats: [seat(1), seat(2)], revision: 3, expires_at: null, turn_deadline: deadline, server_time: 1000, turn_grace: grace,
    match: { id: 'm', game: 'gomoku', mode: 'online', size: 15, board: [], turn, human_color: 1, players: [], status: 'playing',
      winner: null, reason: null, winning_cells: [], legal_moves: [], history: [], last_move: null, moves: 0, revision: 3,
      created_at: 0, updated_at: 0 } };
}

describe('online turn countdown', () => {
  it('counts down from the server deadline and highlights my last 10 seconds', () => {
    expect(turnTimer(room(1, 1060), 1000, true)).toMatchObject({ myTurn: true, remaining: 60, low: false, label: '내 시간' });
    expect(turnTimer(room(1, 1060), 1050.2, true)).toMatchObject({ remaining: 10, low: true });
    expect(turnTimer(room(1, 1060), 1070, true)).toMatchObject({ remaining: 0 });
  });
  it('shows the opponent disconnect grace (up to 5 minutes) without the low warning', () => {
    const view = turnTimer(room(2, 1300, true), 1000, false)!;
    expect(view).toMatchObject({ myTurn: false, waiting: true, remaining: 300, low: false, label: '상대 연결 대기' });
    expect(clock(view.remaining)).toBe('5:00');
    expect(turnTimer(room(2, 1060), 1000, true)).toMatchObject({ waiting: false, label: '상대 시간' });
  });
  it('drops the reconnect label once the opponent is back but keeps the extended deadline', () => {
    expect(turnTimer(room(2, 1300, true), 1100, true)).toMatchObject({ waiting: false, remaining: 200, label: '상대 시간' });
    expect(clock(200)).toBe('3:20');
  });
  it('my own grace turn shows only my remaining time', () => {
    expect(turnTimer(room(1, 1300, true), 1000, false)).toMatchObject({ myTurn: true, waiting: false, remaining: 300, label: '내 시간', low: false });
  });
  it('has no timer outside a live match', () => {
    expect(turnTimer({ ...room(1, 1060), status: 'finished', turn_deadline: null }, 1000, true)).toBeNull();
  });
});
