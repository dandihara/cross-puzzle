import { useRef, useState } from 'preact/hooks';
import type { components } from './api.generated';
import { PieceStone } from './PieceStone';

export type BoardState = components['schemas']['BoardState'];

/**
 * Shared board grid for computer, same-device and online play. The parent decides whether a
 * move is allowed; Gomoku on touch screens selects a point first and confirms with 착수.
 */
export function BoardSurface({ state, kind, canMove, busy, onMove, selectedCell, onSelect, showLegal = true }: {
  state: BoardState; kind: 'gomoku' | 'reversi'; canMove: boolean; busy: boolean;
  onMove: (cell: number) => void; selectedCell: number | null; onSelect: (cell: number | null) => void;
  /** Online: hide the opponent's legal points on their turn. */
  showLegal?: boolean;
}) {
  const [touchBoard, setTouchBoard] = useState(() => matchMedia('(pointer: coarse)').matches);
  const board = useRef<HTMLDivElement>(null);
  const legal = new Set(state.status === 'playing' && showLegal ? state.legal_moves : []);
  const title = kind === 'gomoku' ? '오목' : '오델로';
  const playable = canMove && state.status === 'playing';

  function keyboard(event: KeyboardEvent, cell: number) {
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -state.size, ArrowDown: state.size }[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(state.board.length - 1, cell + delta));
    board.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  }

  return <>
    <div class={`game-board ${kind}-board`} role="grid" aria-label={`${title} ${state.size} 곱하기 ${state.size} 게임판`} ref={board}
      style={{ gridTemplateColumns: `repeat(${state.size}, minmax(0,1fr))` }} aria-busy={busy}>
      {state.board.map((value, cell) => <button key={cell} role="gridcell" class={`board-cell ${state.last_move === cell ? 'last-move' : ''} ${state.winning_cells.includes(cell) ? 'winning-cell' : ''}`}
        aria-label={`${Math.floor(cell / state.size) + 1}행 ${cell % state.size + 1}열 ${value ? value === 1 ? '흑돌' : '백돌' : '빈 칸'}${legal.has(cell) ? ' 착수 가능' : ''}`}
        aria-disabled={!playable || !legal.has(cell)}
        aria-selected={selectedCell === cell}
        onPointerDown={event => { if (event.pointerType === 'touch') setTouchBoard(true); }}
        onKeyDown={event => {
          if (event.key === 'Escape') onSelect(null);
          else keyboard(event, cell);
        }} onClick={event => {
          if (!playable || !legal.has(cell)) return;
          if (kind === 'gomoku' && touchBoard && event.detail > 0) onSelect(cell);
          else onMove(cell);
        }}>
        {value ? <PieceStone skin={state.players.find(p => p.color === value)?.skin ?? 'tiger'} color={value} />
          : legal.has(cell) ? <span class="legal-dot" aria-hidden="true" /> : null}
        {state.last_move === cell && <span class="last-mark" aria-hidden="true" />}
      </button>)}
    </div>
    {kind === 'gomoku' && touchBoard && state.status === 'playing' &&
      <div class="gomoku-touch-actions">
        <span role="status">{selectedCell === null ? '놓을 점을 고르세요' :
          `${Math.floor(selectedCell / state.size) + 1}행 ${selectedCell % state.size + 1}열`}</span>
        <button class="chrome-button" disabled={selectedCell === null || !playable} onClick={() => onSelect(null)}>취소</button>
        <button class="orange-button" disabled={selectedCell === null || !playable || !legal.has(selectedCell)}
          onClick={() => { if (selectedCell !== null) onMove(selectedCell); }}>착수</button>
      </div>}
  </>;
}
