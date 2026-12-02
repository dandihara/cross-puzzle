import { lazy } from 'preact/compat';

/** Shared identity and cosmetics remain outside the game modules. */
export const GAMES = [
  { id: 'crossword', title: '낱말한판', english: 'DAILY CROSSWORD', status: 'playable',
    playerMode: 'single', minPlayers: 1, maxPlayers: 1, transport: 'http',
    mascot: 'tiger',
    component: lazy(() => import('./CrosswordStages')) },
  { id: 'gomoku', title: '오목한판', english: 'FIVE IN A ROW', status: 'playable',
    playerMode: 'both', minPlayers: 1, maxPlayers: 2, transport: 'http',
    mascot: 'rabbit',
    component: lazy(() => import('./GomokuGame')) },
  { id: 'reversi', title: '오델로한판', english: 'REVERSI', status: 'playable',
    playerMode: 'both', minPlayers: 1, maxPlayers: 2, transport: 'http',
    mascot: 'dragon',
    component: lazy(() => import('./ReversiGame')) },
] as const;
