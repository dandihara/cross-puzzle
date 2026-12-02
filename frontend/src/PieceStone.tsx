import { AVATARS } from './avatars';

export function PieceStone({ skin, color, className = '', label = false }: {
  skin: string; color: number; className?: string; label?: boolean;
}) {
  const animal = AVATARS.find(a => a.id === skin) ?? AVATARS[2];
  const index = AVATARS.findIndex(a => a.id === animal.id);
  // Each source is a full-body cell. Crop around the actual face, not the cell top.
  const centers = [[194,184],[184,180],[182,178],[180,190],[188,156],[166,142],
    [149,171],[178,177],[194,169],[158,160],[167,174],[175,179]];
  const [cx, cy] = centers[index];
  const size = 260;
  return <span class={`piece-stone stone-${color === 1 ? 'black' : 'white'} ${className}`}
    role={label ? 'img' : undefined} aria-label={label ? `${color === 1 ? '흑' : '백'}돌, ${animal.animal} ${animal.name}` : undefined}
    data-piece-skin={skin} data-color={color} aria-hidden={!label}>
    <svg class="piece-face" viewBox={`${index%4*362+cx-size/2} ${Math.floor(index/4)*362+cy-size/2} ${size} ${size}`} aria-hidden="true">
      <image href="/assets/zodiac-atlas-v1.png" width="1448" height="1086" />
    </svg>
  </span>;
}
