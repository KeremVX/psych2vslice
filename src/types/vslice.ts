/**
 * Type definitions for the V-Slice (FNF 0.8.x) data files we emit.
 *
 * IMPORTANT: V-Slice parses its JSON strictly (unknown fields make an entry fail
 * to load), so the converters only ever emit fields that exist in these types.
 */

export interface VSliceTimeChange {
  /** Time of the change in milliseconds. */
  t: number;
  bpm: number;
  /** Time-signature numerator. */
  n: number;
  /** Time-signature denominator. */
  d: number;
  /** Beat tuplets. */
  bt: number[];
}

export interface VSliceSongCharacters {
  player: string;
  girlfriend: string;
  opponent: string;
  instrumental: string;
  altInstrumentals: string[];
}

export interface VSlicePlayData {
  songVariations: string[];
  difficulties: string[];
  characters: VSliceSongCharacters;
  stage: string;
  noteStyle: string;
  ratings: Record<string, number>;
  album?: string;
  /** Freeplay preview range in milliseconds. */
  previewStart: number;
  previewEnd: number;
}

export interface VSliceMetadata {
  version: string;
  songName: string;
  artist: string;
  charter?: string;
  timeFormat: 'ms';
  timeChanges: VSliceTimeChange[];
  playData: VSlicePlayData;
  generatedBy: string;
}

export interface VSliceNote {
  /** Time in ms. */
  t: number;
  /** 0-3 = player strumline, 4-7 = opponent strumline. */
  d: number;
  /** Sustain length in ms. */
  l: number;
  /** Note kind. */
  k?: string;
}

export interface VSliceEvent {
  t: number;
  e: string;
  v?: Record<string, unknown>;
}

export interface VSliceChart {
  version: string;
  scrollSpeed: Record<string, number>;
  events: VSliceEvent[];
  notes: Record<string, VSliceNote[]>;
  generatedBy: string;
}

export interface VSliceLevelProp {
  assetPath: string;
  scale: number;
  offsets: [number, number];
  animations: Array<{ name: string; prefix: string; frameRate: number }>;
}

export interface VSliceLevel {
  version: string;
  name: string;
  titleAsset: string;
  background: string;
  songs: string[];
  visible: boolean;
  props: VSliceLevelProp[];
}

export interface VSliceCharacterAnimation {
  name: string;
  prefix: string;
  frameIndices?: number[];
  offsets: [number, number];
  looped: boolean;
  frameRate: number;
}

export interface VSliceCharacter {
  version: string;
  name: string;
  renderType: 'sparrow' | 'packer' | 'animateatlas' | 'multisparrow';
  assetPath: string;
  scale: number;
  healthIcon: { id: string; isPixel: boolean };
  singTime: number;
  danceEvery: number;
  startingAnimation: string;
  offsets: [number, number];
  cameraOffsets: [number, number];
  flipX: boolean;
  isPixel: boolean;
  animations: VSliceCharacterAnimation[];
}

export interface VSliceStageProp {
  name: string;
  assetPath: string;
  zIndex: number;
  position: [number, number];
  scale: [number, number];
  scroll: [number, number];
  alpha?: number;
  isPixel?: boolean;
}

export interface VSliceStageCharacter {
  zIndex: number;
  /** Feet position: bottom-centre of the character sprite. */
  position: [number, number];
  cameraOffsets: [number, number];
  scale?: number;
}

export interface VSliceStage {
  version: string;
  name: string;
  cameraZoom: number;
  props: VSliceStageProp[];
  characters: { bf: VSliceStageCharacter; dad: VSliceStageCharacter; gf: VSliceStageCharacter };
}

export interface PolymodMeta {
  title: string;
  description: string;
  contributors: Array<{ name: string }>;
  api_version: string;
  mod_version: string;
  license: string;
}
