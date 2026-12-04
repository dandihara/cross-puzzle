import { GameRules } from './GameRules';
import { Brand, GameIcon } from './Brand';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, readCache, writeCache } from './api';
import type { components } from './api.generated';
import type { Profile } from './game';
import CrosswordGame from './CrosswordGame';
import { HumanAvatar } from './HumanAvatar';

type StageMap = components['schemas']['StageMap'];
type Attempt = components['schemas']['StageAttempt'];
type Start = components['schemas']['StageStart'];
type Pending = { stage: number; body: Start };

export default function CrosswordStages({ onBack, onProfileChange }: {
  onBack: () => void; onProfileChange: (profile: Profile) => void;
}) {
  const [map, setMap] = useState<StageMap | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [run, setRun] = useState<Attempt | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const serial = useRef(false);
  const owner = useRef('');
  const pendingKey = () => `natmal:stage-start:${owner.current}`;

  async function send(operation: Pending, restartEnded = false): Promise<void> {
    setPending(operation); writeCache(pendingKey(), operation);
    try {
      const next = await api<Attempt>(`/games/crossword/stages/${operation.stage}/attempts`, 'POST', operation.body);
      setPending(null); writeCache(pendingKey(), null);
      const ended = next.progress.completed || next.progress.timed_out;
      if (ended && restartEnded && !operation.body.retry) {
        await send({ stage: operation.stage, body: { request_id: crypto.randomUUID(), retry: true, previous_attempt_id: next.id } });
      } else setRun(ended ? null : next);
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        setPending(null); writeCache(pendingKey(), null);
      }
      throw error;
    }
  }
  async function load(resume = true) {
    if (serial.current) return;
    serial.current = true; setBusy(true); setMessage('');
    try {
      const who = await api<Profile>('/devices', 'POST', {});
      owner.current = who.device_id; setProfile(who); onProfileChange(who);
      const uncertain = readCache<Pending>(pendingKey());
      if (uncertain) await send(uncertain);
      const next = await api<StageMap>('/games/crossword/stages'); setMap(next);
      if (!uncertain && resume && next.current_attempt_id) {
        const previous = await api<Attempt>(`/games/crossword/attempts/${next.current_attempt_id}`);
        if (!previous.progress.completed && !previous.progress.timed_out) setRun(previous);
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : '다시 연결해 주세요.'); }
    finally { serial.current = false; setBusy(false); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [run?.id]);

  async function start(stage: number, retry = false, previous?: string) {
    if (serial.current || !owner.current) return;
    serial.current = true; setBusy(true); setMessage('');
    try { await send(pending ?? { stage, body: { request_id: crypto.randomUUID(), retry, previous_attempt_id: previous ?? null } }, true); }
    catch (error) { setMessage(error instanceof Error ? error.message : '시작을 확인하지 못했어요. 다시 연결해 주세요.'); }
    finally { serial.current = false; setBusy(false); }
  }
  if (run && profile) return <CrosswordGame key={run.id} attempt={run} initialProfile={profile} onBack={onBack} onProfileChange={next => { setProfile(next); onProfileChange(next); }}
    onStages={() => { setRun(null); void load(false); }} onNext={(stage, retry) => { setRun(null); void start(stage, retry, run.id); }} />;
  return <main class="board-page stage-map">
    <header class="board-header"><button class="chrome-button" onClick={onBack}>← 게임 로비</button><Brand compact /><h1><GameIcon kind="crossword" />낱말 퍼즐</h1>
      <div class="stage-player">{profile && <HumanAvatar look={profile} />}<b>{profile?.nickname}</b></div><GameRules kind="crossword" /></header>
    <h2>스테이지 선택</h2>
    {message && <p role="status" class="status-message">{message}<button disabled={busy} onClick={() => void load()}>재연결</button></p>}
    {busy && <p role="status">불러오는 중…</p>}
    {!busy && map && <div class="stage-grid">{map.stages.map(stage => <button class={`stage-card ${stage.cleared ? 'cleared-stage' : ''}`} key={stage.id}
      disabled={busy || !stage.unlocked || !!pending} onClick={() => void start(stage.id)} aria-label={`스테이지 ${stage.id}${stage.unlocked ? '' : ' 잠김'}`}>
      <strong>{String(stage.id).padStart(2, '0')}</strong><span>{stage.difficulty}</span>
      {stage.cleared ? <small>{'★'.repeat(stage.stars)} · {stage.best_score.toLocaleString()}점</small> : <small>{stage.unlocked ? '05:00' : '잠김'}</small>}
    </button>)}</div>}
  </main>;
}
