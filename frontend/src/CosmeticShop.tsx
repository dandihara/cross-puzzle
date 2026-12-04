import { useId, useState } from 'preact/hooks';
import { AVATARS } from './avatars';
import { HumanAvatar, accessoryIndex } from './HumanRenderer';
import { CosmeticSprite } from './CosmeticSprite';
import { BasicClothingPreview } from './BasicClothingPreview';
import { ACCESSORIES, DEFAULT_LOOK, DYES, FASHIONS, HAIRS, OUTFITS, fashionLook, pickLook } from './cosmetics';
import type { AccessorySlot, HumanLook } from './cosmetics';

const CATEGORIES = [{ id: 'outfit', name: '상의' }, { id: 'bottom', name: '하의' }, { id: 'head', name: '머리' }, { id: 'accessory', name: '소품' }, { id: 'shoes', name: '신발' }] as const;
export function HumanCustomizer({ value, onChange, disabled = false }: { value: HumanLook; onChange: (look: HumanLook) => void; disabled?: boolean }) {
  const look = pickLook(value);
  const [category, setCategory] = useState<typeof CATEGORIES[number]['id']>('outfit');
  const [head, setHead] = useState<'hair' | 'hat' | 'dye'>('hat');
  const [slot, setSlot] = useState<AccessorySlot>('eyewear');
  const [sets, setSets] = useState(false);
  const presetsId = useId();
  function equip<K extends keyof HumanLook>(key: K, next: HumanLook[K]) { onChange({ ...look, [key]: next }); }
  const clothing = category === 'outfit' || category === 'bottom' || category === 'shoes' ? category : null;
  return <div class="human-customizer cosmetic-shop">
    <fieldset><legend>기본 아바타</legend><div class="setup-buttons">{(['male', 'female'] as const).map(gender =>
      <button type="button" key={gender} disabled={disabled} aria-pressed={look.gender === gender} onClick={() => onChange({ ...look, gender, hair: HAIRS[gender][0].id })}>{gender === 'male' ? '남자' : '여자'}</button>)}</div></fieldset>
    <button type="button" class="stylebook-toggle" aria-expanded={sets} aria-controls={presetsId} onClick={() => setSets(!sets)}>스타일북</button>
    <section id={presetsId} hidden={!sets} class="fashion-presets" aria-label="패션 코디">{sets && FASHIONS.map((fashion, index) =>
      <button type="button" key={fashion.id} disabled={disabled} onClick={() => onChange(fashionLook(look, index))} aria-label={`${fashion.name} 세트 입기`}>
        <HumanAvatar look={fashionLook(look, index)} label={false} /><b>{fashion.name}</b><small>{fashion.mood}</small></button>)}</section>
    <nav class="cosmetic-categories" aria-label="코디샵 분류">{CATEGORIES.map(item =>
      <button type="button" key={item.id} aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>{item.name}</button>)}</nav>
    {clothing && <section aria-label={`${CATEGORIES.find(item => item.id === category)?.name} 아이템`}><div class="shop-items">
      {(clothing === 'outfit' ? OUTFITS : [{ id: DEFAULT_LOOK[clothing], name: clothing === 'bottom' ? '기본 네이비 반바지' : '기본 흰 운동화' }]).map(item =>
        <button type="button" key={item.id} disabled={disabled} aria-pressed={look[clothing] === item.id} onClick={() => equip(clothing, item.id as HumanLook[typeof clothing])}>
          <BasicClothingPreview slot={clothing} item={item.id} /><b>{item.name}</b></button>)}
      {FASHIONS.map((item, index) => <button type="button" key={item.id} disabled={disabled} aria-pressed={look[clothing] === item.id} onClick={() => equip(clothing, item.id)}>
        <CosmeticSprite atlas={`fashion-${clothing === 'outfit' ? 'tops' : clothing === 'bottom' ? 'bottoms' : 'shoes'}-v1`} index={index} columns={5} rows={3} /><b>{item.name}</b><small>{item.mood}</small></button>)}
    </div></section>}
    {category === 'head' && <section><div class="shop-subnav" role="group" aria-label="머리 꾸미기">{([{ id: 'hair', name: '머리스타일' }, { id: 'hat', name: '모자' }, { id: 'dye', name: '염색' }] as const).map(item =>
      <button type="button" key={item.id} aria-pressed={head === item.id} onClick={() => setHead(item.id)}>{item.name}</button>)}</div>
      {head === 'hat' && <><p class="shop-note">12지신 모자 컬렉션 · 패션 코디와 따로 골라요.</p><div class="shop-items"><button type="button" disabled={disabled} aria-pressed={look.hat === 'none'} onClick={() => equip('hat', 'none')}><span class="empty-item">벗기</span><b>모자 벗기</b></button>
        {AVATARS.map((animal, index) => <button type="button" key={animal.id} disabled={disabled} aria-pressed={look.hat === animal.id} onClick={() => equip('hat', animal.id)} aria-label={`${animal.animal} 모자`}>
          <CosmeticSprite atlas="zodiac-hats-v1" index={index} columns={4} rows={3} /><b>{animal.animal} 모자</b></button>)}</div></>}
      {head === 'hair' && <div class="shop-items">{HAIRS[look.gender].map(hair => <button type="button" key={hair.id} disabled={disabled} aria-pressed={look.hair === hair.id} onClick={() => equip('hair', hair.id)}>
        <HumanAvatar look={{ ...look, hair: hair.id, hat: 'none' }} label={false} /><b>{hair.name}</b></button>)}</div>}
      {head === 'dye' && <><p class="shop-note">모자를 벗어도 머리색은 그대로 유지돼요.</p><div class="dye-options">{DYES.map(dye =>
        <button type="button" key={dye.id} disabled={disabled} aria-pressed={look.hair_color === dye.id} onClick={() => equip('hair_color', dye.id)}><i style={{ background: dye.color }} /><b>{dye.name}</b></button>)}</div></>}
    </section>}
    {category === 'accessory' && <section><div class="shop-subnav" role="group" aria-label="소품 위치">{([{ id: 'eyewear', name: '안경' }, { id: 'neckwear', name: '목도리' }, { id: 'gloves', name: '장갑' }, { id: 'held', name: '손 소품' }] as const).map(item =>
      <button type="button" key={item.id} aria-pressed={slot === item.id} onClick={() => setSlot(item.id)}>{item.name}</button>)}</div>
      <p class="shop-note">소품 24종 · 다른 위치의 소품은 함께 착용할 수 있어요.</p><div class="shop-items"><button type="button" disabled={disabled} aria-pressed={look[slot] === 'none'} onClick={() => equip(slot, 'none')}><span class="empty-item">빼기</span><b>이 소품 빼기</b></button>
        {ACCESSORIES[slot].map(item => <button type="button" key={item.id} disabled={disabled} aria-pressed={look[slot] === item.id} onClick={() => equip(slot, item.id as HumanLook[typeof slot])}>
          <CosmeticSprite atlas="accessories-v1" index={accessoryIndex(slot, item.id)} columns={6} rows={4} /><b>{item.name}</b></button>)}</div>
    </section>}
  </div>;
}
