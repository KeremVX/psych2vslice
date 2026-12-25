import type { BinaryOutput, Diagnostic, ImageInfo, SongSource, VFile } from '../types/project';
import { dirname, extname } from '../utils/paths';

export interface SongAudioIds {
  /** Final V-Slice song id. */
  songId: string;
  player: string;
  opponent: string;
  /** Psych `needsVoices` (false = the song has no vocals on purpose). */
  needsVoices: boolean;
}

/**
 * Psych `Inst.ogg` / `Voices.ogg` -> `songs/<id>/...`.
 * V-Slice looks for `Voices-<characterId>.ogg` and falls back to a plain `Voices.ogg`,
 * so split Psych vocals (`Voices-Player.ogg` / `Voices-Opponent.ogg`) are renamed to the
 * character ids and a single `Voices.ogg` is kept as is.
 */
export function mapSongAudio(source: SongSource, ids: SongAudioIds): { files: BinaryOutput[]; diagnostics: Diagnostic[] } {
  const files: BinaryOutput[] = [];
  const diagnostics: Diagnostic[] = [];
  const dir = `songs/${ids.songId}`;
  const add = (file: VFile | undefined, name: string) => {
    if (file) files.push({ path: `${dir}/${name}`, type: 'binary', group: 'audio', source: file });
  };

  if (source.inst) add(source.inst, 'Inst.ogg');
  else {
    diagnostics.push({
      severity: 'error',
      scope: 'audio',
      message: `"${source.name}" has no Inst.ogg (looked in songs/${source.key}/). The chart is converted, but the song cannot load until you add songs/${ids.songId}/Inst.ogg.`,
    });
  }

  if (source.voicesPlayer || source.voicesOpponent) {
    if (ids.player === ids.opponent && source.voicesPlayer && source.voicesOpponent) {
      diagnostics.push({
        severity: 'warning',
        scope: 'audio',
        message: `"${source.name}" uses the same character for player and opponent, so only the player vocals could be kept.`,
      });
      add(source.voicesPlayer, `Voices-${ids.player}.ogg`);
    } else {
      add(source.voicesPlayer, `Voices-${ids.player}.ogg`);
      add(source.voicesOpponent, `Voices-${ids.opponent}.ogg`);
    }
  } else if (source.voices) {
    add(source.voices, 'Voices.ogg');
  } else if (ids.needsVoices) {
    diagnostics.push({
      severity: 'info',
      scope: 'audio',
      message: `"${source.name}" has no Voices.ogg; it will play instrumental-only.`,
    });
  }
  return { files, diagnostics };
}

/** Sheet + XML (or an Animate Atlas folder) -> `shared/images/<outputKey>`. */
export function mapImage(info: ImageInfo, outputKey: string, allFiles: VFile[]): BinaryOutput[] {
  const out: BinaryOutput[] = [];
  const base = `shared/images/${outputKey}`;
  if (info.atlasDir) {
    const prefix = `${info.atlasDir.toLowerCase()}/`;
    for (const f of allFiles) {
      if (f.path.toLowerCase().startsWith(prefix)) {
        out.push({ path: `${base}/${f.path.slice(prefix.length)}`, type: 'binary', group: 'image', source: f });
      }
    }
    return out;
  }
  if (info.png) out.push({ path: `${base}${extname(info.png.path)}`, type: 'binary', group: 'image', source: info.png });
  if (info.xml) out.push({ path: `${base}.xml`, type: 'binary', group: 'image', source: info.xml });
  return out;
}

/** Copies `files` (all below `fromDir/`) to `toDir/`, keeping their relative paths. */
export function copyTree(files: VFile[], fromDir: string, toDir: string, group: BinaryOutput['group']): BinaryOutput[] {
  const prefix = `${fromDir.toLowerCase()}/`;
  return files
    .filter((f) => f.path.toLowerCase().startsWith(prefix))
    .map((f) => ({ path: `${toDir}/${f.path.slice(prefix.length)}`, type: 'binary' as const, group, source: f }));
}

/** Only used for debug output / UI: where does a file land? */
export function outputDir(path: string): string {
  return dirname(path);
}
