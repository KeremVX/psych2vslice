import type {
  Analysis,
  ConversionResult,
  ConversionStats,
  ConvertSettings,
  Diagnostic,
  OutputFile,
  OutputGroup,
  SongSettings,
} from '../types/project';
import {
  APP_NAME,
  APP_VERSION,
  DEFAULT_API_VERSION,
  DEFAULT_LICENSE,
  DEFAULT_MOD_VERSION,
} from '../utils/constants';
import { pickPrimary } from '../utils/difficulty';
import { slugify, toPascalCase, uniqueId } from '../utils/ids';
import { asNumber, stringifyJson } from '../utils/json';
import { basename, stripExt } from '../utils/paths';
import { copyTree, mapImage, mapSongAudio } from './assetMapper';
import { convertCharacter, displayName } from './characterConverter';
import { convertSongCharts, type ChartIds } from './chartConverter';
import { buildAltAnimationModule } from './compatModule';
import { buildLevels, defaultSongSettings } from './freeplayGenerator';
import { createFreeplayIcon } from './iconTools';
import { IdMaps, type SongUsage } from './idResolver';
import { transpileLua, type ScriptKind } from './luaToHscript';
import { buildPolymodMeta } from './polymodMeta';
import { convertStage, type SlotSize } from './stageConverter';
import { validateOutputs } from './validateOutput';

/** Marks diagnostics with the generated file they belong to (keeps an existing mark). */
const tag = (list: Diagnostic[], output: string): Diagnostic[] => list.map((d) => (d.output ? d : { ...d, output }));

const prettify = (s: string) => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** Initial, editable settings derived from what was found in the upload. */
export function defaultSettings(analysis: Analysis): ConvertSettings {
  const title = analysis.pack?.name?.trim() || prettify(analysis.rootName);
  const modId = slugify(analysis.pack?.name || analysis.rootName, 'psych-mod');
  const songs: Record<string, SongSettings> = {};
  for (const s of analysis.songs) songs[s.key] = defaultSongSettings(s, { modId, stages: analysis.stages });
  return {
    mod: {
      modId,
      title,
      description: analysis.pack?.description?.trim() || `Converted from the Psych Engine mod "${title}" with ${APP_NAME}.`,
      author: '',
      license: DEFAULT_LICENSE,
      apiVersion: DEFAULT_API_VERSION,
      modVersion: DEFAULT_MOD_VERSION,
      levelName: title,
      showInStoryMenu: false,
      preserveWeeks: false,
      includeUnusedImages: true,
      generateFreeplayIcons: true,
      transpileLua: true,
    },
    songs,
    characters: {},
  };
}

const GROUP_ORDER: OutputGroup[] = ['polymod', 'level', 'metadata', 'chart', 'character', 'stage', 'script', 'audio', 'image', 'report'];

type Slot = 'bf' | 'dad' | 'gf';

/**
 * Frame sizes that make Psych's default stage line up with V-Slice's mainStage
 * (Psych bf [770,100] -> [989.5,885], dad [100,100] -> [335.5,885], gf [400,130] -> [751.5,787]).
 * They stand in for the base-game characters, which are not part of the upload and cannot be measured.
 */
const STOCK_SLOTS: Record<Slot, SlotSize> = {
  bf: { w: 439, h: 785, scale: 1, measured: true },
  dad: { w: 471, h: 785, scale: 1, measured: true },
  gf: { w: 703, h: 657, scale: 1, measured: true },
};
const STOCK_NAMES: Record<Slot, string[]> = { bf: ['bf', 'boyfriend'], dad: ['dad'], gf: ['gf', 'girlfriend'] };

/** Runs the whole Psych -> V-Slice conversion. Pure and synchronous: safe to call on every settings change. */
export function convertProject(analysis: Analysis, settings: ConvertSettings): ConversionResult {
  const diagnostics: Diagnostic[] = [...analysis.diagnostics];
  const out = new Map<string, OutputFile>();
  const put = (f: OutputFile) => {
    if (!out.has(f.path)) out.set(f.path, f);
  };
  const text = (path: string, group: OutputGroup, language: 'json' | 'hxc' | 'text', content: string) =>
    put({ path, type: 'text', group, language, content });
  const json = (path: string, group: OutputGroup, value: unknown) => text(path, group, 'json', stringifyJson(value));

  const mod = { ...settings.mod, modId: slugify(settings.mod.modId, 'psych-mod') };
  const modId = mod.modId;
  const allFiles = analysis.fs.all();
  const stats: ConversionStats = { songs: 0, charts: 0, notes: 0, events: 0, characters: 0, stages: 0, scripts: 0, files: 0 };

  /* ---- which songs are converted, and under which ids ---- */
  const usedSongIds = new Set<string>();
  const entries = analysis.songs.flatMap((src) => {
    const cfg = settings.songs[src.key];
    if (!cfg || cfg.difficulties.length === 0) return [];
    const song = pickPrimary(src.charts).song;
    return [{ src, cfg: { ...cfg, id: uniqueId(slugify(cfg.id, src.key), usedSongIds) }, song }];
  });
  const gfOf = (s: { gfVersion?: string; player3?: string }) => s.gfVersion ?? s.player3 ?? 'gf';
  const usage: SongUsage[] = entries.map((e) => ({
    songName: e.cfg.songName,
    player: e.song.player1,
    opponent: e.song.player2,
    girlfriend: gfOf(e.song),
    stage: e.song.stage ?? 'stage',
  }));
  const ids = new IdMaps(analysis, modId, usage);

  /* ---- charts, metadata, audio ---- */
  const converted: Array<{ key: string; name: string; id: string }> = [];
  const opponentIds = new Set<string>();
  const unconverted: Array<{ song: string; t: number; name: string; value1: unknown; value2: unknown }> = [];
  const noteKinds = new Map<string, number>();
  let needsAltModule = false;

  for (const e of entries) {
    const stageSrc = analysis.stages.find((s) => s.id.toLowerCase() === (e.song.stage ?? 'stage').toLowerCase());
    const chartIds: ChartIds = {
      player: ids.char(e.song.player1, 'player'),
      opponent: ids.char(e.song.player2, 'other'),
      girlfriend: stageSrc?.data.hide_girlfriend ? '' : ids.char(gfOf(e.song), 'other'),
      stage: ids.stage(e.song.stage ?? 'stage'),
    };
    const result = convertSongCharts(e.src, e.cfg, chartIds);
    const id = e.cfg.id;
    const metaPath = `data/songs/${id}/${id}-metadata.json`;
    const chartPath = `data/songs/${id}/${id}-chart.json`;
    diagnostics.push(...(result.ok ? tag(result.diagnostics, chartPath) : result.diagnostics));
    if (!result.ok) continue;

    json(metaPath, 'metadata', result.metadata);
    json(chartPath, 'chart', result.chart);
    const audio = mapSongAudio(e.src, { songId: id, player: chartIds.player, opponent: chartIds.opponent, needsVoices: e.song.needsVoices !== false });
    audio.files.forEach(put);
    diagnostics.push(...tag(audio.diagnostics, metaPath));

    converted.push({ key: e.src.key, name: e.cfg.songName, id });
    opponentIds.add(chartIds.opponent);
    stats.songs++;
    stats.charts += result.stats.charts;
    stats.notes += result.stats.notes;
    stats.events += result.stats.events;
    needsAltModule ||= result.usesAltAnimation;
    for (const [k, n] of Object.entries(result.noteKinds)) noteKinds.set(k, (noteKinds.get(k) ?? 0) + n);
    for (const u of result.unconverted) unconverted.push({ song: id, ...u });
    if (result.unconverted.length > 0) {
      const counts = new Map<string, number>();
      for (const u of result.unconverted) counts.set(u.name, (counts.get(u.name) ?? 0) + 1);
      const list = [...counts].map(([n, c]) => `${n} x${c}`).join(', ');
      diagnostics.push({
        severity: 'warning',
        scope: 'events',
        output: chartPath,
        message: `"${e.cfg.songName}": ${result.unconverted.length} event(s) have no V-Slice equivalent and were dropped (${list}). The full list is in _psych2vslice/report.json.`,
      });
    }
  }
  for (const [kind, n] of noteKinds) {
    if (kind === 'alt-animation') continue;
    diagnostics.push({
      severity: 'info',
      scope: 'chart',
      message: `Note type "${kind}" (x${n}) has no built-in V-Slice behaviour. It is kept as note kind "${kind}"; add a scripted NoteKind to give it behaviour.`,
    });
  }

  /* ---- characters ---- */
  for (const v of ids.variants) {
    const icon = ids.icon(v.source);
    const assetKey = `${modId}/${v.source.image.key}`;
    const res = convertCharacter(v.source, {
      id: v.id,
      role: v.role,
      assetPath: assetKey,
      iconId: icon.id,
      flipXOverride: settings.characters[v.source.id]?.flipX,
    });
    json(`data/characters/${v.id}.json`, 'character', res.json);
    diagnostics.push(...tag(res.diagnostics, `data/characters/${v.id}.json`));
    mapImage(v.source.image, assetKey, allFiles).forEach(put);
    const iconFile = v.source.iconFile;
    if (icon.ship && iconFile) {
      put({ path: `images/icons/icon-${icon.id}.png`, type: 'binary', group: 'image', source: iconFile });
    }
    if (mod.generateFreeplayIcons && iconFile && opponentIds.has(v.id)) {
      put({ path: `images/freeplay/icons/${v.id}pixel.png`, type: 'binary', group: 'image', source: () => createFreeplayIcon(iconFile) });
    }
    stats.characters++;
  }

  /* ---- stages ---- */
  const charByLower = new Map(analysis.characters.map((c) => [c.id.toLowerCase(), c]));
  const slotFor = (slot: Slot, psychId: string | undefined): SlotSize => {
    const c = psychId ? charByLower.get(psychId.toLowerCase()) : undefined;
    if (c && c.image.frameWidth > 0) {
      return { w: c.image.frameWidth, h: c.image.frameHeight, scale: asNumber(c.data.scale, 1), measured: true };
    }
    // Only the plain base-game bf / dad / gf count as "known"; anything else gets the same size as a best guess.
    const stock = !c && !!psychId && STOCK_NAMES[slot].includes(psychId.toLowerCase());
    return { ...STOCK_SLOTS[slot], measured: stock };
  };
  for (const stage of analysis.stages) {
    const id = ids.stageIds.get(stage.id.toLowerCase()) as string;
    const user = entries.find((e) => (e.song.stage ?? 'stage').toLowerCase() === stage.id.toLowerCase());
    const res = convertStage(stage, {
      id,
      assetBase: modId,
      slots: {
        bf: slotFor('bf', user?.song.player1 ?? 'bf'),
        dad: slotFor('dad', user?.song.player2 ?? 'dad'),
        gf: slotFor('gf', user ? gfOf(user.song) : 'gf'),
      },
    });
    json(`data/stages/${id}.json`, 'stage', res.json);
    diagnostics.push(...tag(res.diagnostics, `data/stages/${id}.json`));
    if (!user) {
      diagnostics.push({ severity: 'info', scope: 'stage', file: stage.path, output: `data/stages/${id}.json`, message: `Stage "${stage.id}" is not used by a converted song; character positions assume the base-game bf, dad and gf sprites.` });
    }
    for (const img of res.images) {
      const png = analysis.fs.get(`images/${img.key}.png`);
      if (!png) {
        diagnostics.push({ severity: 'warning', scope: 'stage', file: stage.path, message: `Stage "${stage.id}" refers to images/${img.key}.png, which is not in the upload.` });
        continue;
      }
      mapImage({ key: img.key, png, xml: analysis.fs.get(`images/${img.key}.xml`), frameWidth: 0, frameHeight: 0 }, img.outputKey, allFiles).forEach(put);
    }
    stats.stages++;
  }

  /* ---- Lua scripts ---- */
  const classNames = new Set<string>();
  const className = (stem: string) => uniqueId(`Psych${toPascalCase(modId)}${toPascalCase(stem)}`, classNames);
  if (mod.transpileLua) {
    const songScripts = new Map<string, number>();
    for (const script of analysis.scripts) {
      const stem = stripExt(basename(script.path));
      let kind: ScriptKind = 'module';
      let superId = `${modId}-${slugify(stem, 'script')}`;
      let songGuard: string | undefined;
      if (script.scope === 'stage') {
        const stageId = ids.stageIds.get(script.target ?? '');
        if (!stageId) continue;
        kind = 'stage';
        superId = stageId;
      } else if (script.scope === 'song') {
        const song = converted.find((c) => c.key === script.target);
        if (!song) {
          diagnostics.push({ severity: 'info', scope: 'lua', file: script.path, message: `"${script.path}" belongs to a song that was not converted and was skipped.` });
          continue;
        }
        const n = songScripts.get(song.id) ?? 0;
        songScripts.set(song.id, n + 1);
        // Only one scripted Song class can exist per song; extra scripts become guarded modules.
        kind = n === 0 ? 'song' : 'module';
        superId = n === 0 ? song.id : `${modId}-${song.id}-${slugify(stem, 'script')}`;
        songGuard = n === 0 ? undefined : song.id;
      }
      const cls = className(`${script.scope === 'song' ? script.target ?? '' : ''}-${stem}`);
      const res = transpileLua(script.text, { kind, className: cls, modId, superId, songGuard, sourceName: script.path });
      const scriptPath = `scripts/${modId}/${cls}.hxc`;
      text(scriptPath, 'script', 'hxc', res.code);
      for (const w of res.warnings) diagnostics.push({ severity: 'warning', scope: 'lua', file: script.path, output: scriptPath, message: w });
      if (res.todoCount > 0) {
        diagnostics.push({ severity: 'info', scope: 'lua', file: script.path, output: scriptPath, message: `"${script.path}" -> ${cls}.hxc: ${res.todoCount} TODO comment(s) mark logic that needs a manual port.` });
      }
      stats.scripts++;
    }
  } else if (analysis.scripts.length > 0) {
    diagnostics.push({ severity: 'info', scope: 'lua', message: `${analysis.scripts.length} Lua script(s) were skipped because Lua conversion is switched off.` });
  }
  if (needsAltModule) {
    const cls = className('alt-animations');
    text(`scripts/${modId}/${cls}.hxc`, 'script', 'hxc', buildAltAnimationModule(cls, `${modId}-alt-animations`));
    diagnostics.push({ severity: 'info', scope: 'chart', output: `scripts/${modId}/${cls}.hxc`, message: `Alt-animation notes use the generated module scripts/${modId}/${cls}.hxc.` });
    stats.scripts++;
  }

  /* ---- levels (Freeplay registration) ---- */
  if (converted.length > 0) {
    const lv = buildLevels({ mod, weeks: analysis.weeks, songs: converted });
    diagnostics.push(...lv.diagnostics);
    for (const l of lv.levels) {
      json(`data/levels/${l.id}.json`, 'level', l.json);
      if (l.titleImage) put({ path: `images/storymenu/titles/${l.id}.png`, type: 'binary', group: 'image', source: l.titleImage });
    }
  }

  /* ---- remaining assets ---- */
  if (mod.includeUnusedImages) copyTree(analysis.otherImages, 'images', `images/${modId}`, 'image').forEach(put);
  copyTree(analysis.sounds, 'sounds', `sounds/${modId}`, 'audio').forEach(put);
  copyTree(analysis.music, 'music', `music/${modId}`, 'audio').forEach(put);
  if (analysis.packIcon) put({ path: '_polymod_icon.png', type: 'binary', group: 'polymod', source: analysis.packIcon });
  if (analysis.unsupportedFolders.length > 0) {
    diagnostics.push({ severity: 'info', scope: 'assets', message: `Not converted (no V-Slice equivalent): ${analysis.unsupportedFolders.join(', ')}.` });
  }

  diagnostics.push(...ids.diagnostics);
  json('_polymod_meta.json', 'polymod', buildPolymodMeta(mod));
  if (converted.length === 0 && analysis.songs.length > 0) {
    diagnostics.push({ severity: 'error', scope: 'chart', message: 'No song could be converted, so no level was generated. See the errors above.' });
  }

  /* ---- self-check: the generated JSON must satisfy what V-Slice will demand of it ---- */
  diagnostics.push(...validateOutputs([...out.values()]));

  /* ---- report ---- */
  json('_psych2vslice/report.json', 'report', {
    generator: `${APP_NAME} v${APP_VERSION}`,
    source: analysis.rootName,
    modId,
    songs: converted,
    characters: ids.variants.map((v) => ({ psych: v.source.id, vslice: v.id, role: v.role })),
    unconvertedEvents: unconverted,
    diagnostics: diagnostics.map(({ severity, scope, message, file }) => ({ severity, scope, message, file })),
  });

  const files = [...out.values()].sort(
    (a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || a.path.localeCompare(b.path),
  );
  stats.files = files.length;
  return { files, diagnostics, stats };
}

export { displayName };
