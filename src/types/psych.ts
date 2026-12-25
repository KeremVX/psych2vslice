/**
 * Type definitions for the Psych Engine (0.6 / 0.7 / 1.0) data files we read.
 * Everything is intentionally permissive: real-world mods contain hand-edited,
 * partially filled files, so the converters validate and default values themselves.
 */

/** `[strumTimeMs, noteData (0-7), sustainLengthMs, noteType?]` */
export type PsychNote = [number, number, number, (string | number | boolean)?, ...unknown[]];

export interface PsychSection {
  sectionNotes: PsychNote[];
  /** Newer charts. A section is `sectionBeats` beats long (default 4). */
  sectionBeats?: number;
  /** Legacy charts: 16 steps = 4 beats. */
  lengthInSteps?: number;
  mustHitSection?: boolean;
  gfSection?: boolean;
  bpm?: number;
  changeBPM?: boolean;
  altAnim?: boolean;
  typeOfSection?: number;
}

/** `[timeMs, [[eventName, value1, value2], ...]]` */
export type PsychEventEntry = [number, Array<[string, unknown, unknown]>];

export interface PsychSong {
  song: string;
  notes: PsychSection[];
  events?: PsychEventEntry[];
  bpm: number;
  needsVoices?: boolean;
  speed: number;
  player1: string;
  player2: string;
  gfVersion?: string;
  /** Legacy name for `gfVersion`. */
  player3?: string;
  stage?: string;
  arrowSkin?: string;
  splashSkin?: string;
  offset?: number;
}

export interface PsychAnimation {
  /** Animation name used by the game ("singLEFT"). */
  anim: string;
  /** Sparrow prefix / Animate Atlas symbol ("BF NOTE LEFT0"). */
  name: string;
  fps?: number;
  loop?: boolean;
  indices?: number[];
  offsets?: number[];
}

export interface PsychCharacter {
  animations: PsychAnimation[];
  /** Path below `images/`, without extension ("characters/BOYFRIEND"). */
  image: string;
  position?: number[];
  healthicon?: string;
  /** `true` means the sheet natively faces left (player-style sheet). */
  flip_x?: boolean;
  healthbar_colors?: number[];
  camera_position?: number[];
  sing_duration?: number;
  scale?: number;
  no_antialiasing?: boolean;
  vocals_file?: string;
}

/** Psych 1.0 stage-editor object. Shape is best-effort. */
export interface PsychStageObject {
  type?: string;
  name?: string;
  image?: string;
  x?: number;
  y?: number;
  position?: number[];
  scale?: number | number[];
  scroll?: number[];
  scrollFactor?: number[];
  alpha?: number;
  antialiasing?: boolean;
  flipX?: boolean;
  angle?: number;
  [key: string]: unknown;
}

export interface PsychStage {
  directory?: string;
  defaultZoom?: number;
  isPixelStage?: boolean;
  boyfriend?: number[];
  girlfriend?: number[];
  opponent?: number[];
  hide_girlfriend?: boolean;
  camera_boyfriend?: number[];
  camera_opponent?: number[];
  camera_girlfriend?: number[];
  camera_speed?: number;
  objects?: PsychStageObject[];
}

export interface PsychWeek {
  /** `[songName, healthIconId, [r, g, b]]` */
  songs: Array<[string, string, number[]?]>;
  weekCharacters?: string[];
  weekBackground?: string;
  weekBefore?: string;
  storyName?: string;
  weekName?: string;
  startUnlocked?: boolean;
  hideStoryMode?: boolean;
  hideFreeplay?: boolean;
  difficulties?: string;
}

/** `pack.json` at the mod root. */
export interface PsychPack {
  name?: string;
  description?: string;
  restart?: boolean;
  runsGlobally?: boolean;
  color?: number[];
}
