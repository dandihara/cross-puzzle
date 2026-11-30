import { lazy } from 'preact/compat';

/** Planned games have no executable entry. Identity/cosmetics are shared outside game modules. */
export const GAMES = [
  { id: 'crossword', title: '낱말한판', english: 'DAILY CROSSWORD', status: 'playable',
    playerMode: 'single', minPlayers: 1, maxPlayers: 1, transport: 'http',
    description: '한 칸씩 채우다 보면, 어느새 두뇌 풀가동!', mascot: 'tiger',
    component: lazy(() => import('./CrosswordGame')) },
  { id: 'gomoku', title: '오목한판', english: 'FIVE IN A ROW', status: 'planned',
    playerMode: 'both', minPlayers: 1, maxPlayers: 2, transport: 'none',
    description: '다섯 알에 담는 짜릿한 한 수.', mascot: 'rabbit' },
  { id: 'reversi', title: '뒤집기한판', english: 'REVERSI', status: 'planned',
    playerMode: 'both', minPlayers: 1, maxPlayers: 2, transport: 'none',
    description: '마지막 한 수까지 모르는 반전.', mascot: 'dragon' },
] as const;
