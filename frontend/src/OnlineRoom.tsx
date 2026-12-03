import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, readCache, writeCache } from './api';
import type { components } from './api.generated';
import type { Profile } from './game';
import { AVATARS } from './avatars';
import { HumanAvatar } from './HumanAvatar';
import { PieceStone } from './PieceStone';
import { BoardSurface } from './BoardSurface';
import { GameIcon } from './Brand';
import { ConfirmDialog } from './ConfirmDialog';
import { playPlacement } from './AudioControls';
import { clock, turnTimer } from './onlineClock';
import type { TimedRoom } from './onlineClock';

type Room = TimedRoom;
type Poll = components['schemas']['RoomPoll'];
type Seat = components['schemas']['RoomSeat'];
type RoomAction = components['schemas']['RoomAction'];
type Skin = components['schemas']['RoomCreate']['skin'];
type Pending = { room: string; body: RoomAction };

const CODE_CHARS = /[^ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/g;
const STEPS = [1500, 3000, 5000];
const MY_TURN_POLL = 5000;   // keeps my presence fresh and notices resign/leave while I think
const AUTO_RETRIES = 3;
const HIDDEN_POLL = 5000;  // hidden tab during a live match only
const CLOSED: Record<string, string> = {
  host_left: '방장이 나가 방이 닫혔어요.', expired: '시간이 지나 방이 닫혔어요.',
  left: '방이 닫혔어요.', inactive: '오래 움직임이 없어 방이 닫혔어요.',
};

function errorText(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    if (error.status === 429 && error.retryAfter > 0) return `${error.message} (${error.retryAfter}초 뒤)`;
    if (error.status >= 500) return fallback;
    return error.message;
  }
  return fallback;
}
const colorName = (color: number | null | undefined) => color === 1 ? '흑' : color === 2 ? '백' : '';


export function OnlineRoom({ kind, profile, owner, picker, invite, initialRoom, onMatchChange }: {
  kind: 'gomoku' | 'reversi'; profile: Profile; owner: string; picker: ComponentChildren;
  /** Tells the page whether a board is on screen, so it can drop the profile strip for room. */
  onMatchChange?: (inMatch: boolean) => void;
  invite?: string | null; initialRoom?: Room | null;
}) {
  const base = `/games/${kind}/rooms`;
  const pendingKey = `hanpan:online-pending:${owner}:${kind}`;
  const [room, setRoomState] = useState<Room | null>(initialRoom ?? null);
  const [restoring, setRestoring] = useState(initialRoom === undefined);
  // Until the player picks, the host defaults to tiger and a guest (code entered) to rabbit, like the server.
  const [picked, setPicked] = useState<Skin | null>(() => readCache<Skin>('hanpan:online-skin'));
  const [joinError, setJoinError] = useState('');
  const [lowAlert, setLowAlert] = useState('');
  const lowKey = useRef('');
  const [code, setCode] = useState((invite ?? '').toUpperCase().replace(CODE_CHARS, '').slice(0, 6));
  const skin: Skin = picked ?? (code ? 'rabbit' : 'tiger');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [stuck, setStuck] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [opponentOnline, setOpponentOnline] = useState<boolean | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const signedOutRef = useRef(false);
  const [now, setNow] = useState(() => Date.now() / 1000);
  const [selectedCell, setSelectedCell] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<'resign' | 'leave' | null>(null);
  const [resultOpen, setResultOpen] = useState(false);
  const roomRef = useRef<Room | null>(initialRoom ?? null);
  const offset = useRef(initialRoom ? initialRoom.server_time - Date.now() / 1000 : 0);
  const alive = useRef(true);
  const serial = useRef(false);
  const createId = useRef<string | null>(null);
  const pollTimer = useRef<number | undefined>(undefined);
  const retryTimer = useRef<number | undefined>(undefined);
  const inflight = useRef(false);
  const step = useRef(0);
  const failures = useRef(0);
  const retries = useRef(0);
  const claimed = useRef('');
  const shownResult = useRef('');
  const heading = useRef<HTMLHeadingElement>(null);
  const resultDialog = useRef<HTMLDialogElement>(null);

  const me = room ? room.seats[room.you] : null;
  const other = room ? room.seats[1 - room.you] : null;
  const match = room?.match ?? null;
  const myColor = me?.color ?? null;
  const playing = room?.status === 'playing' && match?.status === 'playing';
  const myTurn = !!(playing && match && match.turn === myColor);
  // Presence comes from the server's opponent_online alone; turn_grace only says the deadline was extended.
  const opponentIsOnline = !!other && !other.left && (opponentOnline ?? other.online);
  const timer = room ? turnTimer(room, now + offset.current, opponentIsOnline) : null;
  const remaining = timer ? timer.remaining : null;
  const canMove = myTurn && !busy && !pending && !reconnecting && !signedOut;
  const otherOnline = opponentIsOnline;

  function setRoom(next: Room | null) { roomRef.current = next; setRoomState(next); }

  /** Never let a late response overwrite a newer revision of the same room. */
  function applyRoom(next: Room) {
    const current = roomRef.current;
    if (current && current.id === next.id && next.revision < current.revision) return;
    offset.current = next.server_time - Date.now() / 1000;
    setNow(Date.now() / 1000);
    const mine = next.seats[next.you];
    if (next.status === 'closed' || !mine || mine.left) {
      leaveLocally(next.status === 'closed' ? CLOSED[next.closed_reason ?? 'left'] ?? CLOSED.left : '방에서 나왔어요.');
      return;
    }
    if (current?.id !== next.id) setOpponentOnline(null);
    if (current?.id !== next.id || next.revision > current.revision) step.current = 0;
    setRoom(next);
  }
  function leaveLocally(text: string) {
    stopPoll(); window.clearTimeout(retryTimer.current);
    setRoom(null); setPending(null); writeCache(pendingKey, null); setStuck(false);
    setConfirm(null); setResultOpen(false); setSelectedCell(null); setReconnecting(false);
    setMessage(text);
  }

  // ---- polling: one timer, one request in flight, only while the tab is visible ----
  function stopPoll() { window.clearTimeout(pollTimer.current); pollTimer.current = undefined; }
  function interval() {
    const current = roomRef.current;
    if (current?.status === 'playing' && current.turn_deadline != null &&
      current.turn_deadline - (Date.now() / 1000 + offset.current) <= 0) return 2000;
    const mine = current?.seats[current.you];
    if (current?.status === 'playing' && current.match?.turn === mine?.color) return MY_TURN_POLL;
    return STEPS[Math.min(step.current, STEPS.length - 1)];
  }
  /** Hidden tabs stop polling, except during a live match: the server clock keeps running. */
  const pollsHidden = () => roomRef.current?.status === 'playing';
  function schedule(ms = interval()) {
    stopPoll();
    if (!alive.current || !roomRef.current || signedOutRef.current || (document.hidden && !pollsHidden())) return;
    pollTimer.current = window.setTimeout(() => void poll(), document.hidden ? Math.max(ms, HIDDEN_POLL) : ms);
  }
  async function poll(full = false) {
    const current = roomRef.current;
    if (!current || inflight.current || !alive.current || signedOutRef.current || (document.hidden && !pollsHidden())) return;
    stopPoll();
    inflight.current = true;
    let wait: number | undefined;
    try {
      const result = await api<Poll>(`${base}/${current.id}?since=${full ? -1 : current.revision}`);
      if (!alive.current || roomRef.current?.id !== current.id) return;
      failures.current = 0; setReconnecting(false);
      setOpponentOnline(result.opponent_online);
      if (result.changed && result.room) { step.current = 0; applyRoom(result.room); }
      else {
        offset.current = result.server_time - Date.now() / 1000;
        step.current = Math.min(step.current + 1, STEPS.length - 1);
      }
    } catch (error) {
      if (!alive.current || roomRef.current?.id !== current.id) return;
      if (error instanceof ApiError && error.status === 404) { leaveLocally('방을 찾을 수 없어요.'); return; }
      if (error instanceof ApiError && error.status === 401) {
        // The session was revoked (e.g. account moved to another device): stop, never retry forever.
        signedOutRef.current = true; setSignedOut(true); setReconnecting(false); setMessage(error.message);
        stopPoll(); return;
      }
      if (error instanceof ApiError && error.status === 429) wait = Math.max(error.retryAfter * 1000, 5000);
      else {
        failures.current += 1; setReconnecting(true);
        wait = Math.min(1500 * 2 ** failures.current, 15000);
      }
    } finally { inflight.current = false; }
    schedule(wait);
  }

  useEffect(() => {
    alive.current = true;
    const visible = () => {
      if (!document.hidden) { step.current = 0; void poll(); }
      else schedule();
    };
    document.addEventListener('visibilitychange', visible);
    if (initialRoom === undefined) void restore();
    else resumePending(initialRoom);
    return () => {
      alive.current = false; stopPoll(); window.clearTimeout(retryTimer.current);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
  useEffect(() => { schedule(); }, [room?.id, room?.status, myTurn]);

  async function restore() {
    try {
      const current = await api<Room | null>(`${base}/current`);
      if (!alive.current) return;
      if (current) { applyRoom(current); resumePending(current); }
    } catch (error) { if (alive.current) setMessage(errorText(error, '방 정보를 불러오지 못했어요.')); }
    finally { if (alive.current) setRestoring(false); }
  }
  function resumePending(current: Room | null) {
    const saved = readCache<Pending>(pendingKey);
    if (saved && current && saved.room === current.id) void act(saved.body, true);
    else writeCache(pendingKey, null);
  }

  // ---- countdown (display only; the server clock decides) and the single timeout claim ----
  useEffect(() => {
    if (room?.status !== 'playing') return;
    const id = window.setInterval(() => setNow(Date.now() / 1000), 500);
    return () => window.clearInterval(id);
  }, [room?.status]);
  useEffect(() => {
    if (!playing || myTurn || !match || remaining === null || remaining > 0 || pending) return;
    // A 409 refetch may bring a later deadline (disconnect grace); that deadline gets its own single claim.
    const key = `${match.id}:${match.revision}:${room?.turn_deadline}`;
    if (claimed.current === key) return;
    claimed.current = key;
    void act({ request_id: crypto.randomUUID(), revision: match.revision, action: 'claim' });
  }, [remaining, playing, myTurn, match?.revision, room?.turn_deadline, !!pending]);
  useEffect(() => {
    if (remaining === 0 && playing) schedule(2000);
  }, [remaining === 0, playing]);

  // ---- selection safety and result dialog ----
  useEffect(() => {
    if (selectedCell !== null && (!match || match.board[selectedCell] !== 0 || !myTurn)) setSelectedCell(null);
  }, [match?.revision, myTurn]);
  useEffect(() => {
    if (room?.status === 'finished' && match && shownResult.current !== match.id) {
      shownResult.current = match.id; setResultOpen(true);
    }
    if (room?.status === 'playing') { setResultOpen(false); setConfirm(null); }
  }, [room?.status, match?.id]);
  useEffect(() => {
    const dialog = resultDialog.current;
    if (resultOpen && dialog && !dialog.open) dialog.showModal();
    if (!resultOpen && dialog?.open) dialog.close();
  }, [resultOpen]);
  useEffect(() => { if (room) heading.current?.focus({ preventScroll: true }); }, [room?.id, room?.status === 'waiting']);

  const inMatch = room?.status === 'playing' || room?.status === 'finished';
  useEffect(() => { onMatchChange?.(inMatch); }, [inMatch]);
  useEffect(() => () => onMatchChange?.(false), []);
  // One assertive announcement when my clock reaches 10 seconds, never every second.
  useEffect(() => {
    if (!timer?.low || !match) return;
    const key = `${match.id}:${match.revision}:${room?.turn_deadline}`;
    if (lowKey.current === key) return;
    lowKey.current = key; setLowAlert('10초 남았어요');
  }, [timer?.low]);
  useEffect(() => { if (!timer?.low) setLowAlert(''); }, [timer?.low]);

  // ---- requests ----
  async function act(body: RoomAction, replay = false) {
    const current = roomRef.current;
    if (!current || serial.current) return;
    serial.current = true; setBusy(true); setSelectedCell(null); setStuck(false);
    if (!replay) { setMessage(''); retries.current = 0; }
    const operation = { room: current.id, body };
    setPending(operation); writeCache(pendingKey, operation);
    let retry = false;
    try {
      const next = await api<Room>(`${base}/${current.id}/actions`, 'POST', body);
      if (!alive.current) return;
      if (body.action === 'move' && !replay) playPlacement();
      setPending(null); writeCache(pendingKey, null); setConfirm(null); setMessage('');
      applyRoom(next);
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        setPending(null); writeCache(pendingKey, null);
        if (error.status === 404) { leaveLocally('방을 찾을 수 없어요.'); return; }
        if (body.action !== 'claim') setMessage(errorText(error, '요청을 처리하지 못했어요.'));
        step.current = 0;
        serial.current = false;
        void poll(true);
      } else if (retries.current < AUTO_RETRIES) {
        retries.current += 1; retry = true;
        setMessage('연결을 확인하는 중이에요…');
      } else {
        setStuck(true);
        setMessage('응답을 확인하지 못했어요. 같은 요청을 다시 확인해 주세요.');
      }
    } finally { serial.current = false; if (alive.current) setBusy(false); }
    if (retry) {
      window.clearTimeout(retryTimer.current);
      retryTimer.current = window.setTimeout(() => void act(body, true), 1000 * 2 ** retries.current);
    }
  }
  async function request(run: () => Promise<Room>, fallback: string, report: (text: string) => void = setMessage) {
    if (serial.current) return;
    serial.current = true; setBusy(true); setMessage(''); setJoinError('');
    try {
      const next = await run();
      if (alive.current) applyRoom(next);
      return true;
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof ApiError && error.status === 404 && roomRef.current) leaveLocally('방을 찾을 수 없어요.');
      else report(errorText(error, fallback));
      if (error instanceof ApiError && error.status === 409 && roomRef.current) { serial.current = false; void poll(true); }
    } finally { serial.current = false; if (alive.current) setBusy(false); }
  }
  function pickSkin(next: Skin) { setPicked(next); writeCache('hanpan:online-skin', next); }
  function create() {
    createId.current ??= crypto.randomUUID();
    const body = { request_id: createId.current, skin };
    void request(async () => {
      try { const made = await api<Room>(base, 'POST', body); createId.current = null; return made; }
      catch (error) {
        if (error instanceof ApiError && error.status < 500) createId.current = null;
        throw error;
      }
    }, '방을 만들지 못했어요. 다시 눌러 주세요.');
  }
  function join(event?: Event) {
    event?.preventDefault();
    if (code.length !== 6) { setJoinError('초대 코드 6자리를 입력해 주세요.'); return; }
    void request(() => api<Room>(`${base}/join`, 'POST', { code, skin }), '참가하지 못했어요. 다시 눌러 주세요.', setJoinError);
  }
  function ready() {
    const current = roomRef.current; if (!current || !me) return;
    void request(() => api<Room>(`${base}/${current.id}/ready`, 'POST', { ready: !me.ready }), '준비 상태를 바꾸지 못했어요.');
  }
  function rematch() {
    const current = roomRef.current; if (!current) return;
    void request(() => api<Room>(`${base}/${current.id}/rematch`, 'POST', {}), '재대결을 요청하지 못했어요.');
  }
  async function leave() {
    const current = roomRef.current; if (!current || serial.current) return;
    const wasPlaying = current.status === 'playing';
    serial.current = true; setBusy(true); setMessage('');
    try {
      await api<Room>(`${base}/${current.id}/leave`, 'POST', {});
      if (alive.current) leaveLocally(wasPlaying ? '기권하고 방에서 나왔어요.' : '방에서 나왔어요.');
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof ApiError && error.status === 404) leaveLocally('방에서 나왔어요.');
      else setMessage(errorText(error, '나가지 못했어요. 다시 눌러 주세요.'));
    } finally { serial.current = false; if (alive.current) setBusy(false); }
  }
  function move(cell: number) {
    if (!match || !canMove || !match.legal_moves.includes(cell) || serial.current) return;
    void act({ request_id: crypto.randomUUID(), revision: match.revision, action: 'move', cell });
  }
  async function copy(text: string, done: string) {
    try { await navigator.clipboard.writeText(text); setMessage(done); }
    catch { setMessage('복사하지 못했어요. 코드를 직접 알려 주세요.'); }
  }

  const status = message && !signedOut && <p class="status-message" role="status">{message}</p>;
  const signedOutBox = signedOut && <section class="board-pending" role="alert">
    <p>{message}</p><button class="chrome-button" onClick={() => window.location.reload()}>새로고침</button></section>;
  const retryBox = pending && stuck && !busy && <section class="board-pending" role="status">
    <p>응답을 확인하지 못했어요.</p>
    <button class="chrome-button" onClick={() => void act(pending.body, true)}>같은 요청 다시 확인</button></section>;

  if (restoring) return <section class="online-lobby" aria-busy="true"><p role="status">방 정보를 확인하고 있어요…</p></section>;

  if (!room) return <section class="match-setup online-lobby">
    {picker}
    {status}
    <fieldset><legend>내 말</legend><div class="piece-options">{AVATARS.map(animal =>
      <button key={animal.id} aria-pressed={skin === animal.id} aria-label={`내 말 ${animal.animal} ${animal.name}`}
        onClick={() => pickSkin(animal.id)}><PieceStone skin={animal.id} color={1} /><span>{animal.animal}</span></button>)}</div></fieldset>
    <div class="online-entry">
      <div class="online-create"><button class="orange-button" disabled={busy} onClick={create}>방 만들기</button></div>
      <form class="online-join" onSubmit={join}>
        <label for={`room-code-${kind}`}>초대 코드</label>
        <div><input id={`room-code-${kind}`} class="room-code-input" value={code} maxLength={6} autoComplete="off" autoCapitalize="characters"
          spellcheck={false} inputMode="text" disabled={busy} aria-invalid={!!joinError}
          aria-describedby={joinError ? `room-code-error-${kind}` : undefined}
          onInput={event => { setJoinError(''); setCode(event.currentTarget.value.toUpperCase().replace(CODE_CHARS, '').slice(0, 6)); }} />
          <button type="submit" class="chrome-button" disabled={busy || code.length !== 6}>코드로 참가</button></div>
        {joinError && <p class="field-error" id={`room-code-error-${kind}`} role="alert">{joinError}</p>}
      </form>
    </div>
  </section>;

  const link = `${location.origin}/?game=${kind}&room=${room.code}`;
  const seatCard = (seat: Seat | null, index: number) => <li key={index} class={`room-seat ${seat ? '' : 'is-empty'} ${seat?.ready ? 'is-ready' : ''}`}>
    {seat ? <>
      <HumanAvatar look={seat.look} label={false} />
      <div><b>{seat.nickname}{index === room.you && <small> (나)</small>}</b>
        <span class="seat-tags"><PieceStone skin={seat.skin} color={seat.color ?? (index === 0 ? 1 : 2)} label />
          <span class={`seat-chip ${seat.ready ? 'chip-ready' : ''}`}>{seat.ready ? '준비' : '대기'}</span>
          <span class={`seat-chip ${(index === room.you || (index !== room.you && otherOnline)) ? 'chip-online' : 'chip-offline'}`}>
            {index === room.you || otherOnline ? '접속 중' : '연결 끊김'}</span></span></div>
    </> : <span class="seat-empty">빈 자리</span>}
  </li>;

  if (room.status === 'waiting') return <section class="online-waiting" aria-labelledby={`room-title-${kind}`}>
    <h2 id={`room-title-${kind}`} ref={heading} tabIndex={-1}>대기실</h2>
    {status}
    {signedOutBox}
    {reconnecting && <p class="online-reconnect" role="status">다시 연결하는 중…</p>}
    <div class="room-code-box"><span>초대 코드</span><strong data-room-code={room.code}>{room.code}</strong>
      <div class="room-code-actions"><button class="chrome-button" onClick={() => void copy(room.code, '코드를 복사했어요.')}>코드 복사</button>
        <button class="chrome-button" onClick={() => void copy(link, '링크를 복사했어요.')}>링크 복사</button></div></div>
    <ul class="room-seats" aria-label="참가자">{room.seats.map(seatCard)}</ul>
    <div class="setup-actions"><button class="orange-button" aria-pressed={!!me?.ready} disabled={busy || !other} onClick={ready}>준비</button>
      <button class="chrome-button" disabled={busy} onClick={() => void leave()}>나가기</button></div>
  </section>;

  if (!match) return null;
  const winner = match.players.find(p => p.color === match.winner);
  const loser = match.players.find(p => p.color !== match.winner);
  const count = (color: number) => match.board.filter(v => v === color).length;
  const reason = match.winner === 0 ? '무승부' : {
    line: '다섯 줄 완성', count: `흑 ${count(1)} : ${count(2)} 백`, resign: `${loser?.name} 기권`,
    timeout: `${loser?.name} 시간 초과`, draw: '무승부',
  }[match.reason ?? 'line'];
  // Result dialog body: only the reason, from my point of view (the title already says who won).
  const won = match.winner === myColor;
  const myReason = kind === 'reversi' && (match.reason === 'count' || match.winner === 0) ? `흑 ${count(1)} : ${count(2)} 백`
    : match.reason === 'timeout' ? won ? '상대 시간 초과' : '시간 초과'
    : match.reason === 'resign' ? won ? '상대 기권' : '기권'
    : match.reason === 'line' ? '다섯 줄 완성' : '';
  const finished = room.status === 'finished';
  const otherLeft = !!other?.left;
  const rematchNote = otherLeft ? '상대가 나갔어요.' : me?.rematch ? '상대 응답 대기' : other?.rematch ? '상대가 재대결을 원해요.' : '';
  const banner = playing
    ? myTurn ? `내 차례 · ${colorName(myColor)}` : `상대 차례 · ${colorName(match.turn)} · ${other?.nickname ?? ''}`
    : match.winner === 0 ? kind === 'reversi' ? `무승부 · 흑 ${count(1)} : ${count(2)} 백` : '무승부'
    : `${colorName(match.winner)} · ${winner?.name} 승리 · ${reason}`;
  // Othello auto-pass, same wording as same-device play (last few events, like BoardGame).
  const passes = match.history.slice(-3).filter(event => event.kind === 'pass');

  return <section class="match-layout online-match">
    <div class="board-area">
      {status}
      {signedOutBox}
      {retryBox}
      <div class="versus-line" aria-hidden="true">{[me, other].map((seat, i) => seat && <span key={i}
        class={`vs-player ${playing && match.turn === seat.color ? 'is-turn' : ''}`}>
        <PieceStone skin={seat.skin} color={seat.color ?? 1} />
        <span class="vs-name">{colorName(seat.color)} · {i === 0 ? '나' : seat.nickname}</span>
        {i === 1 && <span class={`presence ${otherOnline ? 'chip-online' : 'chip-offline'}`}>{seat.left ? '나감' : otherOnline ? '접속 중' : '연결 끊김'}</span>}
      </span>)}</div>
      <div class="turn-banner" role="status" aria-live="polite" data-my-turn={myTurn}>{banner}</div>
      <span class="sr-only" aria-live="assertive">{lowAlert}</span>
      {kind === 'reversi' && <div class="pass-notes" aria-live="polite">{passes.map((event, i) =>
        <p class="pass-note" key={`${match.moves}-${i}`}>{event.player === 1 ? '흑' : '백'}은 둘 곳이 없어 차례를 넘겼어요.</p>)}</div>}
      {playing && timer && <p class={`turn-timer ${timer.low ? 'is-low' : ''}`} role="timer" aria-label={`${timer.label} ${timer.remaining}초`}>
        {timer.label} <b>{clock(timer.remaining)}</b></p>}
      {reconnecting && <p class="online-reconnect" role="status">다시 연결하는 중…</p>}
      <BoardSurface state={match} kind={kind} canMove={canMove} busy={busy || !!pending}
        onMove={move} selectedCell={selectedCell} onSelect={setSelectedCell} showLegal={myTurn} />
    </div>
    <aside class="match-sidebar">
      <h2 ref={heading} tabIndex={-1}>온라인 대전</h2>
      <p class="my-color">나는 <b>{colorName(myColor)}</b></p>
      {[me, other].map((seat, i) => seat && <div key={i} class={`board-player ${playing && match.turn === seat.color ? 'is-turn' : ''}`}>
        <PieceStone skin={seat.skin} color={seat.color ?? 1} label />
        <div><b>{colorName(seat.color)} · {seat.nickname}{i === 0 && <small> (나)</small>}</b>
          {kind === 'reversi' && <p>{count(seat.color ?? 0)}개</p>}
          {i === 1 && <p class={`presence ${otherOnline ? 'chip-online' : 'chip-offline'}`}>{seat.left ? '나감' : otherOnline ? '접속 중' : '연결 끊김'}</p>}</div></div>)}
      {finished && <button class="chrome-button" onClick={() => setResultOpen(true)}>결과 보기</button>}
      {finished && !otherLeft && <button class="orange-button" disabled={busy || !!me?.rematch} onClick={rematch}>재대결</button>}
      {finished && rematchNote && <p class="rematch-note" role="status">{rematchNote}</p>}
      {playing && <button class="chrome-button" disabled={busy || !!pending} onClick={() => setConfirm('resign')}>기권하기</button>}
      <button class={finished && otherLeft ? 'orange-button' : 'chrome-button'} disabled={busy} onClick={() => playing ? setConfirm('leave') : void leave()}>나가기</button>
    </aside>
    <ConfirmDialog open={!!confirm && playing} title={confirm === 'leave' ? '나가면 기권으로 처리돼요.' : '기권할까요?'}
      confirm={confirm === 'leave' ? '나가기 확정' : '기권 확정'} busy={busy || !!pending} onCancel={() => setConfirm(null)}
      onConfirm={() => confirm === 'resign'
        ? void act({ request_id: crypto.randomUUID(), revision: match.revision, action: 'resign' }) : void leave()} />
    <dialog ref={resultDialog} class="retro-dialog match-result-dialog" aria-label="대국 결과" onCancel={() => setResultOpen(false)} onClose={() => setResultOpen(false)}>
      <div class="dialog-title"><strong>대국 결과</strong><button aria-label="결과 닫기" onClick={() => setResultOpen(false)}>×</button></div>
      <div class="dialog-body board-result">{won && <GameIcon kind="trophy" className="result-trophy" />}
        <h2>{match.winner === 0 ? '무승부' : won ? '승리!' : '패배'}</h2>
        {myReason && <p class="result-detail">{myReason}</p>}
        {!otherLeft && <button class="orange-button" disabled={busy || !!me?.rematch} onClick={rematch}>재대결</button>}
        {rematchNote && <p class="rematch-note" role="status">{rematchNote}</p>}
        <button class={otherLeft ? 'orange-button' : 'chrome-button'} disabled={busy} onClick={() => void leave()}>나가기</button>
      </div>
    </dialog>
  </section>;
}
