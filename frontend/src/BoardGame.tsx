import { GameRules } from './GameRules';
import { Brand, GameIcon } from './Brand';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, readCache, writeCache } from './api';
import type { components } from './api.generated';
import type { Profile } from './game';
import { AVATARS } from './avatars';
import { HumanAvatar } from './HumanAvatar';
import { PieceStone } from './PieceStone';
import { AudioControls, playPlacement } from './AudioControls';
import { AdSlot } from './AdSlot';
import { BoardSurface } from './BoardSurface';
import { OnlineRoom } from './OnlineRoom';
import { ConfirmDialog } from './ConfirmDialog';
import './mobile-game-input.css';
import './board-online.css';

type State = components['schemas']['BoardState'];
type Room = components['schemas']['RoomView'];
type Create = components['schemas']['BoardCreate'];
const NAME = /^[가-힣a-zA-Z0-9]{2,12}$/;
type Action = components['schemas']['BoardAction'];
type Pending = { path: string; body: Create | Action };
type Mode = 'ai' | 'local' | 'online';
export type GameProps = { onBack: () => void; onProfileChange: (p: Profile) => void; invite?: string | null };

const MODES: { id: Mode; text: string }[] = [
  { id: 'ai', text: '컴퓨터와 하기' }, { id: 'local', text: '같은 기기에서 둘이' }, { id: 'online', text: '온라인 대전' },
];

export default function BoardGame({ kind, onBack, onProfileChange, invite }: GameProps & { kind: 'gomoku' | 'reversi' }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [state, setState] = useState<State | null>(null);
  const [mode, setMode] = useState<Mode>('ai');
  const [black, setBlack] = useState<Create['black_skin']>('tiger');
  const [white, setWhite] = useState<Create['white_skin']>('rabbit');
  const [blackName, setBlackName] = useState('');
  const [whiteName, setWhiteName] = useState('친구');
  const [setup, setSetup] = useState(true);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [confirmResign, setConfirmResign] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [resultOpen, setResultOpen] = useState(false);
  const [selectedCell, setSelectedCell] = useState<number | null>(null);
  const [nameErrors, setNameErrors] = useState<{ 1?: boolean; 2?: boolean }>({});
  const [onlineMatch, setOnlineMatch] = useState(false);
  const nameInputs = useRef<Record<number, HTMLInputElement | null>>({});
  const [restoredRoom, setRestoredRoom] = useState<Room | null | undefined>(undefined);
  const resultDialog = useRef<HTMLDialogElement>(null);
  const serial = useRef(false);
  const owner = useRef('');
  const requestKey = () => `hanpan:board-pending:${owner.current}:${kind}`;
  const title = kind === 'gomoku' ? '오목' : '오델로';
  const base = `/games/${kind}`;
  const legal = new Set(state?.legal_moves ?? []);
  const canMove = !busy && !pending && state?.status === 'playing' &&
    (state.mode !== 'ai' || state.turn === state.human_color);
  const winner = state?.players.find(p => p.color === state.winner);
  const recent = state?.history.slice(-3).filter(e => e.kind === 'pass') ?? [];
  const online = mode === 'online';

  useEffect(() => { if (state?.status === 'finished' && !setup && !online) setResultOpen(true); }, [state?.id, state?.status, setup]);
  // Same-device names carry over to the next game (also after a refresh restores the last local game).
  useEffect(() => {
    if (state?.mode !== 'local') return;
    const name = (color: 1 | 2) => state.players.find(p => p.color === color)?.name;
    setBlackName(name(1) ?? ''); setWhiteName(name(2) ?? '친구');
  }, [state?.id]);
  useEffect(() => {
    const dialog = resultDialog.current;
    if (resultOpen && dialog && !dialog.open) dialog.showModal();
    if (!resultOpen && dialog?.open) dialog.close();
  }, [resultOpen]);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const who = await api<Profile>('/devices', 'POST', {});
        if (!live) return;
        owner.current = who.device_id; setProfile(who); onProfileChange(who);
        setBlackName(who.nickname);
        // An online room in progress (refresh, app switch) wins over the last offline mode.
        const room = await api<Room | null>(`${base}/rooms/current`).catch(() => undefined);
        if (!live) return;
        if (room || invite) { setRestoredRoom(room ?? undefined); setMode('online'); return; }
        const uncertain = readCache<Pending>(requestKey());
        setPending(uncertain);
        const cached = readCache<Mode>(`hanpan:board-mode:${kind}`);
        const previousMode: Mode = cached === 'local' || cached === 'online' ? cached : 'ai';
        setMode(previousMode);
        if (previousMode === 'online') return;
        const previous = await api<State | null>(`${base}/current?mode=${previousMode}`);
        if (live && previous) { setState(previous); setSetup(previous.status !== 'playing' && !uncertain); }
      } catch { if (live) setMessage('대국을 불러오지 못했어요. 로비로 돌아가 다시 연결해 주세요.'); }
      finally { if (live) setBusy(false); }
    })();
    return () => { live = false; };
  }, [kind]);

  async function send(operation: Pending, replay = false) {
    if (serial.current) return;
    serial.current = true; setBusy(true); setMessage(''); setSelectedCell(null);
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
    if (!profile || pending || online) return;
    // Same-device names only; the server rejects names in computer games. It has the final say on words.
    const names = mode === 'local' ? { black_name: blackName.normalize('NFC').trim(), white_name: whiteName.normalize('NFC').trim() } : {};
    if (mode === 'local') {
      const errors = { 1: !NAME.test(names.black_name!), 2: !NAME.test(names.white_name!) };
      setNameErrors(errors);
      const first = errors[1] ? 1 : errors[2] ? 2 : 0;
      if (first) { nameInputs.current[first]?.focus(); return; }
    }
    void send({ path: `${base}/matches`, body: { request_id: crypto.randomUUID(), mode,
      human_color: 1, black_skin: black, white_skin: white, ...names } });
  }
  function action(kind: 'move' | 'resign', cell?: number) {
    if (!state || pending || busy || state.status !== 'playing' ||
      (state.mode === 'ai' && state.turn !== state.human_color) ||
      (kind === 'move' && !legal.has(cell ?? -1))) return;
    void send({ path: `${base}/matches/${state.id}/actions`, body: { request_id: crypto.randomUUID(),
      revision: state.revision, player: state.turn, action: kind, cell } });
  }
  async function switchMode(next: Mode) {
    if (busy || pending || next === mode) return;
    setMode(next); setMessage('');
    if (next === 'online') { setRestoredRoom(undefined); writeCache(`hanpan:board-mode:${kind}`, 'online'); return; }
    setBusy(true);
    try {
      setState(await api<State | null>(`${base}/current?mode=${next}`));
    } catch { setMessage('이전 대국을 불러오지 못했어요.'); }
    finally { setBusy(false); }
  }

  const picker = <fieldset class="mode-picker"><legend>대국 방식</legend><div class="setup-buttons">{MODES.map(m =>
    <button key={m.id} disabled={busy || !!pending} aria-pressed={mode === m.id} onClick={() => void switchMode(m.id)}>{m.text}</button>)}</div></fieldset>;
  const nameField = (color: 1 | 2) => <div class="local-name"><label for={`local-name-${kind}-${color}`}>{color === 1 ? '흑 이름' : '백 이름'}</label>
    <input id={`local-name-${kind}-${color}`} ref={node => { nameInputs.current[color] = node; }}
      value={color === 1 ? blackName : whiteName} maxLength={12} disabled={busy}
      aria-invalid={!!nameErrors[color]} aria-describedby={nameErrors[color] ? `local-name-error-${kind}-${color}` : undefined}
      onInput={event => {
        setNameErrors(errors => ({ ...errors, [color]: false }));
        if (color === 1) setBlackName(event.currentTarget.value); else setWhiteName(event.currentTarget.value);
      }} />
    {nameErrors[color] && <p class="field-error" id={`local-name-error-${kind}-${color}`}>한글·영문·숫자 2~12자</p>}</div>;

  return <main class={`board-page board-page-${kind}`}>
    <header class="board-header"><button class="chrome-button" onClick={onBack}>← 게임 로비</button><Brand compact /><h1><GameIcon kind={kind} />{title}</h1>
      <AudioControls scene="board" /><GameRules kind={kind} /></header>
    {!(online ? onlineMatch : !setup && state) && <div class="board-intro">{profile && <HumanAvatar look={profile} />}<b>{profile?.nickname ?? '연결 중'}</b></div>}
    {message && !online && <p class="status-message" role="status">{message}</p>}
    {online && profile && !busy ? <OnlineRoom kind={kind} profile={profile} owner={owner.current} picker={picker}
      invite={invite} initialRoom={restoredRoom} onMatchChange={setOnlineMatch} /> : <>
    {pending && !busy && <section class="board-pending" role="status"><p>응답을 확인하지 못했어요. 결과를 다시 확인해 주세요.</p>
      <button class="chrome-button" disabled={busy} onClick={() => void send(pending, true)}>같은 요청 다시 확인</button></section>}
    {setup ? <section class="match-setup"><h2>{state ? '새 한판 준비' : '우리의 말을 골라요'}</h2>
      {picker}
      <div class="piece-pickers">{([1, 2] as const).map(color => <fieldset key={color}><legend>{color === 1 ? '흑돌 얼굴' : '백돌 얼굴'}</legend>
        {mode === 'local' && nameField(color)}
        <div class="piece-options">{AVATARS.map(animal =>
        <button key={animal.id} aria-pressed={(color === 1 ? black : white) === animal.id} aria-label={`${color === 1 ? '흑' : '백'}돌 ${animal.animal} ${animal.name}`}
          onClick={() => color === 1 ? setBlack(animal.id) : setWhite(animal.id)}><PieceStone skin={animal.id} color={color} /><span>{animal.animal}</span></button>)}</div></fieldset>)}</div>
      <div class="setup-actions"><button class="orange-button" disabled={busy || !profile || !!pending} onClick={start}>{busy ? '연결 중…' : '게임 시작'}</button>
        {state && <button class="chrome-button" disabled={busy} onClick={() => setSetup(false)}>이전 대국 보기</button>}</div>
      {state?.status === 'playing' && <p class="mode-note">시작하면 이 방식의 이전 대국은 종료되고 새 대국이 열립니다.</p>}
    </section> : state && <section class="match-layout">
      <div class="board-area"><div class="turn-banner" role="status" aria-live="polite">{state.status === 'playing'
        ? `${state.turn === 1 ? '흑' : '백'} · ${state.players.find(p => p.color === state.turn)?.name} 차례`
        : state.status === 'abandoned' ? '종료된 이전 대국' : state.winner === 0 ? '비겼어요! 멋진 한판이었어요.' : `${state.winner === 1 ? '흑' : '백'} · ${winner?.name} 승리!`}</div>
        <BoardSurface state={state} kind={kind} canMove={canMove} busy={busy} onMove={cell => action('move', cell)}
          selectedCell={selectedCell} onSelect={setSelectedCell} />
      </div><aside class="match-sidebar"><h2>{state.mode === 'ai' ? '컴퓨터와 하기' : '같은 기기에서 둘이'}</h2>
        {state.players.map(player => <div class={`board-player ${state.status === 'playing' && state.turn === player.color ? 'is-turn' : ''}`} key={player.color}>
          <PieceStone skin={player.skin} color={player.color} label /><div><b>{player.color === 1 ? '흑' : '백'} · {player.name}</b>{kind === 'reversi' && <p>{state.board.filter(v => v === player.color).length}개</p>}</div></div>)}
        {recent.map((event, i) => <p class="pass-note" key={i}>{event.player === 1 ? '흑' : '백'}은 둘 곳이 없어 차례를 넘겼어요.</p>)}
        {state.status === 'finished' && <button class="chrome-button" onClick={() => setResultOpen(true)}>결과 보기</button>}
        {state.status === 'finished' && <AdSlot placement="board-result" />}
        <button class="orange-button" disabled={busy || !!pending} onClick={() => { setSelectedCell(null); setSetup(true); }}>새 한판 준비</button>
        {state.status === 'playing' && <button class="chrome-button" disabled={busy || !!pending} onClick={() => setConfirmResign(true)}>기권하기</button>}
      </aside>
      <ConfirmDialog open={confirmResign && state.status === 'playing'} title={`지금 차례인 ${state.turn === 1 ? '흑' : '백'}이 기권할까요?`}
        confirm="기권 확정" busy={busy || !!pending} onCancel={() => setConfirmResign(false)} onConfirm={() => action('resign')} />
    </section>}</>}
    {!online && <dialog ref={resultDialog} class="retro-dialog match-result-dialog" aria-label="대국 결과" onCancel={() => setResultOpen(false)} onClose={() => setResultOpen(false)}>
      <div class="dialog-title"><strong>대국 결과</strong><button aria-label="결과 닫기" onClick={() => setResultOpen(false)}>×</button></div>
      <div class="dialog-body board-result"><GameIcon kind="trophy" className="result-trophy" /><h2>{state?.winner === 0 ? '무승부' : `${winner?.name ?? ''} 승리`}</h2>
        {kind === 'reversi' && <p>흑 {state?.board.filter(v => v === 1).length} : {state?.board.filter(v => v === 2).length} 백</p>}
        <button class="orange-button" onClick={() => { setResultOpen(false); setSetup(true); }}>다시 하기</button>
        <button class="chrome-button" onClick={onBack}>게임 로비</button>
      </div>
    </dialog>}
  </main>;
}
