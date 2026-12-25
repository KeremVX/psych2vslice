import type { ConversionResult, Diagnostic, OutputFile, OutputGroup, Severity, TextOutput } from '../types/project';
import { isRecord } from './json';
import { basename } from './paths';

export function textFile(result: ConversionResult | null, path: string): TextOutput | undefined {
  const f = result?.files.find((x) => x.path === path);
  return f && f.type === 'text' ? f : undefined;
}

/* ------------------------------------------------------------------ */
/* report.json                                                          */
/* ------------------------------------------------------------------ */

export interface ReportSong {
  key: string;
  name: string;
  id: string;
}

export interface ReportCharacter {
  psych: string;
  vslice: string;
  role: string;
}

/** The small machine-readable report that the converter writes next to the mod. */
export function readReport(result: ConversionResult | null): { songs: ReportSong[]; characters: ReportCharacter[] } {
  const empty = { songs: [], characters: [] };
  const file = textFile(result, '_psych2vslice/report.json');
  if (!file) return empty;
  try {
    const data: unknown = JSON.parse(file.content);
    if (!isRecord(data)) return empty;
    return {
      songs: Array.isArray(data.songs) ? (data.songs as ReportSong[]) : [],
      characters: Array.isArray(data.characters) ? (data.characters as ReportCharacter[]) : [],
    };
  } catch {
    return empty;
  }
}

export interface ChartNote {
  t: number;
  d: number;
  l?: number;
}

/** Notes of one difficulty, parsed from a generated chart file. */
export function readChartNotes(chartJson: string | undefined, difficulty: string): ChartNote[] {
  if (!chartJson) return [];
  try {
    const data: unknown = JSON.parse(chartJson);
    if (!isRecord(data) || !isRecord(data.notes)) return [];
    const list = data.notes[difficulty];
    return Array.isArray(list) ? (list as ChartNote[]) : [];
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* File explorer                                                        */
/* ------------------------------------------------------------------ */

export const GROUP_LABELS: Record<OutputGroup, string> = {
  polymod: 'Mod',
  level: 'Levels',
  metadata: 'Song metadata',
  chart: 'Charts',
  character: 'Characters',
  stage: 'Stages',
  script: 'Scripts',
  audio: 'Audio',
  image: 'Images',
  report: 'Report',
};

export interface FileGroup {
  group: OutputGroup;
  label: string;
  files: OutputFile[];
}

/** Groups files by their output group, keeping the order in which the groups first appear. */
export function groupFiles(files: OutputFile[]): FileGroup[] {
  const map = new Map<OutputGroup, FileGroup>();
  for (const file of files) {
    let entry = map.get(file.group);
    if (!entry) {
      entry = { group: file.group, label: GROUP_LABELS[file.group], files: [] };
      map.set(file.group, entry);
    }
    entry.files.push(file);
  }
  return [...map.values()];
}

/** Files that are worth showing first: the level, one song's metadata and chart, and the Polymod meta. */
export function defaultTabs(files: OutputFile[]): string[] {
  const firstText = (group: OutputGroup) => files.find((f) => f.group === group && f.type === 'text')?.path;
  const meta = files.find((f) => f.path === '_polymod_meta.json')?.path;
  return [firstText('level'), firstText('metadata'), firstText('chart'), meta].filter((p): p is string => Boolean(p));
}

/**
 * Keeps open tabs alive when a setting renames files (a new song id, say): a tab whose path is gone
 * moves to the brand-new file at the same position within its group, and is dropped when there is none.
 */
export function remapTabs(paths: string[], prev: OutputFile[], next: OutputFile[]): string[] {
  const listByGroup = (files: OutputFile[]) => {
    const map = new Map<OutputGroup, string[]>();
    for (const f of files) {
      const list = map.get(f.group);
      if (list) list.push(f.path);
      else map.set(f.group, [f.path]);
    }
    return map;
  };
  const nextPaths = new Set(next.map((f) => f.path));
  const before = listByGroup(prev);
  const after = listByGroup(next);
  const groupOf = new Map(prev.map((f) => [f.path, f.group] as const));
  const out: string[] = [];
  for (const path of paths) {
    if (nextPaths.has(path)) {
      out.push(path);
      continue;
    }
    const group = groupOf.get(path);
    const old = group ? before.get(group) : undefined;
    const index = old ? old.indexOf(path) : -1;
    const successor = group && index >= 0 ? after.get(group)?.[index] : undefined;
    if (successor && !old?.includes(successor)) out.push(successor);
  }
  return [...new Set(out)];
}

/** Short labels for paths: the file name, or the whole path when two names collide. */
export function labelPaths(paths: string[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const p of paths) counts.set(basename(p), (counts.get(basename(p)) ?? 0) + 1);
  return new Map(paths.map((p) => [p, (counts.get(basename(p)) ?? 0) > 1 ? p : basename(p)] as const));
}

/* ------------------------------------------------------------------ */
/* Diagnostics                                                          */
/* ------------------------------------------------------------------ */

export const SEVERITY_ORDER: Severity[] = ['error', 'warning', 'info'];

export function countSeverities(list: Diagnostic[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const d of list) counts[d.severity]++;
  return counts;
}

/** Errors first, then warnings, then notes; the original order is kept within each. */
export function sortDiagnostics(list: Diagnostic[]): Diagnostic[] {
  const rank = (d: Diagnostic) => SEVERITY_ORDER.indexOf(d.severity);
  return list
    .map((d, i) => ({ d, i }))
    .sort((a, b) => rank(a.d) - rank(b.d) || a.i - b.i)
    .map((x) => x.d);
}

const SCOPE_LABELS: Record<string, string> = { json: 'JSON', lua: 'Lua', validate: 'Validation', io: 'Files' };

export function scopeLabel(scope: string): string {
  return SCOPE_LABELS[scope] ?? scope.charAt(0).toUpperCase() + scope.slice(1);
}
