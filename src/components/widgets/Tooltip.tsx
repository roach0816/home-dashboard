"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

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
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);
  // Touch screens have no hover (and Tailwind's `hover:` variants only apply
  // on devices that can hover), so there a tap toggles the tooltip instead.
  const [open, setOpen] = useState(false);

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

  const handlePointerUp = (e: PointerEvent) => {
    if (e.pointerType === "mouse") return; // mice get the hover behavior
    if (!open) reposition();
    setOpen((v) => !v);
  };

  // A tap anywhere else (including on another tooltip) closes this one.
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    window.addEventListener("scroll", close, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("scroll", close);
    };
  }, [open]);

  return (
    <span
      ref={wrapperRef}
      className={`group relative inline-flex min-w-0 items-center ${className}`}
      onPointerEnter={reposition}
      onPointerUp={handlePointerUp}
      onFocus={reposition}
    >
      {children}
      <span
        ref={tipRef}
        role="tooltip"
        style={{ marginLeft: shift }}
        className={`pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-md bg-foreground px-2 py-1 text-center text-[11px] font-medium text-background shadow-md transition-[opacity,translate] duration-150 ease-out ${
          open ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0 group-hover:translate-y-0 group-hover:opacity-100"
        }`}
      >
        {label}
      </span>
    </span>
  );
}
