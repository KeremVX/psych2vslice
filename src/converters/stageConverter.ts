import type { Diagnostic, StageSource } from '../types/project';
import type { PsychStageObject } from '../types/psych';
import type { VSliceStage, VSliceStageProp } from '../types/vslice';
import { FORMAT_VERSIONS } from '../utils/constants';
import { asNumber, asVec2, isRecord } from '../utils/json';
import { round } from '../utils/timing';
import { displayName } from './characterConverter';

/** Size of the sprite standing in a character slot; used to convert top-left to feet positions. */
export interface SlotSize {
  w: number;
  h: number;
  scale: number;
  /** False when no spritesheet could be measured and a default was assumed. */
  measured: boolean;
}

export interface StageOptions {
  id: string;
  /** Namespace folder below `shared/images/` ("my-mod"). */
  assetBase: string;
  slots: { bf: SlotSize; dad: SlotSize; gf: SlotSize };
}

export interface StageConversion {
  json: VSliceStage;
  diagnostics: Diagnostic[];
  /** Images referenced by props: Psych key (below `images/`) -> output key (below `shared/images/`). */
  images: Array<{ key: string; outputKey: string }>;
}

/** Camera offsets V-Slice applies on top of the character midpoint; Psych hard-codes the same numbers. */
const BASE_CAMERA = { bf: [-100, -100], dad: [150, -100], gf: [0, 0] } as const;

/** Psych stage positions are the sprite's top-left corner; V-Slice wants the feet (bottom-centre). */
function toFeet(topLeft: [number, number], slot: SlotSize): [number, number] {
  return [round(topLeft[0] + (slot.w * slot.scale) / 2, 2), round(topLeft[1] + slot.h * slot.scale, 2)];
}

function pairOf(v: unknown, fallback: [number, number]): [number, number] {
  if (typeof v === 'number') return [v, v];
  return asVec2(v, fallback);
}

function convertObject(o: PsychStageObject, index: number, base: string): VSliceStageProp | null {
  if (!isRecord(o) || typeof o.image !== 'string' || o.image === '') return null;
  const pos = Array.isArray(o.position) ? asVec2(o.position) : ([asNumber(o.x, 0), asNumber(o.y, 0)] as [number, number]);
  const prop: VSliceStageProp = {
    name: typeof o.name === 'string' && o.name ? o.name : `prop${index}`,
    assetPath: `${base}/${o.image}`,
    zIndex: (index + 1) * 10,
    position: pos,
    scale: pairOf(o.scale, [1, 1]),
    scroll: pairOf(o.scroll ?? o.scrollFactor, [1, 1]),
  };
  if (typeof o.alpha === 'number' && o.alpha !== 1) prop.alpha = o.alpha;
  if (o.antialiasing === false) prop.isPixel = true;
  return prop;
}

export function convertStage(src: StageSource, opts: StageOptions): StageConversion {
  const diagnostics: Diagnostic[] = [];
  const data = src.data;
  const images: StageConversion['images'] = [];
  const base = `${opts.assetBase}/stages/${opts.id}`;

  const props: VSliceStageProp[] = [];
  (Array.isArray(data.objects) ? data.objects : []).forEach((o, i) => {
    const prop = convertObject(o, props.length, base);
    if (!prop) return;
    images.push({ key: (o as PsychStageObject).image as string, outputKey: prop.assetPath });
    props.push(prop);
  });

  if (props.length === 0) {
    diagnostics.push({
      severity: 'info',
      scope: 'stage',
      file: src.path,
      message: `Stage "${src.id}" defines no sprites in JSON (Psych builds them in Lua). Only camera zoom and character positions were converted${src.luaPath ? '; the Lua script was converted to a scripted stage' : ''}.`,
    });
  }

  for (const slot of ['bf', 'dad', 'gf'] as const) {
    if (!opts.slots[slot].measured) {
      diagnostics.push({
        severity: 'warning',
        scope: 'stage',
        file: src.path,
        message: `Could not measure the ${slot} sprite for stage "${src.id}"; a default size was assumed, so its feet position may need manual adjustment.`,
      });
    }
  }

  const bf = toFeet(asVec2(data.boyfriend, [770, 100]), opts.slots.bf);
  const dad = toFeet(asVec2(data.opponent, [100, 100]), opts.slots.dad);
  const gf = toFeet(asVec2(data.girlfriend, [400, 130]), opts.slots.gf);
  const cam = (key: 'camera_boyfriend' | 'camera_opponent' | 'camera_girlfriend', who: 'bf' | 'dad' | 'gf') => {
    const [x, y] = asVec2(data[key]);
    return [BASE_CAMERA[who][0] + x, BASE_CAMERA[who][1] + y] as [number, number];
  };

  const json: VSliceStage = {
    version: FORMAT_VERSIONS.stage,
    name: displayName(opts.id),
    cameraZoom: asNumber(data.defaultZoom, 0.9),
    props,
    characters: {
      bf: { zIndex: 300, position: bf, cameraOffsets: cam('camera_boyfriend', 'bf') },
      dad: { zIndex: 200, position: dad, cameraOffsets: cam('camera_opponent', 'dad') },
      gf: { zIndex: 100, position: gf, cameraOffsets: cam('camera_girlfriend', 'gf') },
    },
  };
  return { json, diagnostics, images };
}
