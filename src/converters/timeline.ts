import type { PsychSection, PsychSong } from '../types/psych';
import type { VSliceTimeChange } from '../types/vslice';
import { asNumber } from '../utils/json';
import { round } from '../utils/timing';

/** One Psych section placed on the absolute (millisecond) timeline. */
export interface SectionInfo {
  index: number;
  start: number;
  end: number;
  beats: number;
  bpm: number;
  section: PsychSection;
}

export interface Timeline {
  sections: SectionInfo[];
  /** V-Slice `timeChanges` (BPM and time-signature changes). */
  timeChanges: VSliceTimeChange[];
  bpmAt(t: number): number;
  sectionAt(t: number): SectionInfo | undefined;
}

/** Length of a Psych section in beats (`sectionBeats`, legacy `lengthInSteps`, default 4). */
export function sectionBeatsOf(section: PsychSection): number {
  if (typeof section.sectionBeats === 'number' && section.sectionBeats > 0) return section.sectionBeats;
  if (typeof section.lengthInSteps === 'number' && section.lengthInSteps > 0) return section.lengthInSteps / 4;
  return 4;
}

function makeChange(t: number, bpm: number, n: number): VSliceTimeChange {
  return { t, bpm: round(bpm), n, d: 4, bt: Array.from({ length: n }, () => 4) };
}

/**
 * Replays Psych's `Conductor.mapBPMChanges`: BPM only changes at sections that set
 * `changeBPM`, and every section lasts `sectionBeats * 60000 / bpm` milliseconds.
 * Sections whose length is not 4 beats become time-signature changes in V-Slice so
 * measure lines in the V-Slice chart editor still match the Psych sections.
 */
export function buildTimeline(song: Pick<PsychSong, 'bpm' | 'notes'>): Timeline {
  const rawBpm = asNumber(song.bpm, 100);
  let bpm = rawBpm > 0 ? rawBpm : 100;
  let numerator = 4;
  let t = 0;
  const timeChanges: VSliceTimeChange[] = [makeChange(0, bpm, 4)];
  const sections: SectionInfo[] = [];

  (song.notes ?? []).forEach((section, index) => {
    let changed = false;
    const sectionBpm = asNumber(section.bpm, NaN);
    if (section.changeBPM && sectionBpm > 0 && sectionBpm !== bpm) {
      bpm = sectionBpm;
      changed = true;
    }
    const beats = sectionBeatsOf(section);
    const wantedN = Number.isInteger(beats) && beats >= 1 && beats <= 32 ? beats : numerator;
    if (wantedN !== numerator) {
      numerator = wantedN;
      changed = true;
    }
    if (changed) {
      const last = timeChanges[timeChanges.length - 1];
      if (round(last.t) === round(t)) {
        last.bpm = round(bpm);
        last.n = numerator;
        last.bt = Array.from({ length: numerator }, () => 4);
      } else {
        timeChanges.push(makeChange(round(t), bpm, numerator));
      }
    }
    const length = (beats * 60000) / bpm;
    sections.push({ index, start: t, end: t + length, beats, bpm, section });
    t += length;
  });

  return {
    sections,
    timeChanges,
    bpmAt(at: number): number {
      let current = timeChanges[0].bpm;
      for (const c of timeChanges) if (c.t <= at + 1e-6) current = c.bpm;
      return current;
    },
    sectionAt(at: number): SectionInfo | undefined {
      if (sections.length === 0) return undefined;
      let found = sections[0];
      for (const s of sections) {
        if (s.start <= at + 1e-6) found = s;
        else break;
      }
      return found;
    },
  };
}

/** V-Slice FocusCamera `char`: 0 = player (BF), 1 = opponent, 2 = girlfriend. */
export function cameraTarget(section: PsychSection): 0 | 1 | 2 {
  if (section.gfSection) return 2;
  return section.mustHitSection ? 0 : 1;
}
