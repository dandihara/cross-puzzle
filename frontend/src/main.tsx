import { render } from 'preact';
import { Suspense } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api } from './api';
import { Avatar, AVATARS, FRAMES } from './avatars';
import type { Profile } from './game';
import { rankGrowth } from './game';
import { GAMES } from './registry';
import './style.css';
import './modern.css';

function Arcade() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [game, setGame] = useState<string | null>(null);
  const [mode, setMode] = useState<'all' | 'single' | 'multi'>('all');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [wardrobe, setWardrobe] = useState(false);
  const [avatar, setAvatar] = useState('tiger');
  const [frame, setFrame] = useState('blue');
  const [name, setName] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const active = GAMES.find(g => g.id === game);
  const animal = AVATARS.find(a => a.id === profile?.avatar) ?? AVATARS[2];
  const growth = rankGrowth(profile?.xp ?? 0);

  async function connect() {
    setBusy(true); setMessage('');
    try { setProfile(await api<Profile>('/devices', 'POST', {})); }
    catch { setMessage('서버에 연결하지 못했어요. 잠시 후 다시 연결해 주세요.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void connect(); }, []);
  useEffect(() => {
    if (wardrobe && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!wardrobe && dialog.current?.open) dialog.current.close();
  }, [wardrobe]);
  function openWardrobe() {
    if (!profile) { setMessage('먼저 서버에 연결해 주세요.'); return; }
    setAvatar(profile.avatar); setFrame(profile.frame); setName(profile.nickname);
    setWardrobe(true); setMessage('');
  }
  async function save() {
    setBusy(true); setMessage('');
    try {
      setProfile(await api<Profile>('/me', 'PATCH', { nickname: name, avatar, frame }));
      setWardrobe(false); setMessage('짜잔! 새 모습이 서버에 저장됐어요.');
    } catch (error) { setMessage(error instanceof Error ? error.message : '저장하지 못했어요.'); }
    finally { setBusy(false); }
  }
  if (active?.status === 'playable') {
    const Game = active.component;
    return <Suspense fallback={<div class="boot-screen">게임을 불러오는 중…</div>}><Game onBack={() => { setGame(null); void connect(); }} onProfileChange={setProfile} /></Suspense>;
  }
  return <div class="lobby-world">
    <div class="lobby-cloud cloud-one" /><div class="lobby-cloud cloud-two" /><div class="lobby-cloud cloud-three" />
    <main class={`lobby-shell avatar-theme-${profile?.avatar ?? 'tiger'}`}>
      <header class="lobby-header"><div class="hub-brand"><span aria-hidden="true">✦</span><div><small>우리들의 작은 게임 아지트</small><h1>한판<span>오락실</span><sup>2000</sup></h1></div></div><div class="lobby-header-right"><b>오늘도 놀 준비, 완료!</b><button class="chrome-button" onClick={openWardrobe} disabled={!profile}>내 아바타 꾸미기</button></div></header>
      <nav class="lobby-nav" aria-label="로비 메뉴"><span class="lobby-nav-active">★ 게임 로비</span><button onClick={openWardrobe} disabled={!profile}>옷장 · 12간지 친구들</button></nav>
      <div class="lobby-announcement"><b>소식통</b><span>우리들의 첫 번째 게임, 낱말한판 OPEN! 오늘의 두뇌를 깨워 볼까요?</span><strong>NEW</strong></div>
      {message && <div class="status-message" role="status">{message}{!profile && <button onClick={() => void connect()} disabled={busy}>다시 연결</button>}</div>}
      <section class="lobby-main">
        <aside class="my-room">
          <div class="room-title"><h2>나의 작은 대기실</h2></div>
          <div class={`avatar-stage frame-${profile?.frame ?? 'blue'}`}><span class="room-spark spark-one">✦</span><span class="room-spark spark-two">✧</span><span class="speech-bubble">{animal.line}</span><Avatar id={profile?.avatar} className="hero-avatar" /><div class="stage-pedestal" /></div>
          <div class="room-profile"><span class="rank-tag">{profile?.rank ?? '연결 중'}</span><h3>{profile?.nickname ?? '어서 오세요!'}<small>님</small></h3><p>{animal.animal} 친구 <b>{animal.name}</b>와 함께!</p><div class="xp-track"><span>{growth.next ? "다음 계급" : "최고 계급"}</span><progress max={growth.max} value={growth.value} aria-label="성장 경험치" /><b>{profile?.xp ?? 0} XP</b></div><button class="wardrobe-button" onClick={openWardrobe} disabled={!profile}>✧ 내 아바타 꾸미기</button><div class="room-bottom"><span>오늘의 출석</span><b>{profile?.streak ?? 0}일 연속</b></div></div>
        </aside>
        <section class="game-lounge" aria-label="게임 선택">
          <div class="lounge-heading"><div><h2>오늘은 무슨 한판?</h2></div></div>
          <div class="mode-filters" role="group" aria-label="게임 모드 필터">{([{ id: 'all', text: '전체 게임' }, { id: 'single', text: '혼자서 한판' }, { id: 'multi', text: '함께할 한판' }] as const).map(m => <button class={mode === m.id ? 'selected-filter' : ''} aria-pressed={mode === m.id} onClick={() => setMode(m.id)} key={m.id}>{m.text}</button>)}</div>
          <div class="game-cabinets">
            {GAMES.filter(g => mode === 'all' || g.playerMode === 'both' || (mode === 'single' ? g.playerMode === 'single' : false)).map(g => <article class={`game-cabinet cabinet-${g.id} ${g.status === 'planned' ? 'planned-cabinet' : ''}`} key={g.id}>
              <div class="cabinet-top"><span>{g.status === 'playable' ? '★ 플레이 가능' : '준비 중'}</span><span>{g.playerMode === 'single' ? '싱글' : '싱글 · 멀티 예정'}</span></div>
              <div class="cabinet-art"><div class="mini-game-art" aria-hidden="true">{g.id === 'crossword' ? <div class="mini-crossword">{'낱말■한■판글■자■퍼즐■■■'.slice(0, 16).padEnd(16, '■').split('').map((c, i) => <i class={c === '■' ? 'mini-black' : ''} key={i}>{c === '■' ? '' : c}</i>)}</div> : g.id === 'gomoku' ? <div class="mini-gomoku">{[0, 1, 2, 3, 4].map(i => <i key={i} class={i % 2 ? 'white-stone' : ''} />)}</div> : <div class="mini-reversi"><i /><i /><i /><i /></div>}</div><Avatar id={g.mascot} className="cabinet-mascot" label={false} /></div>
              <div class="cabinet-info"><h3>{g.title}</h3><p>{g.description}</p>{g.status === 'playable' ? <button class="orange-button" onClick={() => setGame(g.id)} disabled={!profile}>지금 한판!<small>무료 · 싱글 플레이</small></button> : <button class="coming-button" disabled>준비 중</button>}</div>
            </article>)}
          </div>
          {mode === 'multi' && <p class="mode-note">함께할 게임을 준비하고 있어요. 지금은 낱말한판을 혼자 즐길 수 있습니다.</p>}
        </section>
      </section>
      <section class="zodiac-parade"><div><h2>열두 친구, 열두 가지 매력!</h2><p>나와 닮은 12간지 친구를 골라 봐요.</p></div><div class="parade-animals">{AVATARS.map(a => <button key={a.id} onClick={() => { openWardrobe(); setAvatar(a.id); }} disabled={!profile} aria-label={`${a.animal} ${a.name} 선택하기`}><Avatar id={a.id} label={false} /><span>{a.name}</span></button>)}</div></section>
      <footer class="lobby-footer"><b>한판오락실<sup>2000</sup></b><span>한 판의 재미, 다시 만나는 우리.</span></footer>
    </main>
    <dialog ref={dialog} class="retro-dialog wardrobe-dialog" onCancel={() => setWardrobe(false)} onClose={() => setWardrobe(false)}><div class="dialog-title"><strong>옷장 · 나만의 12간지 친구</strong><button aria-label="옷장 닫기" onClick={() => setWardrobe(false)}>×</button></div><div class="dialog-body">
      <div class="wardrobe-intro"><div class={`wardrobe-preview frame-${frame}`}><Avatar id={avatar} /></div><div><span class="rank-tag">모두 무료 · 기본 친구들</span><h2>{AVATARS.find(a => a.id === avatar)?.name}</h2><p>{AVATARS.find(a => a.id === avatar)?.line}</p></div></div>
      <label for="hub-nickname">내 닉네임</label><input id="hub-nickname" class="wardrobe-name" value={name} onInput={e => setName(e.currentTarget.value)} maxLength={12} />
      <h3>함께할 친구를 골라 주세요</h3><div class="avatar-grid">{AVATARS.map(a => <button key={a.id} class={avatar === a.id ? 'chosen-avatar' : ''} aria-pressed={avatar === a.id} onClick={() => setAvatar(a.id)}><Avatar id={a.id} label={false} /><b>{a.name}</b><small>{a.animal}</small></button>)}</div>
      <h3>내 친구의 액자 색</h3><div class="frame-choices">{FRAMES.map(f => <button key={f.id} class={`frame-${f.id} ${frame === f.id ? 'chosen-frame' : ''}`} aria-pressed={frame === f.id} onClick={() => setFrame(f.id)}>{f.name}</button>)}</div>
      <p class="muted">친구와 액자 색을 서버에 저장합니다. 의상·소품 장착은 후속 개발 예정입니다.</p>{message && <p role="status">{message}</p>}<button class="orange-button save-avatar" onClick={() => void save()} disabled={busy}>{busy ? '저장 중…' : '이 모습으로 놀러 가기!'}</button>
    </div></dialog>
  </div>;
}

render(<Arcade />, document.getElementById('app')!);
