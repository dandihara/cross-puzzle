import { render } from 'preact';
import { Brand, GameIcon } from './Brand';
import { Onboarding } from './Onboarding';
import { avatarImages, prepareImages } from './imageAssets';
import { Suspense } from 'preact/compat';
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

function Arcade() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [game, setGame] = useState<string | null>(null);
  const [mode, setMode] = useState<'all' | 'single' | 'multi'>('all');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [assetRetry, setAssetRetry] = useState(0);
  const [wardrobe, setWardrobe] = useState(false);
  const [look, setLook] = useState<HumanLook>(DEFAULT_LOOK);
  const [name, setName] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const shell = useRef<HTMLElement>(null);
  const active = GAMES.find(g => g.id === game);

  async function connect() {
    setBusy(true); setMessage('');
    try { setProfile(await api<Profile>('/devices', 'POST', {})); }
    catch { setMessage('서버에 연결하지 못했어요. 다시 연결해 주세요.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void connect(); }, []);
  useEffect(() => {
    if (!profile || !shell.current || ready) return;
    let cancelled = false;
    // SVG clothing layers and CSS animal sprites load separately. Decode the
    // actual equipped assets before revealing the entire lobby together.
    const urls = new Set<string>(['/assets/playpop-buttons-v1.png', '/assets/playpop-icons-v1.webp', '/assets/playpop-props-v1.png', '/assets/playpop-rules-icon-v1.png']);
    shell.current.querySelectorAll('image, img').forEach(el => {
      const href = el.getAttribute('href') ?? el.getAttribute('src');
      if (href) urls.add(href);
    });
    shell.current.querySelectorAll('.zodiac-avatar').forEach(el => {
      for (const match of getComputedStyle(el).backgroundImage.matchAll(/url\(["']?(.*?)["']?\)/g)) urls.add(match[1]);
    });
    const timer = window.setTimeout(() => {
      if (!cancelled) setMessage('화면을 불러오지 못했어요. 다시 연결해 주세요.');
    }, 15000);
    void Promise.all([prepareImages(urls), document.fonts.ready]).then(() => {
      if (!cancelled) { setMessage(''); setReady(true); }
    }).catch(() => {
      if (!cancelled) setMessage('화면을 불러오지 못했어요. 다시 연결해 주세요.');
    }).finally(() => window.clearTimeout(timer));
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [profile, ready, assetRetry]);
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
      await prepareImages(avatarImages(dialog.current?.querySelector('.wardrobe-preview') ?? null));
      setProfile(await api<Profile>('/me', 'PATCH', { nickname: name, ...look }));
      setWardrobe(false); setMessage('저장했어요.');
    } catch (error) { setMessage(error instanceof Error ? error.message : '저장하지 못했어요.'); }
    finally { setBusy(false); }
  }
  if (profile?.needs_onboarding) return <Onboarding profile={profile} onComplete={setProfile} />;
  if (active) {
    const Game = active.component;
    return <Suspense fallback={<div class="boot-screen">게임을 불러오는 중…</div>}>
      <Game onBack={() => { setGame(null); void connect(); }} onProfileChange={setProfile} />
    </Suspense>;
  }
  return <div class="lobby-world" aria-busy={!ready}>
    {!ready && <div class="lobby-loading" role="status"><Brand /><p>{message || '로비를 준비하고 있어요…'}</p>{message && <button class="chrome-button" disabled={busy} onClick={() => { if (profile) {setMessage(''); setAssetRetry(value => value+1);} else void connect(); }}>다시 연결</button>}</div>}
    <main ref={shell} class={`lobby-shell human-theme-${profile?.outfit ?? 'basic'}`} style={{ visibility: ready ? 'visible' : 'hidden' }} inert={!ready}>
      <header class="lobby-header"><h1 class="hub-brand"><Brand /></h1>
        <div class="lobby-header-right"><AudioControls scene="lobby" /><button class="chrome-button" onClick={openWardrobe} disabled={!profile}><GameIcon kind="wardrobe" />내 아바타 꾸미기</button></div></header>
      <nav class="lobby-nav" aria-label="로비 메뉴"><span><GameIcon kind="home" />게임 로비</span><button onClick={openWardrobe} disabled={!profile}><GameIcon kind="wardrobe" />코디샵</button></nav>
      {message && <div class="status-message" role="status">{message}{!profile && <button onClick={() => void connect()} disabled={busy}>다시 연결</button>}</div>}
      <section class="lobby-main">
        <aside class="my-room"><div class="room-title"><h2>내 캐릭터</h2></div>
          <div class="avatar-stage">{profile && <HumanAvatar look={profile} className="hero-avatar" />}<div class="stage-pedestal" /></div>
          <div class="room-profile"><h3>{profile?.nickname ?? '어서 오세요!'}<small>님</small></h3>
            <button class="wardrobe-button" onClick={openWardrobe} disabled={!profile}><GameIcon kind="wardrobe" />내 아바타 꾸미기</button></div>
        </aside>
        <section class="game-lounge" aria-label="게임 선택"><div class="lounge-heading"><h2>어떤 게임 할까?</h2></div>
          <div class="mode-filters" role="group" aria-label="게임 모드 필터">{([{ id: 'all', text: '전체 게임' }, { id: 'single', text: '혼자 하기' }, { id: 'multi', text: '함께 하기' }] as const).map(m =>
            <button key={m.id} aria-pressed={mode === m.id} class={mode === m.id ? 'selected-filter' : ''} onClick={() => setMode(m.id)}>{m.text}</button>)}</div>
          <div class="game-cabinets">{GAMES.filter(g => mode !== 'multi' || g.playerMode === 'both').map(g => <article key={g.id} class={`game-cabinet cabinet-${g.id}`}>
            <div class="cabinet-top"><span><GameIcon kind={g.id} />{g.title}</span><span>{g.id === 'crossword' ? '혼자 즐기기' : '최대 2인'}</span></div>
            <div class="cabinet-art">{g.id === 'crossword' ? <div class="mini-game-art mini-crossword">{'낱말■한■판글■자■퍼즐■■■'.slice(0,16).padEnd(16,'■').split('').map((c,i) => <i class={c === '■' ? 'mini-black' : ''} key={i}>{c === '■' ? '' : c}</i>)}</div> : <div class={`piece-game-preview preview-${g.id}`}><span class="preview-board" aria-hidden="true" /><PieceStone skin={g.mascot} color={1} /><PieceStone skin="rat" color={2} /></div>}</div>
            <div class="cabinet-info"><h3>{g.title}</h3><button class="orange-button" onClick={() => setGame(g.id)} disabled={!profile}>지금 한판!</button></div>
          </article>)}</div>
          {mode === 'multi' && <p class="mode-note">친구와 같은 화면에서 번갈아 두어요. 온라인 대국은 준비 중이에요.</p>}
        </section>
      </section>
      <AdSlot placement="lobby-footer" />
      <footer class="lobby-footer"><span>PLAYPOP</span></footer>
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
