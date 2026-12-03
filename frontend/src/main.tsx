import { render } from 'preact';
import { Brand, GameIcon } from './Brand';
import { Onboarding } from './Onboarding';
import { GameLoader } from './GameLoader';
import { OptionalArtwork } from './OptionalArtwork';
import { AccountRecovery } from './AccountRecovery';
import './recovery.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api } from './api';
import { HumanAvatar, HumanCustomizer } from './HumanAvatar';
import type { HumanLook } from './HumanAvatar';
import { DEFAULT_LOOK, pickLook } from './cosmetics';
import { PieceStone } from './PieceStone';
import type { Profile } from './game';
import { GAMES } from './registry';
import { AudioControls } from './AudioControls';
import { AdSlot } from './AdSlot';
import './style.css';
import './modern.css';
import './arcade-v2.css';
import './flash-ui.css';
import './readability.css';
import './stages.css';
import './playpop.css';
import './new-arcade.css';

/** Invite links look like /?game=gomoku&room=ABC123: open that board game with the code prefilled. */
function readInvite(): { game: 'gomoku' | 'reversi'; code: string } | null {
  const params = new URLSearchParams(location.search);
  const game = params.get('game'), code = (params.get('room') ?? '').toUpperCase();
  return (game === 'gomoku' || game === 'reversi') && /^[A-Z0-9]{6}$/.test(code) ? { game, code } : null;
}

function Arcade() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [game, setGame] = useState<string | null>(null);
  const [mode, setMode] = useState<'all' | 'single' | 'multi'>('all');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [assetRetry, setAssetRetry] = useState(0);
  const [wardrobe, setWardrobe] = useState(false);
  const [look, setLook] = useState<HumanLook>(DEFAULT_LOOK);
  const [name, setName] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const [invite, setInvite] = useState(readInvite);
  const active = GAMES.find(g => g.id === game);

  async function connect() {
    setBusy(true); setMessage('');
    try { setProfile(await api<Profile>('/devices', 'POST', {})); }
    catch { setMessage('서버에 연결하지 못했어요. 다시 연결해 주세요.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void connect(); }, []);
  useEffect(() => {
    if (!invite || !profile || profile.needs_onboarding) return;
    history.replaceState(null, '', location.pathname);
    setGame(invite.game);
  }, [invite, profile?.needs_onboarding, !!profile]);
  useEffect(() => { window.scrollTo(0, 0); }, [game]);
  useEffect(() => {
    if (wardrobe && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!wardrobe && dialog.current?.open) dialog.current.close();
  }, [wardrobe]);
  function openWardrobe() {
    if (!profile) return;
    setLook(pickLook(profile));
    setName(profile.nickname); setWardrobe(true); setMessage('');
  }
  async function save() {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      setProfile(await api<Profile>('/me', 'PATCH', { nickname: name, ...look }));
      setWardrobe(false); setMessage('저장했어요.');
    } catch (error) { setMessage(error instanceof Error ? error.message : '저장하지 못했어요.'); }
    finally { setBusy(false); }
  }
  if (profile?.needs_onboarding) return <Onboarding key={profile.device_id} profile={profile} onComplete={setProfile} />;
  if (active) {
    return <GameLoader key={active.id} load={active.load}
      onBack={() => { setGame(null); setInvite(null); void connect(); }} onProfileChange={setProfile}
      invite={invite?.game === active.id ? invite.code : null} />;
  }
  return <div class="lobby-world" aria-busy={!profile}>
    {!profile && <div class="lobby-loading" role="status"><Brand /><p>{message || '로비를 준비하고 있어요…'}</p>{message && <button class="chrome-button" disabled={busy} onClick={() => void connect()}>다시 연결</button>}</div>}
    <main class={`lobby-shell human-theme-${profile?.outfit ?? 'basic'}`} style={{ visibility: profile ? 'visible' : 'hidden' }} inert={!profile}>
      <header class="lobby-header"><h1 class="hub-brand"><Brand /></h1>
        <div class="lobby-header-right"><AudioControls scene="lobby" /><button class="chrome-button" data-wardrobe-trigger onClick={openWardrobe} disabled={!profile}><GameIcon kind="wardrobe" />코디샵</button></div></header>
      <nav class="lobby-nav" aria-label="로비 메뉴"><span><GameIcon kind="home" />게임 로비</span></nav>
      {message && <div class="status-message" role="status">{message}{!profile && <button onClick={() => void connect()} disabled={busy}>다시 연결</button>}</div>}
      <section class="lobby-main">
        <aside class="my-room"><div class="room-title"><h2>내 캐릭터</h2></div>
          <div class="avatar-stage">{profile && <OptionalArtwork key={JSON.stringify(pickLook(profile))} retry={assetRetry}><HumanAvatar look={profile} className="hero-avatar" /></OptionalArtwork>}<div class="stage-pedestal" /></div>
          <button class="chrome-button artwork-retry" onClick={() => setAssetRetry(value => value + 1)}>그림 다시 불러오기</button>
          <div class="room-profile"><h3>{profile?.nickname ?? '어서 오세요!'}<small>님</small></h3>
            <button class="wardrobe-button" data-wardrobe-trigger onClick={openWardrobe} disabled={!profile}><GameIcon kind="wardrobe" />코디샵</button></div>
        </aside>
        <section class="game-lounge" aria-label="게임 선택"><div class="lounge-heading"><h2>어떤 게임 할까?</h2></div>
          <div class="mode-filters" role="group" aria-label="게임 모드 필터">{([{ id: 'all', text: '전체 게임' }, { id: 'single', text: '혼자 하기' }, { id: 'multi', text: '함께 하기' }] as const).map(m =>
            <button key={m.id} aria-pressed={mode === m.id} class={mode === m.id ? 'selected-filter' : ''} onClick={() => setMode(m.id)}>{m.text}</button>)}</div>
          <div class="game-cabinets">{GAMES.filter(g => mode !== 'multi' || g.playerMode === 'both').map(g => <article key={g.id} class={`game-cabinet cabinet-${g.id}`}>
            <div class="cabinet-top"><span><GameIcon kind={g.id} />{g.title}</span><span>{g.playerMode === 'single' ? '혼자 즐기기' : '최대 2인'}</span></div>
            <div class="cabinet-art">{['honey','blocks','bricks'].includes(g.id)?<div class={`new-cover cover-${g.id}`}>{g.id==='honey'?<span class="new-cover-bear"/>:<span class={`new-cover-pieces cover-pieces-${g.id}`}/>}</div>:g.id === 'crossword' ? <div class="mini-game-art mini-crossword">{'낱말■한■판글■자■퍼즐■■■'.slice(0,16).padEnd(16,'■').split('').map((c,i) => <i class={c === '■' ? 'mini-black' : ''} key={i}>{c === '■' ? '' : c}</i>)}</div> : <div class={`piece-game-preview preview-${g.id}`}><span class="preview-board" aria-hidden="true" /><PieceStone skin={g.mascot} color={1} /><PieceStone skin="rat" color={2} /></div>}</div>
            <div class="cabinet-info"><h3>{g.title}</h3><button class="orange-button" onClick={() => setGame(g.id)} disabled={!profile}>지금 한판!</button></div>
          </article>)}</div>
        </section>
      </section>
      <AdSlot placement="lobby-footer" />
      <footer class="lobby-footer"><span>PLAYPOP</span>{profile && <AccountRecovery onProfileChange={setProfile} />}</footer>
    </main>
    <dialog ref={dialog} class="retro-dialog wardrobe-dialog" onCancel={() => setWardrobe(false)} onClose={() => setWardrobe(false)}>
      <div class="dialog-title"><strong><GameIcon kind="wardrobe" />코디샵</strong><button aria-label="옷장 닫기" onClick={() => setWardrobe(false)}>×</button></div>
      <div class="dialog-body"><div class="wardrobe-intro"><div class="wardrobe-preview"><HumanAvatar look={look} /></div><div><h2>피팅룸</h2></div></div>
        <label for="hub-nickname">내 닉네임</label><input id="hub-nickname" class="wardrobe-name" value={name} onInput={e => setName(e.currentTarget.value)} maxLength={12} disabled={busy} />
        <HumanCustomizer value={look} onChange={setLook} disabled={busy} />
        {message && <p role="status">{message}</p>}<button class="orange-button save-avatar" onClick={() => void save()} disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
      </div>
    </dialog>
  </div>;
}

render(<Arcade />, document.getElementById('app')!);
