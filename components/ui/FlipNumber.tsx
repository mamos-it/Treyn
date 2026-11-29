"use client";
import { useEffect, useRef } from "react";
import { animate } from "animejs";

/** A figure that tweens from its previous value, like a counter catching up. */
export default function FlipNumber({ value, format = (n: number) => Math.round(n).toLocaleString("it-IT"), placeholder = "—" }:
  { value: number | null; format?: (n: number) => string; placeholder?: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const from = useRef<number | null>(null);
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    if (value === null) { node.textContent = placeholder; from.current = null; return; }
    const start = from.current ?? 0;
    from.current = value;
    if (start === value || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { node.textContent = format(value); return; }
    const state = { n: start };
    const anim = animate(state, { n: value, duration: 700, ease: "outQuart", onUpdate: () => { node.textContent = format(state.n); } });
    return () => { anim.cancel(); node.textContent = format(value); };
  }, [value, format, placeholder]);
  return <span ref={el} className="num">{value === null ? placeholder : format(value)}</span>;
}
