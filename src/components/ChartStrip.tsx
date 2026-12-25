import { useEffect, useRef, useState } from 'react';
import { formatTime, plural } from '../utils/format';
import { LANE_COLORS } from '../utils/lanes';
import type { ChartNote } from '../utils/resultView';

const HEIGHT = 112;
const GUTTER = 76;
const TOP = 6;
const LANE_H = 9;
const LANE_GAP = 1;
const GROUP_GAP = 8;
const GROUP_H = 4 * (LANE_H + LANE_GAP) - LANE_GAP;
const PLOT_BOTTOM = TOP + 2 * GROUP_H + GROUP_GAP;
const STEPS_S = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

/** V-Slice lanes: 0-3 belong to the player, 4-7 to the opponent. The opponent is drawn on top. */
function laneY(d: number): number {
  const group = d >= 4 ? 0 : 1;
  return TOP + group * (GROUP_H + GROUP_GAP) + (d % 4) * (LANE_H + LANE_GAP);
}

function draw(canvas: HTMLCanvasElement, width: number, notes: ChartNote[], previewStart: number, previewEnd: number): void {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(HEIGHT * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${HEIGHT}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, HEIGHT);

  let last = 0;
  for (const n of notes) last = Math.max(last, n.t + (n.l ?? 0));
  const duration = Math.max(last, previewEnd, 1000) * 1.02;
  const plotW = Math.max(40, width - GUTTER - 10);
  const x = (t: number) => GUTTER + (Math.min(Math.max(t, 0), duration) / duration) * plotW;

  ctx.fillStyle = '#0d1117';
  for (let d = 0; d < 8; d++) ctx.fillRect(GUTTER, laneY(d), plotW, LANE_H);

  // The part of the song Freeplay plays while the capsule is selected.
  const from = x(previewStart);
  const to = Math.max(from + 1, x(previewEnd));
  ctx.fillStyle = 'rgba(163, 113, 247, 0.2)';
  ctx.fillRect(from, TOP - 3, to - from, PLOT_BOTTOM - TOP + 6);
  ctx.fillStyle = '#a371f7';
  ctx.fillRect(from, TOP - 3, 1.5, PLOT_BOTTOM - TOP + 6);
  ctx.fillRect(to - 1.5, TOP - 3, 1.5, PLOT_BOTTOM - TOP + 6);

  for (const n of notes) {
    if (!Number.isFinite(n.t) || !Number.isInteger(n.d) || n.d < 0 || n.d > 7) continue;
    const y = laneY(n.d);
    const nx = x(n.t);
    ctx.fillStyle = LANE_COLORS[n.d % 4] ?? '#8b949e';
    if (n.l && n.l > 0) {
      ctx.globalAlpha = 0.45;
      ctx.fillRect(nx, y + 3, Math.max(1, x(n.t + n.l) - nx), LANE_H - 6);
      ctx.globalAlpha = 1;
    }
    ctx.fillRect(nx - 1, y + 1, 2, LANE_H - 2);
  }

  ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8b949e';
  ctx.fillText('Opponent', 8, laneY(4) + GROUP_H / 2);
  ctx.fillText('Player', 8, laneY(0) + GROUP_H / 2);

  const step = STEPS_S.find((s) => ((s * 1000) / duration) * plotW >= 56) ?? STEPS_S[STEPS_S.length - 1]!;
  ctx.fillStyle = '#6e7681';
  ctx.textAlign = 'center';
  for (let t = 0; t <= duration; t += step * 1000) {
    const tx = Math.round(x(t)) + 0.5;
    ctx.fillRect(tx - 0.5, PLOT_BOTTOM + 2, 1, 3);
    ctx.fillText(formatTime(t), Math.min(Math.max(tx, GUTTER + 12), width - 14), PLOT_BOTTOM + 15);
  }
}

interface ChartStripProps {
  notes: ChartNote[];
  previewStart: number;
  previewEnd: number;
}

/** Note density of the converted chart, with the Freeplay preview window on top of it. */
export function ChartStrip({ notes, previewStart, previewEnd }: ChartStripProps) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => setWidth(Math.floor(el.clientWidth));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (canvas.current && width > 0) draw(canvas.current, width, notes, previewStart, previewEnd);
  }, [width, notes, previewStart, previewEnd]);

  const caption =
    notes.length === 0
      ? 'This chart has no notes.'
      : `${plural(notes.length, 'note')}. Freeplay previews ${formatTime(previewStart)} to ${formatTime(previewEnd)}.`;

  return (
    <div>
      {/* The canvas is taken out of the flow, so its pixel size can never push the column wider than the screen. */}
      <div ref={frame} className="relative overflow-hidden rounded-md border border-line bg-canvas-subtle" style={{ height: HEIGHT }}>
        <canvas ref={canvas} role="img" aria-label={`Note chart. ${caption}`} className="absolute left-0 top-0 block" />
      </div>
      <p className="mt-1.5 text-xs text-fg-subtle">{caption}</p>
    </div>
  );
}
