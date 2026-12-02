import { useEffect, useState } from 'preact/hooks';
import { api } from './api';
import { Brand } from './Brand';
import { DEFAULT_LOOK } from './cosmetics';
import { HumanAvatar } from './HumanAvatar';
import { prepareImages } from './imageAssets';
import type { Profile } from './game';

export function Onboarding({ profile, onComplete }: {profile: Profile; onComplete: (profile: Profile) => void}) {
  const [gender, setGender] = useState<'male' | 'female' | null>(null);
  const [nickname, setNickname] = useState(profile.nickname);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setError('');
    void Promise.all([prepareImages(['/assets/human-bases-v1.png', '/assets/playpop-logo-v1.png', '/assets/playpop-buttons-v1.png']), document.fonts.ready]).then(() => {
      if (!cancelled) setReady(true);
    }).catch(() => { if (!cancelled) setError('캐릭터를 불러오지 못했어요. 다시 시도해 주세요.'); });
    return () => {cancelled = true;};
  }, [retry]);
  async function start(event: SubmitEvent) {
    event.preventDefault();
    if (busy || !gender || !ready) return;
    setBusy(true); setError('');
    try { onComplete(await api<Profile>('/me/onboarding', 'POST', {gender, nickname})); }
    catch (error) { setError(error instanceof Error ? error.message : '저장하지 못했어요. 다시 시도해 주세요.'); }
    finally { setBusy(false); }
  }
  return <main class="onboarding-page">
    <header><Brand /></header>
    {!ready && <div class="onboarding-loading" role="status"><p>{error || '캐릭터를 준비하고 있어요…'}</p>{error && <button class="chrome-button" onClick={() => setRetry(value => value+1)}>다시 시도</button>}</div>}
    <form class="onboarding-card" onSubmit={start} style={{visibility: ready ? 'visible' : 'hidden'}} inert={!ready}>
      <h1>내 캐릭터 만들기</h1>
      <div class="starter-characters" role="group" aria-label="기본 캐릭터">
        {(['male', 'female'] as const).map(value => <button type="button" key={value} disabled={busy} aria-pressed={gender === value} onClick={() => setGender(value)} aria-label={value === 'male' ? '남자' : '여자'}>
          <HumanAvatar look={{...DEFAULT_LOOK, gender: value, hair: value === 'male' ? 'short' : 'bob'}} label={false} />
          <span>{value === 'male' ? '남자' : '여자'}</span>
        </button>)}
      </div>
      <label for="starter-nickname">닉네임</label>
      <input id="starter-nickname" value={nickname} onInput={event => setNickname(event.currentTarget.value)} minLength={2} maxLength={12} autoComplete="nickname" disabled={busy} required />
      {error && <p class="onboarding-error" role="alert">{error}</p>}
      <button class="orange-button" disabled={!gender || busy || nickname.trim().length < 2}>{busy ? '저장 중…' : '시작하기'}</button>
    </form>
  </main>;
}
