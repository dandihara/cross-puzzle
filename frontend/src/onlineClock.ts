import type { components } from './api.generated';

// turn_grace: the player on turn was seen disconnected, so the server extended this turn's deadline.
export type TimedRoom = components['schemas']['RoomView'];

/**
 * Countdown display only; the server's turn_deadline decides. `serverNow` = local clock + receipt offset.
 * 'Waiting for reconnect' shows only while the opponent is really offline; once they are back the
 * extended deadline stays (server rule) but reads as the normal '상대 시간'.
 */
export function turnTimer(room: TimedRoom, serverNow: number, opponentOnline: boolean) {
  const match = room.match, mine = room.seats[room.you];
  if (room.status !== 'playing' || !match || match.status !== 'playing' || room.turn_deadline == null || !mine) return null;
  const myTurn = match.turn === mine.color;
  const remaining = Math.max(0, Math.ceil(room.turn_deadline - serverNow));
  const waiting = !myTurn && room.turn_grace && !opponentOnline;
  return { myTurn, remaining, waiting, low: myTurn && remaining <= 10,
    label: myTurn ? '내 시간' : waiting ? '상대 연결 대기' : '상대 시간' };
}
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
