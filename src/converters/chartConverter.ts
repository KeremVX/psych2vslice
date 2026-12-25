import type { PsychSong } from '../types/psych';
import type { ChartSource, Diagnostic, SongSettings, SongSource } from '../types/project';
import type { VSliceChart, VSliceMetadata, VSliceNote } from '../types/vslice';
import {
  DEFAULT_PREVIEW_END,
  DEFAULT_RATINGS,
  FALLBACK_RATING,
  FORMAT_VERSIONS,
  GENERATED_BY,
  PSYCH_DEFAULT_NOTE_TYPES,
} from '../utils/constants';
import { pickPrimary, sortDifficulties } from '../utils/difficulty';
import { slugify } from '../utils/ids';
import { asNumber } from '../utils/json';
import { clamp, round } from '../utils/timing';
import { buildSectionFocusEvents, convertEvents, sortEvents, type UnconvertedEvent } from './eventConverter';
import { buildTimeline } from './timeline';

/** V-Slice ids the metadata has to reference (already collision-resolved by the orchestrator). */
export interface ChartIds {
  player: string;
  opponent: string;
  girlfriend: string;
  stage: string;
}

export interface NoteConversion {
  notes: VSliceNote[];
  /** Note kinds written to the chart and how often each occurs. */
  kinds: Record<string, number>;
  skipped: number;
}

export interface ChartConversion {
  metadata: VSliceMetadata;
  chart: VSliceChart;
  diagnostics: Diagnostic[];
  unconverted: UnconvertedEvent[];
  noteKinds: Record<string, number>;
  /** True when sections/notes asked for alternate sing animations. */
  usesAltAnimation: boolean;
  stats: { charts: number; notes: number; events: number };
}

/** Psych stores either the type name, a legacy index into the default list, or `true` (alt). */
export function resolveNoteType(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (typeof raw === 'number') return PSYCH_DEFAULT_NOTE_TYPES[raw] ?? '';
  if (raw === true) return 'Alt Animation';
  return '';
}

/**
 * Psych `noteData` 0-3 belongs to the side that `mustHitSection` selects, 4-7 to the other side.
 * V-Slice `d` is 0-3 for the player strumline and 4-7 for the opponent strumline.
 */
export function convertNotes(song: Pick<PsychSong, 'notes'>): NoteConversion {
  const notes: VSliceNote[] = [];
  const kinds: Record<string, number> = {};
  let skipped = 0;

  for (const section of song.notes) {
    const mustHit = section.mustHitSection === true;
    for (const raw of section.sectionNotes ?? []) {
      if (!Array.isArray(raw)) {
        skipped++;
        continue;
      }
      const time = asNumber(raw[0], NaN);
      const data = Math.floor(asNumber(raw[1], NaN));
      if (!Number.isFinite(time) || !Number.isFinite(data) || data < 0 || data > 7) {
        skipped++;
        continue;
      }
      const sustain = asNumber(raw[2], 0);
      const isPlayer = data > 3 ? !mustHit : mustHit;
      let type = resolveNoteType(raw[3]);
      if (!isPlayer && section.altAnim && !type) type = 'Alt Animation';

      const note: VSliceNote = { t: round(time), d: (isPlayer ? 0 : 4) + (data % 4), l: sustain > 0 ? round(sustain) : 0 };
      if (type) {
        const kind = slugify(type, 'custom');
        note.k = kind;
        kinds[kind] = (kinds[kind] ?? 0) + 1;
      }
      notes.push(note);
    }
  }
  notes.sort((a, b) => a.t - b.t || a.d - b.d);
  return { notes, kinds, skipped };
}

/** End of the last note (including its sustain) in ms. */
export function estimateSongLengthMs(song: Pick<PsychSong, 'notes'>): number {
  let end = 0;
  for (const section of song.notes ?? []) {
    for (const n of section.sectionNotes ?? []) {
      if (!Array.isArray(n)) continue;
      end = Math.max(end, asNumber(n[0], 0) + Math.max(0, asNumber(n[2], 0)));
    }
  }
  return Math.round(end);
}

function validateChart(chart: ChartSource, out: Diagnostic[]): boolean {
  const { song, path } = chart;
  if (!Array.isArray(song.notes) || song.notes.length === 0) {
    out.push({
      severity: 'error',
      scope: 'chart',
      file: path,
      message: `"${path}" has no sections (song.notes is missing or empty) - difficulty "${chart.difficulty}" was skipped.`,
    });
    return false;
  }
  const missing = song.notes.filter((s) => typeof s.mustHitSection !== 'boolean').length;
  if (missing > 0) {
    out.push({
      severity: 'error',
      scope: 'chart',
      file: path,
      message: `${missing} of ${song.notes.length} sections have no "mustHitSection". Psych treats them as opponent-focused, and so does this conversion, but the notes and camera may be swapped; check the chart.`,
    });
  }
  if (!(asNumber(song.bpm, 0) > 0)) {
    out.push({ severity: 'warning', scope: 'chart', file: path, message: `"${path}" has no valid "bpm"; 100 was assumed.` });
  }
  if (!(asNumber(song.speed, 0) > 0)) {
    out.push({ severity: 'warning', scope: 'chart', file: path, message: `"${path}" has no valid "speed"; 1.0 was assumed.` });
  }
  return true;
}

export type ChartResult = ({ ok: true } & ChartConversion) | { ok: false; diagnostics: Diagnostic[] };

/** Converts every enabled difficulty of a song into one V-Slice metadata + chart pair. */
export function convertSongCharts(source: SongSource, settings: SongSettings, ids: ChartIds): ChartResult {
  const diagnostics: Diagnostic[] = [];
  const enabled = source.charts.filter((c) => settings.difficulties.includes(c.difficulty));
  const usable = enabled.filter((c) => validateChart(c, diagnostics));
  if (usable.length === 0) {
    diagnostics.push({ severity: 'error', scope: 'chart', message: `Song "${source.name}" has no usable chart and was skipped.` });
    return { ok: false, diagnostics };
  }

  const primary = pickPrimary(usable);
  const timeline = buildTimeline(primary.song);
  const focusEvents = buildSectionFocusEvents(timeline);
  const embedded = primary.song.events ?? [];
  const converted = convertEvents([...embedded, ...source.globalEvents], timeline);
  const events = sortEvents([...focusEvents, ...converted.events]);

  const notes: Record<string, VSliceNote[]> = {};
  const scrollSpeed: Record<string, number> = {};
  const noteKinds: Record<string, number> = {};
  let totalNotes = 0;

  for (const chart of usable) {
    const result = convertNotes(chart.song);
    notes[chart.difficulty] = result.notes;
    scrollSpeed[chart.difficulty] = round(asNumber(chart.song.speed, 0) > 0 ? asNumber(chart.song.speed, 1) : 1);
    totalNotes += result.notes.length;
    for (const [k, v] of Object.entries(result.kinds)) noteKinds[k] = (noteKinds[k] ?? 0) + v;
    if (result.skipped > 0) {
      diagnostics.push({
        severity: 'warning',
        scope: 'chart',
        file: chart.path,
        message: `${result.skipped} malformed or non-4K notes in "${chart.path}" were skipped.`,
      });
    }
    if (chart !== primary) {
      const otherFocus = JSON.stringify(buildSectionFocusEvents(buildTimeline(chart.song)));
      const otherEvents = JSON.stringify(chart.song.events ?? []);
      if (otherFocus !== JSON.stringify(focusEvents) || otherEvents !== JSON.stringify(embedded)) {
        diagnostics.push({
          severity: 'warning',
          scope: 'chart',
          file: chart.path,
          message: `Difficulty "${chart.difficulty}" has different camera/events than "${primary.difficulty}". V-Slice shares events between difficulties, so those of "${primary.difficulty}" are used.`,
        });
      }
    }
  }

  const difficulties = sortDifficulties(usable.map((c) => c.difficulty));
  const ratings: Record<string, number> = {};
  for (const d of difficulties) {
    ratings[d] = clamp(Math.round(settings.ratings[d] ?? DEFAULT_RATINGS[d] ?? FALLBACK_RATING), 0, 10);
  }

  const previewStart = Math.max(0, Math.round(settings.previewStart));
  let previewEnd = Math.round(settings.previewEnd);
  if (previewEnd <= previewStart) {
    previewEnd = previewStart + DEFAULT_PREVIEW_END;
    diagnostics.push({
      severity: 'info',
      scope: 'freeplay',
      message: `Preview end of "${settings.songName}" was not after its start; set to ${previewEnd} ms.`,
    });
  }

  const metadata: VSliceMetadata = {
    version: FORMAT_VERSIONS.metadata,
    songName: settings.songName,
    artist: settings.artist,
    ...(settings.charter ? { charter: settings.charter } : {}),
    timeFormat: 'ms',
    timeChanges: timeline.timeChanges,
    playData: {
      songVariations: [],
      difficulties,
      characters: {
        player: ids.player,
        girlfriend: ids.girlfriend,
        opponent: ids.opponent,
        instrumental: '',
        altInstrumentals: [],
      },
      stage: ids.stage,
      noteStyle: settings.noteStyle,
      ratings,
      ...(settings.album ? { album: settings.album } : {}),
      previewStart,
      previewEnd,
    },
    generatedBy: GENERATED_BY,
  };

  const chart: VSliceChart = { version: FORMAT_VERSIONS.chart, scrollSpeed, events, notes, generatedBy: GENERATED_BY };
  const usesAltAnimation = Object.keys(noteKinds).includes('alt-animation');

  return {
    ok: true,
    metadata,
    chart,
    diagnostics,
    unconverted: converted.unconverted,
    noteKinds,
    usesAltAnimation,
    stats: { charts: usable.length, notes: totalNotes, events: events.length },
  };
}
