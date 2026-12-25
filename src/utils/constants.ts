export const APP_NAME = 'Psych2VSlice';
export const APP_VERSION = '1.0.0';
export const GENERATED_BY = `${APP_NAME} v${APP_VERSION}`;

/**
 * Data-format versions written into the generated files.
 * V-Slice validates them with semver ranges (e.g. "2.2.x"), so patch levels are forgiving.
 */
export const FORMAT_VERSIONS = {
  metadata: '2.2.2',
  chart: '2.0.0',
  level: '1.0.0',
  character: '1.0.0',
  stage: '1.0.1',
} as const;

/**
 * Polymod `api_version`. V-Slice refuses mods whose api_version is older than 0.6.3,
 * and the official modding docs use 0.8.0 for the current game.
 */
export const DEFAULT_API_VERSION = '0.8.0';
export const DEFAULT_MOD_VERSION = '1.0.0';
export const DEFAULT_LICENSE = 'All Rights Reserved';

export const DEFAULT_ALBUM = 'volume1';
export const DEFAULT_NOTE_STYLE = 'funkin';
export const DEFAULT_PREVIEW_START = 0;
export const DEFAULT_PREVIEW_END = 15000;

/** Difficulties are listed in this order in Freeplay; unknown ones go last. */
export const DIFFICULTY_ORDER = ['easy', 'normal', 'hard'];
export const DEFAULT_RATINGS: Record<string, number> = { easy: 1, normal: 3, hard: 5 };
export const FALLBACK_RATING = 3;

/** Psych's built-in note-type list; old charts store the *index* instead of the name. */
export const PSYCH_DEFAULT_NOTE_TYPES = ['', 'Alt Animation', 'Hey!', 'Hurt Note', 'GF Sing', 'No Animation'];

/** Folders that mark a directory as a Psych Engine mod root. */
export const PSYCH_ROOT_FOLDERS = [
  'data',
  'characters',
  'stages',
  'songs',
  'images',
  'scripts',
  'weeks',
  'sounds',
  'music',
  'custom_events',
  'custom_notetypes',
];

/** Psych folders we know exist but cannot convert; reported to the user. */
export const UNSUPPORTED_FOLDERS = ['shaders', 'videos', 'fonts', 'custom_events', 'custom_notetypes'];

/** Base-game character ids. Converted characters colliding with these get a mod prefix. */
export const VANILLA_CHARACTER_IDS = new Set([
  'bf', 'bf-car', 'bf-christmas', 'bf-dark', 'bf-dead', 'bf-holding-gf', 'bf-pixel', 'bf-pixel-dead',
  'bf-pixel-opponent', 'bf-tankmen', 'dad', 'gf', 'gf-car', 'gf-christmas', 'gf-dark', 'gf-pixel',
  'gf-tankmen', 'mom', 'mom-car', 'monster', 'monster-christmas', 'parents-christmas', 'pico',
  'pico-playable', 'pico-blazin', 'pico-christmas', 'pico-dark', 'senpai', 'senpai-angry', 'spirit',
  'spooky', 'spooky-dark', 'tankman', 'tankman-bloody', 'darnell', 'darnell-blazin', 'nene',
  'nene-blazin', 'nene-dark', 'nene-christmas',
]);

/** Base-game stage ids (case-insensitive compare is done by the caller). */
export const VANILLA_STAGE_IDS = new Set([
  'mainstage', 'mainstageerect', 'spookymansion', 'spookymansionerect', 'phillytrain', 'phillytrainerect',
  'phillyblazin', 'limoride', 'limorideerect', 'mallxmas', 'mallxmaserect', 'mallevil', 'school',
  'schoolerect', 'schoolevil', 'tankmanbattlefield', 'tankmanbattlefielderect', 'phillystreets',
  'phillystreetserect',
]);

/** Base-game song ids. A converted song with one of these ids would replace the original. */
export const VANILLA_SONG_IDS = new Set([
  'tutorial', 'bopeebo', 'fresh', 'dadbattle', 'spookeez', 'south', 'monster', 'pico', 'philly-nice',
  'blammed', 'satin-panties', 'high', 'milf', 'cocoa', 'eggnog', 'winter-horrorland', 'senpai', 'roses',
  'thorns', 'ugh', 'guns', 'stress', 'darnell', 'lit-up', '2hot', 'blazin',
]);

/** Psych stage names -> the closest V-Slice stage id for songs that use a stock Psych stage. */
export const STOCK_STAGE_MAP: Record<string, string> = {
  stage: 'mainStage',
  spooky: 'spookyMansion',
  philly: 'phillyTrain',
  limo: 'limoRide',
  mall: 'mallXmas',
  mallevil: 'mallEvil',
  school: 'school',
  schoolevil: 'schoolEvil',
  tank: 'tankmanBattlefield',
};
