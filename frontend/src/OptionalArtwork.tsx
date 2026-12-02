import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { avatarImages, prepareImages } from './imageAssets';

/** Artwork is optional; keep its reserved region atomic without blocking controls. */
export function OptionalArtwork({ children, retry = 0 }: { children: ComponentChildren; retry?: number }) {
  const root = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  useEffect(() => {
    let cancelled = false;
    setState('loading');
    const timer = window.setTimeout(() => { if (!cancelled) setState('failed'); }, 6000);
    void prepareImages(avatarImages(root.current)).then(() => {
      if (!cancelled) setState('ready');
    }).catch(() => { if (!cancelled) setState('failed'); }).finally(() => clearTimeout(timer));
    return () => { cancelled = true; clearTimeout(timer); };
  }, [retry]);
  return <div class="optional-artwork" ref={root} data-artwork={state}>
    <div class="optional-artwork-image" style={{ visibility: state === 'ready' ? 'visible' : 'hidden' }}>{children}</div>
    {state !== 'ready' && <span class="optional-artwork-fallback">{state === 'failed' ? '그림을 불러오지 못했어요' : '그림 준비 중…'}</span>}
  </div>;
}
