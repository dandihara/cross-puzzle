import BoardGame from './BoardGame';
import type { GameProps } from './BoardGame';
export default function ReversiGame(props: GameProps) { return <BoardGame {...props} kind="reversi" />; }
