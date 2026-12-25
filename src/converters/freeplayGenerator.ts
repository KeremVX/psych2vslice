import type { Diagnostic, ModSettings, SongSettings, SongSource, StageSource, VFile, WeekSource } from '../types/project';
import type { VSliceLevel } from '../types/vslice';
import {
  DEFAULT_ALBUM,
  DEFAULT_NOTE_STYLE,
  DEFAULT_PREVIEW_END,
  DEFAULT_RATINGS,
  FALLBACK_RATING,
  FORMAT_VERSIONS,
  VANILLA_SONG_IDS,
} from '../utils/constants';
import { pickPrimary, sortDifficulties } from '../utils/difficulty';
import { slugify } from '../utils/ids';
import { clamp } from '../utils/timing';
import { estimateSongLengthMs } from './chartConverter';
import { displayName } from './characterConverter';

const VANILLA_LEVEL_IDS = new Set(['tutorial', 'week1', 'week2', 'week3', 'week4', 'week5', 'week6', 'week7', 'weekend1']);
const DEFAULT_LEVEL_BACKGROUND = '#F9CF51';

/** Editable defaults for one song, shown in the Freeplay & Song Settings Inspector. */
export function defaultSongSettings(
  source: SongSource,
  ctx: { modId: string; stages: StageSource[] },
): SongSettings {
  const primary = pickPrimary(source.charts);
  const difficulties = sortDifficulties(source.charts.map((c) => c.difficulty));
  const ratings: Record<string, number> = {};
  for (const d of difficulties) ratings[d] = DEFAULT_RATINGS[d] ?? FALLBACK_RATING;

  const stageName = (primary?.song.stage ?? 'stage').toLowerCase();
  const stage = ctx.stages.find((s) => s.id.toLowerCase() === stageName);
  const pixel = stage ? stage.data.isPixelStage === true : /^school/.test(stageName);

  const length = primary ? estimateSongLengthMs(primary.song) : 0;
  return {
    id: VANILLA_SONG_IDS.has(source.key) ? `${ctx.modId}-${source.key}` : source.key,
    songName: source.name,
    artist: 'Unknown',
    charter: '',
    album: DEFAULT_ALBUM,
    noteStyle: pixel ? 'pixel' : DEFAULT_NOTE_STYLE,
    difficulties,
    ratings,
    previewStart: 0,
    previewEnd: length > 0 ? clamp(length, 5000, DEFAULT_PREVIEW_END) : DEFAULT_PREVIEW_END,
  };
}

export interface BuiltLevel {
  id: string;
  json: VSliceLevel;
  /** Psych week image to copy to `images/storymenu/titles/<id>.png`. */
  titleImage?: VFile;
}

function toHex(rgb: number[] | undefined): string {
  if (!rgb || rgb.length < 3) return DEFAULT_LEVEL_BACKGROUND;
  const h = (n: number) => clamp(Math.round(Number(n) || 0), 0, 255).toString(16).padStart(2, '0');
  return `#${h(rgb[0])}${h(rgb[1])}${h(rgb[2])}`.toUpperCase();
}

/**
 * Builds the V-Slice level(s). Every song must belong to a level to show up in Freeplay;
 * levels are `visible: false` unless the user asked for Story Mode and a title image exists,
 * so the songs appear in Freeplay without needing a Story Mode week.
 */
export function buildLevels(input: {
  mod: ModSettings;
  weeks: WeekSource[];
  songs: Array<{ key: string; name: string; id: string }>;
}): { levels: BuiltLevel[]; diagnostics: Diagnostic[] } {
  const { mod, weeks, songs } = input;
  const diagnostics: Diagnostic[] = [];
  const levels: BuiltLevel[] = [];
  const assigned = new Set<string>();
  const usedIds = new Set<string>();

  const makeLevel = (id: string, name: string, ids: string[], background: string, titleImage?: VFile): BuiltLevel => {
    const wantsStory = mod.showInStoryMenu;
    if (wantsStory && !titleImage) {
      diagnostics.push({
        severity: 'warning',
        scope: 'level',
        message: `Level "${name}" has no Psych week image (images/storymenu/<week>.png), so it stays hidden from Story Mode; its songs still appear in Freeplay.`,
      });
    }
    return {
      id,
      titleImage,
      json: {
        version: FORMAT_VERSIONS.level,
        name,
        titleAsset: `storymenu/titles/${id}`,
        background,
        songs: ids,
        visible: wantsStory && titleImage !== undefined,
        props: [],
      },
    };
  };

  if (mod.preserveWeeks && weeks.length > 0) {
    for (const week of weeks) {
      const wanted = new Set(week.data.songs.map((s) => slugify(String(s[0]))));
      const ids = songs.filter((s) => wanted.has(slugify(s.name)) || wanted.has(s.key)).map((s) => s.id);
      if (ids.length === 0) continue;
      songs.filter((s) => ids.includes(s.id)).forEach((s) => assigned.add(s.key));
      let id = slugify(week.id);
      if (VANILLA_LEVEL_IDS.has(id)) id = `${mod.modId}-${id}`;
      for (let n = 2; usedIds.has(id); n++) id = `${slugify(week.id)}-${n}`;
      usedIds.add(id);
      if (week.data.hideFreeplay) {
        diagnostics.push({
          severity: 'info',
          scope: 'level',
          message: `Week "${week.id}" had hideFreeplay set; V-Slice cannot hide individual songs, so they will appear in Freeplay.`,
        });
      }
      const name = String(week.data.storyName || week.data.weekName || displayName(week.id));
      levels.push(makeLevel(id, name, ids, toHex(week.data.songs[0]?.[2]), week.titleImage));
    }
  }

  const rest = songs.filter((s) => !assigned.has(s.key));
  if (rest.length > 0) {
    const id = usedIds.has(mod.modId) ? `${mod.modId}-freeplay` : mod.modId;
    levels.push(makeLevel(id, mod.levelName || displayName(mod.modId), rest.map((s) => s.id), DEFAULT_LEVEL_BACKGROUND, weeks[0]?.titleImage));
  }
  return { levels, diagnostics };
}
