import { GameRules } from './GameRules';
import { Brand, GameIcon } from './Brand';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { api, ApiError, readCache, writeCache } from './api';
import { cells, wordsAtCell, shareText, stableGuess, koreanInput, timeText } from './game';
import type { Action, Profile, Progress, Puzzle, Word } from './game';
import type { components } from './api.generated';
import { HumanAvatar, HumanCustomizer } from './HumanAvatar';
import type { HumanLook } from './HumanAvatar';
import { AdSlot } from './AdSlot';
import './mobile-game-input.css';

type Modal = 'settings' | 'privacy' | 'complete' | 'timeout' | null;
type Cache = { puzzle: Puzzle; profile: Profile; progress: Progress };

export default function CrosswordGame({ onBack, onProfileChange, attempt, initialProfile, onStages, onNext }: {
  onBack: () => void; onProfileChange: (p: Profile) => void;
  attempt: components['schemas']['StageAttempt']; initialProfile: Profile;
  onStages: () => void; onNext: (stage: number, retry?: boolean) => void;
}) {
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [selected, setSelected] = useState('');
  const [cursor, setCursor] = useState(-1);
  const [input, setInput] = useState('');
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [retryAt, setRetryAt] = useState(0);
  const [message, setMessage] = useState('');
  const [modal, setModal] = useState<Modal>(null);
  const [direction, setDirection] = useState<'across' | 'down'>('across');
  const [sound, setSound] = useState(false);
  const [effect, setEffect] = useState('');
  const [nickname, setNickname] = useState('');
  const [code, setCode] = useState('');
  const [issuedCode, setIssuedCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [shareFallback, setShareFallback] = useState('');
  const [popup, setPopup] = useState<{ cell: number; choosing: boolean } | null>(null);
  const [boardBox, setBoardBox] = useState({ frameWidth: 350, left: 7, top: 7,
    width: 336, height: 336, columnGap: 2, rowGap: 2 });
  const boardRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const effectTimer = useRef<number | undefined>(undefined);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const composing = useRef(false);
  const booting = useRef(false);
  const retryUntil = useRef(0);
  const serial = useRef(false);
  const savingDraft = useRef(false);
  const queuedSubmit = useRef<{ id: string; guess: string } | null>(null);
  const current = useRef<Progress | null>(null);
  const dateRef = useRef(attempt.id);
  const profileRef = useRef<Profile | null>(null);
  const inputRefValue = useRef('');
  const selectedRef = useRef('');
  const drafts = useRef<Record<string, string>>({});
  const syncAt = useRef(performance.now());
  const audioRef = useRef<AudioContext | null>(null);
  const word = puzzle?.words.find(w => w.id === selected);
  const pendingKey = () => `natmal:pending:crossword:${profileRef.current?.device_id}:${dateRef.current}`;
  const draftKey = () => `natmal:drafts:crossword:${profileRef.current?.device_id}:${dateRef.current}`;
  const cacheKey = `natmal:stage-cache:${attempt.id}`;
  const progressPath = () => `/games/crossword/attempts/${dateRef.current}`;

  function soundEffect(success: boolean) {
    if (!sound) return;
    try {
      const audio = audioRef.current ??= new AudioContext();
      void audio.resume();
      (success ? [523.25, 659.25, 783.99] : [145]).forEach((frequency, i) => {
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = 'square'; oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.025, audio.currentTime + i * 0.075);
        gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + i * 0.075 + 0.11);
        oscillator.connect(gain); gain.connect(audio.destination);
        oscillator.start(audio.currentTime + i * 0.075);
        oscillator.stop(audio.currentTime + i * 0.075 + 0.12);
      });
    } catch { /* Audio is optional. */ }
  }

  function accept(next: Progress, puz = puzzle, who = profileRef.current) {
    current.current = next; syncAt.current = performance.now(); setProgress(next); setTick(0);
    if (puz && who) writeCache(cacheKey, { puzzle: puz, profile: who, progress: next });
  }

  function selectWord(w: Word, cell?: number, next = current.current, openPopup = false) {
    selectedRef.current = w.id; setSelected(w.id); setDirection(w.direction);
    const pts = cells(w);
    setCursor(cell ?? pts.find(c => !next?.revealed[String(c)]) ?? pts[0]);
    const guess = koreanInput(drafts.current[w.id] ?? next?.drafts[w.id] ?? '');
    inputRefValue.current = guess; setInput(guess);
    composing.current = false;
    if (openPopup) setPopup({ cell: cell ?? pts[0], choosing: false });
  }

  async function boot(initial = false) {
    if (booting.current || serial.current || Date.now() < retryUntil.current || composing.current) return;
    booting.current = true;
    setMessage(''); setBusy(true);
    try {
      const who = profileRef.current ?? initialProfile;
      profileRef.current = who; setProfile(who); setNickname(who.nickname);
      const fresh = initial ? attempt : await api<components['schemas']['StageAttempt']>(progressPath());
      const puz = fresh.puzzle, state = fresh.progress;
      const previousCache = readCache<Cache>(cacheKey);
      const localDrafts = Object.fromEntries(Object.entries(readCache<Record<string, string>>(draftKey()) ?? {}).map(([id, guess]) => [id, koreanInput(guess)]));
      setPuzzle(puz); accept(state, puz, who);
      drafts.current = previousCache?.profile.device_id === who.device_id &&
        previousCache.progress.revision === state.revision ? localDrafts : {};
      const active = puz.words.find(w => w.id === selectedRef.current && !state.solved.includes(w.id));
      if (!active) {
        setPopup(null);
        selectWord(puz.words.find(w => !state.solved.includes(w.id)) ?? puz.words[0], undefined, state);
      } else if (previousCache?.progress.revision !== state.revision && !localDrafts[active.id]) {
        const guess = koreanInput(state.drafts[active.id] ?? '');
        inputRefValue.current = guess;
        setInput(guess);
      } else if (localDrafts[active.id] !== undefined) {
        drafts.current[active.id] = localDrafts[active.id];
      }
      setOffline(false);
      if (state.completed) setModal('complete');
      if (state.timed_out) setModal('timeout');
      // A lost response can be replayed exactly, with its original idempotency key and revision.
      const pending = readCache<Action>(pendingKey());
      if (pending) {
        serial.current = false;
        await mutate(pending.action, pending.guess ?? '', pending.word_id, pending.cell ?? undefined, pending, puz);
      }
    } catch (error) {
      const cache = readCache<Cache>(cacheKey);
      if (cache && !(error instanceof ApiError)) {
        setPuzzle(cache.puzzle); setProfile(cache.profile); profileRef.current = cache.profile;
        accept(cache.progress, cache.puzzle, cache.profile);
        drafts.current = readCache<Record<string, string>>(draftKey()) ?? {};
        selectWord(cache.puzzle.words[0], undefined, cache.progress);
      }
      setOffline(true);
      setMessage(error instanceof ApiError ? error.message : '연결이 잠시 끊겼어요. 입력은 이 브라우저에 보관됩니다.');
    } finally {
      booting.current = false;
      if (!serial.current) setBusy(false);
    }
  }

  useEffect(() => {
    void boot(true);
    return () => { queuedSubmit.current = null; window.clearTimeout(effectTimer.current); };
  }, []);
  useEffect(() => { if (profile) onProfileChange(profile); }, [profile]);
  useEffect(() => {
    const frame = boardRef.current;
    const grid = gridRef.current;
    if (!frame || !grid) return;
    const measure = () => {
      const frameRect = frame.getBoundingClientRect();
      const gridRect = grid.getBoundingClientRect();
      const styles = getComputedStyle(grid);
      setBoardBox({ frameWidth: frame.clientWidth, left: gridRect.left - frameRect.left - frame.clientLeft,
        top: gridRect.top - frameRect.top - frame.clientTop, width: gridRect.width, height: gridRect.height,
        columnGap: parseFloat(styles.columnGap) || 0, rowGap: parseFloat(styles.rowGap) || 0 });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(grid);
    measure();
    return () => observer.disconnect();
  }, [!!puzzle, !!progress]);
  useEffect(() => {
    if (popup) {
      const handle = requestAnimationFrame(() => {
        if (popup.choosing) popupRef.current?.querySelector<HTMLButtonElement>('.crossing-choices button')?.focus({ preventScroll: true });
        else if (!progress?.completed) inputRef.current?.focus({ preventScroll: true });
        popupRef.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      });
      return () => cancelAnimationFrame(handle);
    }
  }, [popup?.cell, popup?.choosing, selected]);
  useEffect(() => {
    const panel = popupRef.current;
    const viewport = window.visualViewport;
    if (!panel || !viewport) return;
    function fit() {
      if (!panel || !viewport) return;
      const keyboard = viewport.scale === 1 && window.innerHeight - viewport.height > 100;
      panel.toggleAttribute('data-keyboard', keyboard);
      if (!keyboard) return;
      const width = Math.min(348, viewport.width - 16);
      panel.style.setProperty('--keyboard-panel-left', `${viewport.offsetLeft + (viewport.width - width) / 2}px`);
      panel.style.setProperty('--keyboard-panel-top', `${viewport.offsetTop + viewport.height - 8}px`);
      panel.style.setProperty('--keyboard-panel-width', `${width}px`);
      panel.style.setProperty('--keyboard-panel-height', `${viewport.height - 16}px`);
    }
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
    };
  }, [popup?.cell, popup?.choosing]);
  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setTimeout(() => setRetryAt(0), Math.max(0, retryAt - Date.now()));
    return () => clearTimeout(timer);
  }, [retryAt]);
  useEffect(() => {
    const id = window.setInterval(() => setTick(Math.floor((performance.now() - syncAt.current) / 1000)), 250);
    const online = () => { if (!serial.current) void boot(); };
    const visible = () => { if (document.visibilityState === 'visible') online(); };
    window.addEventListener('online', online);
    document.addEventListener('visibilitychange', visible);
    return () => { clearInterval(id); window.removeEventListener('online', online); document.removeEventListener('visibilitychange', visible); };
  }, []);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (modal && dialog && !dialog.open) dialog.showModal();
    if (!modal && dialog?.open) dialog.close();
    setCopied(false); setShareFallback('');
  }, [modal]);

  async function mutate(kind: Action['action'], guess: string, id = selectedRef.current,
                        cell?: number, retry?: Action, puz = puzzle) {
    if (serial.current || !current.current || !puz) return;
    const existing = readCache<Action>(pendingKey());
    if (existing && !retry) { setMessage('아직 저장되지 않은 요청이 있어요. 재연결을 눌러 주세요.'); return; }
    const body: Action = retry ?? { action: kind, guess, word_id: id,
      cell, revision: current.current.revision, request_id: crypto.randomUUID() };
    savingDraft.current = kind === 'draft';
    serial.current = true; setBusy(true);
    writeCache(pendingKey(), body);
    let draftSaved = false;
    try {
      const next = await api<Progress>(progressPath(), 'PUT', body);
      writeCache(pendingKey(), null); accept(next, puz); setOffline(false);
      draftSaved = kind === 'draft' && !next.completed && !next.timed_out;
      if (kind !== 'draft') {
        setMessage('');
        if (next.last_correct !== null) {
          soundEffect(next.last_correct);
          setEffect(next.last_correct ? (next.combo >= 3 ? 'combo' : 'correct') : 'wrong');
          window.clearTimeout(effectTimer.current);
          effectTimer.current = window.setTimeout(() => setEffect(''), 850);
        }
        if (next.last_correct) {
          delete drafts.current[id]; writeCache(draftKey(), drafts.current);
          if (selectedRef.current === id) {
            setPopup(null);
            const nextWord = puz.words.find(w => !next.solved.includes(w.id));
            if (nextWord) selectWord(nextWord, undefined, next);
            else { inputRefValue.current = ''; setInput(''); }
          }
        } else if (kind === 'submit' && next.last_correct === false) {
          setMessage('오답이에요.');
          delete drafts.current[id]; writeCache(draftKey(), drafts.current);
          if (selectedRef.current === id) {
            inputRefValue.current = ''; setInput('');
            inputRef.current?.focus({ preventScroll: true });
          }
        }
        if (next.completed) {
          setModal('complete');
        }
        if (next.timed_out) { setPopup(null); setModal('timeout'); }
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        retryUntil.current = Date.now() + (error.retryAfter || 1) * 1000;
        setRetryAt(retryUntil.current);
        setOffline(true);
        setMessage(error.message);
      } else if (error instanceof ApiError && error.status < 500) {
        writeCache(pendingKey(), null); setMessage(error.message);
        if (error.status === 409) {
          try {
            const fresh = (await api<components['schemas']['StageAttempt']>(progressPath())).progress;
            accept(fresh, puz);
            drafts.current = {}; writeCache(draftKey(), null);
            const active = puz.words.find(w => w.id === selectedRef.current);
            if (active) selectWord(active, undefined, fresh);
          } catch {
            setOffline(true); setMessage('변경된 기록을 불러오지 못했어요. 재연결해 주세요.');
          }
        }
        if (error.status === 401) setOffline(true);
      } else {
        setOffline(true); setMessage('저장 확인을 기다리고 있어요. 재연결하면 같은 요청을 안전하게 확인합니다.');
      }
    } finally {
      const queued = queuedSubmit.current;
      queuedSubmit.current = null;
      savingDraft.current = false;
      serial.current = false;
      if (draftSaved && queued) void mutate('submit', queued.guess, queued.id, undefined, undefined, puz);
      else setBusy(false);
    }
  }

  useEffect(() => {
    if (!word || !progress || offline || busy || progress.completed || progress.timed_out || progress.solved.includes(word.id)) return;
    const value = stableGuess(input, word.length);
    if (composing.current || value === null || value === (progress.drafts[word.id] ?? '')) return;
    const id = window.setTimeout(() => {
      if (!composing.current) void mutate('draft', value, word.id);
    }, 900);
    return () => clearTimeout(id);
  }, [input, selected, busy, offline, progress?.revision]);

  function updateInput(value: string, persist = true) {
    if (persist) value = koreanInput(value);
    inputRefValue.current = value; setInput(value);
    if (word && persist) {
      drafts.current[word.id] = value;
      writeCache(draftKey(), drafts.current);
    }
  }

  function inputChanged(element: HTMLInputElement, composingNow = false) {
    const value = composingNow ? element.value : koreanInput(element.value);
    if (value !== element.value) {
      const caret = element.selectionStart;
      const nextCaret = caret === null ? value.length : koreanInput(element.value.slice(0, caret)).length;
      element.value = value;
      element.setSelectionRange(nextCaret, nextCaret);
    }
    updateInput(value, !composingNow);
  }

  function submit(event: JSX.TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!word || ended || (booting.current && !savingDraft.current) || composing.current || offline || queuedSubmit.current || (serial.current && !savingDraft.current)) return;
    const guess = stableGuess(inputRefValue.current, word.length);
    if (!guess || guess.length !== word.length) {
      setMessage(`${word.length}음절을 모두 입력해 주세요.`); inputRef.current?.focus(); return;
    }
    if (savingDraft.current) queuedSubmit.current = { id: word.id, guess };
    else void mutate('submit', guess, word.id);
  }

  function clickCell(cell: number) {
    if (!puzzle || ended) return;
    const candidates = wordsAtCell(puzzle.words, cell);
    const unsolved = candidates.filter(candidate => !current.current?.solved.includes(candidate.id));
    setCursor(cell);
    if (unsolved.length === 1) selectWord(unsolved[0], cell, current.current, true);
    else if (candidates.length > 1) setPopup({ cell, choosing: true });
    else if (candidates[0]) selectWord(candidates[0], cell, current.current, true);
  }

  async function settingsAction(operation: 'nickname' | 'issue' | 'redeem') {
    if (serial.current) return;
    if (readCache<Action>(pendingKey())) { setMessage('먼저 재연결하여 진행을 저장해 주세요.'); return; }
    serial.current = true; setBusy(true); setMessage('');
    try {
      if (operation === 'issue') {
        const result = await api<components['schemas']['LinkCode']>('/link-codes', 'POST', {});
        setIssuedCode(result.code);
      } else {
        const next = operation === 'nickname'
          ? await api<Profile>('/me', 'PATCH', { nickname })
          : await api<Profile>('/link-codes/redeem', 'POST', { code: code.replaceAll('-', '').replaceAll(' ', '').toUpperCase() });
        setProfile(next); profileRef.current = next; setNickname(next.nickname);
        if (operation === 'redeem') {
          writeCache(cacheKey, null); setIssuedCode(''); setCode('');
          setModal(null); onStages();
        } else setMessage('닉네임을 저장했어요!');
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : '잠시 후 다시 시도해 주세요.'); }
    finally { serial.current = false; setBusy(false); }
  }

  async function share() {
    if (!puzzle || !progress) return;
    const text = shareText(puzzle.date, progress);
    try { await navigator.clipboard.writeText(text); setCopied(true); }
    catch { setShareFallback(text); }
  }

  async function customize(patch: Partial<HumanLook> & { frame?: string }) {
    if (serial.current) return;
    serial.current = true; setBusy(true);
    try {
      const who = await api<Profile>('/me', 'PATCH', patch);
      profileRef.current = who; setProfile(who);
      if (current.current) accept(current.current, puzzle, who);
      onProfileChange(who);
      setMessage('머리와 옷을 바꿨어요. 진행 기록은 그대로예요!');
    } catch (error) { setMessage(error instanceof Error ? error.message : '저장하지 못했어요.'); }
    finally { serial.current = false; setBusy(false); }
  }

  const elapsed = progress ? Math.min(300, progress.elapsed_seconds + (!progress.completed && !progress.timed_out ? tick : 0)) : 0;
  const remaining = Math.max(0, 300-elapsed);
  const ended = !!progress && (progress.completed || progress.timed_out || remaining === 0);
  useEffect(() => {
    if (!progress || progress.completed || progress.timed_out || remaining > 0 || busy) return;
    setPopup(null); setModal('timeout');
    void api<components['schemas']['StageAttempt']>(progressPath()).then(row => accept(row.progress)).catch(() => setOffline(true));
  }, [remaining, progress?.completed, progress?.timed_out, busy]);
  const popupWidth = Math.min(348, boardBox.frameWidth - 8);
  const cellWidth = (boardBox.width - boardBox.columnGap * 8) / 9;
  const cellHeight = (boardBox.height - boardBox.rowGap * 8) / 9;
  const anchorX = popup ? boardBox.left + (popup.cell % 9) * (cellWidth + boardBox.columnGap) + cellWidth / 2 : 0;
  const anchorTop = popup ? boardBox.top + Math.floor(popup.cell / 9) * (cellHeight + boardBox.rowGap) : 0;
  const anchorBottom = anchorTop + cellHeight;
  const popupLeft = Math.max(4, Math.min(anchorX - popupWidth / 2, boardBox.frameWidth - popupWidth - 4));
  const open = new Set(puzzle?.words.flatMap(cells));
  const selectedCells = word ? cells(word) : [];
  const completedCells = new Set(puzzle?.words.filter(w => progress?.solved.includes(w.id)).flatMap(cells));
  const numbers = new Map(puzzle?.words.map(w => [w.row * 9 + w.col, w.number]));
  const letters: Record<string, string> = { ...progress?.revealed };
  if (puzzle && progress) {
    puzzle.words.forEach(w => cells(w).forEach((cell, i) => {
      const char = (drafts.current[w.id] ?? progress.drafts[w.id] ?? '').normalize('NFC')[i];
      if (char && !letters[String(cell)]) letters[String(cell)] = char;
    }));
    if (word) selectedCells.forEach((cell, i) => {
      if (!progress.revealed[String(cell)]) letters[String(cell)] = input.normalize('NFC')[i] ?? '';
    });
  }

  return <>
    <main class={`arcade human-theme-${profile?.outfit ?? 'basic'}`} data-attempt={attempt.id} data-stage={attempt.stage}>
      <header class="masthead">
        <div class="brand"><Brand compact /><h1>낱말 퍼즐</h1></div>
        <div class="header-side"><div class="top-actions"><button onClick={onBack}>게임 로비</button><button onClick={() => setSound(!sound)} aria-pressed={sound}>♪ 소리 {sound ? 'ON' : 'OFF'}</button><button onClick={() => setModal('settings')}>⚙ 내 정보</button><GameRules kind="crossword" /></div></div>
      </header>
      <nav class="game-tabs" aria-label="스테이지"><span class="active-tab">스테이지 {attempt.stage}</span><span>{attempt.difficulty}</span><button onClick={onStages}>스테이지 선택</button></nav>
      <section class="game-window" aria-label="낱말 퍼즐">
        <div class="dashboard">
          <div class="player-card"><div class="avatar-small">{profile && <HumanAvatar look={profile} />}</div><div><strong>{profile?.nickname ?? '연결 중…'}<small>님</small></strong></div></div>
          <div class="lcd"><span>TIME</span><strong>{timeText(remaining)}</strong></div>
          <div class="lcd score-lcd"><span>SCORE</span><strong>{String(progress?.score ?? 0).padStart(6, '0')}</strong></div>
          <div class="combo-meter"><span>COMBO</span><strong>×{progress?.combo ?? 1}</strong><div class="combo-bars">{[1, 2, 3, 4, 5].map(n => <i class={(progress?.combo ?? 1) >= n ? 'lit' : ''} key={n} />)}</div></div>
        </div>
        {(message || offline) && <div class={`status-message ${offline ? 'offline' : ''}`} role="status">{message || '오프라인 · 입력은 기기에 임시 저장됩니다.'}{offline && <button disabled={busy || !!retryAt} onClick={() => void boot()}>재연결</button>}</div>}
        {!puzzle || !progress ? <div class="loading"><div class="loading-bar" /><p>{message ? '연결을 확인해 주세요.' : '낱말을 불러오는 중…'}</p><button onClick={() => void boot()} disabled={busy}>다시 연결</button></div> : <>
          <div class="play-layout">
            <section class="board-panel">
              <div ref={boardRef} class={`board-frame ${effect === 'correct' || effect === 'combo' ? 'board-success' : ''}`}>
                {(effect === 'correct' || effect === 'combo') && <span class={`flash-feedback ${effect === 'combo' ? 'combo' : ''}`} aria-hidden="true" />}
                <div ref={gridRef} class="crossword" role="group" aria-label="9행 9열 낱말판">
                  {Array.from({ length: 81 }, (_, cell) => open.has(cell) ? <button key={cell}
                    class={`cell ${selectedCells.includes(cell) ? 'selected' : ''} ${cursor === cell ? 'cursor' : ''} ${completedCells.has(cell) ? 'solved' : ''} ${progress.revealed[String(cell)] && !completedCells.has(cell) ? 'hinted-cell' : ''}`}
                    aria-label={`${Math.floor(cell / 9) + 1}행 ${cell % 9 + 1}열${numbers.has(cell) ? `, ${numbers.get(cell)}번` : ''}${letters[String(cell)] ? `, ${letters[String(cell)]}` : ', 빈칸'}`}
                    id={`cell-${cell}`} aria-pressed={cursor === cell} onClick={() => clickCell(cell)} onKeyDown={e => {
                      const delta: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 };
                      if (delta[e.key]) {
                        e.preventDefault(); let next = cell + delta[e.key];
                        while (next >= 0 && next < 81 && !open.has(next)) next += delta[e.key];
                        if (next >= 0 && next < 81) {
                          setCursor(next);
                          document.getElementById(`cell-${next}`)?.focus();
                        }
                      }
                    }}>
                    {numbers.has(cell) && <small>{numbers.get(cell)}</small>}<span>{letters[String(cell)] ?? ''}</span>
                  </button> : <div key={cell} class="blocked" aria-hidden="true"><i /></div>)}
                </div>
                {popup && <div ref={popupRef} class={`answer-popover ${Math.floor(popup.cell / 9) >= 5 ? 'popover-above' : ''}`} role="dialog" aria-label="낱말 풀이 팝업" style={{ left: `${popupLeft}px`, '--pointer-x': `${Math.max(0, anchorX - popupLeft - 7)}px`, '--anchor-top': `${anchorTop}px`, '--anchor-bottom': `${anchorBottom}px` }} onKeyDown={e => { if (e.key === 'Escape') { setPopup(null); document.getElementById(`cell-${popup.cell}`)?.focus(); e.stopPropagation(); } }}>
                  <div class="popover-heading"><b>{popup.choosing ? '어느 낱말을 풀까요?' : `${word?.number}번 ${word?.direction === 'across' ? '가로' : '세로'}`}</b><button type="button" aria-label="문제 팝업 닫기" onClick={() => { setPopup(null); document.getElementById(`cell-${popup.cell}`)?.focus(); }}>×</button></div>
                  {popup.choosing ? <><p>두 낱말이 만나는 칸이에요.</p><div class="crossing-choices">{wordsAtCell(puzzle.words, popup.cell).map(w => <button key={w.id} onClick={() => selectWord(w, popup.cell, current.current, true)}><b>{w.number}번 {w.direction === 'across' ? '가로' : '세로'}</b>{progress.solved.includes(w.id) && <span>정답 ✓</span>}</button>)}</div></> : <form class={`answer-box ${effect === 'wrong' ? 'shake' : ''}`} onSubmit={submit}>
                    {(word && (progress.initials[word.id] || progress.solved.includes(word.id))) && <label for="answer">{progress.initials[word.id] && <em>초성 {progress.initials[word.id]}</em>}{progress.solved.includes(word.id) && <strong>정답 ✓</strong>}</label>}
                    <p class="active-clue">{word?.clue}</p>
                    <div class="answer-controls"><input id="answer" ref={inputRef} value={word && progress.solved.includes(word.id) ? cells(word).map(c => progress.revealed[String(c)] ?? '').join('') : input} lang="ko" autoComplete="off" enterKeyHint="send" spellcheck={false} maxLength={(word?.length ?? 6) * 3}
                      placeholder="정답을 입력하세요" aria-label="선택한 낱말의 정답" disabled={ended || progress.completed || !!(word && progress.solved.includes(word.id))}
                      onInput={e => inputChanged(e.currentTarget, e.isComposing || composing.current)} onCompositionStart={() => { composing.current = true; }}
                      onCompositionEnd={e => { composing.current = false; inputChanged(e.currentTarget); }}
                      onKeyDown={e => { if (e.key === 'Enter' && (e.isComposing || composing.current || e.keyCode === 229 || e.repeat)) e.preventDefault(); }} />
                      <button type="submit" class="orange-button" disabled={ended || (busy && !savingDraft.current) || offline || progress.completed || !!(word && progress.solved.includes(word.id))}>정답!</button></div>
                  </form>}
                </div>}
                {effect === 'combo' && <div class="combo-pop" aria-hidden="true">COMBO <b>×{Math.max(2, progress.combo - 1)}</b><small>좋아, 이 기세야!</small></div>}
              </div>

            </section>
            <aside class="clue-panel">
              <div class="panel-heading"><h2>문제</h2></div>
              <div class="direction-tabs" role="tablist" aria-label="문제 방향"><button role="tab" aria-selected={direction === 'across'} class={direction === 'across' ? 'on' : ''} onClick={() => setDirection('across')}>가로</button><button role="tab" aria-selected={direction === 'down'} class={direction === 'down' ? 'on' : ''} onClick={() => setDirection('down')}>세로</button></div>
              <div class="clue-list" role="tabpanel" aria-label={direction === 'across' ? '가로' : '세로'}>
                {puzzle.words.filter(w => w.direction === direction).map(w => <button key={w.id} class={`clue ${selected === w.id ? 'active-clue-row' : ''} ${progress.solved.includes(w.id) ? 'done-clue' : ''}`} onClick={() => selectWord(w, undefined, current.current, true)} aria-pressed={selected === w.id}><b>{progress.solved.includes(w.id) ? '✓ ' : ''}{w.number}</b><span>{w.clue}{(progress.initials[w.id] || progress.solved.includes(w.id)) && <small>{[progress.initials[w.id] ? `초성 ${progress.initials[w.id]}` : '', progress.solved.includes(w.id) ? '정답 ✓' : ''].filter(Boolean).join(' · ')}</small>}</span></button>)}
              </div>
            </aside>
          </div>
          <section class="item-tray" aria-label="힌트 아이템"><div class="item-title"><b>도움이<br />필요할 땐?</b></div>
            {(['initial', 'letter', 'word'] as const).map((kind, i) => <button class="item-button" key={kind}
              disabled={ended || busy || offline || !!popup?.choosing || progress.completed || progress.items[kind] === 0 || !word || progress.solved.includes(word.id) || (kind === 'initial' && !!progress.initials[word.id]) || (kind === 'letter' && !!progress.revealed[String(cursor)])}
              onClick={() => void mutate(kind, '', selected, kind === 'letter' ? cursor : undefined)}><span class={`item-icon icon-${kind}`} aria-hidden="true">{['ㄱ', '가', '★'][i]}</span><span><b>{['초성 보기', '글자 열기', '단어 열기'][i]}</b><small>콤보 초기화 · 점수 50%</small></span><em>×{progress.items[kind]}</em></button>)}
          </section>
        </>}
      </section>
      <AdSlot placement="crossword-footer" />
      <footer><b>PLAYPOP</b><div><button onClick={() => setModal('privacy')}>개인정보 안내</button></div></footer>
    </main>
    <dialog ref={dialogRef} class="retro-dialog" onCancel={() => setModal(null)} onClose={() => setModal(null)}>
      <div class="dialog-title"><strong>{modal === 'settings' ? '내 정보 · 이어하기' : modal === 'complete' ? '스테이지 클리어' : modal === 'timeout' ? '시간 종료' : '개인정보 안내'}</strong><button aria-label="창 닫기" onClick={() => setModal(null)}>×</button></div>
      <div class="dialog-body">
        {modal === 'settings' && profile && <section class="ingame-wardrobe"><h2>내 아바타 꾸미기</h2><p class="muted">머리와 옷을 고르면 바로 저장돼요.</p><HumanCustomizer value={profile} disabled={busy} onChange={look => void customize(look)} /><hr /></section>}
        {modal === 'settings' && <><h2>{profile?.nickname}</h2><p>브라우저 데이터를 지우면 계정을 잃을 수 있어요. 다른 기기로 옮기기 전에 이어하기 코드를 발급해 두세요.</p><label for="nickname">닉네임 · 한글·영문·숫자 2~12자</label><div class="settings-row"><input id="nickname" value={nickname} onInput={e => setNickname(e.currentTarget.value)} maxLength={12} /><button disabled={busy} onClick={() => void settingsAction('nickname')}>변경</button></div><hr /><h3>이 기기의 기록 옮기기</h3><p>24시간 안에 한 번 쓸 수 있습니다. 새 코드를 만들면 이전 코드는 만료돼요. 다른 사람이 계정을 가져갈 수 있으니 비밀로 보관해 주세요.</p><button disabled={busy} onClick={() => void settingsAction('issue')}>이어하기 코드 만들기</button>{issuedCode && <output class="issued-code" aria-live="polite">{issuedCode.match(/.{1,4}/g)?.join('-')}</output>}<hr /><h3>다른 기기에서 이어하기</h3><p>기존 계정으로 전환하며 원래 기기의 연결은 해제됩니다. 현재 기기의 기록은 합쳐지지 않고 별도 보관됩니다. 먼저 현재 기기의 코드를 받아 두세요.</p><label for="link-code">12자리 이어하기 코드</label><div class="settings-row"><input id="link-code" value={code} onInput={e => setCode(e.currentTarget.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX" maxLength={14} autoComplete="off" /><button disabled={busy || code.replaceAll('-', '').replaceAll(' ', '').length !== 12} onClick={() => void settingsAction('redeem')}>계정 전환</button></div></>}
        {modal === 'complete' && progress && puzzle && <div class="completion">
          <h2>스테이지 {attempt.stage} 클리어!</h2>
          <GameIcon kind="trophy" className="result-trophy" /><div class="win-stars" aria-label={`별 ${progress.stars}개`}>{'★'.repeat(progress.stars)}<span>{'☆'.repeat(3-progress.stars)}</span></div>
          <div class="results"><div>기록<strong>{timeText(progress.elapsed_seconds)}</strong></div><div>점수<strong>{progress.score.toLocaleString()}<small>점</small></strong></div><div>힌트<strong>{progress.hints_used}<small>회</small></strong></div></div>
          <div class="completion-actions">{attempt.stage < attempt.total_stages && <button class="orange-button" onClick={() => onNext(attempt.stage+1)}>다음 스테이지</button>}
          <button class="chrome-button" onClick={onStages}>스테이지 선택</button>
          <button class="chrome-button" onClick={() => void share()}>{copied ? '복사 완료!' : '결과 공유'}</button></div>
          {shareFallback && <><label for="share-text">결과 복사</label><textarea id="share-text" readOnly value={shareFallback} /></>}
        </div>}
        {modal === 'timeout' && <div class="completion"><h2>시간이 끝났어요</h2><p>스테이지 {attempt.stage}</p>
          <div class="completion-actions"><button class="orange-button" onClick={() => onNext(attempt.stage, true)}>다시 도전</button>
          <button class="chrome-button" onClick={onStages}>스테이지 선택</button></div></div>}
        {modal === 'privacy' && <><h2>기록은 어떻게 보관하나요?</h2><p>서버에는 무작위 기기 계정 ID, 닉네임, 낱말 입력과 진행 기록, 인증 토큰·이어하기 코드의 해시를 저장합니다. 이메일과 비밀번호는 받지 않습니다.</p><p>브라우저에는 HttpOnly 인증 쿠키와 임시 입력·최근 진행 캐시를 보관합니다. 쿠키는 최대 1년간 유효합니다. 요청 제한에는 IP 주소의 해시를 사용합니다. 운영 서버의 접속 로그는 배포 설정에 따라 별도로 남을 수 있습니다.</p><p>공개 버전의 기록은 Firebase Cloud Firestore에 보관됩니다. 자동 삭제와 계정 삭제 화면은 아직 준비 중입니다. 보관 기간·삭제 절차·문의 창구는 정식 운영 전에 안내하겠습니다.</p><p>현재 외부 광고·분석·추적 스크립트를 사용하지 않습니다. 이 기기를 다른 사람과 함께 쓸 경우 임시 입력과 연결 계정이 보일 수 있어요.</p></>}
        {message && <p class="dialog-status" role="status">{message}</p>}
      </div>
    </dialog>
  </>;
}
