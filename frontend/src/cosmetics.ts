import type { Profile } from './game';

export type HumanLook = Pick<Profile, 'gender' | 'hair' | 'hair_color' | 'outfit' | 'bottom' | 'shoes' | 'hat' | 'eyewear' | 'neckwear' | 'gloves' | 'held'>;
export const DEFAULT_LOOK: HumanLook = { gender: 'male', hair: 'short', hair_color: 'natural', outfit: 'basic',
  bottom: 'navy-shorts', shoes: 'white-sneakers', hat: 'none', eyewear: 'none', neckwear: 'none', gloves: 'none', held: 'none' };
export function pickLook(value?: Partial<HumanLook>): HumanLook {
  return Object.fromEntries(Object.entries(DEFAULT_LOOK).map(([key, fallback]) => [key,
    value?.[key as keyof HumanLook] ?? fallback])) as HumanLook;
}
export const HAIRS = {
  male: [{ id: 'short', name: '가벼운 숏컷' }, { id: 'side', name: '단정한 가르마' }, { id: 'wavy', name: '포근한 웨이브' }],
  female: [{ id: 'bob', name: '산뜻한 단발' }, { id: 'long', name: '차분한 긴 머리' }, { id: 'pony', name: '발랄한 포니테일' }],
} as const;
export const FASHIONS = [
  { id: 'everyday', name: '데일리 소프트', mood: '일반 룩', color: '#ece4cf', neckwear: 'none', gloves: 'none', held: 'none' },
  { id: 'party', name: '체리 파티', mood: '파티 룩', color: '#d75d75', neckwear: 'none', gloves: 'cotton-white', held: 'balloon-heart' },
  { id: 'winter', name: '첫눈 산책', mood: '겨울 컨셉', color: '#dceefa', neckwear: 'fluffy-blue', gloves: 'mitten-blue', held: 'none' },
  { id: 'summer', name: '민트 바캉스', mood: '여름 컨셉', color: '#a1d6bb', neckwear: 'none', gloves: 'wristband-mint', held: 'bubble-wand' },
  { id: 'club', name: '라벤더 클럽', mood: '클럽 룩', color: '#b2a1dc', neckwear: 'none', gloves: 'fingerless-black', held: 'none' },
  { id: 'campus', name: '캠퍼스 프레피', mood: '새학기', color: '#b6c5dc', neckwear: 'none', gloves: 'none', held: 'none' },
  { id: 'sport', name: '소다 스포츠', mood: '스포츠', color: '#abdafa', neckwear: 'none', gloves: 'wristband-mint', held: 'none' },
  { id: 'picnic', name: '숲속 피크닉', mood: '피크닉', color: '#bdd5b2', neckwear: 'gingham-sage', gloves: 'none', held: 'picnic-basket' },
  { id: 'rain', name: '레몬 레인', mood: '비 오는 날', color: '#ffe184', neckwear: 'rain-yellow', gloves: 'none', held: 'none' },
  { id: 'pajama', name: '달빛 파자마', mood: '파자마 파티', color: '#d9caef', neckwear: 'none', gloves: 'mitten-pink', held: 'balloon-cloud' },
  { id: 'marine', name: '마린 클럽', mood: '바다', color: '#c4d5e8', neckwear: 'sailor-navy', gloves: 'cotton-white', held: 'none' },
  { id: 'skate', name: '오렌지 스케이터', mood: '스트리트', color: '#f4bf91', neckwear: 'none', gloves: 'fingerless-black', held: 'none' },
  { id: 'vintage', name: '브라운 레코드', mood: '빈티지', color: '#ccb4a0', neckwear: 'knit-red', gloves: 'leather-brown', held: 'none' },
  { id: 'festival', name: '핑크 페스티벌', mood: '페스티벌', color: '#f7bfd8', neckwear: 'moon-lavender', gloves: 'mitten-pink', held: 'balloon-star' },
  { id: 'explorer', name: '작은 탐험가', mood: '어드벤처', color: '#d4ceb2', neckwear: 'gingham-sage', gloves: 'leather-brown', held: 'none' },
] as const;
export const OUTFITS = [{ id: 'basic', name: '기본 흰 반팔' }, { id: 'sky', name: '소다 반팔' },
  { id: 'coral', name: '살구 반팔' }, { id: 'vest', name: '네이비 니트 조끼' }] as const;
export const DYES = [
  { id: 'natural', name: '원래 머리색', color: '#654a3e' }, { id: 'chocolate', name: '초콜릿 브라운', color: '#965b37' },
  { id: 'black', name: '소프트 블랙', color: '#30394a' }, { id: 'ash', name: '애쉬 그레이', color: '#a8b5c2' },
  { id: 'blonde', name: '허니 블론드', color: '#eac574' }, { id: 'pink', name: '체리 핑크', color: '#e08ca8' },
  { id: 'blue', name: '소다 블루', color: '#7ba5db' }, { id: 'mint', name: '밀키 민트', color: '#8cc7ae' },
  { id: 'lavender', name: '라벤더', color: '#ae94d0' },
] as const;
export const ACCESSORIES = {
  eyewear: [{ id: 'round-black', name: '동글 블랙 안경' }, { id: 'round-gold', name: '골드 안경' }, { id: 'star-pink', name: '핑크 별 안경' },
    { id: 'sun-black', name: '시티 선글라스' }, { id: 'heart-rose', name: '하트 안경' }, { id: 'sport-blue', name: '소다 스포츠 안경' }],
  neckwear: [{ id: 'knit-red', name: '체리 니트 목도리' }, { id: 'fluffy-blue', name: '눈꽃 목도리' }, { id: 'gingham-sage', name: '피크닉 반다나' },
    { id: 'sailor-navy', name: '세일러 리본' }, { id: 'rain-yellow', name: '레몬 스카프' }, { id: 'moon-lavender', name: '달빛 리본' }],
  gloves: [{ id: 'cotton-white', name: '하얀 면장갑' }, { id: 'fingerless-black', name: '클럽 반장갑' }, { id: 'mitten-blue', name: '눈꽃 벙어리장갑' },
    { id: 'mitten-pink', name: '딸기 벙어리장갑' }, { id: 'leather-brown', name: '브라운 장갑' }, { id: 'wristband-mint', name: '민트 손목 밴드' }],
  held: [{ id: 'balloon-red', name: '빨간 풍선' }, { id: 'balloon-star', name: '반짝 별 풍선' }, { id: 'balloon-heart', name: '핑크 하트 풍선' },
    { id: 'balloon-cloud', name: '몽실 구름 풍선' }, { id: 'bubble-wand', name: '소다 비눗방울' }, { id: 'picnic-basket', name: '작은 피크닉 바구니' }],
} as const;
export type AccessorySlot = keyof typeof ACCESSORIES;
export function fashionLook(value: HumanLook, index: number): HumanLook {
  const fashion = FASHIONS[index];
  // Hat, hair, dye and eyewear are independent: changing an outfit never removes them.
  return { ...pickLook(value), outfit: fashion.id, bottom: fashion.id, shoes: fashion.id,
    neckwear: fashion.neckwear, gloves: fashion.gloves, held: fashion.held };
}
