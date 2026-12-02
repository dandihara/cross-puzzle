import { render } from 'preact';
import { Suspense } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api } from './api';
import { FRAMES } from './avatars';
import { HumanAvatar, HumanCustomizer } from './HumanAvatar';
import type { HumanLook } from './HumanAvatar';
import { DEFAULT_LOOK, pickLook } from './cosmetics';
import { PieceStone } from './PieceStone';
import type { Profile } from './game';
import { rankGrowth } from './game';
import { GAMES } from './registry';
import { AudioControls } from './AudioControls';
import { AdSlot } from './AdSlot';
import './style.css';
import './modern.css';
import './arcade-v2.css';
import './flash-ui.css';

function Arcade() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [game, setGame] = useState<string | null>(null);
  const [mode, setMode] = useState<'all' | 'single' | 'multi'>('all');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [wardrobe, setWardrobe] = useState(false);
  const [look, setLook] = useState<HumanLook>(DEFAULT_LOOK);
  const [frame, setFrame] = useState('blue');
  const [name, setName] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const active = GAMES.find(g => g.id === game);
  const growth = rankGrowth(profile?.xp ?? 0);

  async function connect() {
    setBusy(true); setMessage('');
    try { setProfile(await api<Profile>('/devices', 'POST', {})); }
    catch { setMessage('서버에 연결하지 못했어요. 다시 연결해 주세요.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void connect(); }, []);
  useEffect(() => {
    if (wardrobe && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!wardrobe && dialog.current?.open) dialog.current.close();
  }, [wardrobe]);
  function openWardrobe() {
    if (!profile) return;
    setLook(pickLook(profile));
    setFrame(profile.frame); setName(profile.nickname); setWardrobe(true); setMessage('');
  }
  async function save() {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      setProfile(await api<Profile>('/me', 'PATCH', { nickname: name, ...look, frame }));
      setWardrobe(false); setMessage('머리와 옷을 저장했어요. 새 모습으로 한판!');
    } catch (error) { setMessage(error instanceof Error ? error.message : '저장하지 못했어요.'); }
    finally { setBusy(false); }
  }
  if (active) {
    const Game = active.component;
    return <Suspense fallback={<div class="boot-screen">게임을 불러오는 중…</div>}>
      <Game onBack={() => { setGame(null); void connect(); }} onProfileChange={setProfile} />
    </Suspense>;
  }
  return <div class="lobby-world">
    <div class="lobby-cloud cloud-one" /><div class="lobby-cloud cloud-two" />
    <main class={`lobby-shell human-theme-${profile?.outfit ?? 'basic'}`}>
      <header class="lobby-header"><div class="hub-brand"><span aria-hidden="true">✦</span><div><small>우리들의 작은 게임 아지트</small><h1>한판<span>오락실</span><sup>2000</sup></h1></div></div>
        <div class="lobby-header-right"><AudioControls scene="lobby" /><button class="chrome-button" onClick={openWardrobe} disabled={!profile}>내 아바타 꾸미기</button></div></header>
      <nav class="lobby-nav" aria-label="로비 메뉴"><span>★ 게임 로비</span><button onClick={openWardrobe} disabled={!profile}>코디샵 · 나만의 스타일</button></nav>
      <div class="lobby-announcement"><b>소식통</b><span>오목과 오델로가 열렸어요! 대국을 시작할 때 내 12지신 말을 골라 보세요.</span></div>
      {message && <div class="status-message" role="status">{message}{!profile && <button onClick={() => void connect()} disabled={busy}>다시 연결</button>}</div>}
      <section class="lobby-main">
        <aside class="my-room"><div class="room-title"><h2>나의 작은 대기실</h2></div>
          <div class={`avatar-stage frame-${profile?.frame ?? 'blue'}`}><span class="speech-bubble">오늘은 어떤 한판을 할까?</span><HumanAvatar look={profile ?? undefined} className="hero-avatar" /><div class="stage-pedestal" /></div>
          <div class="room-profile"><span class="rank-tag">{profile?.rank ?? '연결 중'}</span><h3>{profile?.nickname ?? '어서 오세요!'}<small>님</small></h3><p>나만의 머리, 나만의 스타일.</p>
            <div class="xp-track"><span>{growth.next ? '다음 계급' : '최고 계급'}</span><progress max={growth.max} value={growth.value} aria-label="성장 경험치" /><b>{profile?.xp ?? 0} XP</b></div>
            <button class="wardrobe-button" onClick={openWardrobe} disabled={!profile}>내 아바타 꾸미기</button><div class="room-bottom"><span>낱말 출석</span><b>{profile?.streak ?? 0}일 연속</b></div></div>
        </aside>
        <section class="game-lounge" aria-label="게임 선택"><div class="lounge-heading"><h2>오늘은 무슨 한판?</h2></div>
          <div class="mode-filters" role="group" aria-label="게임 모드 필터">{([{ id: 'all', text: '전체 게임' }, { id: 'single', text: '혼자서 한판' }, { id: 'multi', text: '함께할 한판' }] as const).map(m =>
            <button key={m.id} aria-pressed={mode === m.id} class={mode === m.id ? 'selected-filter' : ''} onClick={() => setMode(m.id)}>{m.text}</button>)}</div>
          <div class="game-cabinets">{GAMES.filter(g => mode !== 'multi' || g.playerMode === 'both').map(g => <article key={g.id} class={`game-cabinet cabinet-${g.id}`}>
            <div class="cabinet-top"><span>★ 플레이 가능</span><span>{g.id === 'crossword' ? '싱글' : '싱글 · 한 기기 2인'}</span></div>
            <div class="cabinet-art">{g.id === 'crossword' ? <div class="mini-game-art mini-crossword">{'낱말■한■판글■자■퍼즐■■■'.slice(0,16).padEnd(16,'■').split('').map((c,i) => <i class={c === '■' ? 'mini-black' : ''} key={i}>{c === '■' ? '' : c}</i>)}</div> : <div class={`piece-game-preview preview-${g.id}`}><PieceStone skin={g.mascot} color={1} /><PieceStone skin={g.id === 'gomoku' ? 'rabbit' : 'rat'} color={2} /></div>}</div>
            <div class="cabinet-info"><h3>{g.title}</h3><p>{g.description}</p><button class="orange-button" onClick={() => setGame(g.id)} disabled={!profile}>지금 한판!<small>{g.id === 'crossword' ? '일일 낱말 퍼즐' : '컴퓨터 또는 친구와'}</small></button></div>
          </article>)}</div>
          {mode === 'multi' && <p class="mode-note">지금은 한 기기에서 둘이 번갈아 둘 수 있어요. 서로 다른 기기에서 만나는 온라인 대국은 준비 중입니다.</p>}
        </section>
      </section>
      <section class="style-showcase"><div><h2>내 아바타는, 내 스타일로.</h2><p>사람 아바타의 머리와 옷을 바꾸고,<br />게임에서는 따로 고른 12지신 말로 한판.</p><button class="chrome-button" onClick={openWardrobe} disabled={!profile}>옷장 열기</button></div>
        <div class="style-models"><HumanAvatar look={{ gender: 'male', hair: 'side', outfit: 'vest' }} /><HumanAvatar look={{ gender: 'female', hair: 'pony', outfit: 'coral' }} /><HumanAvatar look={{ gender: 'female', hair: 'long', outfit: 'sky' }} /></div></section>
      <AdSlot placement="lobby-footer" />
      <footer class="lobby-footer"><b>한판오락실<sup>2000</sup></b><span>한 판의 재미, 다시 만나는 우리.</span></footer>
    </main>
    <dialog ref={dialog} class="retro-dialog wardrobe-dialog" onCancel={() => setWardrobe(false)} onClose={() => setWardrobe(false)}>
      <div class="dialog-title"><strong>코디샵 · 나만의 스타일</strong><button aria-label="옷장 닫기" onClick={() => setWardrobe(false)}>×</button></div>
      <div class="dialog-body"><div class="wardrobe-intro"><div class={`wardrobe-preview frame-${frame}`}><HumanAvatar look={look} /></div><div><span class="rank-tag">기본 코디 · 모두 무료</span><h2>피팅룸</h2><p>패션과 모자는 따로 골라요.<br />입어본 뒤 저장해 주세요.</p></div></div>
        <label for="hub-nickname">내 닉네임</label><input id="hub-nickname" class="wardrobe-name" value={name} onInput={e => setName(e.currentTarget.value)} maxLength={12} disabled={busy} />
        <HumanCustomizer value={look} onChange={setLook} disabled={busy} /><h3>프로필 액자</h3><div class="frame-choices">{FRAMES.map(f => <button key={f.id} disabled={busy} class={`frame-${f.id} ${frame === f.id ? 'chosen-frame' : ''}`} aria-pressed={frame === f.id} onClick={() => setFrame(f.id)}>{f.name}</button>)}</div>
        {message && <p role="status">{message}</p>}<button class="orange-button save-avatar" onClick={() => void save()} disabled={busy}>{busy ? '저장 중…' : '이 모습으로 놀러 가기!'}</button>
      </div>
    </dialog>
  </div>;
}

render(<Arcade />, document.getElementById('app')!);
