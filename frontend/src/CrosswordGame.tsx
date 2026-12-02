import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { api, ApiError, readCache, writeCache } from './api';
import { cells, wordsAtCell, shareText, stableGuess, timeText, rankGrowth } from './game';
import type { Action, Profile, Progress, Puzzle, Word } from './game';
import type { components } from './api.generated';
import { FRAMES } from './avatars';
import { HumanAvatar, HumanCustomizer } from './HumanAvatar';
import type { HumanLook } from './HumanAvatar';
import { AdSlot } from './AdSlot';

type Modal = 'help' | 'settings' | 'privacy' | 'sources' | 'complete' | null;
type Cache = { puzzle: Puzzle; profile: Profile; progress: Progress };

export default function CrosswordGame({ onBack, onProfileChange }: { onBack: () => void; onProfileChange: (p: Profile) => void }) {
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [selected, setSelected] = useState('');
  const [cursor, setCursor] = useState(-1);
  const [input, setInput] = useState('');
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const composing = useRef(false);
  const compositionEnded = useRef(-1000);
  const serial = useRef(false);
  const current = useRef<Progress | null>(null);
  const dateRef = useRef('');
  const profileRef = useRef<Profile | null>(null);
  const inputRefValue = useRef('');
  const selectedRef = useRef('');
  const drafts = useRef<Record<string, string>>({});
  const syncAt = useRef(Date.now());
  const audioRef = useRef<AudioContext | null>(null);
  const word = puzzle?.words.find(w => w.id === selected);
  const pendingKey = () => `natmal:pending:crossword:${profileRef.current?.device_id}:${dateRef.current}`;
  const draftKey = () => `natmal:drafts:crossword:${profileRef.current?.device_id}:${dateRef.current}`;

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
    current.current = next; syncAt.current = Date.now(); setProgress(next); setTick(0);
    if (puz && who) writeCache('natmal:cache', { puzzle: puz, profile: who, progress: next });
  }

  function selectWord(w: Word, cell?: number, next = current.current, openPopup = false) {
    selectedRef.current = w.id; setSelected(w.id); setDirection(w.direction);
    const pts = cells(w);
    setCursor(cell ?? pts.find(c => !next?.revealed[String(c)]) ?? pts[0]);
    const guess = drafts.current[w.id] ?? next?.drafts[w.id] ?? '';
    inputRefValue.current = guess; setInput(guess);
    composing.current = false;
    if (openPopup) setPopup({ cell: cell ?? pts[0], choosing: false });
  }

  async function boot() {
    setMessage(''); setBusy(true);
    try {
      const who = await api<Profile>('/devices', 'POST', {});
      profileRef.current = who; setProfile(who); setNickname(who.nickname);
      const today = await api<Record<string, string>>('/games/crossword/today');
      dateRef.current = today.date;
      const [puz, state] = await Promise.all([
        api<Puzzle>(`/games/crossword/puzzles/${today.date}`), api<Progress>(`/games/crossword/progress/${today.date}`),
      ]);
      const previousCache = readCache<Cache>('natmal:cache');
      const localDrafts = readCache<Record<string, string>>(draftKey()) ?? {};
      setPuzzle(puz); accept(state, puz, who);
      drafts.current = previousCache?.profile.device_id === who.device_id &&
        previousCache.progress.revision === state.revision ? localDrafts : {};
      selectWord(puz.words.find(w => !state.solved.includes(w.id)) ?? puz.words[0], undefined, state);
      setOffline(false);
      if (state.completed) setModal('complete');
      // A lost response can be replayed exactly, with its original idempotency key and revision.
      const pending = readCache<Action>(pendingKey());
      if (pending) {
        serial.current = false;
        await mutate(pending.action, pending.guess ?? '', pending.word_id, pending.cell ?? undefined, pending, puz);
      }
    } catch (error) {
      const cache = readCache<Cache>('natmal:cache');
      if (cache && !(error instanceof ApiError)) {
        setPuzzle(cache.puzzle); setProfile(cache.profile); profileRef.current = cache.profile;
        dateRef.current = cache.puzzle.date; accept(cache.progress, cache.puzzle, cache.profile);
        drafts.current = readCache<Record<string, string>>(draftKey()) ?? {};
        selectWord(cache.puzzle.words[0], undefined, cache.progress);
      }
      setOffline(true);
      setMessage(error instanceof ApiError ? error.message : '연결이 잠시 끊겼어요. 입력은 이 브라우저에 보관됩니다.');
    } finally { setBusy(false); }
  }

  useEffect(() => { void boot(); }, []);
  useEffect(() => { if (profile) onProfileChange(profile); }, [profile]);
  useEffect(() => {
    const frame = boardRef.current;
    const grid = gridRef.current;
    if (!frame || !grid) return;
    const measure = () => {
      const frameRect = frame.getBoundingClientRect();
      const gridRect = grid.getBoundingClientRect();
      const styles = getComputedStyle(grid);
      setBoardBox({ frameWidth: frame.clientWidth, left: gridRect.left - frameRect.left,
        top: gridRect.top - frameRect.top, width: gridRect.width, height: gridRect.height,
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
    const id = window.setInterval(() => setTick(Math.floor((Date.now() - syncAt.current) / 1000)), 1000);
    const online = () => { if (!serial.current) void boot(); };
    window.addEventListener('online', online);
    return () => { clearInterval(id); window.removeEventListener('online', online); };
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
    serial.current = true; setBusy(true);
    writeCache(pendingKey(), body);
    try {
      const next = await api<Progress>(`/games/crossword/progress/${dateRef.current}`, 'PUT', body);
      writeCache(pendingKey(), null); accept(next, puz); setOffline(false);
      if (kind !== 'draft') {
        setMessage('');
        if (next.last_correct !== null) {
          soundEffect(next.last_correct);
          setEffect(next.last_correct ? (next.combo >= 3 ? 'combo' : 'correct') : 'wrong');
          window.setTimeout(() => setEffect(''), 850);
        }
        if (next.last_correct) {
          setPopup(null);
          delete drafts.current[id]; writeCache(draftKey(), drafts.current);
          const nextWord = puz.words.find(w => !next.solved.includes(w.id));
          if (nextWord) selectWord(nextWord, undefined, next);
          else { inputRefValue.current = ''; setInput(''); }
        }
        if (next.completed) {
          const who = await api<Profile>('/me'); setProfile(who); profileRef.current = who;
          accept(next, puz, who); setModal('complete');
        }
      }
    } catch (error) {
      if (error instanceof ApiError) {
        writeCache(pendingKey(), null); setMessage(error.message);
        if (error.status === 409) {
          try {
            const fresh = await api<Progress>(`/games/crossword/progress/${dateRef.current}`);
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
    } finally { serial.current = false; setBusy(false); }
  }

  useEffect(() => {
    if (!word || !progress || offline || busy || progress.completed || progress.solved.includes(word.id)) return;
    const value = stableGuess(input, word.length);
    if (composing.current || value === null || value === (progress.drafts[word.id] ?? '')) return;
    const id = window.setTimeout(() => { void mutate('draft', value, word.id); }, 900);
    return () => clearTimeout(id);
  }, [input, selected, busy, offline, progress?.revision]);

  function updateInput(value: string) {
    inputRefValue.current = value; setInput(value);
    if (word) {
      drafts.current[word.id] = value;
      writeCache(draftKey(), drafts.current);
    }
  }

  function submit(event: JSX.TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!word || composing.current || performance.now() - compositionEnded.current < 100 || busy || offline) return;
    const guess = stableGuess(inputRefValue.current, word.length);
    if (!guess || guess.length !== word.length) {
      setMessage(`${word.length}음절을 모두 입력해 주세요.`); inputRef.current?.focus(); return;
    }
    void mutate('submit', guess);
  }

  function clickCell(cell: number) {
    if (!puzzle) return;
    const candidates = wordsAtCell(puzzle.words, cell);
    setCursor(cell);
    if (candidates.length > 1) setPopup({ cell, choosing: true });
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
          writeCache('natmal:cache', null); setIssuedCode(''); setCode('');
          setModal(null); await boot();
          setMessage('기존 기기 계정으로 연결했어요. 원래 기기는 연결이 해제되었습니다.');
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

  const elapsed = progress ? progress.elapsed_seconds + (progress.started_at !== null && !progress.completed ? tick : 0) : 0;
  const growth = rankGrowth(profile?.xp ?? 0);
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
    <main class={`arcade human-theme-${profile?.outfit ?? 'basic'}`}>
      <header class="masthead">
        <div class="brand"><span class="brand-orbit" aria-hidden="true">✦</span><div><div class="brand-caption">매일매일 두뇌 풀가동!</div><h1>낱말<span>한판</span><sup>2000</sup></h1></div></div>
        <div class="header-side"><span class="edition">DAILY CROSSWORD CLUB</span><div class="top-actions"><button onClick={onBack}>게임 로비</button><button onClick={() => setModal('help')}>? 게임방법</button><button onClick={() => setSound(!sound)} aria-pressed={sound}>♪ 소리 {sound ? 'ON' : 'OFF'}</button><button onClick={() => setModal('settings')}>⚙ 내 정보</button></div></div>
      </header>
      <nav class="game-tabs" aria-label="게임 모드"><span class="active-tab">★ 오늘의 낱말</span><span class="tab-caption">하루 한 판, 머리가 반짝!</span><span class="sample-badge">{puzzle?.sample ? '체험판 · 창작 문제' : '오늘의 검수 문제'}</span></nav>
      <section class="game-window" aria-label="오늘의 낱말 퍼즐">
        <div class="window-title"><span>오늘의 낱말한판</span><span>{puzzle?.date.replaceAll('-', '.') ?? '불러오는 중'}</span></div>
        <div class="dashboard">
          <div class="player-card"><div class={`avatar-small frame-${profile?.frame ?? 'blue'}`}><HumanAvatar look={profile ?? undefined} /></div><div><span class="rank-tag">{profile?.rank ?? '낱말 새싹'}</span><strong>{profile?.nickname ?? '연결 중…'}<small>님</small></strong><span class="player-caption">오늘도 어서 오세요!</span></div></div>
          <div class="lcd"><span>TIME</span><strong>{timeText(elapsed)}</strong></div>
          <div class="lcd score-lcd"><span>SCORE</span><strong>{String(progress?.score ?? 0).padStart(6, '0')}</strong></div>
          <div class="combo-meter"><span>COMBO</span><strong>×{progress?.combo ?? 1}</strong><div class="combo-bars">{[1, 2, 3, 4, 5].map(n => <i class={(progress?.combo ?? 1) >= n ? 'lit' : ''} key={n} />)}</div></div>
        </div>
        <div class="notice-bar"><b>풀이 방법</b><span>칸을 누르면 문제와 답 입력창이 열려요.</span></div>
        {(message || offline) && <div class={`status-message ${offline ? 'offline' : ''}`} role="status">{message || '오프라인 · 입력은 기기에 임시 저장됩니다.'}{offline && <button disabled={busy} onClick={() => void boot()}>재연결</button>}</div>}
        {!puzzle || !progress ? <div class="loading"><div class="loading-bar" /><p>{message ? '연결을 확인해 주세요.' : '오늘의 낱말을 불러오는 중…'}</p><button onClick={() => void boot()} disabled={busy}>다시 연결</button></div> : <>
          <div class="companion-bar"><HumanAvatar look={profile ?? undefined} /><div><strong>나의 오늘 한판</strong><p>{effect === 'wrong' ? '괜찮아, 다시 생각해 보자!' : effect === 'correct' || effect === 'combo' ? '정답! 한 칸 더 채웠어요.' : progress.completed ? '오늘도 멋진 한판! 내일 또 만나요.' : '천천히 풀어도 좋아요. 한 칸씩 채워 봐요.'}</p></div><button onClick={() => setModal('settings')}>내 아바타</button></div>
          <div class="play-layout">
            <section class="board-panel">
              <div class="panel-heading"><h2>오늘의 한판</h2><span><b>{progress.solved.length}</b> / {puzzle.words.length} 낱말</span></div>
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
                  {popup.choosing ? <><p>두 낱말이 만나는 칸이에요.</p><div class="crossing-choices">{wordsAtCell(puzzle.words, popup.cell).map(w => <button key={w.id} onClick={() => selectWord(w, popup.cell, current.current, true)}><b>{w.number}번 {w.direction === 'across' ? '가로' : '세로'}</b><span>{w.length}글자{progress.solved.includes(w.id) ? ' · 정답 ✓' : ''}</span></button>)}</div></> : <form class={`answer-box ${effect === 'wrong' ? 'shake' : ''}`} onSubmit={submit}>
                    <label for="answer"><span>{word?.length}글자</span>{word && progress.initials[word.id] && <em>초성 {progress.initials[word.id]}</em>}{word && progress.solved.includes(word.id) && <strong>정답 ✓</strong>}</label>
                    <p class="active-clue">{word?.clue}</p>
                    <div class="answer-controls"><input id="answer" ref={inputRef} value={word && progress.solved.includes(word.id) ? cells(word).map(c => progress.revealed[String(c)] ?? '').join('') : input} autoComplete="off" spellcheck={false} maxLength={(word?.length ?? 6) * 3}
                      placeholder="정답을 입력하세요" aria-label="선택한 낱말의 정답" disabled={progress.completed || !!(word && progress.solved.includes(word.id))}
                      onInput={e => updateInput(e.currentTarget.value)} onCompositionStart={() => { composing.current = true; }}
                      onCompositionEnd={e => { composing.current = false; compositionEnded.current = performance.now(); updateInput(e.currentTarget.value.normalize('NFC')); }}
                      onKeyDown={e => { if (e.key === 'Enter' && (e.isComposing || composing.current || e.keyCode === 229)) e.preventDefault(); }} />
                      <button type="submit" class="orange-button" disabled={busy || offline || progress.completed || !!(word && progress.solved.includes(word.id))}>정답!</button></div>
                    <div class="answer-hint">{word && progress.solved.includes(word.id) ? '멋지게 맞힌 낱말이에요!' : '한 칸에 한 음절, 낱말 전체를 입력해 주세요.'}</div>
                  </form>}
                </div>}
                {effect === 'combo' && <div class="combo-pop" aria-hidden="true">COMBO <b>×{Math.max(2, progress.combo - 1)}</b><small>좋아, 이 기세야!</small></div>}
              </div>
              <div class="board-caption"><span>■ 선택한 낱말</span><span>■ 맞힌 낱말</span><span>교차 칸에서는 가로·세로를 골라 주세요.</span></div>

            </section>
            <aside class="clue-panel">
              <div class="panel-heading"><h2>문제 열쇠</h2></div>
              <div class="direction-tabs" role="tablist" aria-label="열쇠 방향"><button role="tab" aria-selected={direction === 'across'} class={direction === 'across' ? 'on' : ''} onClick={() => setDirection('across')}>가로 열쇠</button><button role="tab" aria-selected={direction === 'down'} class={direction === 'down' ? 'on' : ''} onClick={() => setDirection('down')}>세로 열쇠</button></div>
              <div class="clue-list" role="tabpanel" aria-label={direction === 'across' ? '가로 열쇠' : '세로 열쇠'}>
                {puzzle.words.filter(w => w.direction === direction).map(w => <button key={w.id} class={`clue ${selected === w.id ? 'active-clue-row' : ''} ${progress.solved.includes(w.id) ? 'done-clue' : ''}`} onClick={() => selectWord(w, undefined, current.current, true)} aria-pressed={selected === w.id}><b>{w.number}</b><span>{w.clue}<small>{progress.initials[w.id] ? `초성 ${progress.initials[w.id]} · ` : ''}{w.length}글자{progress.solved.includes(w.id) ? ' · 정답 ✓' : ''}</small></span></button>)}
              </div>
              <div class="tip-box"><b>★ 한판 꿀팁</b><p>교차하는 글자가 힌트예요.<br />아는 낱말부터 차근차근!</p></div>
            </aside>
          </div>
          <section class="item-tray" aria-label="힌트 아이템"><div class="item-title"><b>도움이<br />필요할 땐?</b></div>
            {(['initial', 'letter', 'word'] as const).map((kind, i) => <button class="item-button" key={kind}
              disabled={busy || offline || !!popup?.choosing || progress.completed || progress.items[kind] === 0 || !word || progress.solved.includes(word.id) || (kind === 'initial' && !!progress.initials[word.id]) || (kind === 'letter' && !!progress.revealed[String(cursor)])}
              onClick={() => void mutate(kind, '', selected, kind === 'letter' ? cursor : undefined)}><span class={`item-icon icon-${kind}`} aria-hidden="true">{['ㄱ', '가', '★'][i]}</span><span><b>{['초성 보기', '글자 열기', '단어 열기'][i]}</b><small>콤보 초기화 · 점수 50%</small></span><em>×{progress.items[kind]}</em></button>)}
          </section>
          <div class="reward-note">아이템은 매일 기본 지급됩니다. <span>추가 아이템 · 준비 중</span></div>
          <section class="event-console" aria-label="플레이 기록"><div class="console-heading"><b>플레이 기록</b><span>오늘의 두뇌 활동 기록</span><span>{offline ? '오프라인' : busy ? '저장 중' : '저장 완료'}</span></div><div class="console-lines" aria-live="polite">{progress.logs.length ? progress.logs.slice(-4).map((line, i) => <p key={`${i}-${line}`}><span>{String(Math.max(1, progress.logs.length - 3 + i)).padStart(2, '0')}</span>{line}</p>) : <><p><span>01</span>[알림] 낱말한판에 오신 것을 환영합니다!</p><p><span>02</span>[알림] 첫 입력부터 시간이 흐릅니다. 준비되셨나요?</p></>}</div></section>
        </>}
      </section>
      <div class="bottom-strip"><span><b>오늘의 출석</b> {profile?.streak ?? 0}일 연속</span><span><b>내 경험치</b> {profile?.xp ?? 0} XP</span><span>매일 자정, 한국 시간 기준</span></div>
      <AdSlot placement="crossword-footer" />
      <footer><b>낱말한판<sup>2000</sup></b><span>그때 그 재미로, 오늘도 한 판.</span><div><button onClick={() => setModal('sources')}>문제 출처</button><button onClick={() => setModal('privacy')}>개인정보 안내</button></div><p>{puzzle?.sample ? '창작 문제를 제공하는 체험판입니다.' : '검수한 사전 뜻풀이와 창작 문제로 구성한 오늘의 퍼즐입니다.'} 실제 광고·랭킹은 제공하지 않습니다.</p></footer>
    </main>
    <dialog ref={dialogRef} class="retro-dialog" onCancel={() => setModal(null)} onClose={() => setModal(null)}>
      <div class="dialog-title"><strong>{modal === 'help' ? '낱말한판 사용 설명서' : modal === 'settings' ? '내 정보 · 이어하기' : modal === 'complete' ? 'MISSION COMPLETE!' : modal === 'sources' ? '문제와 디자인 출처' : '개인정보 안내'}</strong><button aria-label="창 닫기" onClick={() => setModal(null)}>×</button></div>
      <div class="dialog-body">
        {modal === 'settings' && profile && <section class="ingame-wardrobe"><h2>내 아바타 꾸미기</h2><p class="muted">머리와 옷을 고르면 바로 저장돼요.</p><HumanCustomizer value={profile} disabled={busy} onChange={look => void customize(look)} /><div class="frame-choices">{FRAMES.map(f => <button key={f.id} disabled={busy} aria-pressed={profile.frame === f.id} class={`frame-${f.id} ${profile.frame === f.id ? 'chosen-frame' : ''}`} onClick={() => void customize({ frame: f.id })}>{f.name}</button>)}</div><hr /></section>}
        {modal === 'help' && <><h2>반가워요, 낱말 탐험가!</h2><p>판의 칸이나 문제 열쇠를 선택하고 입력창에 낱말 전체를 써 주세요. 정답! 버튼이나 Enter로 제출합니다. 교차 칸을 누르면 가로·세로 선택지가 나타납니다. 원하는 문제를 고르면 칸 옆 팝업에서 바로 답을 쓸 수 있어요.</p><p>한 음절당 400점. 연속 정답은 다음 낱말의 배수가 올라가며 최대 ×5입니다. 오답·힌트 사용 시 ×1로 돌아갑니다. 힌트로 도움받은 낱말은 점수가 절반이 됩니다.</p><p>완성 보너스는 남은 10분의 매초당 10점! 5분 안에 힌트 없이 완성하면 별 3개, 10분 안에 힌트 2회 이하면 별 2개, 나머지는 별 1개입니다.</p><p>첫 입력부터 서버 시계가 흐르고 창을 닫아도 멈추지 않습니다. 정답·힌트 확인에는 인터넷 연결이 필요합니다. 키보드 방향키로 칸을 옮길 수 있습니다.</p><button class="orange-button" onClick={() => setModal(null)}>좋아, 시작해 보자!</button></>}
        {modal === 'settings' && <><h2>{profile?.nickname}님의 보관함</h2><p>브라우저 데이터를 지우면 계정을 잃을 수 있어요. 다른 기기로 옮기기 전에 이어하기 코드를 발급해 두세요.</p><label for="nickname">닉네임 · 한글·영문·숫자 2~12자</label><div class="settings-row"><input id="nickname" value={nickname} onInput={e => setNickname(e.currentTarget.value)} maxLength={12} /><button disabled={busy} onClick={() => void settingsAction('nickname')}>변경</button></div><hr /><h3>이 기기의 기록 옮기기</h3><p>24시간 안에 한 번 쓸 수 있습니다. 새 코드를 만들면 이전 코드는 만료돼요. 다른 사람이 계정을 가져갈 수 있으니 비밀로 보관해 주세요.</p><button disabled={busy} onClick={() => void settingsAction('issue')}>이어하기 코드 만들기</button>{issuedCode && <output class="issued-code" aria-live="polite">{issuedCode.match(/.{1,4}/g)?.join('-')}</output>}<hr /><h3>다른 기기에서 이어하기</h3><p>기존 계정으로 전환하며 원래 기기의 연결은 해제됩니다. 현재 기기의 기록은 합쳐지지 않고 별도 보관됩니다. 먼저 현재 기기의 코드를 받아 두세요.</p><label for="link-code">12자리 이어하기 코드</label><div class="settings-row"><input id="link-code" value={code} onInput={e => setCode(e.currentTarget.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX" maxLength={14} autoComplete="off" /><button disabled={busy || code.replaceAll('-', '').replaceAll(' ', '').length !== 12} onClick={() => void settingsAction('redeem')}>계정 전환</button></div></>}
        {modal === 'complete' && progress && puzzle && <div class="completion"><div class="win-ribbon">오늘의 두뇌 풀가동 성공!</div><div class="win-stars" aria-label={`별 ${progress.stars}개`}>{'★'.repeat(progress.stars)}<span>{'☆'.repeat(3 - progress.stars)}</span></div><h2>한 판, 멋지게 해냈어요!</h2><div class="results"><div>완성 시간<strong>{timeText(progress.elapsed_seconds)}</strong></div><div>최종 점수<strong>{progress.score.toLocaleString()}<small>점</small></strong></div><div>힌트 사용<strong>{progress.hints_used}<small>회</small></strong></div></div><p>{profile?.rank} · +{progress.xp_awarded} XP</p><progress max={growth.max} value={growth.value} aria-label="다음 계급 경험치" /><p class="muted">{growth.next ? `${growth.remaining} XP 후 ${growth.next}` : "최고 계급에 도달했어요!"}</p><button class="orange-button" onClick={() => void share()}>{copied ? '복사 완료!' : '결과 자랑하기'}</button><p class="muted">정답은 공유되지 않아요. 내일도 여기서 만나요!</p>{shareFallback && <><label for="share-text">아래 결과를 직접 복사해 주세요.</label><textarea id="share-text" readOnly value={shareFallback} /></>}</div>}
        {modal === 'sources' && <><h2>낱말과 문제의 출처</h2><p>창작 예제와 검수한 국립국어원 한국어기초사전 뜻풀이를 사용합니다. 날짜별 등록 문제가 없는 날에는 창작 체험 퍼즐을 제공합니다.</p><p>사전 텍스트 출처: <a href="https://krdict.korean.go.kr" target="_blank" rel="noreferrer">국립국어원 한국어기초사전</a>. <a href="https://creativecommons.org/licenses/by-sa/2.0/kr/" target="_blank" rel="noreferrer">CC BY-SA 2.0 KR</a>에 따라 사용합니다. 초급 명사를 선정하고 공백·문자 형식을 정리해 퍼즐로 배치했습니다. 원자료는 비공식 공개 미러 spellcheck-ko/korean-dict-nikl을 통해 받았으며, 예문·번역·멀티미디어는 사용하지 않습니다.</p><p>선정 데이터·출처별 항목 링크·변경 기록은 <a href="https://github.com/dandihara/cross-puzzle/tree/main/backend/data" target="_blank" rel="noreferrer">공개 데이터와 이용 안내</a>에서 확인할 수 있습니다. 현재는 초기 7판을 준비한 체험 버전입니다.</p><p>그림은 이 프로젝트용으로 새로 생성했고, 배경음과 착수 효과음은 Sonilo로 제작했습니다. 외부 게임의 이미지·로고·음원은 사용하지 않습니다.</p></>}
        {modal === 'privacy' && <><h2>기록은 어떻게 보관하나요?</h2><p>서버에는 무작위 기기 계정 ID, 닉네임, 낱말 입력과 진행 기록, 경험치, 인증 토큰·이어하기 코드의 해시를 저장합니다. 이메일과 비밀번호는 받지 않습니다.</p><p>브라우저에는 HttpOnly 인증 쿠키와 임시 입력·최근 진행 캐시를 보관합니다. 쿠키는 최대 1년간 유효합니다. 요청 제한에는 IP 주소의 해시를 사용합니다. 운영 서버의 접속 로그는 배포 설정에 따라 별도로 남을 수 있습니다.</p><p>개발 체험판의 기록은 로컬 운영 DB에 보관되며 자동 삭제 정책과 계정 삭제 화면은 아직 없습니다. 정식 공개 서비스 전 보관 기간·삭제 절차·문의 창구를 확정해야 합니다.</p><p>현재 외부 광고·분석·추적 스크립트를 사용하지 않습니다. 이 기기를 다른 사람과 함께 쓸 경우 임시 입력과 연결 계정이 보일 수 있어요.</p></>}
        {message && <p class="dialog-status" role="status">{message}</p>}
      </div>
    </dialog>
  </>;
}
