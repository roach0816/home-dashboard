"use client";

import { useRef, useState, type ReactNode } from "react";

/** Minimum gap (px) kept between the tooltip and the edge of the viewport. */
const VIEWPORT_MARGIN = 8;

export default function Tooltip({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const tipRef = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);

  // The tooltip is centered over its trigger, so one near the edge of the
  // page (e.g. the leftmost WAN in a widget at the left of the dashboard)
  // would spill off-screen. Measure it as it opens and nudge it back inside
  // the viewport. It's laid out (just transparent) while hidden, so it can
  // be measured before it fades in.
  const reposition = () => {
    const tip = tipRef.current;
    if (!tip) return;
    const rect = tip.getBoundingClientRect();
    const left = rect.left - shift; // where it'd sit centered, without the current nudge
    const right = left + rect.width;
    const maxRight = document.documentElement.clientWidth - VIEWPORT_MARGIN;
    let next = 0;
    if (left < VIEWPORT_MARGIN) next = VIEWPORT_MARGIN - left;
    else if (right > maxRight) next = maxRight - right;
    if (next !== shift) setShift(next);
  };

  return (
    <span
      className={`group relative inline-flex min-w-0 items-center ${className}`}
      onPointerEnter={reposition}
      onFocus={reposition}
    >
      {children}
      <span
        ref={tipRef}
        role="tooltip"
        style={{ marginLeft: shift }}
        className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 translate-y-1 rounded-md bg-foreground px-2 py-1 text-center text-[11px] font-medium text-background opacity-0 shadow-md transition-[opacity,translate] duration-150 ease-out group-hover:translate-y-0 group-hover:opacity-100"
      >
        {label}
      </span>
    </span>
  );
}
