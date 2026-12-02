import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { api } from './api';
import type { Profile } from './game';
import type { components } from './api.generated';

export function AccountRecovery({ onProfileChange }: { onProfileChange: (profile: Profile) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [issued, setIssued] = useState('');
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const serial = useRef(false);
  const id = useId();
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  async function send(operation: 'issue' | 'redeem') {
    if (serial.current) return;
    serial.current = true; setBusy(true); setError('');
    try {
      if (operation === 'issue') {
        const result = await api<components['schemas']['LinkCode']>('/link-codes', 'POST', {});
        setIssued(result.code);
      } else {
        const profile = await api<Profile>('/link-codes/redeem', 'POST', { code: code.replace(/[-\s]/g, '').toUpperCase() });
        setIssued(''); setCode(''); setOpen(false); onProfileChange(profile);
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : '연결하지 못했어요. 다시 시도해 주세요.'); }
    finally { serial.current = false; setBusy(false); }
  }
  return <>
    <button type="button" class="chrome-button account-recovery-trigger" ref={trigger} onClick={() => { setError(''); setOpen(true); }}>기록 이어하기</button>
    <dialog class="retro-dialog account-recovery" ref={dialog} aria-labelledby={`${id}-title`}
      onCancel={event => { if (serial.current) event.preventDefault(); else setOpen(false); }}
      onClose={() => { setOpen(false); trigger.current?.focus({ preventScroll: true }); }}>
      <div class="dialog-title"><h2 id={`${id}-title`}>기록 이어하기</h2><button type="button" aria-label="이어하기 닫기" disabled={busy} onClick={() => setOpen(false)}>×</button></div>
      <div class="dialog-body">
        <h3>이 기기의 기록 옮기기</h3>
        <p>코드는 24시간 안에 한 번 쓸 수 있어요. 새 코드를 만들면 이전 코드는 만료됩니다. 계정에 접근할 수 있는 코드이니 비밀로 보관해 주세요.</p>
        <button type="button" class="chrome-button" disabled={busy} onClick={() => void send('issue')}>이어하기 코드 만들기</button>
        {issued && <output class="issued-code" aria-live="polite">{issued.match(/.{1,4}/g)?.join('-')}</output>}
        <h3>다른 기기에서 이어하기</h3>
        <p>기존 계정으로 전환하며 원래 기기의 연결은 해제됩니다. 현재 기록은 합쳐지지 않고 별도 보관됩니다. 필요하면 먼저 현재 기기의 코드를 받아 두세요.</p>
        <form onSubmit={event => { event.preventDefault(); if (code.replace(/[-\s]/g, '').length === 12) void send('redeem'); }}>
          <label for={`${id}-code`}>12자리 이어하기 코드</label>
          <input id={`${id}-code`} value={code} onInput={event => setCode(event.currentTarget.value.toUpperCase())} maxLength={16} autoComplete="off" disabled={busy} placeholder="XXXX-XXXX-XXXX" />
          <button class="orange-button" disabled={busy || code.replace(/[-\s]/g, '').length !== 12}>계정 전환</button>
        </form>
        {error && <p role="alert">{error}</p>}
      </div>
    </dialog>
  </>;
}
