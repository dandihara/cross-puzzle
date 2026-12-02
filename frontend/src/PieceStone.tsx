import { Avatar, AVATARS } from './avatars';

export function PieceStone({ skin, color, className = '', label = false }: {
  skin: string; color: number; className?: string; label?: boolean;
}) {
  const animal = AVATARS.find(a => a.id === skin) ?? AVATARS[2];
  return <span class={`piece-stone stone-${color === 1 ? 'black' : 'white'} ${className}`}
    role={label ? 'img' : undefined} aria-label={label ? `${color === 1 ? '흑' : '백'}돌, ${animal.animal} ${animal.name}` : undefined}
    data-piece-skin={skin} data-color={color} aria-hidden={!label}>
    <span class="piece-face"><Avatar id={skin} label={false} /></span>
  </span>;
}
