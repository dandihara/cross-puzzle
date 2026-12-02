import { useId } from 'preact/hooks';
import { AVATARS } from './avatars';
import { CosmeticSprite } from './CosmeticSprite';
import { ACCESSORIES, DYES, FASHIONS, HAIRS, OUTFITS, pickLook } from './cosmetics';
import type { AccessorySlot, HumanLook } from './cosmetics';

export function accessoryIndex(slot: AccessorySlot, value: string) {
  const row = Object.keys(ACCESSORIES).indexOf(slot);
  const column = ACCESSORIES[slot].findIndex(item => item.id === value);
  return column < 0 ? -1 : row*6+column;
}

export function HumanAvatar({ look: supplied, className = '', label = true }: {
  look?: Partial<HumanLook>; className?: string; label?: boolean;
}) {
  const look = pickLook(supplied), { gender, outfit } = look;
  const index = Math.max(0, HAIRS[gender].findIndex(h => h.id === look.hair));
  const row = gender === 'female' ? 1 : 0, id = useId().replaceAll(':', '');
  const image = { href: look.hat === 'none' ? '/assets/human-bases-v1.png' : '/assets/human-hat-bases-v1.png', x: -index*512-[32,0,-32][index], y: -row*512, width: 1536, height: 1024 };
  const top = FASHIONS.findIndex(f => f.id === outfit), bottom = FASHIONS.findIndex(f => f.id === look.bottom);
  const shoes = FASHIONS.findIndex(f => f.id === look.shoes), hat = AVATARS.findIndex(a => a.id === look.hat);
  const hatSize = (gender === 'male' ? [298,288,310] : [316,312,310])[index];
  // Seat the cap around the temples rather than balancing it on the crown.
  const hatY = 132-hatSize*.84;
  const glasses = accessoryIndex('eyewear', look.eyewear), scarf = accessoryIndex('neckwear', look.neckwear);
  const gloves = accessoryIndex('gloves', look.gloves), held = accessoryIndex('held', look.held);
  const neckLine = row ? 224 : 213;
  const neckY = row ? 178 : 166;
  const coveredHands = gloves >= 12 && gloves <= 16 && gloves !== 13;
  const wristband = gloves === 17;
  const gloveHeight = wristband ? 30 : gloves === 13 ? 55 : 60;
  const gloveY = wristband ? 317 : gloves === 13 ? 316 : 315;
  const dye = DYES.find(color => color.id === look.hair_color) ?? DYES[0];
  const rgb = [1,3,5].map(start => parseInt(dye.color.slice(start,start+2),16)/255);
  const light = look.hair_color === 'blonde' || look.hair_color === 'ash' ? .28 : .10;
  const matrix = rgb.flatMap(color => [.2126*color*1.6,.7152*color*1.6,.0722*color*1.6,0,color*light]).concat([0,0,0,1,0]).join(' ');
  const outer = gender === 'female' && index > 0 ? 'M118 0H398V333H322V210H190V333H118Z' : 'M118 0H398V154L353 174V107H159V174L118 154Z';
  return <svg class={`human-avatar ${className}`} viewBox={hat >= 0 ? '0 -145 512 657' : '0 -90 512 602'} role={label ? 'img' : undefined}
    aria-label={label ? `${gender === 'male' ? '남자' : '여자'} 아바타, ${HAIRS[gender][index].name}, ${dye.name}, ${FASHIONS[top]?.name ?? OUTFITS.find(o => o.id === outfit)?.name}${hat >= 0 ? `, ${AVATARS[hat].animal} 모자` : ''}` : undefined}
    aria-hidden={!label} data-gender={gender} data-hair={HAIRS[gender][index].id} data-hair-color={look.hair_color}
    data-outfit={outfit} data-bottom={look.bottom} data-shoes={look.shoes} data-hat={look.hat}
    data-eyewear={look.eyewear} data-neckwear={look.neckwear} data-gloves={look.gloves} data-held={look.held}>
    <defs><clipPath id={`body-${id}`}><rect width="512" height="512" /></clipPath>
      <mask id={`hands-${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="white" />
        {coveredHands && <g fill="black"><rect x="146" y="333" width="48" height="44" /><rect x="316" y="333" width="52" height="44" /></g>}</mask>
      <clipPath id={`neck-back-${id}`}><rect x="0" y="0" width="512" height={neckLine} /></clipPath>
      <clipPath id={`neck-front-${id}`}><rect x="0" y={neckLine} width="512" height={512-neckLine} /></clipPath>
      <clipPath id={`hair-${id}`}><path d={`${outer}M175 99H337V226H175Z`} clip-rule="evenodd" /></clipPath>
      <filter id={`dye-${id}`} color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values={matrix} /></filter></defs>
    {held >= 18 && held <= 21 && <g class="held-behind-hand"><path d="M402 244Q386 310 345 350" fill="none" stroke="#52677d" stroke-width="2" />
      <CosmeticSprite atlas="accessories-v1" index={held} columns={6} rows={4} x={332} y={78} width={142} height={205} /></g>}
    {held === 22 && <g class="held-behind-hand"><CosmeticSprite atlas="accessories-v1" index={held} columns={6} rows={4} x={324} y={236} width={100} height={150} /></g>}
    {held === 23 && <g class="held-behind-hand"><CosmeticSprite atlas="accessories-v1" index={held} columns={6} rows={4} x={326} y={324} width={100} /></g>}
    {scarf >= 0 && <g class="neckwear-back" clipPath={`url(#neck-back-${id})`}><CosmeticSprite atlas="accessories-v1" index={scarf} columns={6} rows={4} x={194} y={neckY} width={124} /></g>}
    <g clipPath={`url(#body-${id})`} mask={`url(#hands-${id})`}><image {...image} />
      {look.hair_color !== 'natural' && <g clipPath={`url(#hair-${id})`}><image {...image} filter={`url(#dye-${id})`} /></g>}</g>
    <g transform={`translate(0,${row ? 4 : 0})`}>
      {bottom >= 0 && <CosmeticSprite atlas="fashion-bottoms-v1" index={bottom} columns={5} rows={3} x={166} y={294} width={180} />}
      {(outfit === 'sky' || outfit === 'coral') && <path class="shirt-color" fill={outfit === 'sky' ? '#8acbf2' : '#ffb59f'} d="M218 229L238 222Q256 236 274 222L294 229L315 261L305 269L295 257L297 317Q256 328 215 317L219 257L209 269L197 261Z" />}
      {outfit === 'vest' && <g stroke="#26344e" stroke-width="3"><path fill="#42577e" d="M215 229L235 222L253 245L249 320L213 318Z" /><path fill="#354969" d="M277 222L298 229L300 318L260 320L258 245Z" /></g>}
      {top >= 0 && <CosmeticSprite atlas="fashion-tops-v1" index={top} columns={5} rows={3} x={166} y={187} width={180} />}
      {shoes >= 0 && <CosmeticSprite atlas="fashion-shoes-v1" index={shoes} columns={5} rows={3} x={166} y={344} width={180} />}
      {gloves >= 0 && <g class="worn-gloves">
        <g transform="rotate(10 174 332)"><CosmeticSprite atlas="accessories-v1" index={gloves} columns={6} rows={4} x={150} y={gloveY} width={40} height={gloveHeight} half={0} /></g>
        <g transform="rotate(-10 340 332)"><CosmeticSprite atlas="accessories-v1" index={gloves} columns={6} rows={4} x={322} y={gloveY} width={40} height={gloveHeight} half={1} /></g>
      </g>}
    </g>
    {scarf >= 0 && <g class="neckwear-front" clipPath={`url(#neck-front-${id})`}><CosmeticSprite atlas="accessories-v1" index={scarf} columns={6} rows={4} x={194} y={neckY} width={124} /></g>}
    {glasses >= 0 && <CosmeticSprite atlas="accessories-v1" index={glasses} columns={6} rows={4} x={164} y={60} width={184} />}
    {hat >= 0 && <CosmeticSprite atlas="zodiac-hats-v1" index={hat} columns={4} rows={3} x={(512-hatSize)/2} y={hatY} width={hatSize} height={hatSize} />}
  </svg>;
}
