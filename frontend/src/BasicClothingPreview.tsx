import { useId } from 'preact/hooks';

/** Shop thumbnails show only the garment, independent of the equipped look. */
export function BasicClothingPreview({ slot, item }: { slot: 'outfit' | 'bottom' | 'shoes'; item: string }) {
  const id = `garment-${useId().replaceAll(':', '')}`;
  const shirt = 'M236 219Q256 242 275 219L300 226L330 265L310 282L300 277L304 327Q256 338 208 327L212 277L202 282L182 265L210 226Z';
  const shape = slot === 'outfit' ? shirt : slot === 'bottom'
    ? 'M211 332Q256 343 301 332L310 378Q289 389 267 384L256 353L246 384Q222 389 204 378Z'
    : 'M207 451Q224 448 237 455L241 479Q242 494 211 494Q184 494 187 481L194 468ZM278 455Q292 448 307 451L319 468Q329 480 325 488Q320 498 294 493Q269 491 270 480Z';
  const viewBox = slot === 'outfit' ? '166 190 180 180' : slot === 'bottom' ? '180 280 152 152' : '168 390 176 176';
  return <svg class="basic-clothing-preview" width="128" height="128" viewBox={viewBox} aria-hidden="true" data-item={item}>
    <defs><clipPath id={id}><path d={shape} /></clipPath></defs>
    <g clip-path={`url(#${id})`}>
      <image href="/assets/human-bases-v1.png" x="-32" y="0" width="1536" height="1024" />
      {slot === 'outfit' && (item === 'sky' || item === 'coral') && <path d={shirt} fill={item === 'sky' ? '#8acbf2' : '#ffb59f'} style={{ mixBlendMode: 'multiply' }} />}
      {slot === 'outfit' && item === 'vest' && <g stroke="#26344e" stroke-width="3"><path fill="#42577e" d="M215 229L235 222L253 245L249 320L213 318Z" /><path fill="#354969" d="M277 222L298 229L300 318L260 320L258 245Z" /></g>}
    </g>
  </svg>;
}
