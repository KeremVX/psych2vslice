import type {
  Analysis,
  CharacterSource,
  ChartSource,
  Diagnostic,
  ImageInfo,
  RootCandidate,
  ScriptSource,
  SongSource,
  StageSource,
  VFile,
  WeekSource,
} from '../types/project';
import type { PsychCharacter, PsychEventEntry, PsychPack, PsychSong, PsychStage, PsychWeek } from '../types/psych';
import { PSYCH_ROOT_FOLDERS, UNSUPPORTED_FOLDERS } from '../utils/constants';
import { slugify } from '../utils/ids';
import { isRecord, parseJsonLoose } from '../utils/json';
import { basename, dirname, extname, stripExt } from '../utils/paths';
import { frameSizeForPrefix, parseSparrowXml } from '../utils/sparrow';
import { VirtualFs } from './vfs';

/* ------------------------------------------------------------------ */
/* Mod root detection                                                   */
/* ------------------------------------------------------------------ */

/** Finds folders that directly contain Psych folders (data/, characters/, ...), best first. */
export function detectRoots(files: VFile[]): RootCandidate[] {
  const known = new Set(PSYCH_ROOT_FOLDERS);
  const found = new Map<string, Set<string>>();
  for (const f of files) {
    const parts = f.path.split('/');
    for (let i = 0; i < Math.min(parts.length - 1, 4); i++) {
      const name = parts[i].toLowerCase();
      if (!known.has(name)) continue;
      const root = parts.slice(0, i).join('/');
      const set = found.get(root) ?? new Set<string>();
      set.add(name);
      found.set(root, set);
    }
  }
  return [...found]
    // "Mod/images" only shows up because of images/characters; a folder that is itself a Psych folder is never a mod root.
    .filter(([root]) => !known.has(basename(root).toLowerCase()))
    .map(([root, set]) => ({ root, score: set.size }))
    .sort((a, b) => b.score - a.score || a.root.split('/').length - b.root.split('/').length);
}

/* ------------------------------------------------------------------ */
/* Shape checks                                                         */
/* ------------------------------------------------------------------ */

function extractSong(value: unknown): PsychSong | null {
  if (!isRecord(value)) return null;
  const raw = isRecord(value.song) ? value.song : value;
  if (!Array.isArray(raw.notes)) return null;
  const song = raw as unknown as PsychSong;
  song.notes = song.notes.map((s) => ({ ...s, sectionNotes: Array.isArray(s?.sectionNotes) ? s.sectionNotes : [] }));
  if (typeof song.song !== 'string') song.song = '';
  if (typeof song.player1 !== 'string') song.player1 = 'bf';
  if (typeof song.player2 !== 'string') song.player2 = 'dad';
  return song;
}

function extractEvents(value: unknown): PsychEventEntry[] {
  if (!isRecord(value)) return [];
  const raw = isRecord(value.song) ? value.song : value;
  return Array.isArray(raw.events) ? (raw.events as PsychEventEntry[]) : [];
}

const isCharacter = (v: unknown): v is PsychCharacter =>
  isRecord(v) && Array.isArray(v.animations) && typeof v.image === 'string';
const isWeek = (v: unknown): v is PsychWeek => isRecord(v) && Array.isArray(v.songs) && !('animations' in v);
const isStage = (v: unknown): v is PsychStage =>
  isRecord(v) && ['boyfriend', 'opponent', 'girlfriend', 'defaultZoom', 'objects'].some((k) => k in v) && !('animations' in v);
/** A loose pack.json; "name" alone is far too common (V-Slice characters have one too), so require Psych-only keys. */
const isPack = (v: unknown): v is PsychPack =>
  isRecord(v) && ('runsGlobally' in v || 'restart' in v || ('name' in v && 'description' in v && 'color' in v)) && !('songs' in v);

const prettify = (s: string) => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/* ------------------------------------------------------------------ */
/* Main analysis                                                         */
/* ------------------------------------------------------------------ */

export interface AnalyzeOptions {
  /** Force a mod root instead of the detected one. */
  root?: string;
  /** Used as the mod name when the root has no folder name (e.g. the zip's file name). */
  fallbackName?: string;
}

export async function analyzeFiles(files: VFile[], options: AnalyzeOptions = {}): Promise<Analysis> {
  const diagnostics: Diagnostic[] = [];
  const rootCandidates = detectRoots(files);
  const root = options.root ?? rootCandidates[0]?.root ?? '';
  const fs = new VirtualFs(files).rebase(root);
  const rootName = (root ? basename(root) : options.fallbackName) || 'psych-mod';
  const claimed = new Set<string>();
  const claim = (f: VFile) => claimed.add(f.path.toLowerCase());

  const readJson = async (f: VFile): Promise<unknown | undefined> => {
    const parsed = parseJsonLoose(await f.text());
    if (parsed.ok) return parsed.value;
    diagnostics.push({ severity: 'error', scope: 'json', file: f.path, message: `"${f.path}" is not valid JSON (${parsed.error}); it was skipped.` });
    return undefined;
  };
  const jsonIn = (dir: string) => fs.listDir(dir).filter((f) => extname(f.path) === '.json');

  /* ---- pack.json ---- */
  let pack: PsychPack | undefined;
  const packFile = fs.get('pack.json');
  if (packFile) {
    const v = await readJson(packFile);
    if (isRecord(v)) pack = v as PsychPack;
    claim(packFile);
  }
  const packIcon = fs.get('pack.png');

  /* ---- songs: data/<song>/<song>[-difficulty].json ---- */
  const songs: SongSource[] = [];
  const addChart = (key: string, name: string, chart: ChartSource) => {
    let song = songs.find((s) => s.key === key);
    if (!song) {
      song = { key, name, charts: [], globalEvents: [] };
      songs.push(song);
    }
    if (song.charts.some((c) => c.difficulty === chart.difficulty)) {
      diagnostics.push({ severity: 'warning', scope: 'chart', file: chart.path, message: `Two charts map to difficulty "${chart.difficulty}" of "${name}"; "${chart.path}" was ignored.` });
      return;
    }
    song.charts.push(chart);
  };

  for (const folder of fs.listSubdirs('data')) {
    const lower = folder.toLowerCase();
    let eventsFile: unknown;
    for (const f of jsonIn(`data/${folder}`)) {
      const stem = stripExt(basename(f.path)).toLowerCase();
      const value = await readJson(f);
      claim(f);
      if (value === undefined) continue;
      if (stem === 'events') {
        eventsFile = value;
        continue;
      }
      const song = extractSong(value);
      if (!song) continue;
      const difficulty = stem === lower ? 'normal' : stem.startsWith(`${lower}-`) ? slugify(stem.slice(lower.length + 1)) : slugify(stem);
      addChart(slugify(folder), song.song || prettify(folder), { difficulty, path: f.path, song });
    }
    const target = songs.find((s) => s.key === slugify(folder));
    if (target && eventsFile) target.globalEvents = extractEvents(eventsFile);
  }

  /* ---- characters ---- */
  const characters: CharacterSource[] = [];
  const addCharacter = async (f: VFile, value: PsychCharacter) => {
    const id = stripExt(basename(f.path));
    const image = await resolveImage(fs, value, claim);
    if (!image.png && !image.atlasDir) {
      diagnostics.push({ severity: 'warning', scope: 'character', file: f.path, message: `Character "${id}" refers to images/${value.image}.png, which is not in the upload.` });
    }
    const iconName = typeof value.healthicon === 'string' && value.healthicon ? value.healthicon : id;
    const iconFile = fs.get(`images/icons/icon-${iconName}.png`) ?? fs.get(`images/icons/${iconName}.png`);
    if (iconFile) claim(iconFile);
    characters.push({ id, path: f.path, data: value, image, iconName, iconFile });
  };
  for (const f of jsonIn('characters')) {
    const value = await readJson(f);
    claim(f);
    if (value === undefined) continue;
    if (!isCharacter(value)) {
      diagnostics.push({ severity: 'warning', scope: 'character', file: f.path, message: `"${f.path}" has no "animations"/"image"; it does not look like a Psych character and was skipped.` });
      continue;
    }
    await addCharacter(f, value);
  }

  /* ---- stages ---- */
  const stages: StageSource[] = [];
  for (const f of jsonIn('stages')) {
    const value = await readJson(f);
    claim(f);
    if (value === undefined) continue;
    const id = stripExt(basename(f.path));
    stages.push({ id, path: f.path, data: isRecord(value) ? (value as PsychStage) : {}, luaPath: fs.get(`stages/${id}.lua`)?.path });
  }
  for (const f of fs.listDir('stages').filter((x) => extname(x.path) === '.lua')) {
    const id = stripExt(basename(f.path));
    if (!stages.some((s) => s.id.toLowerCase() === id.toLowerCase())) stages.push({ id, path: f.path, data: {}, luaPath: f.path });
  }

  /* ---- weeks ---- */
  const weeks: WeekSource[] = [];
  for (const f of jsonIn('weeks')) {
    const value = await readJson(f);
    claim(f);
    if (value === undefined) continue;
    if (!isWeek(value)) {
      diagnostics.push({ severity: 'warning', scope: 'week', file: f.path, message: `"${f.path}" has no "songs" list; it was skipped.` });
      continue;
    }
    const id = stripExt(basename(f.path));
    const titleImage = fs.get(`images/storymenu/${id}.png`);
    weeks.push({ id, path: f.path, data: value, titleImage });
  }

  /* ---- loose JSON files (individual uploads without a Psych folder layout) ---- */
  for (const f of fs.all()) {
    if (extname(f.path) !== '.json' || claimed.has(f.path.toLowerCase())) continue;
    const top = f.path.split('/')[0].toLowerCase();
    if (['images', 'sounds', 'music', 'shaders', 'fonts', 'videos'].includes(top) || basename(f.path).startsWith('_polymod')) continue;
    const value = await readJson(f);
    claim(f);
    if (value === undefined) continue;
    const stem = stripExt(basename(f.path));
    const song = extractSong(value);
    if (song && stem.toLowerCase() === 'events') {
      if (songs.length === 1) songs[0].globalEvents = extractEvents(value);
    } else if (song) {
      const key = slugify(song.song || stem);
      const rest = stem.toLowerCase().startsWith(key) ? stem.slice(key.length).replace(/^-/, '') : '';
      addChart(key, song.song || prettify(stem), { difficulty: rest ? slugify(rest) : 'normal', path: f.path, song });
    } else if (isCharacter(value)) await addCharacter(f, value);
    else if (isWeek(value)) weeks.push({ id: stem, path: f.path, data: value, titleImage: fs.get(`images/storymenu/${stem}.png`) });
    else if (isStage(value)) stages.push({ id: stem, path: f.path, data: value, luaPath: fs.get(`${dirname(f.path)}/${stem}.lua`)?.path });
    else if (isPack(value)) pack = value;
    else diagnostics.push({ severity: 'info', scope: 'json', file: f.path, message: `"${f.path}" was not recognised as a Psych chart, character, stage or week and was ignored.` });
  }

  /* ---- audio ---- */
  const all = fs.all();
  for (const song of songs) {
    const folders = [song.key, slugify(song.name)];
    const find = (name: string): VFile | undefined => {
      for (const folder of folders) {
        const hit = fs.get(`songs/${folder}/${name}`);
        if (hit) return hit;
      }
      const loose = all.filter((f) => basename(f.path).toLowerCase() === name.toLowerCase());
      return loose.find((f) => slugify(basename(dirname(f.path))) === song.key) ?? (songs.length === 1 ? loose[0] : undefined);
    };
    song.inst = find('Inst.ogg');
    song.voices = find('Voices.ogg');
    song.voicesPlayer = find('Voices-Player.ogg');
    song.voicesOpponent = find('Voices-Opponent.ogg');
    for (const f of [song.inst, song.voices, song.voicesPlayer, song.voicesOpponent]) if (f) claim(f);
    if (!song.inst) {
      const alt = all.find((f) => /^inst\.(mp3|wav|flac)$/i.test(basename(f.path)) && (songs.length === 1 || slugify(basename(dirname(f.path))) === song.key));
      if (alt) diagnostics.push({ severity: 'warning', scope: 'audio', file: alt.path, message: `"${alt.path}" is not an .ogg file. V-Slice needs OGG Vorbis audio; convert it to Inst.ogg first.` });
    }
  }

  /* ---- scripts ---- */
  const scripts: ScriptSource[] = [];
  for (const f of all.filter((x) => extname(x.path) === '.lua')) {
    const parts = f.path.split('/');
    const top = parts[0].toLowerCase();
    if (top === 'custom_events' || top === 'custom_notetypes') continue;
    let scope: ScriptSource['scope'] = 'global';
    let target: string | undefined;
    if (top === 'stages' && parts.length === 2) {
      scope = 'stage';
      target = stripExt(parts[1]).toLowerCase();
    } else if ((top === 'data' || top === 'songs') && parts.length >= 3) {
      scope = 'song';
      target = slugify(parts[1]);
    }
    scripts.push({ path: f.path, text: await f.text(), scope, target });
  }

  /* ---- everything else ---- */
  const skipImageDirs = ['storymenu', 'mainmenu', 'menubackgrounds', 'credits', 'icons', 'achievements', 'loading'];
  const otherImages = fs
    .listRecursive('images')
    .filter((f) => !claimed.has(f.path.toLowerCase()) && !skipImageDirs.includes((f.path.split('/')[1] ?? '').toLowerCase()) && /\.(png|jpe?g|xml|json|txt)$/i.test(f.path));
  const rootDirs = fs.listSubdirs('').map((d) => d.toLowerCase());
  const unsupportedFolders = UNSUPPORTED_FOLDERS.filter((d) => rootDirs.includes(d));

  if (songs.length === 0) {
    diagnostics.push({ severity: 'warning', scope: 'chart', message: 'No Psych charts were found (expected data/<song>/<song>.json). Only characters, stages and scripts will be converted.' });
  }
  if (rootCandidates.length > 1 && !options.root) {
    diagnostics.push({ severity: 'info', scope: 'upload', message: `Found ${rootCandidates.length} possible mod folders; using "${root || '(top level)'}". Pick another one in the summary panel if that is wrong.` });
  }

  return {
    fs,
    root,
    rootCandidates,
    rootName,
    pack,
    packIcon,
    songs,
    characters,
    stages,
    weeks,
    scripts,
    otherImages,
    sounds: fs.listRecursive('sounds'),
    music: fs.listRecursive('music'),
    unsupportedFolders,
    diagnostics,
  };
}

/** Locates the spritesheet / atlas of a character and measures its idle frame. */
async function resolveImage(fs: VirtualFs, character: PsychCharacter, claim: (f: VFile) => void): Promise<ImageInfo> {
  const key = character.image.replace(/\\/g, '/').replace(/^\/+/, '');
  const png = fs.get(`images/${key}.png`);
  const xml = fs.get(`images/${key}.xml`);
  const atlas = fs.get(`images/${key}/Animation.json`);
  const info: ImageInfo = { key, png, xml, atlasDir: atlas ? dirname(atlas.path) : undefined, frameWidth: 0, frameHeight: 0 };
  if (png) claim(png);
  if (xml) claim(xml);
  if (atlas) for (const f of fs.listRecursive(info.atlasDir as string)) claim(f);

  if (xml) {
    const frames = parseSparrowXml(await xml.text());
    const anims = character.animations ?? [];
    const anim = anims.find((a) => a.anim === 'idle') ?? anims.find((a) => a.anim === 'danceLeft') ?? anims[0];
    const size = (anim && frameSizeForPrefix(frames, anim.name)) || (frames[0] ? { w: frames[0].frameWidth, h: frames[0].frameHeight } : null);
    if (size) {
      info.frameWidth = size.w;
      info.frameHeight = size.h;
    }
  }
  return info;
}
