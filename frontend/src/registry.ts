/** Shared identity and cosmetics remain outside the game modules. */
export const GAMES = [
  { id: 'crossword', title: '낱말 퍼즐', english: 'DAILY CROSSWORD', status: 'playable',
    playerMode: 'single', minPlayers: 1, maxPlayers: 1, transport: 'http',
    mascot: 'tiger',
    load: () => import('./CrosswordStages') },
  { id: 'gomoku', title: '오목', english: 'FIVE IN A ROW', status: 'playable',
    playerMode: 'both', minPlayers: 1, maxPlayers: 2, transport: 'http',
    mascot: 'rabbit',
    load: () => import('./GomokuGame') },
  { id: 'reversi', title: '오델로', english: 'REVERSI', status: 'playable',
    playerMode: 'both', minPlayers: 1, maxPlayers: 2, transport: 'http',
    mascot: 'dragon',
    load: () => import('./ReversiGame') },
] as const;
