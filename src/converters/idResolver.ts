import type { Analysis, CharacterSource, Diagnostic } from '../types/project';
import { STOCK_STAGE_MAP, VANILLA_CHARACTER_IDS, VANILLA_STAGE_IDS } from '../utils/constants';
import { slugify, uniqueId } from '../utils/ids';
import type { CharacterRole } from './characterConverter';

/** What one song asks for (Psych ids as written in the chart). */
export interface SongUsage {
  songName: string;
  player: string;
  opponent: string;
  girlfriend: string;
  stage: string;
}

/** Characters whose sheet is mirrored for the player role need a separate V-Slice file. */
export type FlipClass = 'player' | 'other';

export interface CharVariant {
  source: CharacterSource;
  cls: FlipClass;
  role: CharacterRole;
  id: string;
}

const NO_GIRLFRIEND = new Set(['', 'none', 'null']);

/**
 * Decides final V-Slice ids for characters and stages.
 *  - ids that collide with base-game ids get a `<modId>-` prefix so the mod never overrides vanilla content;
 *  - a character used both as player and as opponent/GF gets a `-player` twin, because V-Slice bakes
 *    the facing direction into the character file.
 */
export class IdMaps {
  readonly variants: CharVariant[] = [];
  readonly stageIds = new Map<string, string>();
  readonly diagnostics: Diagnostic[] = [];
  private readonly chars = new Map<string, string>();
  private readonly warned = new Set<string>();

  constructor(
    private readonly analysis: Analysis,
    private readonly modId: string,
    usage: SongUsage[],
  ) {
    this.buildCharacters(usage);
    this.buildStages();
  }

  private buildCharacters(usage: SongUsage[]): void {
    const roles = new Map<string, Set<CharacterRole>>();
    const note = (id: string, role: CharacterRole) => {
      const key = id.toLowerCase();
      const set = roles.get(key) ?? new Set<CharacterRole>();
      set.add(role);
      roles.set(key, set);
    };
    for (const u of usage) {
      note(u.player, 'player');
      note(u.opponent, 'opponent');
      if (!NO_GIRLFRIEND.has(u.girlfriend.toLowerCase())) note(u.girlfriend, 'girlfriend');
    }

    const used = new Set<string>();
    for (const source of this.analysis.characters) {
      const lower = source.id.toLowerCase();
      const r = roles.get(lower) ?? new Set<CharacterRole>(['opponent']);
      const slug = slugify(source.id, 'character');
      const base = VANILLA_CHARACTER_IDS.has(slug) ? `${this.modId}-${slug}` : slug;
      if (base !== slug) {
        this.diagnostics.push({
          severity: 'info',
          scope: 'character',
          file: source.path,
          message: `Character "${source.id}" was renamed to "${base}" so it does not override the base game's "${slug}".`,
        });
      }
      const wantsOther = r.has('opponent') || r.has('girlfriend');
      const wantsPlayer = r.has('player');
      if (wantsOther) {
        const id = uniqueId(base, used);
        this.chars.set(`${lower}|other`, id);
        this.variants.push({ source, cls: 'other', role: r.has('opponent') ? 'opponent' : 'girlfriend', id });
      }
      if (wantsPlayer) {
        const id = uniqueId(wantsOther ? `${base}-player` : base, used);
        this.chars.set(`${lower}|player`, id);
        this.variants.push({ source, cls: 'player', role: 'player', id });
      }
    }
  }

  private buildStages(): void {
    const used = new Set<string>();
    for (const stage of this.analysis.stages) {
      const slug = slugify(stage.id, 'stage');
      const vanilla = VANILLA_STAGE_IDS.has(slug.replace(/-/g, ''));
      const id = uniqueId(vanilla ? `${this.modId}-${slug}` : slug, used);
      if (vanilla) {
        this.diagnostics.push({
          severity: 'info',
          scope: 'stage',
          file: stage.path,
          message: `Stage "${stage.id}" was renamed to "${id}" so it does not override a base-game stage.`,
        });
      }
      this.stageIds.set(stage.id.toLowerCase(), id);
    }
  }

  /** Final character id for a Psych character name in the given facing class. */
  char(psychId: string, cls: FlipClass): string {
    if (NO_GIRLFRIEND.has(psychId.trim().toLowerCase())) return '';
    const lower = psychId.toLowerCase();
    const hit = this.chars.get(`${lower}|${cls}`) ?? this.chars.get(`${lower}|${cls === 'player' ? 'other' : 'player'}`);
    if (hit) return hit;
    const id = slugify(psychId, 'bf');
    if (!VANILLA_CHARACTER_IDS.has(id) && !this.warned.has(`c:${id}`)) {
      this.warned.add(`c:${id}`);
      this.diagnostics.push({
        severity: 'warning',
        scope: 'character',
        message: `Character "${psychId}" is used by a song but characters/${psychId}.json is not in the upload; the metadata still refers to "${id}", which must exist in your game.`,
      });
    }
    return id;
  }

  /** Final stage id: a converted stage, a stock Psych stage mapped to its V-Slice equivalent, or mainStage. */
  stage(name: string): string {
    const lower = (name || 'stage').toLowerCase();
    const own = this.stageIds.get(lower);
    if (own) return own;
    const stock = STOCK_STAGE_MAP[lower];
    if (stock) return stock;
    if (!this.warned.has(`s:${lower}`)) {
      this.warned.add(`s:${lower}`);
      this.diagnostics.push({
        severity: 'warning',
        scope: 'stage',
        message: `Stage "${name}" has no stages/${name}.json and is not a stock stage; "mainStage" is used instead.`,
      });
    }
    return 'mainStage';
  }

  /** Health-icon id and whether the icon file ships with the mod. */
  icon(source: CharacterSource): { id: string; ship: boolean } {
    const slug = slugify(source.iconName, 'face');
    if (!source.iconFile) {
      if (!VANILLA_CHARACTER_IDS.has(slug) && !this.warned.has(`i:${slug}`)) {
        this.warned.add(`i:${slug}`);
        this.diagnostics.push({
          severity: 'warning',
          scope: 'character',
          file: source.path,
          message: `Health icon "${source.iconName}" (images/icons/icon-${source.iconName}.png) was not found in the upload.`,
        });
      }
      return { id: slug, ship: false };
    }
    return { id: VANILLA_CHARACTER_IDS.has(slug) ? `${this.modId}-${slug}` : slug, ship: true };
  }
}
