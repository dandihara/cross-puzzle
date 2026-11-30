export const AVATARS = [
  { id: 'rat', animal: '쥐', name: '치즈', line: '작아도 눈치는 백 단!' },
  { id: 'ox', animal: '소', name: '우직이', line: '한 칸씩, 끝까지 해내지.' },
  { id: 'tiger', animal: '호랑이', name: '범이', line: '오늘의 한판왕은 나야!' },
  { id: 'rabbit', animal: '토끼', name: '달토', line: '살금살금 정답에 도착!' },
  { id: 'dragon', animal: '용', name: '여의', line: '작은 날개, 커다란 꿈!' },
  { id: 'snake', animal: '뱀', name: '꼬미', line: '좋은 수가 떠올랐어.' },
  { id: 'horse', animal: '말', name: '다그닥', line: '준비됐지? 신나게 달려!' },
  { id: 'sheep', animal: '양', name: '몽실', line: '포근하게 쉬었다 한 판.' },
  { id: 'monkey', animal: '원숭이', name: '깐돌', line: '번뜩이는 아이디어 한 방!' },
  { id: 'rooster', animal: '닭', name: '꼬꼬', line: '아침부터 두뇌 풀가동!' },
  { id: 'dog', animal: '개', name: '멍이', line: '함께라면 더 재미있지!' },
  { id: 'pig', animal: '돼지', name: '꿀꿀', line: '행운도 정답도 꿀꺽!' },
] as const;
export type AvatarId = typeof AVATARS[number]['id'];
export const FRAMES = [{ id: 'blue', name: '파랑 소다' }, { id: 'pink', name: '딸기 우유' },
  { id: 'mint', name: '민트 캔디' }, { id: 'gold', name: '레몬 스타' }] as const;

export function Avatar({ id = 'tiger', className = '', label = true }: { id?: string; className?: string; label?: boolean }) {
  const index = Math.max(0, AVATARS.findIndex(a => a.id === id));
  const animal = AVATARS[index];
  return <span class={`zodiac-avatar zodiac-${animal.id} ${className}`} role={label ? 'img' : undefined}
    aria-label={label ? `${animal.animal} ${animal.name}` : undefined} aria-hidden={!label} />;
}
