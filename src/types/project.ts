import type { VFile, VirtualFs } from '../io/vfs';
import type {
  PsychCharacter,
  PsychEventEntry,
  PsychPack,
  PsychSong,
  PsychStage,
  PsychWeek,
} from './psych';

export type { VFile } from '../io/vfs';

/* ------------------------------------------------------------------ */
/* Diagnostics                                                         */
/* ------------------------------------------------------------------ */

export type Severity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  severity: Severity;
  /** Where it came from: "chart", "character", "stage", "lua", "assets", ... */
  scope: string;
  message: string;
  /** Source file the problem relates to (path inside the mod). */
  file?: string;
  /** Generated file the problem relates to (path inside the V-Slice mod); lets the UI jump to it. */
  output?: string;
}

/* ------------------------------------------------------------------ */
/* Analysis: what we found inside the uploaded Psych mod                */
/* ------------------------------------------------------------------ */

export interface ChartSource {
  /** Lower-case difficulty id: "easy", "normal", "hard", or a custom one. */
  difficulty: string;
  path: string;
  song: PsychSong;
}

export interface SongSource {
  /** Slug of the song (Psych folder name); used as the default V-Slice song id. */
  key: string;
  /** Display name from the chart (`song.song`). */
  name: string;
  charts: ChartSource[];
  /** Events from `data/<song>/events.json`. */
  globalEvents: PsychEventEntry[];
  inst?: VFile;
  voices?: VFile;
  voicesPlayer?: VFile;
  voicesOpponent?: VFile;
}

export interface ImageInfo {
  /** Path below `images/` without extension ("characters/BOYFRIEND"). */
  key: string;
  png?: VFile;
  xml?: VFile;
  /** Folder holding an Animate Atlas export (Animation.json + spritemap). */
  atlasDir?: string;
  /** Logical size of the idle frame (0 when it could not be measured). */
  frameWidth: number;
  frameHeight: number;
}

export interface CharacterSource {
  /** File name without `.json`. */
  id: string;
  path: string;
  data: PsychCharacter;
  image: ImageInfo;
  /** `healthicon` field (falls back to the character id). */
  iconName: string;
  iconFile?: VFile;
}

export interface StageSource {
  id: string;
  path: string;
  data: PsychStage;
  luaPath?: string;
}

export interface WeekSource {
  id: string;
  path: string;
  data: PsychWeek;
  titleImage?: VFile;
}

export interface ScriptSource {
  path: string;
  text: string;
  scope: 'song' | 'stage' | 'global';
  /** Song key (scope "song") or stage id (scope "stage"). */
  target?: string;
}

export interface RootCandidate {
  /** Folder (inside the upload) that looks like a Psych mod root; '' = the upload itself. */
  root: string;
  /** Number of known Psych folders (data/, characters/, ...) found directly below it. */
  score: number;
}

export interface Analysis {
  fs: VirtualFs;
  /** Mod root that was analysed, and every other candidate found in the upload. */
  root: string;
  rootCandidates: RootCandidate[];
  /** Best guess for the mod folder name. */
  rootName: string;
  pack?: PsychPack;
  packIcon?: VFile;
  songs: SongSource[];
  characters: CharacterSource[];
  stages: StageSource[];
  weeks: WeekSource[];
  scripts: ScriptSource[];
  /** Images not claimed by a character/icon/week: copied for use by scripts. */
  otherImages: VFile[];
  sounds: VFile[];
  music: VFile[];
  /** Names of Psych folders that were found but cannot be converted. */
  unsupportedFolders: string[];
  diagnostics: Diagnostic[];
}

/* ------------------------------------------------------------------ */
/* Settings (editable in the UI)                                        */
/* ------------------------------------------------------------------ */

export interface SongSettings {
  /** V-Slice song id (folder / file names). */
  id: string;
  songName: string;
  artist: string;
  charter: string;
  album: string;
  noteStyle: string;
  difficulties: string[];
  /** Freeplay difficulty ratings (1-10). */
  ratings: Record<string, number>;
  /** Freeplay preview range in ms. */
  previewStart: number;
  previewEnd: number;
}

export interface ModSettings {
  modId: string;
  title: string;
  description: string;
  author: string;
  license: string;
  apiVersion: string;
  modVersion: string;
  /** Display name of the generated level (Freeplay group / Story week). */
  levelName: string;
  /** Show the level in the Story menu (needs a week image; otherwise Freeplay-only). */
  showInStoryMenu: boolean;
  /** Create one level per Psych week instead of a single level. */
  preserveWeeks: boolean;
  /** Copy images no JSON refers to (needed by converted Lua scripts). */
  includeUnusedImages: boolean;
  /** Build Freeplay capsule icons from health icons (browser only). */
  generateFreeplayIcons: boolean;
  /** Convert Lua scripts to HScript stubs. */
  transpileLua: boolean;
}

export interface ConvertSettings {
  mod: ModSettings;
  /** Keyed by `SongSource.key`. */
  songs: Record<string, SongSettings>;
  /** Per-character overrides keyed by Psych character id. */
  characters: Record<string, { flipX?: boolean }>;
}

/* ------------------------------------------------------------------ */
/* Conversion output                                                    */
/* ------------------------------------------------------------------ */

export type OutputGroup =
  | 'metadata'
  | 'chart'
  | 'level'
  | 'character'
  | 'stage'
  | 'script'
  | 'polymod'
  | 'audio'
  | 'image'
  | 'report';

export interface TextOutput {
  path: string;
  type: 'text';
  group: OutputGroup;
  language: 'json' | 'hxc' | 'text';
  content: string;
}

export interface BinaryOutput {
  path: string;
  type: 'binary';
  group: OutputGroup;
  /** A file from the upload, or a producer for generated binaries (icons); `null` skips the file. */
  source: VFile | (() => Promise<Uint8Array | null>);
}

export type OutputFile = TextOutput | BinaryOutput;

export interface ConversionStats {
  songs: number;
  charts: number;
  notes: number;
  events: number;
  characters: number;
  stages: number;
  scripts: number;
  files: number;
}

export interface ConversionResult {
  files: OutputFile[];
  diagnostics: Diagnostic[];
  stats: ConversionStats;
}
