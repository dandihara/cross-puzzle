import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';

const RULES = {
  crossword: {title: '낱말 퍼즐', lines: [
    '칸을 눌러 낱말을 입력해요. 교차 칸은 가로·세로를 골라요.',
    '5분 안에 모두 맞히면 다음 스테이지가 열려요.',
    '힌트로 초성·글자·낱말을 열 수 있어요. 사용한 낱말은 점수가 줄어요.',
    '틀리면 입력이 지워져요. 같은 칸에서 다시 풀어보세요.',
  ]},
  gomoku: {title: '오목', lines: [
    '흑부터 번갈아 빈 칸에 돌을 놓아요.',
    '가로·세로·대각선으로 5개 이상 이어지면 이겨요.',
    '쌍삼·쌍사는 둘 수 있어요. 실제 5개가 이어져야 이겨요.',
  ]},
  reversi: {title: '오델로', lines: [
    '흑부터 시작해요. 점으로 표시된 칸에 둘 수 있어요.',
    '상대 돌을 내 돌 사이에 끼우면 가로·세로·대각선으로 뒤집어요.',
    '둘 곳이 없으면 자동으로 차례를 넘겨요.',
    '둘 다 둘 수 없으면 돌이 많은 쪽이 이겨요. 개수가 같으면 무승부예요.',
  ]},
} as const;

export function GameRules({kind}: {kind: keyof typeof RULES}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const rule = RULES[kind];
  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  function close() { setOpen(false); trigger.current?.focus({preventScroll:true}); }
  return <>
    <button type="button" ref={trigger} class="rules-trigger" aria-label={`${rule.title} 게임 규칙`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <img src="/assets/playpop-rules-icon-v1.png" alt="" width="44" height="44" />
    </button>
    {createPortal(<dialog ref={dialog} class="retro-dialog rules-dialog" aria-label={`${rule.title} 게임 규칙`} onCancel={close} onClose={close}>
      <div class="dialog-title"><strong>게임 규칙</strong><button type="button" aria-label="게임 규칙 닫기" onClick={close}>×</button></div>
      <section class="dialog-body rules-content"><h2>{rule.title}</h2><ul>{rule.lines.map(line => <li key={line}>{line}</li>)}</ul></section>
      <div class="rules-actions"><button type="button" class="orange-button" onClick={close}>확인</button></div>
    </dialog>, document.body)}
  </>;
}
