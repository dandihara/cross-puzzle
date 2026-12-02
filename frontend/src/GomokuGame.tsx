import BoardGame from './BoardGame';
import type { GameProps } from './BoardGame';
export default function GomokuGame(props: GameProps) { return <BoardGame {...props} kind="gomoku" />; }
