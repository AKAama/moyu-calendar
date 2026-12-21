import { useEffect, useRef, useState } from 'react';

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export default function WalineComments({ requested }: { requested: boolean }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<LoadStatus>('idle');

  useEffect(() => {
    if (attempt > 0) return;

    const start = () => setAttempt((value) => value || 1);
    if (requested || window.location.hash === '#waline-section' || !('IntersectionObserver' in window)) {
      start();
      return;
    }

    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      start();
    }, { rootMargin: '600px 0px' });

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [attempt, requested]);

  useEffect(() => {
    const el = mountRef.current;
    if (attempt === 0 || !el) return;

    let cancelled = false;
    let cleanup: (() => void) | undefined;
    setStatus('loading');

    import('../lib/waline').then(({ mountWaline }) => {
      if (cancelled) return;
      const instance = mountWaline(el);
      cleanup = () => instance?.destroy();
      setStatus('ready');
    }).catch(() => {
      if (!cancelled) setStatus('error');
    });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [attempt]);

  return (
    <div ref={sentinelRef}>
      {status === 'idle' && (
        <button type="button" onClick={() => setAttempt(1)}>加载评论</button>
      )}
      {status === 'loading' && <p role="status">正在加载评论…</p>}
      {status === 'error' && (
        <p role="status">
          评论加载失败。 <button type="button" onClick={() => setAttempt((value) => value + 1)}>重试</button>
        </p>
      )}
      <div ref={mountRef} className="waline-container" />
    </div>
  );
}
