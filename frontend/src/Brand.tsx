export function Brand({ compact = false }: { compact?: boolean }) {
  return <span class={`playpop-brand ${compact ? 'compact-brand' : ''}`}>
    <img src="/assets/playpop-logo-v1.png" alt="플레이팝" width="640" height="212" decoding="async" />
  </span>;
}

export function GameIcon({ kind, className = '' }: { kind: 'crossword' | 'gomoku' | 'reversi' | 'wardrobe' | 'sound' | 'home' | 'trophy' | 'settings'; className?: string }) {
  const index = ['crossword', 'gomoku', 'reversi', 'wardrobe', 'sound', 'home', 'trophy', 'settings'].indexOf(kind);
  return <span class={`playpop-icon ${className}`} aria-hidden="true" style={{ backgroundPosition: `${index%4*100/3}% ${index < 4 ? 0 : 100}%` }} />;
}
