import { useEffect, useRef, type ReactNode } from "react";

/**
 * Progressive disclosure for a block that would otherwise add a screen or two
 * of height to a long page. Native <details>: keyboard, focus and screen-reader
 * behaviour come free, and nothing renders differently with JS off.
 *
 * `id` goes on the <details> so an in-page link (#resources) lands on the
 * summary, and a hash that matches opens it on load and on hashchange.
 */
export function Disclose({
  id,
  label,
  hint,
  children,
}: {
  id?: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!id) return;
    const sync = () => {
      if (window.location.hash === `#${id}` && ref.current) ref.current.open = true;
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [id]);
  return (
    <details ref={ref} id={id} className="disclose scroll-mt-24">
      <summary>
        <span className="disclose-label">{label}</span>
        {hint && <span className="disclose-hint">{hint}</span>}
      </summary>
      <div className="disclose-body">{children}</div>
    </details>
  );
}
