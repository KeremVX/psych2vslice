import type { CharacterSource, Diagnostic } from '../types/project';
import type { VSliceCharacter, VSliceCharacterAnimation } from '../types/vslice';
import { FORMAT_VERSIONS } from '../utils/constants';
import { asNumber, asVec2 } from '../utils/json';

/** The part a character plays in a song; decides flipping and camera sign conventions. */
export type CharacterRole = 'player' | 'opponent' | 'girlfriend';

export interface CharacterOptions {
  /** Resolved V-Slice character id (only used to derive the display name). */
  id: string;
  role: CharacterRole;
  /** Final asset path below `images/` (namespaced by the orchestrator). */
  assetPath: string;
  /** Resolved health-icon id (`images/icons/icon-<id>.png`). */
  iconId: string;
  flipXOverride?: boolean;
}

/** "bf-car" -> "Bf Car" */
export function displayName(id: string): string {
  const s = id
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
  return s || id;
}

/**
 * Psych `flip_x` says "this sheet natively faces left" (player-style sheets such as BF).
 * Psych then mirrors the sprite for the player role, so every character ends up facing
 * the centre of the screen. V-Slice applies `flipX` as written and does not know about
 * roles, so we bake the role in: opponents/GF keep `flip_x`, the player gets its inverse.
 */
export function resolveFlipX(flipX: boolean, role: CharacterRole): boolean {
  return role === 'player' ? !flipX : flipX;
}

export function convertCharacter(
  src: CharacterSource,
  opts: CharacterOptions,
): { json: VSliceCharacter; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const data = src.data;
  const warn = (message: string) => diagnostics.push({ severity: 'warning', scope: 'character', file: src.path, message });

  const animations: VSliceCharacterAnimation[] = [];
  for (const a of Array.isArray(data.animations) ? data.animations : []) {
    if (!a || typeof a.anim !== 'string' || typeof a.name !== 'string' || a.anim === '') {
      warn(`An animation in "${src.path}" has no "anim"/"name" and was skipped.`);
      continue;
    }
    const indices = Array.isArray(a.indices) ? a.indices.map((n) => asNumber(n, 0)).filter((n) => n >= 0) : [];
    animations.push({
      name: a.anim,
      prefix: a.name,
      ...(indices.length > 0 ? { frameIndices: indices } : {}),
      offsets: asVec2(a.offsets),
      looped: a.loop === true,
      frameRate: asNumber(a.fps, 24),
    });
  }

  const names = new Set(animations.map((a) => a.name));
  if (!names.has('idle') && !(names.has('danceLeft') && names.has('danceRight'))) {
    warn(`"${src.path}" has no "idle" (or danceLeft/danceRight) animation; V-Slice needs one to start the character.`);
  }
  const startingAnimation = names.has('idle') ? 'idle' : names.has('danceLeft') ? 'danceLeft' : (animations[0]?.name ?? 'idle');

  // Psych alternates danceLeft/danceRight every beat, otherwise it idles every 2 beats.
  const danceEvery = names.has('danceLeft') && names.has('danceRight') ? 1 : 2;

  // Psych holds a pose for ~1.1 * sing_duration steps; V-Slice `singTime` is also measured in steps.
  const singTime = Math.max(1, Math.round(asNumber(data.sing_duration, 4) * 1.1));

  // Camera: Psych subtracts the player's camera_position.x but adds it for everyone else.
  const [cx, cy] = asVec2(data.camera_position);
  const cameraOffsets: [number, number] = opts.role === 'player' ? [cx === 0 ? 0 : -cx, cy] : [cx, cy];

  const flipX = opts.flipXOverride ?? resolveFlipX(data.flip_x === true, opts.role);

  const json: VSliceCharacter = {
    version: FORMAT_VERSIONS.character,
    name: displayName(opts.id),
    renderType: src.image.atlasDir ? 'animateatlas' : 'sparrow',
    assetPath: opts.assetPath,
    scale: asNumber(data.scale, 1),
    healthIcon: { id: opts.iconId, isPixel: false },
    singTime,
    danceEvery,
    startingAnimation,
    offsets: asVec2(data.position),
    cameraOffsets,
    flipX,
    isPixel: data.no_antialiasing === true,
    animations,
  };
  return { json, diagnostics };
}
