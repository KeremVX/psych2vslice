import type { PsychEventEntry } from '../types/psych';
import type { VSliceEvent } from '../types/vslice';
import { asNumber } from '../utils/json';
import { round, stepMs } from '../utils/timing';
import { cameraTarget, type Timeline } from './timeline';

export interface UnconvertedEvent {
  t: number;
  name: string;
  value1: unknown;
  value2: unknown;
}

export interface EventConversion {
  events: VSliceEvent[];
  unconverted: UnconvertedEvent[];
}

const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v)).trim();

/** Psych "Play Animation" target: dad / gf / boyfriend by name or by index (1 = dad, 2 = gf). */
function animTarget(v: unknown): 'bf' | 'dad' | 'gf' {
  const s = str(v).toLowerCase();
  if (s === 'dad' || s === 'opponent') return 'dad';
  if (s === 'gf' || s === 'girlfriend') return 'gf';
  const n = parseInt(s, 10);
  if (n === 1) return 'dad';
  if (n === 2) return 'gf';
  return 'bf';
}

/** FocusCamera events for every section whose camera target differs from the previous one. */
export function buildSectionFocusEvents(timeline: Timeline): VSliceEvent[] {
  const events: VSliceEvent[] = [];
  let previous = -1;
  for (const s of timeline.sections) {
    const target = cameraTarget(s.section);
    if (target !== previous) events.push({ t: round(s.start), e: 'FocusCamera', v: { char: target } });
    previous = target;
  }
  return events;
}

/**
 * Converts Psych chart events. Supported: Camera Follow Pos, Play Animation,
 * Hey!, Change Scroll Speed. Everything else is returned in `unconverted` so the UI can
 * report it and the exporter can keep a copy in `_psych2vslice/`.
 */
export function convertEvents(entries: PsychEventEntry[], timeline: Timeline): EventConversion {
  const events: VSliceEvent[] = [];
  const unconverted: UnconvertedEvent[] = [];

  for (const entry of entries) {
    if (!Array.isArray(entry) || typeof entry[0] !== 'number' || !Array.isArray(entry[1])) continue;
    const t = round(entry[0]);
    for (const sub of entry[1]) {
      if (!Array.isArray(sub)) continue;
      const name = str(sub[0]);
      const v1 = sub[1];
      const v2 = sub[2];
      switch (name.toLowerCase()) {
        case 'camera follow pos': {
          const x = parseFloat(str(v1));
          const y = parseFloat(str(v2));
          if (Number.isFinite(x) && Number.isFinite(y)) {
            events.push({ t, e: 'FocusCamera', v: { char: -1, x, y } });
          } else {
            // Blank values release the forced position: go back to the section's target.
            const section = timeline.sectionAt(t);
            events.push({ t, e: 'FocusCamera', v: { char: section ? cameraTarget(section.section) : 0 } });
          }
          break;
        }
        case 'play animation': {
          const anim = str(v1);
          if (!anim) break;
          events.push({ t, e: 'PlayAnimation', v: { target: animTarget(v2), anim, force: true } });
          break;
        }
        case 'hey!': {
          // Psych: BF -> "hey", GF -> "cheer", anything else (default) -> both. The duration (value 2) has no equivalent:
          // V-Slice lets the animation finish and then returns to idle by itself.
          const who = str(v1).toLowerCase();
          const onlyBf = who === 'bf' || who === 'boyfriend' || who === '0';
          const onlyGf = who === 'gf' || who === 'girlfriend' || who === '1';
          if (!onlyGf) events.push({ t, e: 'PlayAnimation', v: { target: 'bf', anim: 'hey', force: true } });
          if (!onlyBf) events.push({ t, e: 'PlayAnimation', v: { target: 'gf', anim: 'cheer', force: true } });
          break;
        }
        case 'change scroll speed': {
          const scroll = asNumber(str(v1), 1);
          const seconds = Math.max(0, asNumber(str(v2), 0));
          const steps = (seconds * 1000) / stepMs(timeline.bpmAt(t));
          events.push({
            t,
            e: 'ScrollSpeed',
            v: { scroll, duration: round(steps, 2), ease: seconds > 0 ? 'linear' : 'INSTANT', absolute: false },
          });
          break;
        }
        default:
          unconverted.push({ t, name, value1: v1, value2: v2 });
      }
    }
  }
  return { events, unconverted };
}

/** Stable sort by time; FocusCamera first on ties so explicit follow events win. */
export function sortEvents(events: VSliceEvent[]): VSliceEvent[] {
  return events
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.t - b.e.t || a.i - b.i)
    .map((x) => x.e);
}
