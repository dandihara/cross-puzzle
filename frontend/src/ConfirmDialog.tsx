import { useEffect, useId, useRef } from 'preact/hooks';

/** Small modal for risky choices: the safe button gets focus first, the risky one is coral. */
export function ConfirmDialog({ open, title, confirm, busy = false, onConfirm, onCancel }: {
  open: boolean; title: string; confirm: string; busy?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const safe = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    const node = dialog.current;
    if (open && node && !node.open) { node.showModal(); safe.current?.focus(); }
    if (!open && node?.open) node.close();
  }, [open]);
  return <dialog ref={dialog} class="retro-dialog confirm-dialog" aria-labelledby={id}
    onCancel={onCancel} onClose={() => { if (open) onCancel(); }}>
    <div class="dialog-body confirm-body"><h2 id={id}>{title}</h2>
      <div class="confirm-actions">
        <button ref={safe} class="chrome-button" onClick={onCancel}>계속 두기</button>
        <button class="chrome-button danger-button" disabled={busy} onClick={onConfirm}>{confirm}</button>
      </div></div>
  </dialog>;
}
