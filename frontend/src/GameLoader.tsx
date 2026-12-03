import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Profile } from './game';

type GameProps = { onBack: () => void; onProfileChange: (profile: Profile) => void; invite?: string | null };
export function GameLoader({ load, onBack, onProfileChange, invite }: GameProps & {
  load: () => Promise<{ default: ComponentType<GameProps> }>;
}) {
  const [loaded, setLoaded] = useState<{ component: ComponentType<GameProps> } | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    void load().then(module => {
      if (!cancelled) setLoaded({ component: module.default });
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [load, retry]);
  if (loaded) { const Game = loaded.component; return <Game onBack={onBack} onProfileChange={onProfileChange} invite={invite} />; }
  return <main class="boot-screen game-load-recovery" aria-busy={!failed}>
    <h1>{failed ? '게임을 불러오지 못했어요' : '게임을 불러오는 중…'}</h1>
    {failed && <p role="status">연결을 확인한 뒤 다시 시도해 주세요. 기록은 그대로 보관됩니다.</p>}
    <div class="recovery-actions">
      {failed && <button class="orange-button" onClick={() => setRetry(value => value + 1)}>다시 시도</button>}
      <button class="chrome-button" onClick={onBack}>게임 로비</button>
      {failed && <button class="chrome-button" onClick={() => window.location.reload()}>새로고침</button>}
    </div>
  </main>;
}
