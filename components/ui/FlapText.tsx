"use client";
import { useEffect, useRef } from "react";
import { animate, stagger } from "animejs";

/** Departure-board text: when the value changes, each character rolls in from above, left to right. */
export default function FlapText({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const chars = node.querySelectorAll<HTMLSpanElement>(".flap>span");
    const anim = animate(chars, { translateY: ["-105%", "0%"], opacity: [0, 1], duration: 380, delay: stagger(28, { start: delay }), ease: "outQuart" });
    return () => { anim.cancel(); };
  }, [text, delay]);
  return <span ref={el} className={className} aria-label={text}>
    {[...text].map((c, i) => <span key={i} className="flap" aria-hidden="true"><span>{c === " " ? " " : c}</span></span>)}
  </span>;
}
