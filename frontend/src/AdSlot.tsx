/** Reserved integration points only. AdSense setup and publication are deferred.
 * Return no DOM, no blank space, no script, and no network request.
 * Future integration must verify approval, placement and consent before rendering.
 */
export type AdPlacement = 'lobby-footer' | 'crossword-footer' | 'board-result';

export function AdSlot(_props: { placement: AdPlacement }) {
  return null;
}
