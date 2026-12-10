import { useEffect, useState } from 'react';

/** The HUD and its lazy siblings can arrive in either order. */
export function useOverflowHost() {
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => {
    const root = document.querySelector('[data-globe-root]');
    if (!root) return;
    const update = () => setHost(window.matchMedia('(max-width: 639px), (max-height: 500px)').matches
      ? root.querySelector('[data-globe-overflow]') : null);
    const observer = new MutationObserver(update);
    observer.observe(root, { childList: true, subtree: true });
    window.addEventListener('resize', update);
    queueMicrotask(update);
    return () => { observer.disconnect(); window.removeEventListener('resize', update); };
  }, []);
  return host;
}

/**
 * The topbar's trailing group, where the compact story and film entries portal at widths that
 * keep the HUD inline. StoryPlayer used to look it up with a bare querySelector during render:
 * when it rendered before the HUD mounted (any slow runner, any order of lazy chunks) the host was
 * null, the portal never happened, and nothing re-rendered an idle page to try again, so both
 * entries were missing until some unrelated state change (spine.spec.ts, shards 14 and 15).
 * Same observer shape as useOverflowHost, so the lookup retries as the HUD arrives.
 */
export function useTopbarHost() {
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => {
    const root = document.querySelector('[data-globe-root]') ?? document.body;
    const update = () => setHost(document.querySelector('[data-globe-topbar] > div:last-child'));
    const observer = new MutationObserver(update);
    observer.observe(root, { childList: true, subtree: true });
    queueMicrotask(update);
    return () => observer.disconnect();
  }, []);
  return host;
}
