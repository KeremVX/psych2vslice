import type { Diagnostic, OutputFile } from '../types/project';
import { isRecord } from '../utils/json';
import { isVersion, MIN_API_VERSION, olderThan } from '../utils/version';

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/**
 * Self-check of the generated JSON, run on every conversion: it re-reads what was written and
 * flags anything V-Slice would refuse or silently mishandle. Messages point at the generated file.
 */
export function validateOutputs(files: OutputFile[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  const json = new Map<string, unknown>();
  const add = (severity: Diagnostic['severity'], path: string, message: string) =>
    out.push({ severity, scope: 'validate', output: path, message: `${path}: ${message}` });

  for (const f of files) {
    if (f.type !== 'text' || f.language !== 'json') continue;
    try {
      json.set(f.path, JSON.parse(f.content));
    } catch (err) {
      add('error', f.path, `is not valid JSON (${err instanceof Error ? err.message : String(err)}). This is a converter bug; please report it.`);
    }
  }

  for (const [path, data] of json) {
    if (!isRecord(data)) {
      add('error', path, 'must be a JSON object.');
      continue;
    }
    if (path === '_polymod_meta.json') {
      for (const key of ['title', 'description', 'api_version', 'mod_version', 'license']) {
        if (!str(data[key])) add('error', path, `"${key}" is empty; Polymod needs it.`);
      }
      const api = data.api_version;
      if (str(api) && !isVersion(api)) add('error', path, `"api_version" must look like 0.8.0 (got "${api}").`);
      else if (str(api) && olderThan(api)) add('error', path, `"api_version" ${api} is older than ${MIN_API_VERSION}, which V-Slice refuses to load.`);
    } else if (/^data\/songs\/[^/]+\/[^/]+-metadata\.json$/.test(path)) {
      checkMetadata(path, data, json, add);
    } else if (/^data\/levels\/[^/]+\.json$/.test(path)) {
      if (!str(data.name)) add('error', path, '"name" is empty.');
      if (!Array.isArray(data.songs) || data.songs.length === 0) add('error', path, 'lists no songs, so nothing would appear in Freeplay.');
    } else if (/^data\/characters\/[^/]+\.json$/.test(path)) {
      checkCharacter(path, data, add);
    } else if (/^data\/stages\/[^/]+\.json$/.test(path)) {
      for (const slot of ['bf', 'dad', 'gf']) {
        const c = isRecord(data.characters) ? data.characters[slot] : undefined;
        if (!isRecord(c) || !Array.isArray(c.position)) add('error', path, `has no position for the "${slot}" character slot.`);
      }
    }
  }
  return out;
}

type Add = (severity: Diagnostic['severity'], path: string, message: string) => void;

function checkMetadata(path: string, data: Record<string, unknown>, all: Map<string, unknown>, add: Add): void {
  if (!str(data.songName)) add('error', path, '"songName" is empty.');
  const changes = Array.isArray(data.timeChanges) ? data.timeChanges : [];
  const first = changes[0];
  if (!isRecord(first) || first.t !== 0 || !num(first.bpm) || first.bpm <= 0) {
    add('error', path, 'the first time change must start at t = 0 with a BPM above 0.');
  }
  const play = isRecord(data.playData) ? data.playData : {};
  const difficulties = Array.isArray(play.difficulties) ? (play.difficulties as unknown[]).filter(str) : [];
  if (difficulties.length === 0) add('error', path, 'no difficulty is enabled, so the song cannot be played.');
  const chars = isRecord(play.characters) ? play.characters : {};
  for (const role of ['player', 'opponent']) {
    if (!str(chars[role])) add('error', path, `no ${role} character is set.`);
  }
  if (!str(play.stage)) add('error', path, 'no stage is set.');
  const ratings = isRecord(play.ratings) ? play.ratings : {};
  for (const d of difficulties) {
    if (!num(ratings[d])) add('warning', path, `no Freeplay rating for "${d}".`);
  }
  if (num(play.previewStart) && num(play.previewEnd) && play.previewEnd <= play.previewStart) {
    add('warning', path, 'the Freeplay preview ends before it starts.');
  }

  const chartPath = path.replace(/-metadata\.json$/, '-chart.json');
  const chart = all.get(chartPath);
  if (!isRecord(chart)) {
    add('error', path, `its chart (${chartPath}) is missing.`);
    return;
  }
  const notes = isRecord(chart.notes) ? chart.notes : {};
  const speeds = isRecord(chart.scrollSpeed) ? chart.scrollSpeed : {};
  for (const d of difficulties) {
    const list = notes[d];
    if (!Array.isArray(list) || list.length === 0) {
      add('warning', chartPath, `difficulty "${d}" has no notes.`);
      continue;
    }
    if (!num(speeds[d]) || speeds[d] <= 0) add('error', chartPath, `difficulty "${d}" has no scroll speed.`);
    let previous = -Infinity;
    let unsorted = false;
    for (const n of list) {
      if (!isRecord(n) || !num(n.t) || !num(n.d) || !Number.isInteger(n.d) || n.d < 0 || n.d > 7 || n.t < 0) {
        add('error', chartPath, `difficulty "${d}" holds an invalid note ${JSON.stringify(n)}.`);
        break;
      }
      if (n.t < previous) unsorted = true;
      previous = n.t;
    }
    if (unsorted) add('warning', chartPath, `the notes of "${d}" are not sorted by time.`);
  }
}

function checkCharacter(path: string, data: Record<string, unknown>, add: Add): void {
  if (!str(data.assetPath)) add('error', path, '"assetPath" is empty.');
  const animations = Array.isArray(data.animations) ? data.animations : [];
  const names = new Set(animations.map((a) => (isRecord(a) ? a.name : undefined)));
  if (!names.has('idle')) add('warning', path, 'has no "idle" animation, so the character will not move to the beat.');
  const missing = ['singLEFT', 'singDOWN', 'singUP', 'singRIGHT'].filter((n) => !names.has(n));
  if (missing.length > 0) add('warning', path, `is missing the ${missing.join(', ')} animation(s); those notes will not animate.`);
}
