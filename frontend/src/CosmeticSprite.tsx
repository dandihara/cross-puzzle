import { useId } from 'preact/hooks';

/** Clip the source cell as well as the viewport: letterboxing must not reveal neighbors. */
export function CosmeticSprite({ atlas, index, columns, rows, x = 0, y = 0, width = 128, height = width, half, stretch = false }: {
  atlas: string; index: number; columns: number; rows: number; x?: number; y?: number;
  width?: number; height?: number; half?: 0 | 1; stretch?: boolean;
}) {
  const col = index % columns, row = Math.floor(index / columns);
  const left = col+(half === 1 ? .5 : 0), span = half === undefined ? 1 : .5;
  const clip = `item-${useId().replaceAll(':', '')}`;
  return <svg x={x} y={y} width={width} height={height} viewBox={`${col+(half === 1 ? .5 : 0)} ${row} ${half === undefined ? 1 : .5} 1`}
    aria-hidden="true" overflow="hidden" preserveAspectRatio={stretch ? 'none' : 'xMidYMid meet'}>
    <defs><clipPath id={clip} clipPathUnits="userSpaceOnUse"><rect x={left} y={row} width={span} height={1} /></clipPath></defs>
    <g clip-path={`url(#${clip})`}><image href={`/assets/${atlas}.png`} width={columns} height={rows} preserveAspectRatio="none" /></g>
  </svg>;
}
