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
  // Atlas pairs show palms facing forward (thumbs outside). Relaxed avatar
  // hands face the body, so the opposite half belongs on each wrist.
  const glassesY = (gender === 'male' ? [51, 56, 54] : [58, 62, 60])[index];
  const dye = DYES.find(color => color.id === look.hair_color) ?? DYES[0];
  const rgb = [1,3,5].map(start => parseInt(dye.color.slice(start,start+2),16)/255);
  const light = look.hair_color === 'blonde' || look.hair_color === 'ash' ? .28 : .10;
  const matrix = rgb.flatMap(color => [.2126*color*1.6,.7152*color*1.6,.0722*color*1.6,0,color*light]).concat([0,0,0,1,0]).join(' ');
  const outer = gender === 'female' && index > 0 ? 'M118 0H398V333H322V210H190V333H118Z' : 'M118 0H398V154L353 174V107H159V174L118 154Z';
  // Restore only actual trailing hair, never the original shirt's shoulder pixels.
  const trailingHair = index === 1
    ? 'M158 198H210L196 235L184 280L169 326Q142 325 145 291ZM306 198H354L368 300Q362 330 340 326L322 279L312 239Z'
    : look.hat !== 'none'
      ? 'M334 190H398V333H344L334 280L342 250Z'
      : 'M331 140Q409 143 394 218Q374 234 382 252L350 265L336 253L346 228L329 210Z';
  const worn = (part: string, item: number) => {
    const col = item%5, sourceRow = Math.floor(item/5);
    // Legacy shirts end above the new atlas waist. Stretch only the lower-body
    // region towards that waist while keeping its ankle anchor unchanged.
    const scaleY = part === 'bottom' && top < 0 ? 1.11 : 1;
    const offsetY = part === 'bottom' && top < 0 ? 446*(1-scaleY) : 0;
    return <g clip-path={`url(#worn-${part}-${id})`} mask={`url(#hands-${id})`}>
      <image href="/assets/worn-outfits-v2.png" x={-col*512-[38,19,0,-19,-38][col]} y={(-sourceRow*512+8)*scaleY+offsetY} width={2560} height={1536*scaleY} preserveAspectRatio="none" />
    </g>;
  };
  return <svg class={`human-avatar ${className}`} viewBox={hat >= 0 ? '0 -145 512 657' : '0 -90 512 602'} role={label ? 'img' : undefined}
    aria-label={label ? `${gender === 'male' ? '남자' : '여자'} 아바타, ${HAIRS[gender][index].name}, ${dye.name}, ${FASHIONS[top]?.name ?? OUTFITS.find(o => o.id === outfit)?.name}${hat >= 0 ? `, ${AVATARS[hat].animal} 모자` : ''}` : undefined}
    aria-hidden={!label} data-gender={gender} data-hair={HAIRS[gender][index].id} data-hair-color={look.hair_color}
    data-outfit={outfit} data-bottom={look.bottom} data-shoes={look.shoes} data-hat={look.hat}
    data-eyewear={look.eyewear} data-neckwear={look.neckwear} data-gloves={look.gloves} data-held={look.held}>
    <defs><clipPath id={`body-${id}`}><rect width="512" height="512" /></clipPath>
      <mask id={`hands-${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="white" />
        {coveredHands && <g fill="black"><rect x="146" y="333" width="48" height="44" /><rect x="316" y="333" width="52" height="44" /></g>}</mask>
      <mask id={`base-clothes-${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="white" />
        <g fill="black">
          {top >= 0 && <path d="M132 220H380V380H312V342H200V380H132Z" />}
          {bottom >= 0 && <rect x="192" y="326" width="136" height="120" />}
          {shoes >= 0 && <rect x="176" y="432" width="164" height="80" />}
        </g></mask>
      <clipPath id={`worn-top-${id}`}><path d="M132 220H380V380H312V342H200V380H132Z" /></clipPath>
      <clipPath id={`worn-bottom-${id}`}><rect x="192" y="326" width="136" height="120" /></clipPath>
      <clipPath id={`worn-shoes-${id}`}><rect x="176" y="432" width="164" height="80" /></clipPath>
      <clipPath id={`neck-back-${id}`}><rect x="0" y="0" width="512" height={neckLine} /></clipPath>
      <clipPath id={`neck-front-${id}`}><rect x="0" y={neckLine} width="512" height={512-neckLine} /></clipPath>
      <clipPath id={`hair-${id}`}><path d={outer} /></clipPath>
      <mask id={`hair-face-${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="white" /><rect x="175" y="99" width="162" height="127" fill="black" /></mask>
      <clipPath id={`trailing-hair-${id}`}><path d={trailingHair} /></clipPath>
      <filter id={`dye-${id}`} color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values={matrix} /></filter>
      <filter id={`glove-alpha-${id}`} color-interpolation-filters="sRGB"><feComponentTransfer><feFuncA type="table" tableValues="0 0 0 0 1 1" /></feComponentTransfer></filter></defs>
    {held >= 18 && held <= 21 && <g class="held-behind-hand"><path d="M402 244Q386 310 345 350" fill="none" stroke="#52677d" stroke-width="2" />
      <CosmeticSprite atlas="accessories-v1" index={held} columns={6} rows={4} x={332} y={78} width={142} height={205} /></g>}
    {held === 22 && <g class="held-behind-hand"><CosmeticSprite atlas="accessories-v1" index={held} columns={6} rows={4} x={324} y={236} width={100} height={150} /></g>}
    {held === 23 && <g class="held-behind-hand"><CosmeticSprite atlas="accessories-v1" index={held} columns={6} rows={4} x={326} y={324} width={100} /></g>}
    {scarf >= 0 && <g class="neckwear-back" clip-path={`url(#neck-back-${id})`}><CosmeticSprite atlas="accessories-v1" index={scarf} columns={6} rows={4} x={194} y={neckY} width={124} /></g>}
    <g mask={`url(#base-clothes-${id})`}><g clip-path={`url(#body-${id})`} mask={`url(#hands-${id})`}><image {...image} />
      {look.hair_color !== 'natural' && <g clip-path={`url(#hair-${id})`} mask={`url(#hair-face-${id})`}><image {...image} filter={`url(#dye-${id})`} /></g>}</g>
    </g>
    {top >= 0 && gender === 'female' && index > 0 && <g clip-path={`url(#trailing-hair-${id})`}><image {...image} filter={look.hair_color === 'natural' ? undefined : `url(#dye-${id})`} /></g>}
    {bottom >= 0 && worn('bottom', bottom)}
    {top >= 0 && worn('top', top)}
    {shoes >= 0 && worn('shoes', shoes)}
    <g transform={`translate(0,${row ? 4 : 0})`}>
      {(outfit === 'sky' || outfit === 'coral') && <path class="shirt-color" fill={outfit === 'sky' ? '#8acbf2' : '#ffb59f'} d="M218 229L238 222Q256 236 274 222L294 229L315 261L305 269L295 257L297 317Q256 328 215 317L219 257L209 269L197 261Z" />}
      {outfit === 'vest' && <g stroke="#26344e" stroke-width="3"><path fill="#42577e" d="M215 229L235 222L253 245L249 320L213 318Z" /><path fill="#354969" d="M277 222L298 229L300 318L260 320L258 245Z" /></g>}
      {look.gloves === 'mitten-blue' ? <g class="worn-gloves" filter={`url(#glove-alpha-${id})`}>
        <g transform="rotate(10 174 332)"><CosmeticSprite atlas="winter-mittens-v2" index={0} columns={2} rows={1} x={140} y={300} width={64} height={85} stretch /></g>
        <g transform="rotate(-10 340 332)"><CosmeticSprite atlas="winter-mittens-v2" index={1} columns={2} rows={1} x={314} y={300} width={64} height={85} stretch /></g>
      </g> : gloves >= 0 && <g class="worn-gloves">
        <g transform="rotate(10 174 332)"><CosmeticSprite atlas="accessories-v1" index={gloves} columns={6} rows={4} x={150} y={gloveY} width={40} height={gloveHeight} half={1} /></g>
        <g transform="rotate(-10 340 332)"><CosmeticSprite atlas="accessories-v1" index={gloves} columns={6} rows={4} x={322} y={gloveY} width={40} height={gloveHeight} half={0} /></g>
      </g>}
    </g>
    {scarf >= 0 && <g class="neckwear-front" clip-path={`url(#neck-front-${id})`}><CosmeticSprite atlas="accessories-v1" index={scarf} columns={6} rows={4} x={194} y={neckY} width={124} /></g>}
    {glasses >= 0 && <g class="worn-eyewear"><CosmeticSprite atlas="accessories-v1" index={glasses} columns={6} rows={4} x={164} y={glassesY} width={184} /></g>}
    {hat >= 0 && <CosmeticSprite atlas="zodiac-hats-v1" index={hat} columns={4} rows={3} x={(512-hatSize)/2} y={hatY} width={hatSize} height={hatSize} />}
  </svg>;
}
