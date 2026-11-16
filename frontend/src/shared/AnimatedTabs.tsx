import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** Keeps a single highlight moving between real navigation buttons. */
export function AnimatedTabs({
  children,
  activeKey,
  label,
  className = "",
}: {
  children: ReactNode;
  activeKey: string;
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const [position, setPosition] = useState({ left: 0, width: 0 });
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const measure = () => {
      const active = root.querySelector<HTMLElement>(
        'button[aria-current="page"]',
      );
      const next = active
        ? { left: active.offsetLeft, width: active.offsetWidth }
        : { left: 0, width: 0 };
      setPosition((previous) =>
        previous.left === next.left && previous.width === next.width
          ? previous
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    for (const child of root.querySelectorAll("button"))
      observer.observe(child);
    return () => observer.disconnect();
  }, [activeKey, children]);
  return (
    <nav ref={ref} className={`animated-tabs ${className}`} aria-label={label}>
      <span
        className="tab-glider"
        aria-hidden="true"
        style={{
          transform: `translateX(${position.left}px)`,
          width: position.width,
          opacity: position.width ? 1 : 0,
        }}
      />
      {children}
    </nav>
  );
}
