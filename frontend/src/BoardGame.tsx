import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, readCache, writeCache } from './api';
import type { components } from './api.generated';
import type { Profile } from './game';
import { AVATARS } from './avatars';
import { HumanAvatar } from './HumanAvatar';
import { PieceStone } from './PieceStone';
import { AudioControls, playPlacement } from './AudioControls';
import { AdSlot } from './AdSlot';

type State = components['schemas']['BoardState'];
type Create = components['schemas']['BoardCreate'];
type Action = components['schemas']['BoardAction'];
type Pending = { path: string; body: Create | Action };
export type GameProps = { onBack: () => void; onProfileChange: (p: Profile) => void };

export default function BoardGame({ kind, onBack, onProfileChange }: GameProps & { kind: 'gomoku' | 'reversi' }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [state, setState] = useState<State | null>(null);
  const [mode, setMode] = useState<'ai' | 'local'>('ai');
  const [human, setHuman] = useState<1 | 2>(1);
  const [black, setBlack] = useState<Create['black_skin']>('tiger');
  const [white, setWhite] = useState<Create['white_skin']>('rabbit');
  const [setup, setSetup] = useState(true);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [help, setHelp] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const serial = useRef(false);
  const owner = useRef('');
  const board = useRef<HTMLDivElement>(null);
  const requestKey = () => `hanpan:board-pending:${owner.current}:${kind}`;
  const title = kind === 'gomoku' ? '오목한판' : '오델로한판';
  const base = `/games/${kind}`;
  const legal = new Set(state?.legal_moves ?? []);
  const winner = state?.players.find(p => p.color === state.winner);
  const recent = state?.history.slice(-3).filter(e => e.kind === 'pass') ?? [];

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const who = await api<Profile>('/devices', 'POST', {});
        if (!live) return;
        owner.current = who.device_id; setProfile(who); onProfileChange(who);
        const uncertain = readCache<Pending>(requestKey());
        setPending(uncertain);
        const previousMode = readCache<'ai' | 'local'>(`hanpan:board-mode:${kind}`) === 'local' ? 'local' : 'ai';
        setMode(previousMode);
        const previous = await api<State | null>(`${base}/current?mode=${previousMode}`);
        if (live && previous) { setState(previous); setSetup(false); }
      } catch { if (live) setMessage('대국을 불러오지 못했어요. 로비로 돌아가 다시 연결해 주세요.'); }
      finally { if (live) setBusy(false); }
    })();
    return () => { live = false; };
  }, [kind]);

  async function send(operation: Pending, replay = false) {
    if (serial.current) return;
    serial.current = true; setBusy(true); setMessage('');
    setPending(operation); writeCache(requestKey(), operation);
    try {
      const next = await api<State>(operation.path, 'POST', operation.body);
      // Human + computer moves arrive in one atomic response. One cue per accepted turn
      // avoids stacking simultaneous clicks; retrying an uncertain response stays silent.
      if ('action' in operation.body && operation.body.action === 'move' && !replay) playPlacement();
      setState(next); setSetup(false); setConfirmResign(false);
      setPending(null); writeCache(requestKey(), null);
      writeCache(`hanpan:board-mode:${kind}`, next.mode);
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        setPending(null); writeCache(requestKey(), null);
        if (state && error.status === 409) {
          try { setState(await api<State>(`${base}/matches/${state.id}`)); } catch { /* retry by reentering */ }
        }
      }
      setMessage(error instanceof Error ? error.message : '연결이 끊겼어요. 같은 요청을 다시 확인해 주세요.');
    } finally { serial.current = false; setBusy(false); }
  }
  function start() {
    if (!profile || pending) return;
    void send({ path: `${base}/matches`, body: { request_id: crypto.randomUUID(), mode,
      human_color: human, black_skin: black, white_skin: white } });
  }
  function action(kind: 'move' | 'resign', cell?: number) {
    if (!state || pending || busy || state.status !== 'playing' ||
      (state.mode === 'ai' && state.turn !== state.human_color) ||
      (kind === 'move' && !legal.has(cell ?? -1))) return;
    void send({ path: `${base}/matches/${state.id}/actions`, body: { request_id: crypto.randomUUID(),
      revision: state.revision, player: state.turn, action: kind, cell } });
  }
  async function switchMode(next: 'ai' | 'local') {
    if (busy || pending || next === mode) return;
    setMode(next); setBusy(true); setMessage('');
    try {
      setState(await api<State | null>(`${base}/current?mode=${next}`));
    } catch { setMessage('이전 대국을 불러오지 못했어요.'); }
    finally { setBusy(false); }
  }
  function keyboard(event: KeyboardEvent, cell: number) {
    if (!state) return;
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -state.size, ArrowDown: state.size }[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(state.board.length - 1, cell + delta));
    board.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  }

  return <main class={`board-page board-page-${kind}`}>
    <header class="board-header"><button class="chrome-button" onClick={onBack}>← 게임 로비</button><h1>{title}</h1>
      <AudioControls scene="board" /><button class="chrome-button" onClick={() => setHelp(!help)} aria-expanded={help}>게임 방법</button></header>
    <div class="board-intro"><HumanAvatar look={profile ?? undefined} /><div><b>{profile?.nickname ?? '연결 중'}님의 한판</b>
      <p>{kind === 'gomoku' ? '마음을 읽고, 다섯 알을 이어 보세요.' : '한 수마다 뒤집히는 판, 마지막까지 함께.'}</p></div></div>
    {help && <section class="board-help"><h2>게임 방법</h2>{kind === 'gomoku'
      ? <p>15×15 바둑판에서 흑부터 번갈아 놓습니다. 가로·세로·대각선으로 5개 이상 이어지면 승리합니다. 쌍삼과 쌍사는 둘 수 있지만 그것만으로 승리하지 않습니다.</p>
      : <p>흑부터 번갈아 놓습니다. 상대 돌을 내 돌 사이에 끼우면 모든 방향에서 뒤집습니다. 점으로 표시된 곳에 둘 수 있습니다. 둘 곳이 없으면 자동으로 차례를 넘기고, 양쪽 모두 둘 수 없을 때 돌이 많은 쪽이 이깁니다.</p>}
      <p>컴퓨터 대국 또는 한 기기에서 2인이 플레이합니다. 방향키로 칸 이동, Enter로 착수할 수 있습니다.</p></section>}
    {message && <p class="status-message" role="status">{message}</p>}
    {pending && <section class="board-pending" role="status"><p>응답이 확인되지 않은 요청이 있어요. 중복 착수 없이 결과를 다시 확인할 수 있습니다.</p>
      <button class="chrome-button" disabled={busy} onClick={() => void send(pending, true)}>같은 요청 다시 확인</button></section>}
    {setup ? <section class="match-setup"><h2>{state ? '새 한판 준비' : '우리의 말을 골라요'}</h2><p>아바타는 그대로, 이번 대국의 말만 바꿔요.</p>
      <fieldset><legend>대국 방식</legend><div class="setup-buttons"><button disabled={busy || !!pending} aria-pressed={mode === 'ai'} onClick={() => void switchMode('ai')}>컴퓨터와 혼자</button>
        <button disabled={busy || !!pending} aria-pressed={mode === 'local'} onClick={() => void switchMode('local')}>한 기기에서 둘이</button></div></fieldset>
      {mode === 'ai' && <fieldset><legend>내 돌</legend><div class="setup-buttons"><button aria-pressed={human === 1} onClick={() => setHuman(1)}>흑 · 먼저 두기</button><button aria-pressed={human === 2} onClick={() => setHuman(2)}>백 · 나중에 두기</button></div></fieldset>}
      <div class="piece-pickers">{([1, 2] as const).map(color => <fieldset key={color}><legend>{color === 1 ? '흑돌 얼굴' : '백돌 얼굴'}</legend><div class="piece-options">{AVATARS.map(animal =>
        <button key={animal.id} aria-pressed={(color === 1 ? black : white) === animal.id} aria-label={`${color === 1 ? '흑' : '백'}돌 ${animal.animal} ${animal.name}`}
          onClick={() => color === 1 ? setBlack(animal.id) : setWhite(animal.id)}><PieceStone skin={animal.id} color={color} /><span>{animal.animal}</span></button>)}</div></fieldset>)}</div>
      <div class="setup-actions"><button class="orange-button" disabled={busy || !profile || !!pending} onClick={start}>{busy ? '연결 중…' : '이 말로 시작!'}</button>
        {state && <button class="chrome-button" disabled={busy} onClick={() => setSetup(false)}>이전 대국 보기</button>}</div>
      {state?.status === 'playing' && <p class="mode-note">시작하면 이 방식의 이전 대국은 종료되고 새 대국이 열립니다.</p>}
    </section> : state && <section class="match-layout">
      <div class="board-area"><div class="turn-banner" role="status" aria-live="polite">{state.status === 'playing'
        ? `${state.turn === 1 ? '흑' : '백'} · ${state.players.find(p => p.color === state.turn)?.name} 차례${busy ? ' · 확인 중…' : ''}`
        : state.status === 'abandoned' ? '종료된 이전 대국' : state.winner === 0 ? '비겼어요! 멋진 한판이었어요.' : `${state.winner === 1 ? '흑' : '백'} · ${winner?.name} 승리!`}</div>
        <div class={`game-board ${kind}-board`} role="grid" aria-label={`${title} ${state.size} 곱하기 ${state.size} 게임판`} ref={board}
          style={{ gridTemplateColumns: `repeat(${state.size}, minmax(0,1fr))` }} aria-busy={busy}>
          {state.board.map((value, cell) => <button key={cell} role="gridcell" class={`board-cell ${state.last_move === cell ? 'last-move' : ''} ${state.winning_cells.includes(cell) ? 'winning-cell' : ''}`}
            aria-label={`${Math.floor(cell / state.size) + 1}행 ${cell % state.size + 1}열 ${value ? value === 1 ? '흑돌' : '백돌' : '빈 칸'}${legal.has(cell) ? ' 착수 가능' : ''}`}
            aria-disabled={busy || !!pending || !legal.has(cell) || state.status !== 'playing'}
            onKeyDown={event => keyboard(event, cell)} onClick={() => action('move', cell)}>
            {value ? <PieceStone skin={state.players.find(p => p.color === value)?.skin ?? 'tiger'} color={value} />
              : kind === 'reversi' && legal.has(cell) ? <span class="legal-dot" /> : null}
            {state.last_move === cell && <span class="last-mark" aria-hidden="true" />}
          </button>)}
        </div><p class="board-caption">{kind === 'gomoku' ? '5개 이상 연결하면 승리 · 쌍삼·쌍사 착수 허용' : '작은 점은 둘 수 있는 곳 · 둘 곳이 없으면 자동 패스'}</p>
      </div><aside class="match-sidebar"><h2>{state.mode === 'ai' ? '컴퓨터 대국' : '한 기기 2인 대국'}</h2>
        {state.players.map(player => <div class={`board-player ${state.status === 'playing' && state.turn === player.color ? 'is-turn' : ''}`} key={player.color}>
          <PieceStone skin={player.skin} color={player.color} label /><div><b>{player.color === 1 ? '흑' : '백'} · {player.name}</b><p>{kind === 'reversi' ? `${state.board.filter(v => v === player.color).length}개` : player.color === 1 ? '먼저 두는 돌' : '나중에 두는 돌'}</p></div></div>)}
        <p>{state.moves}수 진행 · 자동 저장</p>
        {recent.map((event, i) => <p class="pass-note" key={i}>{event.player === 1 ? '흑' : '백'}은 둘 곳이 없어 차례를 넘겼어요.</p>)}
        {state.status === 'finished' && <div class="board-result" role="status"><h3>{state.winner === 0 ? '무승부' : `${winner?.name} 승리`}</h3><p>{state.reason === 'resign' ? '기권으로 대국을 마쳤어요.' : state.reason === 'line' ? '다섯 알을 이었어요!' : '양쪽 모두 둘 곳이 없어 돌 수로 결정했어요.'}</p></div>}
        {state.status === 'finished' && <AdSlot placement="board-result" />}
        <button class="orange-button" disabled={busy || !!pending} onClick={() => setSetup(true)}>새 한판 준비</button>
        {state.status === 'playing' && <button class="chrome-button" disabled={busy || !!pending} onClick={() => setConfirmResign(!confirmResign)}>기권하기</button>}
        {confirmResign && <div class="resign-confirm"><p>지금 차례인 {state.turn === 1 ? '흑' : '백'}이 기권할까요?</p><button class="chrome-button" disabled={busy} onClick={() => action('resign')}>기권 확정</button><button class="chrome-button" onClick={() => setConfirmResign(false)}>계속 두기</button></div>}
      </aside>
    </section>}
  </main>;
}
