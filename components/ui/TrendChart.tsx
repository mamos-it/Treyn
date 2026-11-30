"use client";
import { useMemo, useRef, useState } from "react";
import { motion } from "motion/react";

export type TrendPoint = { day: string; value: number };

const W = 340, H = 168, PAD = { t: 12, r: 8, b: 22, l: 28 };

/** Smooth monotone path (Fritsch–Carlson), so the line never overshoots the data. */
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return "";
  const n = pts.length, d: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  m.push(d[0]);
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  let path = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const dx = (pts[i + 1][0] - pts[i][0]) / 3;
    path += ` C${pts[i][0] + dx},${pts[i][1] + m[i] * dx} ${pts[i + 1][0] - dx},${pts[i + 1][1] - m[i + 1] * dx} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return path;
}
const dayLabel = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "short" });

export default function TrendChart({ data, unit = "min" }: { data: TrendPoint[]; unit?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const g = useMemo(() => {
    const vals = data.map(d => d.value);
    const max = Math.max(1, Math.ceil(Math.max(...vals) / 2) * 2), min = 0;
    const x = (i: number) => PAD.l + (i / Math.max(1, data.length - 1)) * (W - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b);
    const pts = data.map((d, i) => [x(i), y(d.value)] as [number, number]);
    const line = smooth(pts);
    const area = line ? `${line} L${pts.at(-1)![0]},${y(min)} L${pts[0][0]},${y(min)} Z` : "";
    const avg = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
    const ticks = [0, max / 2, max];
    return { x, y, pts, line, area, avg, ticks, max };
  }, [data]);
  if (data.length < 2) return <div className="empty-state">Storico non ancora disponibile</div>;

  const onMove = (e: React.PointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  };
  const h = hover !== null ? g.pts[hover] : null;
  // First, middle and last day, without duplicates when there are only a few days.
  const labelIdx = [...new Set([0, Math.floor((data.length - 1) / 2), data.length - 1])];

  return <div className="chart">
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Ritardo medio giornaliero, media ${g.avg.toFixed(1)} ${unit}`}
      onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
      <defs>
        <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity=".18" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g className="grid">{g.ticks.map(t => <line key={t} x1={PAD.l} x2={W - PAD.r} y1={g.y(t)} y2={g.y(t)} />)}</g>
      <g className="axis">
        {g.ticks.map(t => <text key={t} x={PAD.l - 6} y={g.y(t) + 3} textAnchor="end">{t}</text>)}
        {labelIdx.map(i => <text key={i} x={g.x(i)} y={H - 4} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"}>{dayLabel(data[i].day)}</text>)}
      </g>
      <motion.path className="area" d={g.area} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .6, delay: .3 }} />
      <line className="avg" x1={PAD.l} x2={W - PAD.r} y1={g.y(g.avg)} y2={g.y(g.avg)} />
      <motion.path className="stroke" d={g.line} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} />
      {h && <>
        <line className="cursor" x1={h[0]} x2={h[0]} y1={PAD.t} y2={H - PAD.b} />
        <circle className="marker" cx={h[0]} cy={h[1]} r={4} />
      </>}
      <rect x={PAD.l} y={0} width={W - PAD.l - PAD.r} height={H} fill="transparent" />
    </svg>
    {h && hover !== null && <div className="chart-tip" style={{ left: `${(h[0] / W) * 100}%`, top: `${(h[1] / H) * 100}%` }}>
      {dayLabel(data[hover].day)} · <b>{data[hover].value.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} {unit}</b>
    </div>}
  </div>;
}
